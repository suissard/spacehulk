import { describe, expect, it } from 'vitest';
import { getSalvagerTurnCost } from '../actions';
import { getEdgeKey } from '../board';
import { applyGameAction, createInitialState, startMission } from '../engine';
import { planSalvagerMove, computeSalvagerReachableTiles } from '../movePreview';
import { canStepTo } from '../pathfinding';
import { RULES } from '../rules';
import type { GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const fixedRng = () => 0.5;

function startedCorridor(): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: fixedRng,
  }).state;
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
    salvagers: base.salvagers.map((m) =>
      m.id === 'm1' ? { ...m, x: 4, y: 8, dir: 1, ap: 4 } : { ...m, alive: false },
    ),
  };
}

describe('Axe 1 — planSalvagerMove & MOVE_TO_TILE (source unique de vérité)', () => {
  it('calcule exactement le coût en PA et exécute un déplacement multi-cases à coût identique', () => {
    const s = startedCorridor();
    const sel = s.salvagers[0];
    // (4,8) -> (7,8) : 3 pas tout droit = 3 PA
    const preview = planSalvagerMove(s, sel, 7, 8);
    expect(preview.possible).toBe(true);
    expect(preview.cost).toBe(3 * RULES.salvagerCosts.forward);
    expect(preview.isImmediateAdjacentStep).toBe(false);
    expect(preview.tiles).toEqual([
      { x: 5, y: 8 },
      { x: 6, y: 8 },
      { x: 7, y: 8 },
    ]);

    const res = applyGameAction(s, { type: 'MOVE_TO_TILE', x: 7, y: 8 });
    const after = res.state.salvagers.find((u) => u.id === 'm1')!;
    expect(after.x).toBe(7);
    expect(after.y).toBe(8);
    expect(sel.ap - after.ap).toBe(preview.cost);

    // Vérifie l'émission du chemin d'animation case par case sans traverser de mur
    const moveFx = res.fx.find((f) => f.kind === 'EFFECT' && f.effect.type === 'MOVE_PATH');
    expect(moveFx).toBeDefined();
    if (moveFx && moveFx.kind === 'EFFECT' && moveFx.effect.type === 'MOVE_PATH') {
      expect(moveFx.effect.waypoints.map((w) => ({ x: w.x, y: w.y }))).toEqual([
        { x: 4, y: 8 },
        { x: 5, y: 8 },
        { x: 6, y: 8 },
        { x: 7, y: 8 },
      ]);
    }
  });

  it('contourne un angle avec pivot préalable et conserve un coût exact entre aperçu et exécution', () => {
    const s = startedCorridor();
    // (4,8) -> (6,7) dans la salle (5..7, 7..9) : DIAG_L (5,7) puis FWD (6,7) = 2 PA, ou FWD (5,8) + DIAG_L (6,7) = 2 PA
    const preview = planSalvagerMove(s, s.salvagers[0], 6, 7);
    expect(preview.possible).toBe(true);
    expect(preview.cost).toBe(2);
    // Chaque transition de case sur le chemin est un pas valide
    let cx = 4;
    let cy = 8;
    for (const tile of preview.tiles) {
      expect(canStepTo(s, cx, cy, tile.x, tile.y)).toBe(true);
      cx = tile.x;
      cy = tile.y;
    }

    // (4,8) face Est -> (6,6) ? Dans la salle (5..7, 7..9), essayons (5,9) puis (5,7) -> (6,7) -> (7,9)
    const corner = planSalvagerMove(s, s.salvagers[0], 7, 9);
    expect(corner.possible).toBe(true);
    const res = applyGameAction(s, { type: 'MOVE_TO_TILE', x: 7, y: 9 });
    const after = res.state.salvagers.find((u) => u.id === 'm1')!;
    expect({ x: after.x, y: after.y }).toEqual({ x: 7, y: 9 });
    expect(s.salvagers[0].ap - after.ap).toBe(corner.cost);
  });

  it('signale un déplacement impossible avec une raison explicite (PA insuffisants, case occupée, sas fermé)', () => {
    const s = startedCorridor();
    // 1. Pas assez de PA : (4,8) -> (9,8) coûte 5 PA alors que Lask a 4 PA
    const tooFar = planSalvagerMove(s, s.salvagers[0], 9, 8);
    expect(tooFar.possible).toBe(false);
    expect(tooFar.cost).toBe(5);
    expect(tooFar.reason).toContain('Pas assez de PA');
    expect(tooFar.tiles).toHaveLength(5);

    // 2. Case occupée par un Sporulé
    const occupiedState: GameState = {
      ...s,
      spored: [{ id: 's1', x: 6, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    const occupied = planSalvagerMove(occupiedState, occupiedState.salvagers[0], 6, 8);
    expect(occupied.possible).toBe(false);
    expect(occupied.reason).toContain('Case occupée');

    // 3. Sas fermé ouvrable : planifie et exécute l'ouverture (+1 PA) + le passage
    const closedDoorKey = getEdgeKey(4, 8, 5, 8);
    const closedState: GameState = {
      ...s,
      doors: {
        ...s.doors,
        [closedDoorKey]: { ...s.doors[closedDoorKey], open: false },
      },
    };
    const throughDoor = planSalvagerMove(closedState, closedState.salvagers[0], 6, 8);
    expect(throughDoor.possible).toBe(true);
    expect(throughDoor.cost).toBe(3); // 1 PA ouverture + 2 PA avance
    expect(throughDoor.steps.some((st) => st.kind === 'OPEN_DOOR' && st.doorKey === closedDoorKey)).toBe(true);

    const movedThroughDoor = applyGameAction(closedState, { type: 'MOVE_TO_TILE', x: 6, y: 8 });
    expect(movedThroughDoor.state.doors[closedDoorKey].open).toBe(true);
    const movedSalvager = movedThroughDoor.state.salvagers.find((u) => u.id === 'm1')!;
    expect([movedSalvager.x, movedSalvager.y]).toEqual([6, 8]);
    expect(movedSalvager.ap).toBe(1);

    // 3b. Sas fermé avec feu adjacent : impossible à ouvrir
    const fireDoorState: GameState = {
      ...closedState,
      fireTiles: { '5,8': true },
    };
    const blockedByFireDoor = planSalvagerMove(fireDoorState, fireDoorState.salvagers[0], 6, 8);
    expect(blockedByFireDoor.possible).toBe(false);
    expect(blockedByFireDoor.reason).toContain('sas fermé');

    // 4. Cloison infranchissable
    const wall = planSalvagerMove(s, s.salvagers[0], 0, 0);
    expect(wall.possible).toBe(false);
    expect(wall.reason).toContain('Cloison');
  });

  it('calcule toutes les cases atteignables en vert avec les PA restants (portes incluses)', () => {
    const s = startedCorridor();
    const closedDoorKey = getEdgeKey(4, 8, 5, 8);
    const closedState: GameState = {
      ...s,
      doors: {
        ...s.doors,
        [closedDoorKey]: { ...s.doors[closedDoorKey], open: false },
      },
    };
    const sel = closedState.salvagers[0];
    const reachable = computeSalvagerReachableTiles(closedState, sel);
    // (5,8) coûte 2 PA (ouvrir + avancer) ; (6,8) coûte 3 PA ; (7,8) coûte 4 PA ; (8,8) coûte 5 PA (> 4 PA)
    expect(reachable.find((r) => r.x === 5 && r.y === 8)).toMatchObject({ cost: 2, usesDoor: true });
    expect(reachable.find((r) => r.x === 6 && r.y === 8)).toMatchObject({ cost: 3, usesDoor: true });
    expect(reachable.find((r) => r.x === 7 && r.y === 8)).toMatchObject({ cost: 4, usesDoor: true });
    expect(reachable.find((r) => r.x === 8 && r.y === 8)).toBeUndefined();
    // Inclut aussi les cases arrière atteignables (BACK 2 PA vers (3,8), etc.)
    expect(reachable.find((r) => r.x === 3 && r.y === 8)).toMatchObject({ cost: 2, usesDoor: false });
  });

  it('marque un pas adjacent immédiat comme validable en un clic (rétrocompatibilité)', () => {
    const s = startedCorridor();
    const adj = planSalvagerMove(s, s.salvagers[0], 5, 8);
    expect(adj.possible).toBe(true);
    expect(adj.isImmediateAdjacentStep).toBe(true);
    expect(adj.cost).toBe(1);
  });
});

describe('Traversée d’un allié (sans s’y arrêter)', () => {
  function withAllyAt(armor: 'MEDIUM' | 'HEAVY', moverArmor: 'MEDIUM' | 'HEAVY' = 'MEDIUM'): GameState {
    const s = startedCorridor();
    return {
      ...s,
      blips: [],
      spored: [],
      salvagers: s.salvagers.map((m) =>
        m.id === 'm1'
          ? { ...m, armor: moverArmor }
          : m.id === 'm2'
            ? { ...m, x: 5, y: 8, dir: 1, armor, alive: true }
            : m,
      ),
    };
  }

  it('traverse un allié en armure standard pour atteindre la case suivante', () => {
    const s = withAllyAt('MEDIUM');
    const mover = s.salvagers.find((m) => m.id === 'm1')!;
    const preview = planSalvagerMove(s, mover, 6, 8);
    expect(preview.possible).toBe(true);
    expect(preview.cost).toBe(2 * RULES.salvagerCosts.forward);
    expect(preview.tiles).toEqual([
      { x: 5, y: 8 },
      { x: 6, y: 8 },
    ]);

    const res = applyGameAction(s, { type: 'MOVE_TO_TILE', x: 6, y: 8 });
    const after = res.state.salvagers.find((u) => u.id === 'm1')!;
    expect([after.x, after.y]).toEqual([6, 8]);
    const ally = res.state.salvagers.find((u) => u.id === 'm2')!;
    expect([ally.x, ally.y]).toEqual([5, 8]);
  });

  it("refuse de s'arrêter sur la case de l'allié", () => {
    const s = withAllyAt('MEDIUM');
    const preview = planSalvagerMove(s, s.salvagers.find((m) => m.id === 'm1')!, 5, 8);
    expect(preview.possible).toBe(false);
  });

  it('une armure supérieure au standard ne se traverse pas et ne traverse pas', () => {
    const crossesAlly = (st: GameState) =>
      planSalvagerMove(st, st.salvagers.find((m) => m.id === 'm1')!, 6, 8).tiles.some(
        (t) => t.x === 5 && t.y === 8,
      );
    expect(crossesAlly(withAllyAt('MEDIUM'))).toBe(true);
    expect(crossesAlly(withAllyAt('HEAVY'))).toBe(false);
    expect(crossesAlly(withAllyAt('MEDIUM', 'HEAVY'))).toBe(false);
  });
});

describe('Axe 2 — premier quart de tour gratuit et aperçu de trajectoire', () => {
  it('planSalvagerMove et computeSalvagerReachableTiles reflètent la gratuité du 1er pivot puis facturent 1 PA', () => {
    const s = startedCorridor();
    // Ouvrir toute la salle (5..7, 7..9) : lask est en (4,8) dir=1 (Est).
    // Aller en (6,9) puis remonter/pivoter ou partir sur un couloir latéral :
    // Plaçons Lask dans la salle en (6,8) face Est (dir=1) avec 1 PA restant :
    // (6,7) est au Nord (latéral gauche -> 1 pivot + 1 FWD = 0 + 1 = 1 PA !).
    const roomState: GameState = {
      ...s,
      salvagers: s.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 6, y: 8, dir: 1, ap: 1, freeTurnUsed: false } : u,
      ),
    };
    const m1 = roomState.salvagers[0];
    expect(getSalvagerTurnCost(roomState, m1)).toBe(0);

    const preview = planSalvagerMove(roomState, m1, 6, 7);
    expect(preview.possible).toBe(true);
    expect(preview.cost).toBe(1);
    expect(preview.steps[0]).toMatchObject({ kind: 'TURN', deltaDir: -1, cost: 0 });
    expect(preview.steps[1]).toMatchObject({ kind: 'MOVE', moveType: 'FWD', cost: 1 });

    // Le même trajet doit apparaître atteignable en vert avec ap=1
    const reachable = computeSalvagerReachableTiles(roomState, m1);
    expect(reachable.find((r) => r.x === 6 && r.y === 7)).toMatchObject({ cost: 1 });

    // Exécution réelle via MOVE_TO_TILE : consomme exactement 1 PA (et marque freeTurnUsed=true)
    const exec = applyGameAction(roomState, { type: 'MOVE_TO_TILE', x: 6, y: 7 });
    const after = exec.state.salvagers[0];
    expect([after.x, after.y]).toEqual([6, 7]);
    expect(m1.ap - after.ap).toBe(preview.cost);
    expect(after.freeTurnUsed).toBe(true);
    expect(getSalvagerTurnCost(exec.state, after)).toBe(1);
  });

  it('facture le 1er quart de tour à 1 PA en armure SUPER_HEAVY et après un 1er pivot', () => {
    const base = startedCorridor();
    // SUPER_HEAVY : (6,8) dir=1 -> (6,7) coûte 1 (TURN) + 1 (FWD) = 2 PA
    const superHeavyState: GameState = {
      ...base,
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 6, y: 8, dir: 1, ap: 4, armor: 'SUPER_HEAVY' as const } : u,
      ),
    };
    expect(getSalvagerTurnCost(superHeavyState, superHeavyState.salvagers[0])).toBe(1);
    const shPreview = planSalvagerMove(superHeavyState, superHeavyState.salvagers[0], 6, 7);
    expect(shPreview.cost).toBe(2);
    expect(shPreview.steps[0]).toMatchObject({ kind: 'TURN', cost: 1 });

    // Après un premier pivot manuel sur armure MEDIUM, l'aperçu passe bien à 2 PA
    const turned = applyGameAction(
      {
        ...base,
        salvagers: base.salvagers.map((u) =>
          u.id === 'm1' ? { ...u, x: 6, y: 8, dir: 1, ap: 4 } : u,
        ),
      },
      { type: 'TURN_SALVAGER', deltaDir: 1 }, // maintenant dir=2 (Sud), freeTurnUsed=true, ap=4
    ).state;
    expect(turned.salvagers[0].ap).toBe(4);
    expect(turned.salvagers[0].freeTurnUsed).toBe(true);
    // Aller en (7,8) (latéral Est) demande un 2e pivot qui doit coûter 1 PA + 1 FWD = 2 PA
    const secondPreview = planSalvagerMove(turned, turned.salvagers[0], 7, 8);
    expect(secondPreview.cost).toBe(2);
    expect(secondPreview.steps[0]).toMatchObject({ kind: 'TURN', cost: 1 });
    const execSecond = applyGameAction(turned, { type: 'MOVE_TO_TILE', x: 7, y: 8 });
    expect(execSecond.state.salvagers[0].ap).toBe(2);
  });

  it("permet le pivot gratuit à 0 PA restant avant OVERWATCH mais bloque le pivot gratuit une fois l'activation close (DONE)", () => {
    const base = startedCorridor();
    // Avec 0 PA restants mais activation toujours ACTIVE : pivot gratuit avant fin de tour OK
    const activeZeroAp: GameState = {
      ...base,
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, ap: 0, activation: 'ACTIVE', freeTurnUsed: false } : u,
      ),
    };
    const freePivot = applyGameAction(activeZeroAp, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(freePivot.state.salvagers[0].dir).toBe(2);
    expect(freePivot.state.salvagers[0].ap).toBe(0);
    expect(freePivot.state.salvagers[0].freeTurnUsed).toBe(true);

    // Une fois OVERWATCH posé (activation = 'DONE'), plus de pivot gratuit possible à 0 PA
    const owState = applyGameAction(base, { type: 'OVERWATCH' }).state;
    expect(owState.salvagers[0].overwatch).toBe(true);
    expect(owState.salvagers[0].activation).toBe('DONE');
    const blockedOwTurn = applyGameAction(owState, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(blockedOwTurn.state.salvagers[0].dir).toBe(owState.salvagers[0].dir);
    expect(blockedOwTurn.state.salvagers[0].overwatch).toBe(true);
  });
});
