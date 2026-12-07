import { enemyCompositionOf } from '../enemyProfile';
import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { startMission } from '../engine';
import { createInitialState } from '../engine';
import {
  canPassBetween,
  canStepTo,
  computeEnemyReach,
  getSquadVisibleTileKeys,
  getStepNeighbors,
  hasLineOfSight,
  isInFrontArc,
} from '../pathfinding';
import type { GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeMission1State(): GameState {
  const init = createInitialState(0, REFERENCE_MISSIONS[0]);
  return startMission(init, 0, true, { rng: () => 0.5 }).state;
}

describe('pathfinding & line of sight', () => {
  it('blocks orthogonal passage through closed doors and allows it once opened', () => {
    const state = makeMission1State();
    // Porte fermée en Mission I entre (4,8) et (5,8)
    expect(canPassBetween(state, 4, 8, 5, 8)).toBe(false);
    expect(canStepTo(state, 4, 8, 5, 8)).toBe(false);

    const doorKey = getEdgeKey(4, 8, 5, 8);
    const opened: GameState = {
      ...state,
      doors: {
        ...state.doors,
        [doorKey]: { ...state.doors[doorKey], open: true },
      },
    };
    expect(canPassBetween(opened, 4, 8, 5, 8)).toBe(true);
    expect(canStepTo(opened, 4, 8, 5, 8)).toBe(true);
  });

  it('allows diagonal passage only when at least one orthogonal corner is clear', () => {
    const state = makeMission1State();
    // Dans la salle (5..7, 7..9), (5,8) -> (6,7) a les coins (6,8) et (5,7) ouverts
    expect(canPassBetween(state, 5, 8, 6, 7)).toBe(true);
    // Entre (4,8) et (5,7): (4,7) est un mur et (4,8)|(5,8) est une porte fermée -> bloqué
    expect(canPassBetween(state, 4, 8, 5, 7)).toBe(false);
  });

  it('enforces 90-degree front arc and max range for line of sight', () => {
    expect(isInFrontArc(5, 8, 1, 7, 8)).toBe(true); // droit devant (Est)
    expect(isInFrontArc(5, 8, 1, 7, 6)).toBe(true); // diagonale 45° limite
    expect(isInFrontArc(5, 8, 1, 6, 6)).toBe(false); // hors cône 90°
    expect(isInFrontArc(5, 8, 1, 4, 8)).toBe(false); // derrière

    const state = makeMission1State();
    // Couloir Est dégagé entre (8,8) et (19,8) (distance 11)
    expect(hasLineOfSight(state, 8, 8, 1, 19, 8, 18)).toBe(true);
    expect(hasLineOfSight(state, 8, 8, 1, 19, 8, 10)).toBe(false); // au-delà de maxRange
  });

  it('blocks line of sight on closed doors, fire tiles and intermediate units', () => {
    const state = makeMission1State();
    // Sgt. Lask en (4,8) face Est, porte fermée en (4,8)|(5,8)
    expect(hasLineOfSight(state, 4, 8, 1, 6, 8, 18)).toBe(false);

    // Ouvrir la porte (4,8)|(5,8) et vérifier que le feu en (6,8) bloque la vision vers (7,8)
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const withFire: GameState = {
      ...state,
      doors: {
        ...state.doors,
        [doorKey]: { ...state.doors[doorKey], open: true },
      },
      fireTiles: { '6,8': true },
    };
    // Permet de voir et viser une case sur la bordure d'une section en feu, mais bloque au-delà
    expect(hasLineOfSight(withFire, 4, 8, 1, 6, 8, 18)).toBe(true);
    expect(hasLineOfSight(withFire, 4, 8, 1, 7, 8, 18)).toBe(false);

    // Une seule unité ordinaire ne masque pas la vue : on voit (et tire) à travers elle
    const withBlocker: GameState = {
      ...withFire,
      fireTiles: {},
      spored: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    expect(hasLineOfSight(withBlocker, 4, 8, 1, 6, 8, 18)).toBe(true);
    expect(hasLineOfSight(withBlocker, 4, 8, 1, 7, 8, 18)).toBe(true);

    // Deux unités ordinaires (ici un Sporulé et un Ferrailleur allié) coupent la vue au-delà
    const lask = withBlocker.salvagers.find((m) => m.id === 'm1')!;
    const withTwo: GameState = {
      ...withBlocker,
      salvagers: withBlocker.salvagers.map((m) =>
        m.id === 'm2' ? { ...m, x: 5, y: 8, armor: 'MEDIUM' as const, alive: true } : m,
      ),
    };
    expect(lask.x).toBe(4);
    expect(hasLineOfSight(withTwo, 4, 8, 1, 6, 8, 18)).toBe(true);
    expect(hasLineOfSight(withTwo, 4, 8, 1, 7, 8, 18)).toBe(false);

    // Une grosse armure (ou une grosse souche) masque à elle seule
    const withBrute: GameState = {
      ...withBlocker,
      spored: [
        {
          ...withBlocker.spored[0],
          composition: enemyCompositionOf('spored_brute'),
        },
      ],
    };
    expect(hasLineOfSight(withBrute, 4, 8, 1, 6, 8, 18)).toBe(true);
    expect(hasLineOfSight(withBrute, 4, 8, 1, 7, 8, 18)).toBe(false);
  });

  it('respects doors, fire obstacles and force barriers across step neighbors and enemy reach', () => {
    const state = makeMission1State();
    // Depuis (15,8) vers (15,1) (Salle de Contrôle) en passant par la porte (15,2)|(15,3) (7 pas + 1 porte = 8 PA)
    const reachOpenDoors = computeEnemyReach(state, 15, 8, 8, false);
    expect(reachOpenDoors.reachableTiles.has('15,1')).toBe(true);

    // Sans ouverture de porte, la porte fermée (15,3)|(15,2) bloque le voisin (15,2)
    const neighborsNoDoors = getStepNeighbors(state, 15, 3, false).map((n) => `${n.x},${n.y}`);
    expect(neighborsNoDoors).not.toContain('15,2');

    // Une porte fermée donnant sur une section en feu ne peut pas être ouverte : chemin bloqué
    const lockedByFireDoor: GameState = { ...state, fireTiles: { '15,2': true } };
    expect(computeEnemyReach(lockedByFireDoor, 15, 8, 12, false).reachableTiles.has('15,1')).toBe(
      false,
    );

    // Une Barrière de Force bloque infranchissablement le couloir en (15,4)
    const blockedByBarrier: GameState = { ...state, barrierTiles: { '15,4': true } };
    expect(computeEnemyReach(blockedByBarrier, 15, 8, 12, false).reachableTiles.has('15,1')).toBe(
      false,
    );

    // Les cases en flammes restent traversables (avec jet de danger 2+) si la porte est ouverte
    const passableFire: GameState = {
      ...state,
      doors: {
        ...state.doors,
        [getEdgeKey(15, 2, 15, 3)]: { ...state.doors[getEdgeKey(15, 2, 15, 3)], open: true },
      },
      fireTiles: { '15,4': true },
    };
    expect(computeEnemyReach(passableFire, 15, 8, 10, false).reachableTiles.has('15,1')).toBe(true);
  });

  it('calculates enemy 6 PA reach including +1 PA door opening cost and threatened salvagers', () => {
    const state = makeMission1State();
    // Sporulé en (9,8) à 5 cases de Lask (4,8), avec 2 portes fermées (7,8)|(8,8) et (4,8)|(5,8)
    // Coût total : 5 pas + 2 portes = 7 PA > 6 PA -> Lask non menacé
    const reachFar = computeEnemyReach(state, 9, 8, 6, true);
    expect(reachFar.threatenedSalvagerIds.has('m1')).toBe(false);

    // En (8,8), coût : 4 pas + 2 portes = 6 PA -> Lask est à portée de menace !
    const reachThreat = computeEnemyReach(state, 8, 8, 6, true);
    expect(reachThreat.threatenedSalvagerIds.has('m1')).toBe(true);
  });

  it('enforces tactical corner rules: a ray through a grid corner is blocked only when both diagonal cells are obstructed', () => {
    const base = makeMission1State();
    const makeGridState = (grid: GameState['grid']): GameState => ({
      ...base,
      cols: grid[0].length,
      rows: grid.length,
      grid,
      doors: {},
      fireTiles: {},
      salvagers: [],
      spored: [],
      blips: [],
    });

    // 1) Angle rentrant (intersection en L) :
    // (0,0)=tireur face Est(1), (1,0)=ouvert, (0,1)=MUR, (1,1)=cible.
    // Collé à l'angle (dist=1), le tireur voit en diagonale dans le couloir perpendiculaire et vice-versa.
    const lCorner = makeGridState([
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ]);
    expect(hasLineOfSight(lCorner, 0, 0, 1, 1, 1, 18)).toBe(true);
    expect(hasLineOfSight(lCorner, 1, 1, 0, 0, 0, 18)).toBe(true); // vu en retour vers le Nord
    // Mais ne voit pas plus loin en (1,2) car la ligne traverse le mur (0,1)
    expect(hasLineOfSight(lCorner, 0, 0, 2, 1, 2, 18)).toBe(false);

    // 2) Règle des coins du cahier des charges : un rayon passant exactement par
    // l'intersection de deux cases diagonales n'est bloqué que si LES DEUX sont obstruées.
    // (0,0) -> (2,2) frôle les murs (0,1) puis (2,1), mais à chaque coin l'autre case est libre.
    const parallelCorridors = makeGridState([
      [1, 1, 1],
      [0, 1, 0],
      [1, 1, 1],
    ]);
    expect(hasLineOfSight(parallelCorridors, 0, 0, 1, 2, 2, 18)).toBe(true);
    expect(hasLineOfSight(parallelCorridors, 0, 0, 2, 2, 2, 18)).toBe(true);
    // Les deux cases du coin obstruées : vue bloquée.
    const closedCorner = makeGridState([
      [1, 0, 1],
      [0, 1, 0],
      [1, 0, 1],
    ]);
    expect(hasLineOfSight(closedCorner, 0, 0, 1, 1, 1, 18)).toBe(false);

    // 3) Rayon incliné (dx=1, dy=3) passant par le sommet (1,2) du mur (0,2) : la case (1,1)
    // de l'autre côté du coin est libre, la vue n'est donc pas bloquée.
    const grazingCorner = makeGridState([
      [1, 1, 0],
      [1, 1, 0],
      [0, 1, 0],
      [0, 1, 0],
    ]);
    expect(hasLineOfSight(grazingCorner, 0, 0, 2, 1, 3, 18)).toBe(true);

    // 4) Dans une salle ouverte 3x3 sans murs aux coins, la diagonale (0,0)->(2,2) est dégagée
    const openRoom = makeGridState([
      [1, 1, 1],
      [1, 1, 1],
      [1, 1, 1],
    ]);
    expect(hasLineOfSight(openRoom, 0, 0, 1, 2, 2, 18)).toBe(true);
  });

  it('computes squad visible tiles including salvagers own tiles and excluding blind spots', () => {
    const base = makeMission1State();
    const visible = getSquadVisibleTileKeys(base, 18);
    // Baie de déploiement (0..4, 8) : chaque Ferrailleur voit sa propre case et devant lui jusqu'à la porte fermée (4,8)|(5,8)
    expect(visible.has('0,8')).toBe(true);
    expect(visible.has('4,8')).toBe(true);
    // Derrière la porte fermée (5,8) : non visible
    expect(visible.has('5,8')).toBe(false);
    expect(visible.has('6,8')).toBe(false);
  });
});
