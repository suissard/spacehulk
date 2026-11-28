import {
  checkFireButton,
  checkMarineAction,
  getActionCost,
  getFireMode,
  type MarineActionKind,
} from '../game/actions';
import { getFrontDoorForMarine, getSelectedMarine } from '../game/board';
import { getBolterHitChance, getMeleeWinChance, getOverwatchHitChance } from '../game/combat';
import { getVisibleStealersForMarine } from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { MoveType } from '../game/types';
import { useGame } from '../hooks/useGame';
import { logToneClass } from '../utils/logTones';
import {
  explainActionUnavailable,
  getSquadRemainingAp,
  type TacticalActionKind,
} from '../utils/uxHelpers';

export function MobileControls() {
  const { state, dispatch, notify, canUndo, undo, requestEndTurn } = useGame();
  const m = getSelectedMarine(state);

  const canAct = state.phase === 'MARINES' && !state.isAnimating && m !== null;
  // Toutes les conditions viennent de game/actions : boutons et moteur ne peuvent pas diverger.
  const available = (kind: MarineActionKind): boolean =>
    canAct && m !== null && checkMarineAction(state, m, kind).ok;
  const hasMove = (type: MoveType) => available(type);
  const pa = (kind: MarineActionKind) => `${getActionCost(kind)} PA`;

  const frontDoor = canAct ? getFrontDoorForMarine(state, m) : null;
  const visibleStealers = canAct ? getVisibleStealersForMarine(state, m) : [];
  const squadApLeft = getSquadRemainingAp(state);
  const readyToEndTurn = canAct && squadApLeft === 0 && state.cp === 0;

  const fireMode = m ? getFireMode(state, m) : 'SHOOT';
  const cancelFlamer = fireMode === 'FLAMER' && state.targetMode === 'FLAMER';
  const fireUnavailable = !(canAct && m !== null && (cancelFlamer || checkFireButton(state, m).ok));
  let fireWarn = false;
  let fireTitle: string;
  let fireCost: string;

  if (fireMode === 'UNJAM') {
    fireWarn = !fireUnavailable;
    fireTitle = '🔧 Désenrayer';
    fireCost = pa('UNJAM');
  } else if (fireMode === 'MELEE' && m) {
    fireTitle = '⚔ Assaut';
    fireCost = `${pa('MELEE')} · ${getMeleeWinChance(m)}%`;
  } else if (fireMode === 'FLAMER' && m) {
    fireTitle = cancelFlamer ? '✕ Annuler' : '🔥 Flamme';
    fireCost =
      m.ammo > 0 ? `${pa('FLAMER')} · ${m.ammo}/${RULES.flamerAmmo}` : `Vide (0/${RULES.flamerAmmo})`;
  } else {
    const closest = visibleStealers[0] ?? null;
    const isSustained = Boolean(closest && m && m.sustainedTarget === closest.id);
    fireTitle = isSustained ? '🔥 Soutenu' : '🔥 Tirer';
    fireCost = closest ? `${pa('SHOOT')} · ${getBolterHitChance(isSustained)}%` : 'Aucune cible';
  }

  const turnUnavailable = !available('TURN');
  const overwatchUnavailable = !available('OVERWATCH');
  const doorUnavailable = !available('DOOR');
  const guardUnavailable = !available('GUARD');
  const cpUnavailable = !available('SPEND_CP');
  const endTurnUnavailable = !(state.phase === 'MARINES' && !state.isAnimating);

  const runOrExplain = (kind: TacticalActionKind, unavailable: boolean, run: () => void) => {
    if (unavailable) {
      notify(explainActionUnavailable(kind, state, m), 'warning');
      return;
    }
    run();
  };

  return (
    <>
      <div className="p-2 flex flex-col gap-2">
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-2">
          {/* BLOC GAUCHE : DÉPLACEMENTS & PIVOTS (3x2) */}
          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Déplacements et pivots">
            <button
              type="button"
              aria-disabled={!hasMove('DIAG_L')}
              aria-label={`Avancer en diagonale gauche, ${pa('DIAG_L')}`}
              onClick={() =>
                runOrExplain('DIAG_L', !hasMove('DIAG_L'), () =>
                  dispatch({ type: 'MOVE_MARINE', moveType: 'DIAG_L' }),
                )
              }
              className="tac-btn"
              title={`Avancer diag. gauche (${pa('DIAG_L')}) [A]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ↖
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">{pa('DIAG_L')}</span>
            </button>

            <button
              type="button"
              aria-disabled={!hasMove('FWD')}
              aria-label={`Avancer tout droit, ${pa('FWD')}, raccourci Z`}
              onClick={() =>
                runOrExplain('FWD', !hasMove('FWD'), () =>
                  dispatch({ type: 'MOVE_MARINE', moveType: 'FWD' }),
                )
              }
              className="tac-btn tac-btn-green"
              title={`Avancer (${pa('FWD')}) [Z]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ⬆
              </span>
              <span className="text-[11px] text-emerald-100">{pa('FWD')}</span>
            </button>

            <button
              type="button"
              aria-disabled={!hasMove('DIAG_R')}
              aria-label={`Avancer en diagonale droite, ${pa('DIAG_R')}`}
              onClick={() =>
                runOrExplain('DIAG_R', !hasMove('DIAG_R'), () =>
                  dispatch({ type: 'MOVE_MARINE', moveType: 'DIAG_R' }),
                )
              }
              className="tac-btn"
              title={`Avancer diag. droite (${pa('DIAG_R')}) [R]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ↗
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">{pa('DIAG_R')}</span>
            </button>

            <button
              type="button"
              aria-disabled={turnUnavailable}
              aria-label={`Pivoter à gauche de 90 degrés, ${pa('TURN')}, raccourci Q`}
              onClick={() =>
                runOrExplain('TURN_L', turnUnavailable, () =>
                  dispatch({ type: 'TURN_MARINE', deltaDir: -1 }),
                )
              }
              className="tac-btn"
              title={`Pivot 90° gauche (${pa('TURN')}) [Q]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ↺
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">90° G</span>
            </button>

            <button
              type="button"
              aria-disabled={!hasMove('BACK')}
              aria-label={`Reculer, ${pa('BACK')}, raccourci S`}
              onClick={() =>
                runOrExplain('BACK', !hasMove('BACK'), () =>
                  dispatch({ type: 'MOVE_MARINE', moveType: 'BACK' }),
                )
              }
              className="tac-btn"
              title={`Reculer (${pa('BACK')}) [S]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ⬇
              </span>
              <span className="text-[11px] text-[var(--amber-200)]">{pa('BACK')}</span>
            </button>

            <button
              type="button"
              aria-disabled={turnUnavailable}
              aria-label={`Pivoter à droite de 90 degrés, ${pa('TURN')}, raccourci D`}
              onClick={() =>
                runOrExplain('TURN_R', turnUnavailable, () =>
                  dispatch({ type: 'TURN_MARINE', deltaDir: 1 }),
                )
              }
              className="tac-btn"
              title={`Pivot 90° droite (${pa('TURN')}) [D]`}
            >
              <span className="text-base leading-none" aria-hidden="true">
                ↻
              </span>
              <span className="text-[11px] text-[var(--text-secondary)]">90° D</span>
            </button>
          </div>

          {/* BLOC DROIT : COMBAT & ACTIONS TACTIQUES (2x2) */}
          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Actions de combat">
            <button
              type="button"
              aria-disabled={fireUnavailable}
              aria-pressed={state.targetMode === 'FLAMER'}
              aria-label={`${fireTitle}, ${fireCost}, raccourci F`}
              onClick={() =>
                runOrExplain('FIRE', fireUnavailable, () => dispatch({ type: 'FIRE_BUTTON' }))
              }
              className={`tac-btn tac-btn-red ${fireWarn ? 'tac-btn-warn' : ''} ${
                state.targetMode === 'FLAMER' ? 'tac-btn-active' : ''
              }`}
              title="Tirer / Corps-à-corps / Désenrayer [F]"
            >
              <span className="text-xs font-bold leading-none">{fireTitle}</span>
              <span className="text-[11px] text-red-100">{fireCost}</span>
            </button>

            <button
              type="button"
              aria-disabled={overwatchUnavailable}
              aria-pressed={Boolean(m?.overwatch)}
              aria-label={`État d'Alerte, ${pa('OVERWATCH')}, raccourci O`}
              onClick={() =>
                runOrExplain('OVERWATCH', overwatchUnavailable, () =>
                  dispatch({ type: 'OVERWATCH' }),
                )
              }
              className={`tac-btn tac-btn-amber ${m?.overwatch ? 'tac-btn-active' : ''}`}
              title={`État d'Alerte (${pa('OVERWATCH')}) [O]`}
            >
              <span className="text-xs font-bold leading-none">👁 Alerte</span>
              <span className="text-[11px] text-amber-100">
                {m?.isFlamer ? 'Interdit' : m?.overwatch ? 'Actif' : `${pa('OVERWATCH')} · ${getOverwatchHitChance()}%`}
              </span>
            </button>

            <button
              type="button"
              aria-disabled={doorUnavailable}
              aria-label={`${
                frontDoor ? (frontDoor.door.open ? 'Fermer la porte' : 'Ouvrir la porte') : 'Porte'
              }, ${pa('DOOR')}, raccourci E`}
              onClick={() =>
                runOrExplain('DOOR', doorUnavailable, () =>
                  dispatch({ type: 'TOGGLE_DOOR', doorKey: null }),
                )
              }
              className="tac-btn tac-btn-cyan"
              title={`Ouvrir/Fermer Porte (${pa('DOOR')}) [E]`}
            >
              <span className="text-xs font-bold leading-none">
                {frontDoor ? (frontDoor.door.open ? '🚪 Fermer' : '🚪 Ouvrir') : '🚪 Porte'}
              </span>
              <span className="text-[11px] text-cyan-100">{pa('DOOR')}</span>
            </button>

            <button
              type="button"
              aria-disabled={guardUnavailable}
              aria-pressed={Boolean(m?.guard)}
              aria-label={`Position de Garde, ${pa('GUARD')}, raccourci G`}
              onClick={() =>
                runOrExplain('GUARD', guardUnavailable, () => dispatch({ type: 'GUARD' }))
              }
              className={`tac-btn ${m?.guard ? 'tac-btn-active' : ''}`}
              title={`Position de Garde (${pa('GUARD')}) [G]`}
            >
              <span className="text-xs font-bold leading-none">🛡 Garde</span>
              <span className="text-[11px] text-[var(--text-secondary)]">
                {m?.guard ? 'Actif' : m ? `${pa('GUARD')} · ${getMeleeWinChance(m, true)}%` : pa('GUARD')}
              </span>
            </button>
          </div>
        </div>

        {/* Barre de Commandement & Fin de Tour */}
        <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5">
          <button
            type="button"
            aria-disabled={cpUnavailable}
            aria-label={`Dépenser 1 point de commandement pour ajouter ${RULES.apPerCommandPoint} PA (${state.cp} PC restants)`}
            onClick={() =>
              runOrExplain('SPEND_CP', cpUnavailable, () => dispatch({ type: 'SPEND_CP' }))
            }
            className="tac-btn tac-btn-amber font-orbitron text-xs"
          >
            <span>⚡ +{RULES.apPerCommandPoint} PA</span>
            <span className="text-[11px] font-sans font-semibold text-amber-100">
              {state.cp} PC dispo
            </span>
          </button>

          <button
            type="button"
            aria-disabled={!canUndo}
            aria-label="Annuler la dernière action (U ou Ctrl+Z)"
            title="Annuler (U / Ctrl+Z)"
            onClick={undo}
            className={`tac-btn font-orbitron text-xs px-3 ${canUndo ? '' : 'opacity-50'}`}
          >
            <span aria-hidden="true">↶</span>
            <span className="text-[11px] font-sans font-semibold text-slate-100">Annuler</span>
          </button>

          <button
            type="button"
            aria-disabled={endTurnUnavailable}
            aria-label={`Terminer le tour des Marines (${squadApLeft} PA restants dans l'escouade)`}
            onClick={() =>
              runOrExplain('END_TURN', endTurnUnavailable, requestEndTurn)
            }
            className={`tac-btn font-orbitron text-xs ${
              readyToEndTurn ? 'tac-btn-green tac-btn-active' : 'tac-btn-red'
            }`}
          >
            <span>FIN DU TOUR ⏭</span>
            <span className="text-[11px] font-sans font-semibold text-slate-100">
              {readyToEndTurn
                ? 'Escouade prête'
                : `${squadApLeft} PA restant${squadApLeft > 1 ? 's' : ''}`}
            </span>
          </button>
        </div>
      </div>

      {/* Journal Auspex complet visible sur grand écran */}
      <section
        aria-label="Journal Auspex"
        className="hidden lg:flex flex-col flex-1 min-h-0 border-t border-[var(--border-subtle)] bg-slate-950/80 p-2.5"
      >
        <div className="flex items-center justify-between mb-1.5">
          <span className="font-orbitron text-xs font-bold text-[var(--auspex-400)] tracking-wider">
            JOURNAL AUSPEX
          </span>
          <span className="text-xs text-[var(--xenos-300)] font-semibold">
            Xenos : {state.kills}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto space-y-1.5 text-xs pr-1">
          {state.logs.map((l) => (
            <div key={l.id} className={`${logToneClass(l.tone)} leading-snug`}>
              {l.msg}
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
