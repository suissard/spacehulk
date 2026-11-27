import { getFrontDoorForMarine, getSelectedMarine } from '../game/board';
import { getMeleeWinChance } from '../game/combat';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
} from '../game/pathfinding';
import type { MoveType } from '../game/types';
import { useGame } from '../hooks/useGame';

export function MobileControls() {
  const { state, dispatch } = useGame();
  const m = getSelectedMarine(state);

  const canAct = state.phase === 'MARINES' && !state.isAnimating && m !== null;
  const moveOpts = canAct ? getMarineMoveOptions(state, m) : [];
  const hasMove = (type: MoveType) => moveOpts.some((o) => o.type === type);

  const frontDoor = canAct ? getFrontDoorForMarine(state, m) : null;
  const meleeTarget = canAct ? getMeleeTargetForMarine(state, m) : null;
  const visibleStealers = canAct ? getVisibleStealersForMarine(state, m) : [];

  let fireDisabled = true;
  let fireWarn = false;
  let fireTitle = '🔥 Tir';
  let fireCost = '1 PA';

  if (m && m.jammed) {
    fireDisabled = !(canAct && m.ap >= 1);
    fireWarn = !fireDisabled;
    fireTitle = '🔧 Désenr.';
    fireCost = '1 PA';
  } else if (meleeTarget && m) {
    const meleePct = getMeleeWinChance(m);
    fireDisabled = !(m.ap >= 1);
    fireTitle = '⚔ CàC';
    fireCost = `1 PA · ${meleePct}%`;
  } else if (m && m.isFlamer) {
    fireDisabled = !(canAct && m.ammo > 0 && m.ap >= 2);
    fireTitle = '🔥 Flam';
    fireCost = m.ammo > 0 ? '2 PA · 83%' : 'Vide';
  } else {
    const closest = visibleStealers[0] ?? null;
    const isSustained = Boolean(closest && m && m.sustainedTarget === closest.id);
    const hitPct = isSustained ? 56 : 31;
    fireDisabled = !(canAct && m !== null && m.ap >= 1 && closest !== null);
    fireTitle = isSustained ? '🔥 Sout.' : '🔥 Tir';
    fireCost = closest ? `1 PA · ${hitPct}%` : '1 PA · —';
  }

  const overwatchDisabled = !(
    canAct &&
    m !== null &&
    !m.isFlamer &&
    !m.jammed &&
    !m.overwatch &&
    m.ap >= 2
  );
  const doorDisabled = !(canAct && m !== null && m.ap >= 1 && frontDoor !== null);
  const guardDisabled = !(canAct && m !== null && !m.guard && m.ap >= 2);

  return (
    <>
      {/* Pavé de commandes tactiques : 2 blocs côte à côte sur mobile */}
      <div className="p-2 flex flex-col gap-1.5">
        <div className="grid grid-cols-2 lg:grid-cols-1 gap-1.5">
          {/* BLOC GAUCHE : DÉPLACEMENTS & PIVOTS (3x2) */}
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              disabled={!hasMove('DIAG_L')}
              onClick={() => dispatch({ type: 'MOVE_MARINE', moveType: 'DIAG_L' })}
              className="tac-btn h-10 sm:h-11"
              title="Avancer diag. gauche (1 PA)"
            >
              <span className="text-sm leading-none">↖</span>
              <span className="text-[9px] text-slate-400">1 PA</span>
            </button>
            <button
              type="button"
              disabled={!hasMove('FWD')}
              onClick={() => dispatch({ type: 'MOVE_MARINE', moveType: 'FWD' })}
              className="tac-btn tac-btn-green h-10 sm:h-11"
              title="Avancer (1 PA) [Z]"
            >
              <span className="text-sm leading-none">⬆</span>
              <span className="text-[9px] text-emerald-200">1 PA</span>
            </button>
            <button
              type="button"
              disabled={!hasMove('DIAG_R')}
              onClick={() => dispatch({ type: 'MOVE_MARINE', moveType: 'DIAG_R' })}
              className="tac-btn h-10 sm:h-11"
              title="Avancer diag. droite (1 PA)"
            >
              <span className="text-sm leading-none">↗</span>
              <span className="text-[9px] text-slate-400">1 PA</span>
            </button>

            <button
              type="button"
              disabled={!(canAct && m !== null && m.ap >= 1)}
              onClick={() => dispatch({ type: 'TURN_MARINE', deltaDir: -1, cost: 1 })}
              className="tac-btn h-10 sm:h-11"
              title="Pivot 90° gauche (1 PA) [Q]"
            >
              <span className="text-sm leading-none">↺</span>
              <span className="text-[9px] text-slate-400">90° G</span>
            </button>
            <button
              type="button"
              disabled={!hasMove('BACK')}
              onClick={() => dispatch({ type: 'MOVE_MARINE', moveType: 'BACK' })}
              className="tac-btn h-10 sm:h-11"
              title="Reculer (2 PA) [S]"
            >
              <span className="text-sm leading-none">⬇</span>
              <span className="text-[9px] text-amber-300">2 PA</span>
            </button>
            <button
              type="button"
              disabled={!(canAct && m !== null && m.ap >= 1)}
              onClick={() => dispatch({ type: 'TURN_MARINE', deltaDir: 1, cost: 1 })}
              className="tac-btn h-10 sm:h-11"
              title="Pivot 90° droite (1 PA) [D]"
            >
              <span className="text-sm leading-none">↻</span>
              <span className="text-[9px] text-slate-400">90° D</span>
            </button>
          </div>

          {/* BLOC DROIT : COMBAT & ACTIONS TACTIQUES (2x2 compact) */}
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              disabled={fireDisabled}
              onClick={() => dispatch({ type: 'FIRE_BUTTON' })}
              className={`tac-btn tac-btn-red h-10 sm:h-11 ${fireWarn ? 'tac-btn-warn' : ''} ${
                state.targetMode === 'FLAMER' ? 'tac-btn-active' : ''
              }`}
              title="Tirer / Corps-à-corps / Désenrayer [F]"
            >
              <span className="text-xs leading-none">{fireTitle}</span>
              <span className="text-[9px] text-red-200">{fireCost}</span>
            </button>
            <button
              type="button"
              disabled={overwatchDisabled}
              onClick={() => dispatch({ type: 'OVERWATCH' })}
              className="tac-btn tac-btn-amber h-10 sm:h-11"
              title="État d'Alerte (2 PA) [O]"
            >
              <span className="text-xs leading-none">👁 Alerte</span>
              <span className="text-[9px] text-amber-200">
                {m && m.isFlamer ? 'Interdit' : '2 PA · 28%'}
              </span>
            </button>
            <button
              type="button"
              disabled={doorDisabled}
              onClick={() => dispatch({ type: 'TOGGLE_DOOR', doorKey: null })}
              className="tac-btn tac-btn-cyan h-10 sm:h-11"
              title="Ouvrir/Fermer Porte (1 PA) [E]"
            >
              <span className="text-xs leading-none">
                {frontDoor ? (frontDoor.door.open ? '🚪 Ferm.' : '🚪 Ouvr.') : '🚪 Prt'}
              </span>
              <span className="text-[9px] text-cyan-200">1 PA</span>
            </button>
            <button
              type="button"
              disabled={guardDisabled}
              onClick={() => dispatch({ type: 'GUARD' })}
              className="tac-btn h-10 sm:h-11"
              title="Position de Garde (2 PA) [G]"
            >
              <span className="text-xs leading-none">🛡 Grd</span>
              <span className="text-[9px] text-slate-300">
                {m ? `2 PA · ${getMeleeWinChance(m, true)}%` : '2 PA'}
              </span>
            </button>
          </div>
        </div>

        {/* Barre de Commandement & Fin de Tour */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={!(canAct && state.cp > 0)}
            onClick={() => dispatch({ type: 'SPEND_CP' })}
            className="tac-btn tac-btn-amber py-2 text-xs font-orbitron"
          >
            ⚡ +1 PA (1 PC)
          </button>
          <button
            type="button"
            disabled={!(state.phase === 'MARINES' && !state.isAnimating)}
            onClick={() => dispatch({ type: 'END_MARINE_TURN' })}
            className="tac-btn tac-btn-red py-2 text-xs font-orbitron"
          >
            FIN DU TOUR ⏭
          </button>
        </div>
      </div>

      {/* Journal Auspex complet visible sur grand écran */}
      <div className="hidden lg:flex flex-col flex-1 min-h-0 border-t border-slate-800 bg-black/50 p-2">
        <div className="flex items-center justify-between mb-1">
          <span className="font-orbitron text-[11px] text-emerald-400 tracking-wider">
            JOURNAL AUSPEX
          </span>
          <span className="text-[11px] text-purple-300 font-semibold">
            Xenos : {state.kills}
          </span>
        </div>
        <div className="flex-1 overflow-y-auto space-y-1 text-xs pr-1">
          {state.logs.map((l) => (
            <div key={l.id} className={l.colorClass}>
              {l.msg}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
