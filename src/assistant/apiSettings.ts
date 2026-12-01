import '@/app/zodConfig';
import { z } from 'zod';
import { assistantApiKey, openRouterKey } from '@/storage/keys';
import localStore from '@/storage/local';

export const OPENROUTER_URL = 'https://openrouter.ai/api/v1';
export const DEFAULT_OPENROUTER_MODEL = 'openai/gpt-6-luna';

const providerSchema = z.enum(['openrouter', 'compatible']);
const profileSchema = z.object({
  baseUrl: z.string(),
  apiKey: z.string(),
  model: z.string(),
});
const settingsSchema = z.object({
  active: providerSchema,
  openrouter: profileSchema,
  compatible: profileSchema,
});

type ApiProvider = z.infer<typeof providerSchema>;
export type AssistantApiSettings = z.infer<typeof profileSchema> & { provider: ApiProvider };

export function normalizeApiUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/+$/, '');
  } catch {
    return null;
  }
}

function readProfiles(leagueId: string): z.infer<typeof settingsSchema> {
  const raw = localStore.getItemSync(assistantApiKey(leagueId));
  if (raw) {
    try {
      const parsed = settingsSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    } catch {
      // Beschädigter Eintrag: auf die bisherigen OpenRouter-Einstellungen zurückfallen.
    }
  }
  return {
    active: 'openrouter',
    openrouter: {
      baseUrl: '',
      apiKey: localStore.getItemSync(openRouterKey(leagueId))?.trim() ?? '',
      model: DEFAULT_OPENROUTER_MODEL,
    },
    compatible: { baseUrl: '', apiKey: '', model: '' },
  };
}

export function readApiSettings(leagueId: string, provider?: ApiProvider): AssistantApiSettings {
  const profiles = readProfiles(leagueId);
  const active = provider ?? profiles.active;
  return { provider: active, ...profiles[active] };
}

export async function saveApiSettings(leagueId: string, { provider, ...profile }: AssistantApiSettings) {
  const key = assistantApiKey(leagueId);
  const value = JSON.stringify({ ...readProfiles(leagueId), active: provider, [provider]: profile });
  await localStore.setItem(key, value);
  if (localStore.getItemSync(key) !== value) return false;
  await localStore.removeItem(openRouterKey(leagueId));
  return true;
}

export function apiBaseUrl(settings: AssistantApiSettings) {
  return settings.provider === 'openrouter' ? OPENROUTER_URL : normalizeApiUrl(settings.baseUrl);
}

export function isApiConfigured(settings: AssistantApiSettings) {
  return Boolean(apiBaseUrl(settings) && settings.model.trim()
    && (settings.provider === 'compatible' || settings.apiKey.trim()));
}
