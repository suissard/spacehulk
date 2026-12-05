import { useEffect, useState } from 'react';
import { AccountSection } from '../components/AccountSection';
import { AdminToolsLinks } from '../components/AdminToolsLinks';
import { ActionButton } from '../components/ActionButton';
import { useGame } from '../hooks/useGame';
import {
  formatAppBuildInfo,
  getServiceWorkerStatusLabel,
  type ServiceWorkerStatus,
} from '../pwa/pwaHelpers';
import { usePwa } from '../pwa/usePwa';
import type { CombatModel } from '../game/types';
import type { CleanModePref } from '../utils/preferences';

const COMBAT_MODEL_OPTIONS: readonly { value: CombatModel; label: string; desc: string }[] = [
  {
    value: 'd100',
    label: 'd100 tactique (défaut)',
    desc: 'Résolution tactique complète au d100 (blindage, pénétration, usure, servomoteurs) et prévisualisation détaillée dans le HUD.',
  },
  {
    value: 'd6',
    label: 'D6 standard',
    desc: 'Système tactique classique à 6 faces, conservé à l’identique pour rejouer ou comparer.',
  },
];

const CLEAN_MODE_OPTIONS: readonly { value: CleanModePref; label: string; desc: string }[] = [
  {
    value: 'auto',
    label: 'Auto (mobile)',
    desc: 'Épuré automatiquement sur petit écran (≤ 480 px ou petites cases), complet sur desktop.',
  },
  {
    value: 'on',
    label: 'Activé',
    desc: 'Force le mode épuré même sur grand écran (masque pastilles, coûts PA et portées permanentes).',
  },
  {
    value: 'off',
    label: 'Désactivé',
    desc: 'Affiche toutes les pastilles, initiales, coûts en PA et portées ennemies sur tous les écrans.',
  },
];

function swBadgeClass(status: ServiceWorkerStatus): string {
  switch (status) {
    case 'active':
      return 'bg-cyan-950/85 border-cyan-500/70 text-cyan-200';
    case 'update-available':
      return 'bg-amber-950/85 border-amber-400/80 text-amber-200';
    case 'error':
      return 'bg-orange-950/85 border-orange-400/80 text-orange-200';
    case 'registering':
      return 'bg-slate-800 border-slate-500/70 text-slate-200';
    case 'unsupported':
      return 'bg-slate-900 border-slate-600 text-slate-300';
  }
}

export interface SettingsPageProps {
  inModal?: boolean;
}

export function SettingsPage({ inModal = false }: SettingsPageProps) {
  const {
    notify,
    cleanModePref,
    setCleanModePref,
    combatModel,
    setCombatModel,
    audioEnabled,
    toggleAudio,
  } = useGame();
  const {
    version,
    buildDate,
    swStatus,
    swError,
    needRefresh,
    isOnline,
    isStandalone,
    installAvailability,
    isUpdating,
    isReloadingFromServer,
    serverReloadError,
    applyUpdate,
    promptInstall,
    triggerForceServerReload,
    clearServerReloadError,
  } = usePwa();

  const [confirmForceReload, setConfirmForceReload] = useState(false);

  useEffect(() => {
    clearServerReloadError();
  }, [clearServerReloadError]);

  const buildInfo = formatAppBuildInfo(version, buildDate);

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      notify('📲 Application installée — prête à jouer hors ligne.', 'success');
    }
  };

  return (
    <div
      className={
        inModal
          ? 'p-4 overflow-y-auto space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-4 text-sm text-[var(--text-secondary)] leading-relaxed shadow-xl'
      }
    >
      <AccountSection />
      <AdminToolsLinks />

      <section aria-labelledby="settings-display-heading" className="space-y-2.5">
        <h3
          id="settings-display-heading"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
        >
          Affichage du plateau — Mode épuré
        </h3>
        <div className="p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] space-y-2.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Allège le plateau en masquant les pastilles secondaires (initiales, coûts PA, portées
            ennemies permanentes, textes flottants) tout en conservant la sélection, l&apos;objectif
            et le bouton rapide « Détails ».
          </p>
          <div
            role="radiogroup"
            aria-label="Mode épuré du plateau"
            className="grid grid-cols-3 gap-1.5"
          >
            {CLEAN_MODE_OPTIONS.map((opt) => {
              const selected = cleanModePref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setCleanModePref(opt.value)}
                  className={`min-h-[44px] px-2 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                      : 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            {CLEAN_MODE_OPTIONS.find((o) => o.value === cleanModePref)?.desc}
          </p>
        </div>
      </section>

      <section aria-labelledby="settings-combat-model-heading" className="space-y-2.5">
        <h3
          id="settings-combat-model-heading"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
        >
          Modèle de combat
        </h3>
        <div className="p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] space-y-2.5">
          <p className="text-xs text-[var(--text-secondary)]">
            Choisit le système de résolution des combats et l&apos;indicateur tactique affiché en
            mission. Le modèle D6 reste sélectionnable à tout moment.
          </p>
          <div
            role="radiogroup"
            aria-label="Modèle de combat"
            className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
          >
            {COMBAT_MODEL_OPTIONS.map((opt) => {
              const selected = combatModel === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setCombatModel(opt.value)}
                  className={`min-h-[44px] px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
                    selected
                      ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                      : 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-[var(--text-muted)]">
            {COMBAT_MODEL_OPTIONS.find((o) => o.value === combatModel)?.desc}
          </p>
          <p
            role="note"
            className="p-2 rounded border border-amber-500/45 bg-amber-950/35 text-[11px] text-amber-100 leading-snug"
          >
            <strong className="text-amber-200">Périmètre d100 :</strong> toute la résolution des
            tirs, tirs de zone, mêlées, décharges CEM, statuts multi-tours, couvert automatique et
            recharge de batterie utilise le modèle d100 avec l&apos;ensemble de l&apos;arsenal
            converti. Seul le changement de munition en partie reste à intégrer.
          </p>
        </div>
      </section>

      <section aria-labelledby="settings-audio-heading" className="space-y-2.5">
        <h3
          id="settings-audio-heading"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
        >
          Audio synthétique (Tone.js)
        </h3>
        <div className="p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <div className="text-xs text-[var(--text-secondary)]">
            Bruitages tactiques (rivetier, chalumeau, sas) et ambiance dynamique.
          </div>
          <ActionButton
            variant={audioEnabled ? 'valider' : 'neutre'}
            size="sm"
            aria-pressed={audioEnabled}
            onClick={toggleAudio}
            className="shrink-0 font-orbitron"
          >
            {audioEnabled ? '🔊 Actif' : '🔇 Coupé'}
          </ActionButton>
        </div>
      </section>

      <section aria-labelledby="settings-app-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="settings-app-heading"
            className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
          >
            Application &amp; PWA
          </h3>
          {!isOnline && (
            <span className="px-2 py-0.5 rounded-full border border-amber-400/70 bg-amber-950/85 text-[11px] font-semibold text-amber-200">
              Hors ligne
            </span>
          )}
        </div>

        {!isOnline && (
          <div
            role="status"
            className="p-3 rounded-lg border border-amber-400/60 bg-amber-950/45 text-xs text-amber-100"
          >
            <strong className="text-amber-200">Connexion indisponible :</strong> la partie continue
            de fonctionner normalement hors ligne grâce aux ressources mises en cache.
          </div>
        )}

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-lg bg-slate-900/80 border border-[var(--border-subtle)] text-xs">
          <div>
            <dt className="text-[var(--text-muted)] uppercase tracking-wide text-[11px]">
              Version
            </dt>
            <dd className="font-orbitron font-bold text-[var(--text-primary)] mt-0.5">
              {buildInfo.versionLabel}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--text-muted)] uppercase tracking-wide text-[11px]">
              Date de build
            </dt>
            <dd className="font-semibold text-[var(--text-primary)] mt-0.5">
              {buildInfo.buildDateLabel}
            </dd>
          </div>
          <div className="sm:col-span-2 pt-1.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[var(--text-muted)] uppercase tracking-wide text-[11px]">
              Service worker
            </dt>
            <dd>
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${swBadgeClass(swStatus)}`}
              >
                {getServiceWorkerStatusLabel(swStatus)}
              </span>
            </dd>
          </div>
          {swError && swStatus === 'error' && (
            <div className="sm:col-span-2 text-red-300 text-[11px]">{swError}</div>
          )}
          <div className="sm:col-span-2 pt-1.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <dt className="text-[var(--text-muted)] uppercase tracking-wide text-[11px]">
              Réseau &amp; installation
            </dt>
            <dd className="text-[var(--text-primary)] font-semibold">
              {isOnline ? 'En ligne' : 'Hors ligne'} ·{' '}
              {isStandalone ? 'Application installée' : 'Navigateur'}
            </dd>
          </div>
        </dl>

        {needRefresh && (
          <div className="p-3 rounded-lg border border-amber-400/75 bg-amber-950/40 space-y-2.5">
            <p className="text-xs text-amber-100">
              <strong className="text-amber-200">Nouvelle version disponible.</strong> Activez la
              mise à jour pour recharger l&apos;application avec les derniers fichiers.
            </p>
            <ActionButton
              variant="defense"
              size="md"
              fullWidth
              onClick={() => void applyUpdate()}
              disabled={isUpdating || isReloadingFromServer}
              aria-busy={isUpdating}
              className="font-orbitron tracking-wide"
            >
              {isUpdating ? 'Mise à jour en cours…' : 'Mettre à jour'}
            </ActionButton>
          </div>
        )}

        {installAvailability === 'prompt-ready' && (
          <div className="p-3 rounded-lg border border-[var(--border-default)] bg-slate-900/60 space-y-2">
            <p className="text-xs text-[var(--text-secondary)]">
              Installez Terra Nullius sur votre appareil pour le lancer en plein écran et y jouer
              hors ligne.
            </p>
            <ActionButton
              variant="valider"
              size="md"
              fullWidth
              onClick={() => void handleInstall()}
              disabled={isReloadingFromServer}
            >
              Installer l&apos;application
            </ActionButton>
          </div>
        )}

        {installAvailability === 'ios-manual' && (
          <div className="p-3 rounded-lg border border-[var(--border-default)] bg-slate-900/60 text-xs text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Installation sur iOS :</strong> ouvrez le
            menu <strong>Partager</strong> de Safari, puis sélectionnez{' '}
            <strong>« Sur l&apos;écran d&apos;accueil »</strong>.
          </div>
        )}

        <div className="p-3 rounded-lg border border-orange-900/80 bg-orange-950/25 space-y-2.5">
          <div>
            <h4 className="text-xs font-bold text-orange-200 uppercase tracking-wide">
              Cache &amp; rechargement forcé
            </h4>
            <p className="text-xs text-[var(--text-secondary)] mt-1">
              Désinscrit tous les service workers, vide le cache local de Terra Nullius puis
              recharge l&apos;application depuis le serveur. Votre sauvegarde de partie est conservée.
            </p>
          </div>

          {!confirmForceReload ? (
            <ActionButton
              variant="combat"
              size="md"
              fullWidth
              onClick={() => {
                clearServerReloadError();
                setConfirmForceReload(true);
              }}
              disabled={isReloadingFromServer}
            >
              Forcer le rechargement depuis le serveur
            </ActionButton>
          ) : (
            <div
              role="region"
              aria-label="Confirmation du rechargement forcé"
              className="p-2.5 rounded-lg border border-orange-500/70 bg-slate-950/80 space-y-2.5"
            >
              <p className="text-xs text-orange-100">
                Confirmer la suppression du cache local et la désinscription du service worker ?
              </p>
              {!isOnline && (
                <p className="text-xs text-amber-200">
                  Attention : vous êtes hors ligne. Un accès réseau sera nécessaire pour recharger
                  l&apos;application depuis le serveur.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <ActionButton
                  variant="combat"
                  size="md"
                  onClick={() => void triggerForceServerReload()}
                  disabled={isReloadingFromServer}
                  aria-busy={isReloadingFromServer}
                  className="flex-1"
                >
                  {isReloadingFromServer ? 'Rechargement en cours…' : 'Confirmer le rechargement'}
                </ActionButton>
                <ActionButton
                  variant="neutre"
                  size="md"
                  onClick={() => setConfirmForceReload(false)}
                  disabled={isReloadingFromServer}
                >
                  Annuler
                </ActionButton>
              </div>
            </div>
          )}

          {serverReloadError && (
            <div
              role="alert"
              className="p-2.5 rounded-lg border border-orange-400/80 bg-orange-950/90 text-xs text-orange-100"
            >
              {serverReloadError}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
