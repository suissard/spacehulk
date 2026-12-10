import { getSelectedSalvager, sameSection } from './board';
import { getRangedWeapon, weaponRange } from './weapons';
import {
  computeAllEnemyThreats,
  getOverwatchTiles,
  getSalvagerMoveOptions,
  getSquadVisibleTileKeys,
  hasLineOfSight,
} from './pathfinding';
import { computeSalvagerReachableTiles, type ReachableMoveTile } from './movePreview';
import { RULES } from './rules';
import type { AllEnemyThreats, GameState, MoveOption, Point } from './types';

/**
 * Mémoïsation à une entrée, indexée par les références des sous-objets dont dépend le calcul.
 * L'état étant immuable, des références identiques garantissent un résultat identique ;
 * la boucle de rendu (60 FPS) ne recalcule donc qu'après un vrai changement de plateau,
 * pas à chaque frame ni à chaque tic du chrono.
 */
export function memoByRefs<R>(
  deps: (s: GameState) => readonly unknown[],
  compute: (s: GameState) => R,
): (s: GameState) => R {
  let lastDeps: readonly unknown[] | null = null;
  let last!: R;
  return (s) => {
    const d = deps(s);
    if (lastDeps && d.length === lastDeps.length && d.every((v, i) => v === lastDeps![i])) {
      return last;
    }
    lastDeps = d;
    last = compute(s);
    return last;
  };
}

/** Champs dont dépendent la ligne de vue et les déplacements. */
const boardDeps = (s: GameState): readonly unknown[] => [
  s.grid,
  s.doors,
  s.fireTiles,
  s.barrierTiles,
  s.salvagers,
  s.spored,
  s.blips,
];

/** Cases visibles par l'équipe (brouillard tactique). */
export const selectSquadVisibleTiles = memoByRefs(boardDeps, (s) =>
  getSquadVisibleTileKeys(s, RULES.riveterRange),
);

/** Portées de menace de tous les Sporulés et Échos. */
export const selectEnemyThreats = memoByRefs<AllEnemyThreats>(boardDeps, (s) =>
  computeAllEnemyThreats(s),
);

/** Cases couvertes par chaque Ferrailleur en État d'Alerte (non enrayé), par id. */
export const selectOverwatchTiles = memoByRefs<ReadonlyMap<string, Point[]>>(boardDeps, (s) => {
  const out = new Map<string, Point[]>();
  for (const m of s.salvagers) {
    if (m.alive && m.overwatch && !m.jammed) out.set(m.id, getOverwatchTiles(s, m));
  }
  return out;
});

/** Options de déplacement du Ferrailleur sélectionné. */
export const selectSelectedMoveOptions = memoByRefs<MoveOption[]>(
  (s) => [...boardDeps(s), s.selectedSalvagerId, s.cp, s.reaction],
  (s) => getSalvagerMoveOptions(s, getSelectedSalvager(s)),
);

/** Toutes les cases atteignables par le Ferrailleur sélectionné avec ses PA/PC (ouverture de sas incluse). */
export const selectSelectedReachableTiles = memoByRefs<ReachableMoveTile[]>(
  (s) => [...boardDeps(s), s.ladders, s.selectedSalvagerId, s.cp, s.reaction],
  (s) => computeSalvagerReachableTiles(s, getSelectedSalvager(s)),
);

/** Cases ciblables au Chalumeau Purgeur par le Ferrailleur sélectionné (clés `"x,y"`). */
export const selectTorchTargetTiles = memoByRefs<ReadonlySet<string>>(
  (s) => [...boardDeps(s), s.selectedSalvagerId],
  (s) => {
    const out = new Set<string>();
    const m = getSelectedSalvager(s);
    if (!m) return out;
    for (let y = 0; y < s.rows; y++) {
      for (let x = 0; x < s.cols; x++) {
        if (
          hasLineOfSight(s, m.x, m.y, m.dir, x, y, weaponRange(getRangedWeapon(m))) &&
          !sameSection(s, m.x, m.y, x, y)
        ) {
          out.add(`${x},${y}`);
        }
      }
    }
    return out;
  },
);
