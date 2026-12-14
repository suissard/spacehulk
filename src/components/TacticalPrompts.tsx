import { useState } from 'react';
import { RULES } from '../game/rules';
import { getTutorialCoachTip } from '../game/tutorial';
import { useGameDispatch, useGameState, useUiOverlay } from '../hooks/useGame';
import { ActionButton } from './ActionButton';

/**
 * Cartes d'aide ancrées en bas du plateau (au-dessus des contrôles de zoom), semi-transparentes
 * et floutées pour laisser deviner les cases situées dessous.
 */
const PANEL =
  'absolute bottom-[4.25rem] left-1/2 -translate-x-1/2 w-[min(95%,34rem)] flex flex-col gap-2 px-3 py-2 rounded-xl border shadow-2xl z-20 backdrop-blur-md backdrop-saturate-150';

/**
 * Bandeaux d'interaction, par ordre de priorité :
 * placement des Sporulés révélés, fenêtre de réaction (PC puis Alertes croisées),
 * Phase de Coordination, ciblage CEM.
 */
export function TacticalPrompts() {
  const { state, doorPickerChoices } = useGameState();
  const { turnBanner } = useUiOverlay();
  const { dispatch, selectDoorFromPicker, closeDoorPicker } = useGameDispatch();
  const [coachCollapsed, setCoachCollapsed] = useState(false);
  if (state.phase === 'GAMEOVER' || !state.started) return null;

  if (doorPickerChoices && doorPickerChoices.length > 0) {
    const costUnit = state.reaction?.stage === 'CP' ? 'PC' : 'PA';
    return (
      <div
        role="region"
        aria-label="Sélection de sas pressurisé"
        className={`${PANEL} bg-cyan-950/55 border-cyan-400 text-cyan-50`}
      >
        <span className="text-xs sm:text-sm font-bold leading-tight">
          🚪 Plusieurs sas sont à portée ({RULES.salvagerCosts.door} {costUnit}) : choisissez
          lequel actionner ou touchez-le sur le plateau.
        </span>
        <div className="flex flex-wrap gap-1.5 justify-end">
          {doorPickerChoices.map((opt, idx) => (
            <ActionButton
              key={opt.key}
              variant="deplacement"
              size="md"
              onClick={() => selectDoorFromPicker(opt.key)}
              data-tooltip={`${opt.actionLabel} — ${opt.label} [${idx + 1}]`}
              className="font-orbitron shrink-0"
            >
              [{idx + 1}] {opt.actionLabel} · {opt.label}
            </ActionButton>
          ))}
          <ActionButton
            variant="neutre"
            size="md"
            onClick={closeDoorPicker}
            data-tooltip="Fermer la sélection de sas [Échap]"
            className="font-orbitron shrink-0"
          >
            Annuler
          </ActionButton>
        </div>
      </div>
    );
  }

  const reaction = state.reaction;
  if (reaction?.stage === 'UNJAM') {
    const jammedUnit = state.salvagers.find((u) => u.id === reaction.unjamSalvagerId);
    const cost = RULES.salvagerCosts.unjam;
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-amber-950/55 border-amber-400 text-amber-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">
          🔧 Outil enrayé ({jammedUnit?.name ?? 'Ferrailleur'}) : désenrayer immédiatement pour{' '}
          {cost} PC ({state.cp} dispo)
          {jammedUnit?.overwatch ? ' — conserve l’État d’Alerte' : ''} ?
        </span>
        <div className="flex flex-wrap gap-2 justify-end">
          <ActionButton
            variant="defense"
            size="md"
            onClick={() => dispatch({ type: 'REACTION_UNJAM' })}
            data-tooltip={`Débloquer immédiatement l'outil pour ${cost} PC sans perdre l'Alerte`}
            className="font-orbitron shrink-0"
          >
            🔧 Désenrayer ({cost} PC)
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => dispatch({ type: 'REACTION_PASS' })}
            data-tooltip="Laisser l'outil enrayé et poursuivre sans dépenser de PC [Espace]"
            className="font-orbitron shrink-0"
          >
            Laisser enrayé [Espace]
          </ActionButton>
        </div>
      </div>
    );
  }
  if (reaction?.stage === 'CP') {
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-amber-950/55 border-amber-400 text-amber-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">
          ⚡ Moment critique : un Sporulé est à portée d&apos;attaque. Dépensez des PC ({state.cp}{' '}
          dispo) pour UNE action de n&apos;importe quel Ferrailleur, ou ignorez pour poursuivre (1
          PC = 1 PA).
        </span>
        <div className="flex gap-2 justify-end">
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => dispatch({ type: 'REACTION_PASS' })}
            data-tooltip="Ignorer l'invite de réaction et poursuivre la phase Sporulée [Espace]"
            className="font-orbitron shrink-0"
          >
            Ignorer [Espace]
          </ActionButton>
        </div>
      </div>
    );
  }
  const mode = state.targetMode;
  if (state.phase === 'SALVAGERS' && (mode === 'CEM_BARRIER' || mode === 'CEM_SURGE' || mode === 'CEM_SURGE_SECTION')) {
    const label =
      mode === 'CEM_BARRIER'
        ? `🛡 Barrière CEM : touchez une case vide à ${RULES.cem.barrierRange} cases au plus (sans ligne de vue).`
        : mode === 'CEM_SURGE'
          ? `⚡ Arc CEM : touchez un Sporulé ou un Écho à ${RULES.cem.surgeRange} cases au plus (neutralisé sur 2+).`
          : `⚡ Décharge de section : touchez une case à ${RULES.cem.surgeRange} cases au plus (chaque cible détruite sur 4+).`;
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-cyan-950/55 border-cyan-400 text-cyan-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">{label}</span>
        <div className="flex gap-2 justify-end">
          <ActionButton
            variant="neutre"
            size="md"
            data-tooltip="Annuler le ciblage du module CEM [Échap]"
            onClick={() => dispatch({ type: 'CEM_TARGET', mode })}
            className="font-orbitron shrink-0"
          >
            Annuler
          </ActionButton>
        </div>
      </div>
    );
  }

  const coachTip = getTutorialCoachTip(state);
  if (coachTip) {
    const topCenterBusy = Boolean(turnBanner) || state.phase === 'SPORED';
    if (coachCollapsed || topCenterBusy) {
      return (
        <button
          type="button"
          onClick={() => setCoachCollapsed(false)}
          data-tooltip="Réafficher la consigne de l'instructeur pour ce module de formation"
          className="absolute top-2 left-2 px-3 py-1.5 min-h-[44px] rounded-xl bg-cyan-950/95 hover:bg-cyan-900/95 border border-cyan-400/80 font-orbitron text-xs font-bold text-cyan-100 shadow-lg z-20 cursor-pointer flex items-center gap-1.5"
        >
          <span aria-hidden="true">🎓</span>
          <span>
            {state.mission.code} · Étape {coachTip.stepNumber}/{coachTip.totalSteps}
          </span>
        </button>
      );
    }

    return (
      <div
        role="status"
        aria-live="polite"
        className={`${PANEL} bg-slate-950/55 border-cyan-400/85 text-slate-100`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-cyan-900/90 border border-cyan-400/70 font-orbitron text-[11px] font-bold text-cyan-200 shrink-0">
              🎓 {state.mission.code} · ÉTAPE {coachTip.stepNumber}/{coachTip.totalSteps}
            </span>
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--amber-300)] truncate">
              {coachTip.title}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setCoachCollapsed(true)}
            aria-label="Réduire la consigne du tutoriel"
            data-tooltip="Masquer temporairement cette bulle pour voir les cases situées dessous"
            className="min-h-[44px] min-w-[44px] px-2.5 rounded-md bg-slate-900 hover:bg-slate-800 border border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-secondary)] shrink-0 cursor-pointer"
          >
            ▾ Réduire
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[var(--text-primary)] leading-snug">
          {coachTip.instruction}
        </p>

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <div className="flex items-center gap-1" aria-hidden="true">
            {Array.from({ length: coachTip.totalSteps }).map((_, idx) => (
              <span
                key={idx}
                className={`h-1.5 w-5 rounded-full ${
                  idx + 1 < coachTip.stepNumber
                    ? 'bg-cyan-400'
                    : idx + 1 === coachTip.stepNumber
                      ? 'bg-amber-400'
                      : 'bg-slate-700'
                }`}
              />
            ))}
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-cyan-950/90 border border-cyan-500/70 font-orbitron text-[11px] font-bold text-cyan-200">
            👉 {coachTip.actionHint}
          </span>
        </div>
      </div>
    );
  }

  return null;
}
