import { afterEach, expect, it, vi } from 'vitest';
import { askTransferAssistant, loadApiModels } from './assistantApi';
import { DEFAULT_OPENROUTER_MODEL, type AssistantApiSettings } from './apiSettings';

const openRouter: AssistantApiSettings = {
  provider: 'openrouter', baseUrl: '', apiKey: 'test-key', model: DEFAULT_OPENROUTER_MODEL,
};

afterEach(() => vi.unstubAllGlobals());

function completion(message: object) {
  return Response.json({ choices: [{ message }] });
}

it('loads a requested player and sends the tool result back to GPT-6 Luna', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(completion({
      content: null,
      tool_calls: [{
        id: 'player-1',
        type: 'function',
        function: { name: 'get_kickflow_player', arguments: '{"query":"Joshua Kimmich"}' },
      }],
    }))
    .mockResolvedValueOnce(completion({ content: 'Kimmich passt zu deiner Elf.' }));
  vi.stubGlobal('fetch', fetchMock);
  const lookupPlayer = vi.fn().mockResolvedValue({ name: 'Joshua Kimmich', goals: 2 });
  const signal = new AbortController().signal;

  await expect(askTransferAssistant({
    settings: openRouter,
    question: 'Soll ich Kimmich kaufen?',
    context: { balance: 10_000_000 },
    history: [],
    lookupPlayer,
    signal,
  })).resolves.toBe('Kimmich passt zu deiner Elf.');

  expect(lookupPlayer).toHaveBeenCalledExactlyOnceWith('Joshua Kimmich', signal);
  const [url, options] = fetchMock.mock.calls[1];
  expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(options.headers.Authorization).toBe('Bearer test-key');
  expect(options.body).not.toContain('test-key');
  const payload = JSON.parse(options.body);
  expect(payload.model).toBe('openai/gpt-6-luna');
  expect(payload.messages.at(-1)).toEqual({
    role: 'tool',
    tool_call_id: 'player-1',
    content: '{"name":"Joshua Kimmich","goals":2}',
  });
});

it('does not execute unrecognized tools or invalid arguments', async () => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(completion({
      tool_calls: [
        { id: '1', type: 'function', function: { name: 'place_offer', arguments: '{"query":"Kimmich"}' } },
        { id: '2', type: 'function', function: { name: 'get_kickflow_player', arguments: '{}' } },
      ],
    }))
    .mockResolvedValueOnce(completion({ content: 'Dazu fehlen Daten.' }));
  vi.stubGlobal('fetch', fetchMock);
  const lookupPlayer = vi.fn();

  await expect(askTransferAssistant({
    settings: openRouter, question: 'Kaufen?', context: {}, history: [], lookupPlayer,
    signal: new AbortController().signal,
  })).resolves.toBe('Dazu fehlen Daten.');
  expect(lookupPlayer).not.toHaveBeenCalled();
});

it('uses the configured HTTPS API and model, and retries a model that rejects tools', async () => {
  const settings: AssistantApiSettings = {
    provider: 'compatible', baseUrl: 'https://provider.example/v1/', apiKey: '', model: 'local-chat',
  };
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [{ id: 'local-chat' }] }))
    .mockResolvedValueOnce(new Response(null, { status: 400 }))
    .mockResolvedValueOnce(completion({ content: 'Prüfe dein Budget.', tool_calls: null }));
  vi.stubGlobal('fetch', fetchMock);
  const signal = new AbortController().signal;

  await expect(loadApiModels(settings, signal)).resolves.toEqual([{ id: 'local-chat', name: 'local-chat' }]);
  await expect(askTransferAssistant({
    settings, signal, question: 'Kaufen?', context: {}, history: [], lookupPlayer: vi.fn(),
  })).resolves.toBe('Prüfe dein Budget.');

  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    'https://provider.example/v1/models',
    'https://provider.example/v1/chat/completions',
    'https://provider.example/v1/chat/completions',
  ]);
  const [, firstRequest] = fetchMock.mock.calls[1];
  const [, finalRequest] = fetchMock.mock.calls[2];
  expect(firstRequest.headers).not.toHaveProperty('Authorization');
  expect(JSON.parse(firstRequest.body)).toHaveProperty('tools');
  expect(JSON.parse(finalRequest.body)).toMatchObject({ model: 'local-chat' });
  expect(JSON.parse(finalRequest.body)).not.toHaveProperty('tools');
  expect(JSON.parse(finalRequest.body)).not.toHaveProperty('reasoning');
});
