import type { GameState, InfestedSectorSpec, Point } from '../types';
import { requiresPostObjectiveExtraction } from './extractAfterObjective';
import type { EndEvent, EndRule } from './types';

/** Case de la Baie des Réacteurs à purger. */
const REACTOR_BAY_TILE = 3;

/**
 * Retourne la liste effective des secteurs infestés à purger :
 * - si `mission.infestedSectors` est renseignée (1 à 3 secteurs), la retourne directement ;
 * - sinon (cartes historiques à 1 seule baie), regroupe les tuiles `3` en un secteur unique.
 */
export function getEffectiveInfestedSectors(
  state: Pick<GameState, 'grid' | 'rows' | 'cols' | 'mission'>,
): InfestedSectorSpec[] {
  if (state.mission.infestedSectors && state.mission.infestedSectors.length > 0) {
    return state.mission.infestedSectors;
  }
  const tiles: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y]?.[x] === REACTOR_BAY_TILE) tiles.push({ x, y });
    }
  }
  if (tiles.length === 0) return [];
  const cx = Math.round(tiles.reduce((acc, p) => acc + p.x, 0) / tiles.length);
  const cy = Math.round(tiles.reduce((acc, p) => acc + p.y, 0) / tiles.length);
  const center =
    state.mission.purgeRoomCenter ??
    tiles.find((p) => p.x === cx && p.y === cy) ??
    tiles[0];
  return [
    {
      id: 'sector-1',
      label: 'Baie des Réacteurs',
      center,
      tiles,
    },
  ];
}

/** Retourne les secteurs infestés qui n'ont pas encore été purgés. */
export function getRemainingInfestedSectors(
  state: Pick<GameState, 'grid' | 'rows' | 'cols' | 'mission' | 'purgedSectors'>,
): InfestedSectorSpec[] {
  const purged = new Set(state.purgedSectors ?? []);
  return getEffectiveInfestedSectors(state).filter((sec) => !purged.has(sec.id));
}

/** Vrai si la carte contient au moins un secteur infesté et qu'ils sont tous purgés. */
export function areAllSectorsPurged(
  state: Pick<GameState, 'grid' | 'rows' | 'cols' | 'mission' | 'purgedSectors'>,
): boolean {
  const sectors = getEffectiveInfestedSectors(state);
  if (sectors.length === 0) return false;
  const purged = new Set(state.purgedSectors ?? []);
  return sectors.every((sec) => purged.has(sec.id));
}

/**
 * Met à jour `state.purgedSectors` lorsqu'un tir de Chalumeau / arme thermique atteint un ou
 * plusieurs secteurs infestés non encore purgés.
 */
export function updatePurgeSectorsState(state: GameState, event: EndEvent): GameState {
  if (state.mission.winType !== 'PURGE_ROOM' || event.type !== 'TORCH') {
    return state;
  }
  const sectors = getEffectiveInfestedSectors(state);
  if (sectors.length === 0) return state;

  const already = new Set(state.purgedSectors ?? []);
  const hitKeys = new Set(event.tiles.map((t) => `${t.x},${t.y}`));
  const newlyPurged = sectors.filter(
    (sec) => !already.has(sec.id) && sec.tiles.some((t) => hitKeys.has(`${t.x},${t.y}`)),
  );
  if (newlyPurged.length === 0) return state;

  const purgedSectors = [...already, ...newlyPurged.map((s) => s.id)];
  if (sectors.length === 1) {
    return { ...state, purgedSectors };
  }

  const names = newlyPurged.map((s) => s.label).join(', ');
  const doneSuffix = purgedSectors.length >= sectors.length ? ' !' : '.';
  const entry = {
    id: state.nextLogId,
    msg: `🔥 ${event.salvager.name} purge ${names} (${purgedSectors.length}/${sectors.length} secteurs purgés)${doneSuffix}`,
    tone: 'objective' as const,
  };
  return {
    ...state,
    purgedSectors,
    logs: [entry, ...state.logs].slice(0, 50),
    nextLogId: state.nextLogId + 1,
  };
}

/** Victoire immédiate (Purge, tutoriels uniquement) : tous les secteurs infestés ont été purgés. */
export const purgeRoom: EndRule = {
  id: 'PURGE_ROOM',
  on: ['TORCH'],
  applies: (mission) =>
    mission.winType === 'PURGE_ROOM' && !requiresPostObjectiveExtraction(mission),
  evaluate: (state, event) => {
    if (event.type !== 'TORCH') return null;
    const sectors = getEffectiveInfestedSectors(state);
    if (!areAllSectorsPurged(state)) return null;
    return {
      victory: true,
      outcome: 'VICTORY',
      message:
        sectors.length > 1
          ? `Tous les secteurs infestés (${sectors.length}/${sectors.length}) ont été incinérés par ${event.salvager.name} !`
          : `La Baie des Réacteurs a été entièrement incinérée par le Chalumeau de ${event.salvager.name} !`,
    };
  },
};
