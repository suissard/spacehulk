import type { GameState, Point } from '../types';

/** Cases composant la zone à défendre (`HOLD_ZONE`) d'un contrat `DEFEND`. */
export function getEffectiveHoldZone(state: Pick<GameState, 'mission'>): Point[] {
  return state.mission.holdZoneTiles ? [...state.mission.holdZoneTiles] : [];
}

/** Vrai si `(x, y)` appartient à la `HOLD_ZONE` du contrat. */
export function isInHoldZone(state: Pick<GameState, 'mission'>, x: number, y: number): boolean {
  return Boolean(state.mission.holdZoneTiles?.some((p) => p.x === x && p.y === y));
}

/** Vrai si au moins un Ferrailleur vivant se tient dans `HOLD_ZONE`. */
export function isHoldZoneOccupied(
  state: Pick<GameState, 'mission' | 'salvagers'>,
): boolean {
  const zone = state.mission.holdZoneTiles;
  if (!zone || zone.length === 0) return false;
  return state.salvagers.some(
    (u) => u.alive && zone.some((p) => p.x === u.x && p.y === u.y),
  );
}

/**
 * Met à jour le compteur `T_hold` (`holdTurns`) en fin de tour pour les contrats `DEFEND` :
 * - si au moins un Ferrailleur vivant tient `HOLD_ZONE`, incrémente `holdTurns` ;
 * - si `HOLD_ZONE` est vide, remet strictement `holdTurns` à 0.
 * Une fois `objectiveComplete` atteint, le compteur reste figé.
 */
export function updateDefendHoldState(state: GameState): GameState {
  if (state.mission.winType !== 'DEFEND' || state.objectiveComplete) {
    return state;
  }
  const target = Math.max(1, state.mission.winTarget);
  const currentHeld = state.holdTurns ?? 0;

  if (isHoldZoneOccupied(state)) {
    const nextHeld = Math.min(target, currentHeld + 1);
    if (nextHeld < target) {
      const entry = {
        id: state.nextLogId,
        msg: `🏰 Zone défendue : ${nextHeld}/${target} tour(s) consécutif(s).`,
        tone: 'objective' as const,
      };
      return {
        ...state,
        holdTurns: nextHeld,
        logs: [entry, ...state.logs].slice(0, 50),
        nextLogId: state.nextLogId + 1,
      };
    }
    return {
      ...state,
      holdTurns: nextHeld,
    };
  }

  if (currentHeld > 0) {
    const entry = {
      id: state.nextLogId,
      msg: `⚠️ Zone de défense vidée ! Le compteur (${currentHeld}/${target}) repart à zéro.`,
      tone: 'warning' as const,
    };
    return {
      ...state,
      holdTurns: 0,
      logs: [entry, ...state.logs].slice(0, 50),
      nextLogId: state.nextLogId + 1,
    };
  }

  return state.holdTurns === 0 ? state : { ...state, holdTurns: 0 };
}
