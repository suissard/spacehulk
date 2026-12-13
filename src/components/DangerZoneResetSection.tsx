import { useMemo, useState, type FormEvent } from 'react';
import {
  useEconomy,
  usePlayerProfile,
  useUiOverlay,
  useUiPreferences,
} from '../hooks/useGame';
import {
  ALL_RESET_DOMAINS,
  RESET_CONFIRMATION_WORD,
  RESET_DOMAIN_DESCRIPTORS,
  buildPlayerBackupSnapshot,
  executeGranularReset,
  isResetConfirmationValid,
  serializePlayerBackup,
  type ResetDomain,
} from '../net/granularReset';
import { useServerStatus } from '../net/serverStatus';
import { loadSquadPresets } from '../storage/squadPresetStorage';
import { ActionButton } from './ActionButton';

export function DangerZoneResetSection() {
  const { notify } = useUiOverlay();
  const {
    progression,
    paintConfig,
    squadLoadouts,
    squadArmors,
    individualsState,
    veteranState,
    resourceState,
    resetResourceState,
    clearSquadArmors,
    resetCombatDataReport,
    cloud,
  } = usePlayerProfile();
  const {
    economy,
    economyMode,
    serverEconomyRef,
    resetLocalEconomyDomains,
  } = useEconomy();
  const { campaignIndex, clearCampaignIndex } = useUiPreferences();
  const server = useServerStatus();

  const [selected, setSelected] = useState<Record<ResetDomain, boolean>>({
    progression: false,
    economy: false,
    squad: false,
    stats: false,
  });
  const [confirmText, setConfirmText] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: 'error' | 'success' | 'info'; text: string } | null>(null);

  const selectedDomains = useMemo<ResetDomain[]>(
    () => ALL_RESET_DOMAINS.filter((d) => selected[d]),
    [selected],
  );
  const allSelected = selectedDomains.length === ALL_RESET_DOMAINS.length;
  const confirmValid = isResetConfirmationValid(confirmText);
  const isConnected = Boolean(cloud.enabled && cloud.userId);
  const isServerReachable =
    !isConnected ||
    (server.status !== 'offline' && cloud.status !== 'offline' && economyMode !== 'offline');

  const toggleDomain = (domain: ResetDomain) => {
    setSelected((prev) => ({ ...prev, [domain]: !prev[domain] }));
    setFeedback(null);
  };

  const toggleAll = () => {
    const next = !allSelected;
    setSelected({
      progression: next,
      economy: next,
      squad: next,
      stats: next,
    });
    setFeedback(null);
  };

  const handleExportBackup = () => {
    const snapshot = buildPlayerBackupSnapshot({
      progression,
      campaignIndex,
      economy,
      resources: resourceState,
      squadLoadouts,
      squadArmors,
      paintConfig,
      individualsState,
      veteranState,
      presets: loadSquadPresets(),
    });
    const json = serializePlayerBackup(snapshot);
    const dateStamp = snapshot.exportedAt.slice(0, 10);
    const filename = `terra-nullius-sauvegarde-${dateStamp}.json`;

    if (
      typeof window !== 'undefined' &&
      typeof document !== 'undefined' &&
      typeof Blob !== 'undefined' &&
      typeof URL !== 'undefined' &&
      URL.createObjectURL
    ) {
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    }
    setFeedback({
      tone: 'info',
      text: `Sauvegarde exportée (${filename}). Conservez ce fichier avant de confirmer l'effacement.`,
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);

    const res = await executeGranularReset({
      domains: selectedDomains,
      confirmation: confirmText,
      isConnected,
      isServerReachable,
      current: { progression, veterans: veteranState },
      resetServerEconomy: (domains) => serverEconomyRef.current.resetDomains(domains),
      commitResetDocs: cloud.commitResetDocs,
      applyLocalEffects: {
        clearCampaignIndex,
        clearSquadArmors,
        resetResourceState,
        resetCombatDataReport,
        resetLocalEconomyDomains,
      },
    });

    setBusy(false);

    if (!res.ok) {
      setFeedback({ tone: 'error', text: res.message });
      return;
    }

    const labels = res.resetDomains
      .map((id) => RESET_DOMAIN_DESCRIPTORS.find((d) => d.id === id)?.label ?? id)
      .join(', ');
    setConfirmText('');
    setSelected({ progression: false, economy: false, squad: false, stats: false });
    const successMsg = `Remise à zéro effectuée (${labels}). Préférences et catalogue conservés.`;
    setFeedback({ tone: 'success', text: successMsg });
    notify(successMsg, 'info');
  };

  return (
    <section
      aria-labelledby="settings-danger-zone-heading"
      data-danger-zone="true"
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h2
          id="settings-danger-zone-heading"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-orange-300"
        >
          Zone de danger — Remise à zéro granulaire
        </h2>
        <span className="px-2 py-0.5 rounded-full border border-orange-500/70 bg-orange-950/80 text-[11px] font-bold text-orange-200">
          Opération irréversible
        </span>
      </div>

      <div className="p-3.5 rounded-xl border border-orange-700/80 bg-orange-950/20 space-y-3 text-xs">
        <div className="space-y-1">
          <p className="text-orange-100 font-semibold leading-snug">
            Effacez uniquement les domaines sélectionnés. Cette opération est définitive et
            synchronisée avec votre compte PocketBase lorsque vous êtes connecté.
          </p>
          <p className="text-[11px] text-[var(--text-muted)] leading-snug">
            Jamais modifiés : préférences d&apos;interface (audio, mode épuré, sablier, courbe de
            campagne, échelle de difficulté) et catalogue de seeds (<code>seed_catalog.json</code>).
          </p>
        </div>

        {/* Export JSON recommandé avant effacement */}
        <div className="p-2.5 rounded-lg bg-slate-950/80 border border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-semibold text-[var(--text-primary)]">
              Sauvegarde JSON recommandée (facultative)
            </div>
            <p className="text-[11px] text-[var(--text-muted)]">
              Télécharge une copie locale de votre progression, économie et escouade avant tout
              effacement.
            </p>
          </div>
          <ActionButton
            type="button"
            variant="neutre"
            size="sm"
            data-backup-export="true"
            onClick={handleExportBackup}
            className="shrink-0 font-orbitron"
          >
            💾 Exporter JSON
          </ActionButton>
        </div>

        {isConnected && !isServerReachable && (
          <div
            role="alert"
            className="p-2.5 rounded-lg border border-orange-400/80 bg-orange-950/80 text-orange-100 font-semibold"
          >
            Serveur PocketBase injoignable : la remise à zéro est désactivée hors ligne pour éviter
            toute désynchronisation entre l&apos;appareil et le serveur.
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
          <fieldset className="space-y-2">
            <legend className="text-xs font-orbitron font-bold text-[var(--text-primary)] mb-1">
              Domaines à effacer
            </legend>

            {RESET_DOMAIN_DESCRIPTORS.map((item) => {
              const inputId = `reset-domain-${item.id}`;
              const descId = `reset-domain-${item.id}-desc`;
              return (
                <label
                  key={item.id}
                  htmlFor={inputId}
                  className={`p-2.5 rounded-lg border flex items-start gap-2.5 cursor-pointer transition min-h-[44px] ${
                    selected[item.id]
                      ? 'bg-orange-950/55 border-orange-400/80'
                      : 'bg-slate-950/75 border-[var(--border-subtle)] hover:border-[var(--border-default)]'
                  }`}
                >
                  <input
                    id={inputId}
                    type="checkbox"
                    checked={selected[item.id]}
                    aria-describedby={descId}
                    data-reset-checkbox={item.id}
                    onChange={() => toggleDomain(item.id)}
                    className="mt-0.5 w-4 h-4 accent-orange-500 shrink-0 cursor-pointer"
                  />
                  <span className="min-w-0 space-y-0.5">
                    <span className="block font-orbitron font-bold text-[var(--text-primary)]">
                      {item.label}
                    </span>
                    <span id={descId} className="block text-[11px] text-[var(--text-secondary)]">
                      {item.summary}
                    </span>
                  </span>
                </label>
              );
            })}

            <label
              htmlFor="reset-domain-all"
              className={`p-2.5 rounded-lg border flex items-start gap-2.5 cursor-pointer transition min-h-[44px] ${
                allSelected
                  ? 'bg-red-950/60 border-red-400/85'
                  : 'bg-slate-950/90 border-[var(--border-default)] hover:border-orange-500/70'
              }`}
            >
              <input
                id="reset-domain-all"
                type="checkbox"
                checked={allSelected}
                aria-describedby="reset-domain-all-desc"
                data-reset-checkbox="all"
                onChange={toggleAll}
                className="mt-0.5 w-4 h-4 accent-red-500 shrink-0 cursor-pointer"
              />
              <span className="min-w-0 space-y-0.5">
                <span className="block font-orbitron font-bold text-orange-200">
                  Tout effacer
                </span>
                <span
                  id="reset-domain-all-desc"
                  className="block text-[11px] text-[var(--text-secondary)]"
                >
                  Cumul des 4 domaines ci-dessus (Progression, Économie, Escouade et Statistiques).
                  Préférences et catalogue préservés.
                </span>
              </span>
            </label>
          </fieldset>

          {/* Rappel explicite de ce qui va être perdu */}
          {selectedDomains.length > 0 && (
            <div
              role="region"
              aria-label="Récapitulatif des données qui seront perdues"
              className="p-2.5 rounded-lg bg-slate-950/90 border border-orange-500/70 space-y-1.5"
            >
              <div className="font-orbitron font-bold text-orange-200">
                Données définitivement perdues ({selectedDomains.length}) :
              </div>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-orange-100/95">
                {selectedDomains.map((id) => {
                  const desc = RESET_DOMAIN_DESCRIPTORS.find((d) => d.id === id);
                  return (
                    <li key={id}>
                      <strong>{desc?.label} :</strong> {desc?.details}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Confirmation par saisie du mot EFFACER */}
          <div className="space-y-1.5">
            <label
              htmlFor="danger-reset-confirm"
              className="block font-semibold text-[var(--text-primary)]"
            >
              Pour confirmer cette opération irréversible, saisissez{' '}
              <code className="px-1.5 py-0.5 rounded bg-orange-950 border border-orange-500/70 text-orange-200 font-bold">
                {RESET_CONFIRMATION_WORD}
              </code>
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="danger-reset-confirm"
                type="text"
                autoComplete="off"
                spellCheck={false}
                placeholder={RESET_CONFIRMATION_WORD}
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                disabled={busy}
                className="flex-1 min-h-[44px] px-3 rounded-lg bg-slate-950 border border-[var(--border-strong)] font-orbitron text-xs font-bold text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
              />
              <ActionButton
                type="submit"
                variant="combat"
                size="md"
                disabled={
                  busy ||
                  selectedDomains.length === 0 ||
                  !confirmValid ||
                  (isConnected && !isServerReachable)
                }
                aria-busy={busy}
                data-reset-submit="true"
                className="font-orbitron shrink-0"
              >
                {busy ? 'Effacement en cours…' : 'Effacer la sélection'}
              </ActionButton>
            </div>
          </div>

          {feedback && (
            <div
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`p-2.5 rounded-lg border text-xs font-semibold ${
                feedback.tone === 'error'
                  ? 'bg-orange-950/90 border-orange-400 text-orange-100'
                  : feedback.tone === 'success'
                    ? 'bg-cyan-950/85 border-cyan-500/70 text-cyan-100'
                    : 'bg-slate-900/90 border-[var(--border-default)] text-[var(--text-secondary)]'
              }`}
            >
              {feedback.text}
            </div>
          )}
        </form>
      </div>
    </section>
  );
}
