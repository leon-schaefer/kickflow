import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useAuth } from '@/auth/AuthProvider';
import { getLastLeagueId } from '@/leagues/lastLeague';
import { useLeagues } from '@/queries/hooks';
import { loadApiModels } from '@/assistant/assistantApi';
import {
  apiBaseUrl, readApiSettings, saveApiSettings, type AssistantApiSettings,
} from '@/assistant/apiSettings';
import { PRIVACY_PATH, PRIVACY_TITLE } from '@/legal/legalRoutes';
import { AppHeader } from '@/shell/AppHeader';
import { useBackTarget, withOrigin } from '@/shell/useBackTarget';
import localStore from '@/storage/local';
import { cx } from '@/utils/cx';
import layout from '@/theme/layout.module.css';
import styles from './SettingsScreen.module.css';

/**
 * Einstellungen: Abmelden und das Löschen der lokalen Daten. Erreichbar über
 * den Fuß des LeagueSwitchers.
 *
 * Hier standen bis zum Web-only-Umbau auch die Benachrichtigungs-Schalter
 * (Aufstellungs-Deadline, ablaufendes Gebot). Die liefen über
 * expo-notifications und damit ausschließlich nativ — im Browser zeigte der
 * Screen an dieser Stelle nur "Auf Web/PWA nicht verfügbar". Ein Ersatz über
 * Web Push bräuchte einen eigenen Server, den kickflow nicht hat.
 *
 * ## Warum „Lokale Daten löschen" hier steht und kein Cookie-Banner existiert
 *
 * kickflow setzt keine Cookies und lädt keine Analyse-Skripte; der lokale
 * Speicher hält ausschließlich die Anmeldung und Einstellungen, die der
 * Nutzer selbst gesetzt hat. Damit greift § 25 Abs. 2 Nr. 2 TTDSG (unbedingt
 * erforderlich für den gewünschten Dienst) und eine Einwilligung ist nicht
 * einzuholen — ein Banner hätte hier nichts, worüber es abstimmen ließe, und
 * wäre ein Klick, der Zustimmung zu etwas suggeriert, das gar nicht passiert.
 *
 * Was ein Banner nicht leistet, aber gefordert IST, ist die Kontrolle über
 * die Daten (Art. 17 DSGVO): sehen, was gespeichert ist, und es entfernen
 * können. Das Sehen leistet die Tabelle in der Datenschutzerklärung (aus
 * `storage/inventory.ts`, dorthin verlinkt), das Entfernen dieser Knopf.
 */
export function SettingsScreen() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  // Der Screen liegt außerhalb einer Liga; ohne Herkunft im state führt
  // Zurück deshalb auf die Ligenliste statt auf einen Liga-Tab.
  const back = useBackTarget('');
  /**
   * Zweistufig statt sofort. Bewusst kein `window.confirm`: der Dialog ist in
   * der installierten PWA ein Systemfenster, das aus der App herausfällt, und
   * auf iOS lässt er sich nicht gestalten. Der zweite Knopf steht an
   * derselben Stelle wie der erste — das ist die Bestätigung, die zählt.
   */
  const [confirming, setConfirming] = useState(false);

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  async function handleClearData() {
    // Reihenfolge ist wichtig: erst alles löschen, dann abmelden. Umgekehrt
    // schriebe `logout()` beim Aufräumen der Session noch einmal in den
    // Speicher, und der Eintrag stünde nach dem „Löschen" wieder da.
    localStore.clearAppData();
    // `logout()` bringt den Auth-State auf „nicht angemeldet" und leert den
    // Query-Cache. Ohne diesen Schritt liefe die App mit einem Token weiter,
    // das im Speicher schon weg ist — bis zum nächsten Reload.
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <>
      <AppHeader title="Einstellungen" back={back} />
      <div className={styles.scroll}>
        <div className={styles.content}>
          <button
            type="button"
            className={cx(layout.pressable, styles.logoutButton)}
            onClick={handleLogout}
          >
            Abmelden
          </button>

          <AssistantSettings preferredLeague={back.to.split('/')[1]} />

          <section className={styles.card}>
            <h2 className={styles.cardTitle}>Lokale Daten</h2>
            <p className={styles.cardBody}>
              kickflow speichert deine Anmeldung, Einstellungen und Transferchats in diesem Browser.
              Die Datenschutzerklärung beschreibt, welche Daten bei der Nutzung übertragen werden.
            </p>
            <Link
              to={PRIVACY_PATH}
              className={styles.inlineLink}
              state={withOrigin('/settings', 'Einstellungen').state}
            >
              Was genau gespeichert wird ({PRIVACY_TITLE})
            </Link>

            {confirming ? (
              <>
                <p className={styles.warning} role="alert">
                  Löscht alle lokalen Daten und meldet dich ab. Dein Kickbase-Konto und deine
                  Ligen bleiben unberührt — sie liegen bei Kickbase, nicht hier.
                </p>
                <div className={styles.confirmRow}>
                  <button
                    type="button"
                    className={cx(layout.pressable, styles.dangerButton)}
                    onClick={handleClearData}
                  >
                    Endgültig löschen
                  </button>
                  <button
                    type="button"
                    className={cx(layout.pressable, styles.cancelButton)}
                    onClick={() => setConfirming(false)}
                  >
                    Abbrechen
                  </button>
                </div>
              </>
            ) : (
              <button
                type="button"
                className={cx(layout.pressable, styles.dangerButton)}
                onClick={() => setConfirming(true)}
              >
                Lokale Daten löschen
              </button>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

function AssistantSettings({ preferredLeague }: { preferredLeague: string }) {
  const leagues = useLeagues();
  const [selectedLeague, setSelectedLeague] = useState('');
  const options = leagues.data ?? [];
  const lastLeague = getLastLeagueId();
  const activeLeague = options.find((league) => league.id === selectedLeague)
    ?? options.find((league) => league.id === preferredLeague)
    ?? options.find((league) => league.id === lastLeague)
    ?? options[0];

  return (
    <section className={styles.card}>
      <h2 className={styles.cardTitle}>KI-Transferassistent</h2>
      {activeLeague ? (
        <>
          <label className={styles.settingField}>
            Liga
            <select className={styles.settingInput} value={activeLeague.id}
              onChange={(event) => setSelectedLeague(event.target.value)}>
              {options.map((league) => <option key={league.id} value={league.id}>{league.name}</option>)}
            </select>
          </label>
          <AssistantApiForm key={activeLeague.id} leagueId={activeLeague.id} />
        </>
      ) : (
        <p className={styles.cardBody}>
          {leagues.isPending ? 'Ligen werden geladen …'
            : leagues.isError ? 'Die Ligen konnten nicht geladen werden.'
              : 'Sobald du einer Liga beitrittst, kannst du hier einen Schlüssel hinterlegen.'}
        </p>
      )}
    </section>
  );
}

function AssistantApiForm({ leagueId }: { leagueId: string }) {
  const [settings, setSettings] = useState(() => readApiSettings(leagueId));
  const [models, setModels] = useState<Awaited<ReturnType<typeof loadApiModels>>>([]);
  const [manualModel, setManualModel] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [modelFeedback, setModelFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const modelRequest = useRef<AbortController | null>(null);
  const openRouter = settings.provider === 'openrouter';

  useEffect(() => () => {
    modelRequest.current?.abort();
    modelRequest.current = null;
  }, []);

  function update(patch: Partial<AssistantApiSettings>) {
    setSettings((current) => ({ ...current, ...patch }));
    setFeedback('');
  }

  function resetModelList() {
    modelRequest.current?.abort();
    modelRequest.current = null;
    setModels([]);
    setLoadingModels(false);
    setModelFeedback('');
  }

  async function fetchModels() {
    if (modelRequest.current) return;
    const controller = new AbortController();
    modelRequest.current = controller;
    setLoadingModels(true);
    setModelFeedback('');
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const list = await loadApiModels(settings, controller.signal);
      if (modelRequest.current === controller) {
        setModels(list);
        setModelFeedback(`${list.length} Modelle geladen.`);
      }
    } catch (error) {
      if (modelRequest.current === controller) {
        setModelFeedback(error instanceof TypeError
          ? 'Die Modellliste ist im Browser nicht erreichbar. Prüfe die URL und die CORS-Freigabe der API.'
          : controller.signal.aborted ? 'Die Modellliste konnte nicht rechtzeitig geladen werden.'
            : error instanceof Error ? error.message : 'Die Modellliste konnte nicht geladen werden.');
      }
    } finally {
      window.clearTimeout(timeout);
      if (modelRequest.current === controller) {
        modelRequest.current = null;
        setLoadingModels(false);
      }
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const baseUrl = apiBaseUrl(settings);
    if (!baseUrl) {
      setFeedback('Gib eine gültige HTTPS-Basis-URL ohne Zugangsdaten, Query oder Fragment ein.');
      return;
    }
    const model = settings.model.trim();
    if (!model) {
      setFeedback('Wähle ein Modell oder gib eine Modell-ID ein.');
      return;
    }
    const next = { ...settings, apiKey: settings.apiKey.trim(), model, baseUrl: openRouter ? '' : baseUrl };
    setSaving(true);
    if (await saveApiSettings(leagueId, next)) {
      setSettings(next);
      setFeedback('API-Einstellungen gespeichert.');
    } else {
      setFeedback('Die Änderung konnte in diesem Browser nicht gespeichert werden.');
    }
    setSaving(false);
  }

  const modelOptions = settings.model && !models.some((model) => model.id === settings.model)
    ? [{ id: settings.model, name: settings.model }, ...models]
    : models;

  return (
    <form className={styles.keyForm} onSubmit={save} autoComplete="off">
      <label className={styles.settingField}>
        API-Anbieter
        <select className={styles.settingInput} value={settings.provider} disabled={saving}
          onChange={(event) => {
            const provider = event.target.value === 'openrouter' ? 'openrouter' : 'compatible';
            resetModelList();
            setManualModel(false);
            update(readApiSettings(leagueId, provider));
          }}>
          <option value="openrouter">OpenRouter</option>
          <option value="compatible">Andere OpenAI-kompatible API</option>
        </select>
      </label>
      {!openRouter && (
        <>
          <label className={styles.settingField}>
            API-Basis-URL
            <input className={styles.settingInput} type="url" placeholder="https://api.example.com/v1"
              value={settings.baseUrl} required disabled={saving}
              onChange={(event) => {
                resetModelList();
                update({ baseUrl: event.target.value });
              }} />
          </label>
          <p className={styles.cardBody}>Die API muss HTTPS verwenden und Anfragen von kickflow im Browser erlauben (CORS).</p>
        </>
      )}
      <label className={styles.settingField}>
        {openRouter ? 'OpenRouter-API-Schlüssel' : 'API-Schlüssel (optional)'}
        <input className={styles.settingInput} type="password" spellCheck={false} disabled={saving}
          value={settings.apiKey} onChange={(event) => {
            resetModelList();
            update({ apiKey: event.target.value });
          }} />
      </label>
      <button type="button" className={cx(layout.pressable, styles.cancelButton)} onClick={fetchModels}
        disabled={saving || loadingModels || !apiBaseUrl(settings)}>
        {loadingModels ? 'Modelle werden geladen …' : 'Modelle laden'}
      </button>
      {modelFeedback && <p className={styles.cardBody} role="status">{modelFeedback}</p>}
      <label className={styles.settingField}>
        Modell
        <select className={styles.settingInput} value={manualModel ? 'manual' : `model:${settings.model}`}
          disabled={saving} onChange={(event) => {
            const manual = event.target.value === 'manual';
            setManualModel(manual);
            if (!manual) update({ model: event.target.value.slice('model:'.length) });
          }}>
          <option value="model:" disabled>Modell auswählen</option>
          {modelOptions.map(({ id, name }) => <option key={id} value={`model:${id}`}>{name}</option>)}
          <option value="manual">Modell-ID eingeben</option>
        </select>
      </label>
      {manualModel && (
        <label className={styles.settingField}>
          Modell-ID
          <input className={styles.settingInput} value={settings.model} required disabled={saving}
            onChange={(event) => update({ model: event.target.value })} />
        </label>
      )}
      <p className={styles.cardBody}>Zum Entfernen des Schlüssels das Feld leeren und speichern.</p>
      <button type="submit" className={cx(layout.pressable, styles.cancelButton)} disabled={saving || loadingModels}>
        API-Einstellungen speichern
      </button>
      {feedback && <p className={styles.cardBody} role="status">{feedback}</p>}
    </form>
  );
}
