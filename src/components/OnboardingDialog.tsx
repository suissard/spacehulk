import { RULES } from '../game/rules';
import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { ModalDialog } from './ModalDialog';

export function OnboardingDialog() {
  const { state, paintConfig, showOnboarding, completeOnboarding, openPaint, startSelectedMission } =
    useGame();
  const flamerName = getTerminatorConfig(paintConfig, 'Z').name;

  const handleClose = () => {
    completeOnboarding(!state.started);
  };

  return (
    <ModalDialog
      open={showOnboarding}
      onClose={handleClose}
      titleId="onboarding-dialog-title"
      descriptionId="onboarding-dialog-desc"
      borderClass="border-[var(--amber-500)]"
    >
      <div className="p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2">
        <div>
          <p className="font-orbitron text-[11px] font-bold text-[var(--amber-300)] tracking-wider uppercase">
            Briefing Express
          </p>
          <h1
            id="onboarding-dialog-title"
            className="font-orbitron text-base sm:text-lg font-black text-[var(--text-primary)]"
          >
            BIENVENUE SUR LE SPACE HULK
          </h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => openPaint('onboarding')}
            aria-label="Ouvrir l'Éditeur d'escouade"
            data-tooltip="Configurer les armes, rôles (ou aléatoire), noms et couleurs d'armure des Terminators"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-amber-950/75 hover:bg-amber-900/80 border border-amber-500/70 text-xs font-orbitron font-bold text-amber-200 flex items-center justify-center gap-1 cursor-pointer transition"
          >
            <span aria-hidden="true" className="text-base leading-none">
              ⚔️
            </span>
            <span className="hidden sm:inline">Escouade</span>
          </button>
          {state.started && (
            <button
              type="button"
              onClick={handleClose}
              aria-label="Fermer le guide rapide"
              data-tooltip="Fermer ce guide et reprendre la mission"
              className="hud-icon-btn text-sm font-bold"
            >
              ✕
            </button>
          )}
        </div>
      </div>

      <div className="p-4 overflow-y-auto space-y-3.5">
        <p id="onboarding-dialog-desc" className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Vous commandez <strong>5 Terminators Blood Angels</strong> au tour par tour face aux{' '}
          <strong className="text-[var(--xenos-300)]">Genestealers</strong>. Remplissez l&apos;objectif
          de mission (ex. amener <strong>{flamerName}</strong> embraser la Salle de Contrôle) avant
          que votre escouade ne soit submergée.
        </p>

        <ol className="space-y-2.5 text-sm">
          <li className="p-2.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-emerald-900/90 border border-emerald-500/70 font-orbitron text-xs font-bold text-emerald-200 flex items-center justify-center shrink-0 mt-0.5">
              1
            </span>
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                Sélectionner &amp; Avancer ({RULES.marineAp} PA / Marine)
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                Touchez un Terminator puis une <strong>case verte</strong> ({RULES.marineCosts.forward} PA) ou
                une <strong>porte devant lui</strong> ({RULES.marineCosts.door} PA). Pivotez ou reculez via le pavé tactique.
              </p>
            </div>
          </li>

          <li className="p-2.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-red-900/90 border border-red-500/70 font-orbitron text-xs font-bold text-red-100 flex items-center justify-center shrink-0 mt-0.5">
              2
            </span>
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                Tirer dans l&apos;arc frontal ou verrouiller en Alerte
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                Touchez un Genestealer devant vous pour tirer ({RULES.marineCosts.shoot} PA), ou passez
                en <strong>Alerte</strong> ({RULES.marineCosts.overwatch} PA) pour tirer automatiquement pendant le tour ennemi.
              </p>
            </div>
          </li>

          <li className="p-2.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] flex items-start gap-2.5">
            <span className="w-6 h-6 rounded-full bg-amber-900/90 border border-amber-500/70 font-orbitron text-xs font-bold text-amber-200 flex items-center justify-center shrink-0 mt-0.5">
              3
            </span>
            <div>
              <div className="font-bold text-[var(--text-primary)]">
                Utiliser les PC puis Finir le tour
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-snug">
                Vos <strong>Points de Commandement (PC)</strong> ajoutent{' '}
                <strong>+{RULES.apPerCommandPoint} PA</strong> au
                Marine actif. Quand l&apos;escouade est prête, lancez <strong>Fin du tour</strong>.
              </p>
            </div>
          </li>
        </ol>

        {state.started ? (
          <button
            type="button"
            onClick={handleClose}
            className="w-full min-h-[48px] py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-900 hover:from-red-600 hover:to-red-800 border border-red-400/80 font-orbitron text-sm font-bold text-white tracking-wider shadow-lg cursor-pointer"
          >
            REPRENDRE LA MISSION
          </button>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              data-tooltip="Démarrer immédiatement la première mission Blood Angels"
              onClick={() => startSelectedMission(0)}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-gradient-to-r from-red-700 to-red-900 hover:from-red-600 hover:to-red-800 border border-red-400/80 font-orbitron text-xs font-bold text-white tracking-wider shadow-lg cursor-pointer"
            >
              ⚔️ LANCER MISSION I
            </button>
            <button
              type="button"
              data-tooltip="Parcourir les missions classiques et les secteurs procéduraux"
              onClick={() => completeOnboarding(true)}
              className="min-h-[48px] px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] font-orbitron text-xs font-bold text-[var(--text-primary)] tracking-wider cursor-pointer"
            >
              🗺️ CHOISIR UNE MISSION
            </button>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
