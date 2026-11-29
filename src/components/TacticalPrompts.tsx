import { useState } from 'react';
import { useGame } from '../hooks/useGame';
import { RULES } from '../game/rules';
import { getTutorialCoachTip } from '../game/tutorial';

const PANEL =
  'absolute top-2 left-1/2 -translate-x-1/2 w-[min(95%,34rem)] flex flex-col gap-2 px-3 py-2 rounded-xl border shadow-2xl z-20';
const BUTTON =
  'min-h-[44px] px-3 py-1 rounded-lg border text-xs font-orbitron font-bold text-white shrink-0 cursor-pointer';

/**
 * Bandeaux d'interaction du cahier des charges, par ordre de priorité :
 * placement des Genestealers révélés, fenêtre de réaction (PC puis Alertes croisées),
 * Phase de Commandement, ciblage psychique.
 */
export function TacticalPrompts() {
  const {
    state,
    turnBanner,
    dispatch,
    doorPickerChoices,
    selectDoorFromPicker,
    closeDoorPicker,
  } = useGame();
  const [coachCollapsed, setCoachCollapsed] = useState(false);
  if (state.phase === 'GAMEOVER' || !state.started) return null;

  if (doorPickerChoices && doorPickerChoices.length > 0) {
    const costUnit = state.reaction?.stage === 'CP' ? 'PC' : 'PA';
    return (
      <div
        role="region"
        aria-label="Sélection de porte blindée"
        className={`${PANEL} bg-cyan-950/95 border-cyan-400 text-cyan-50`}
      >
        <span className="text-xs sm:text-sm font-bold leading-tight">
          🚪 Plusieurs portes sont à portée ({RULES.marineCosts.door} {costUnit}) : choisissez
          laquelle actionner ou touchez-la sur le plateau.
        </span>
        <div className="flex flex-wrap gap-1.5 justify-end">
          {doorPickerChoices.map((opt, idx) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => selectDoorFromPicker(opt.key)}
              data-tooltip={`${opt.actionLabel} — ${opt.label} [${idx + 1}]`}
              className={`${BUTTON} bg-cyan-800 hover:bg-cyan-700 border-cyan-200`}
            >
              [{idx + 1}] {opt.actionLabel} · {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={closeDoorPicker}
            data-tooltip="Fermer la sélection de porte [Échap]"
            className={`${BUTTON} bg-slate-900 hover:bg-slate-800 border-cyan-300/60`}
          >
            Annuler
          </button>
        </div>
      </div>
    );
  }

  const placement = state.placement;
  if (placement) {
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-fuchsia-950/95 border-fuchsia-400 text-fuchsia-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">
          📡 Écho révélé : placez {placement.remaining} Genestealer
          {placement.remaining > 1 ? 's' : ''} sur les cases violettes adjacentes (vous choisissez,
          le Xenos choisit son orientation).
        </span>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            onClick={() => dispatch({ type: 'AUTO_PLACE_STEALERS' })}
            data-tooltip="Placer automatiquement les Genestealers révélés hors de vue des Terminators"
            className={`${BUTTON} bg-slate-900 hover:bg-slate-800 border-fuchsia-300/60`}
          >
            Placement auto
          </button>
        </div>
      </div>
    );
  }

  const reaction = state.reaction;
  if (reaction?.stage === 'CP') {
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-amber-950/95 border-amber-400 text-amber-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">
          ⚡ Réaction : un Genestealer agit en vue. Dépensez des PC ({state.cp} dispo) pour UNE
          action de n'importe quel Terminator : sélectionnez-le puis agissez (1 PC = 1 PA).
        </span>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            onClick={() => dispatch({ type: 'REACTION_PASS' })}
            data-tooltip="Ne pas dépenser de PC en réaction et poursuivre le tour Genestealer [Espace]"
            className={`${BUTTON} bg-slate-900 hover:bg-slate-800 border-amber-300/60`}
          >
            Passer [Espace]
          </button>
        </div>
      </div>
    );
  }
  if (reaction?.stage === 'OVERWATCH') {
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-sky-950/95 border-sky-400 text-sky-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">
          👁 Alertes croisées : déclarez les Terminators qui tirent avant les dés (un double enraye le
          Fulgurant).
        </span>
        <div className="flex flex-wrap gap-1.5 justify-end">
          {reaction.overwatchIds.map((id) => {
            const m = state.marines.find((u) => u.id === id);
            if (!m) return null;
            const on = reaction.selectedIds.includes(id);
            return (
              <button
                key={id}
                type="button"
                aria-pressed={on}
                data-tooltip={`Activer ou désactiver le tir d'Alerte de ${m.name} sur cette cible`}
                onClick={() => dispatch({ type: 'REACTION_TOGGLE_SHOOTER', marineId: id })}
                className={`${BUTTON} ${on ? 'bg-sky-700 border-sky-200' : 'bg-slate-900 border-slate-600 opacity-70'}`}
              >
                {on ? '✓' : '○'} {m.name}
              </button>
            );
          })}
          <button
            type="button"
            data-tooltip="Résoudre les tirs d'Alerte sélectionnés [Espace]"
            onClick={() => dispatch({ type: 'REACTION_CONFIRM_SHOOTERS' })}
            className={`${BUTTON} bg-red-800 hover:bg-red-700 border-red-300`}
          >
            Feu ! [Espace]
          </button>
        </div>
      </div>
    );
  }

  const mode = state.targetMode;
  if (state.phase === 'MARINES' && (mode === 'PSI_BARRIER' || mode === 'PSI_STORM' || mode === 'PSI_STORM_SECTION')) {
    const label =
      mode === 'PSI_BARRIER'
        ? `🛡 Barrière de Force : touchez une case vide à ${RULES.psi.barrierRange} cases au plus (sans ligne de vue).`
        : mode === 'PSI_STORM'
          ? `🌀 Tempête Psychique : touchez un Genestealer ou un Blip à ${RULES.psi.stormRange} cases au plus (détruit sur 2+).`
          : `🌀 Tempête sur une section : touchez une case à ${RULES.psi.stormRange} cases au plus (chaque Xenos détruit sur 4+).`;
    return (
      <div role="status" aria-live="polite" className={`${PANEL} bg-violet-950/95 border-violet-400 text-violet-50`}>
        <span className="text-xs sm:text-sm font-bold leading-tight">{label}</span>
        <div className="flex gap-2 justify-end">
          <button
            type="button"
            data-tooltip="Annuler le ciblage du pouvoir psychique [Échap]"
            onClick={() => dispatch({ type: 'PSI_TARGET', mode })}
            className={`${BUTTON} bg-slate-900 hover:bg-slate-800 border-violet-300/60`}
          >
            Annuler
          </button>
        </div>
      </div>
    );
  }

  const coachTip = getTutorialCoachTip(state);
  if (coachTip) {
    const topCenterBusy = Boolean(turnBanner) || state.phase === 'STEALERS';
    if (coachCollapsed || topCenterBusy) {
      return (
        <button
          type="button"
          onClick={() => setCoachCollapsed(false)}
          data-tooltip="Réafficher la consigne de l'instructeur pour ce chapitre du tutoriel"
          className="absolute top-2 left-2 px-3 py-1.5 min-h-[38px] rounded-xl bg-emerald-950/95 hover:bg-emerald-900/95 border border-emerald-400/80 font-orbitron text-xs font-bold text-emerald-100 shadow-lg z-20 cursor-pointer flex items-center gap-1.5"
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
        className={`${PANEL} bg-slate-950/95 border-emerald-400/85 text-slate-100`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-2 py-0.5 rounded-md bg-emerald-900/90 border border-emerald-400/70 font-orbitron text-[11px] font-bold text-emerald-200 shrink-0">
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
            className="min-h-[32px] px-2 rounded-md bg-slate-900 hover:bg-slate-800 border border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-secondary)] shrink-0 cursor-pointer"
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
                    ? 'bg-emerald-400'
                    : idx + 1 === coachTip.stepNumber
                      ? 'bg-amber-400'
                      : 'bg-slate-700'
                }`}
              />
            ))}
          </div>
          <span className="px-2.5 py-1 rounded-lg bg-emerald-950/90 border border-emerald-500/70 font-orbitron text-[11px] font-bold text-emerald-200">
            👉 {coachTip.actionHint}
          </span>
        </div>
      </div>
    );
  }

  return null;
}
