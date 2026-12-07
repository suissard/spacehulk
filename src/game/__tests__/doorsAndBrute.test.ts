import { describe, expect, it } from 'vitest';
import {
  getDoorBetween,
  getEdgeKey,
  getSelectedSalvager,
  setDoorState,
} from '../board';
import {
  applyGameAction,
  createInitialState,
  salvagerShootDoor,
  startMission,
} from '../engine';
import {
  canPassBetween,
  canStepTo,
  hasLineOfSight,
} from '../pathfinding';
import { planSalvagerMove } from '../movePreview';
import { RULES } from '../rules';
import { runAiTurnToCompletion, initAiTurn } from '../ai';
import { createRng } from '../rng';
import { enemyCompositionOf } from '../enemyProfile';
import { createInitialSporedD100State } from '../d100';
import type { GameState, Spored } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { getVisibleControlIds } from '../../utils/uxHelpers';

const fixedRng = () => 0.35;

function startedCorridorState(): GameState {
  return startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
    rng: fixedRng,
  }).state;
}

function makeSpored(
  id: string,
  x: number,
  y: number,
  dir: 0 | 1 | 2 | 3,
  presetId: 'spored' | 'spored_brute' = 'spored',
): Spored {
  const base: Spored = {
    id,
    x,
    y,
    dir,
    ap: presetId === 'spored_brute' ? 4 : 6,
    alive: true,
    actedThisTurn: false,
    composition: enemyCompositionOf(presetId),
  };
  return { ...base, d100: createInitialSporedD100State(base) };
}

describe('Axe 2 — Soudure de porte (WELD_DOOR)', () => {
  it('débite 2 PA, verrouille le sas des deux camps, augmente sa structure et bloque vue/passage', () => {
    // Ferrailleur m1 en (4,8) face Est au sas (4,8)|(5,8)
    const s = startedCorridorState();
    const doorKey = getEdgeKey(4, 8, 5, 8);
    expect(s.doors[doorKey].hp).toBe(RULES.door.baseHp);
    expect(s.doors[doorKey].maxHp).toBe(RULES.door.baseHp);

    // Ouvre d'abord le sas pour vérifier que la soudure le referme et le verrouille
    const opened = applyGameAction(s, { type: 'TOGGLE_DOOR', doorKey }).state;
    expect(opened.doors[doorKey].open).toBe(true);
    const apBeforeWeld = getSelectedSalvager(opened)!.ap;

    const weldedRes = applyGameAction(opened, { type: 'WELD_DOOR', doorKey });
    const weldedState = weldedRes.state;
    const afterSel = getSelectedSalvager(weldedState)!;

    // Coût 2 PA débité
    expect(apBeforeWeld - afterSel.ap).toBe(RULES.salvagerCosts.weld);
    expect(weldedState.doors[doorKey].open).toBe(false);
    expect(weldedState.doors[doorKey].welded).toBe(true);
    expect(weldedState.doors[doorKey].hp).toBe(RULES.door.baseHp + RULES.door.weldBonusHp);
    expect(weldedState.doors[doorKey].maxHp).toBe(RULES.door.baseHp + RULES.door.weldBonusHp);

    // Impossible d'ouvrir le sas soudé normalement
    const tryOpen = applyGameAction(weldedState, { type: 'TOGGLE_DOOR', doorKey });
    expect(tryOpen.state.doors[doorKey].open).toBe(false);
    expect(tryOpen.state.doors[doorKey].welded).toBe(true);
    expect(tryOpen.toast).toContain('soudé');

    // Aucun camp ne peut passer ni voir au travers
    expect(canPassBetween(weldedState, 4, 8, 5, 8)).toBe(false);
    expect(canStepTo(weldedState, 4, 8, 5, 8)).toBe(false);
    expect(hasLineOfSight(weldedState, 4, 8, 1, 6, 8, 12)).toBe(false);

    // Aperçu de déplacement : refus explicite devant sas soudé
    const moveBlocked = planSalvagerMove(weldedState, afterSel, 5, 8);
    expect(moveBlocked.possible).toBe(false);
    expect(moveBlocked.reason).toContain('soudé');

    // Un Sporulé ordinaire ne peut pas franchir ni ouvrir un sas soudé
    const sporedTurnState: GameState = {
      ...weldedState,
      phase: 'SPORED',
      blips: [],
      spored: [makeSpored('s1', 5, 8, 3, 'spored')],
    };
    const afterAi = runAiTurnToCompletion(initAiTurn(sporedTurnState), { rng: () => 0.5 }).state;
    expect(afterAi.doors[doorKey].welded).toBe(true);
    expect(afterAi.doors[doorKey].open).toBe(false);
  });

  it('contrôles contextuels : expose weld-door adjacent et shoot-door sans exposer fire hors cible', () => {
    const s = startedCorridorState();
    const visibleAtClosed = getVisibleControlIds(s, false);
    expect(visibleAtClosed.has('weld-door')).toBe(true);
    expect(visibleAtClosed.has('shoot-door')).toBe(true);
    expect(visibleAtClosed.has('fire')).toBe(false);
  });
});

describe('Axe 2 — Destruction de porte à distance (SHOOT_DOOR)', () => {
  it('endommage la structure selon les règles d100 puis ouvre passage et vue une fois détruite', () => {
    const base = startedCorridorState();
    // Place Lask en (2,8) face Est, tirant sur le sas fermé (4,8)|(5,8) à distance 2
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const s: GameState = {
      ...base,
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 2, y: 8, dir: 1, ap: 20, ammo: 20 } : { ...u, alive: false },
      ),
    };

    const firstShot = salvagerShootDoor(s, doorKey, { rng: () => 0.05 });
    const afterFirst = firstShot.state;
    expect(afterFirst.salvagers.find((u) => u.id === 'm1')!.ap).toBe(19);
    expect(afterFirst.doors[doorKey].hp!).toBeLessThan(RULES.door.baseHp);

    // Continue les tirs (dont un via dispatch applyGameAction) jusqu'à destruction complète
    let cur = applyGameAction(afterFirst, { type: 'SHOOT_DOOR', doorKey }).state;
    for (let i = 0; i < 12 && !cur.doors[doorKey].destroyed; i++) {
      cur = salvagerShootDoor(cur, doorKey, { rng: () => 0.05 }).state;
    }

    expect(cur.doors[doorKey].destroyed).toBe(true);
    expect(cur.doors[doorKey].open).toBe(true);
    expect(cur.doors[doorKey].hp).toBe(0);

    // Cohérence globale : pathfinding, pas, ligne de vue et prévisualisation ouverts
    expect(canPassBetween(cur, 4, 8, 5, 8)).toBe(true);
    expect(canStepTo(cur, 4, 8, 5, 8)).toBe(true);
    expect(hasLineOfSight(cur, 2, 8, 1, 6, 8, 12)).toBe(true);
    expect(getDoorBetween(cur, 4, 8, 5, 8)?.destroyed).toBe(true);

    const selCur = getSelectedSalvager(cur)!;
    const previewThroughDestroyed = planSalvagerMove(cur, selCur, 6, 8);
    expect(previewThroughDestroyed.possible).toBe(true);
    expect(previewThroughDestroyed.cost).toBe(4);

    // Impossible de souder, basculer ou tirer à nouveau sur une porte détruite
    const tryWeldDestroyed = applyGameAction(cur, { type: 'WELD_DOOR', doorKey });
    expect(tryWeldDestroyed.state.salvagers.find((u) => u.id === 'm1')!.ap).toBe(selCur.ap);
  });

  it('une porte soudée a plus de structure et résiste à une salve qui détruit une porte normale', () => {
    const base = startedCorridorState();
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const shooterAt2: GameState = {
      ...base,
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 2, y: 8, dir: 1, ap: 12, ammo: 20 } : { ...u, alive: false },
      ),
    };
    const weldedState: GameState = {
      ...shooterAt2,
      doors: setDoorState(shooterAt2.doors, doorKey, {
        open: false,
        welded: true,
        hp: RULES.door.baseHp + RULES.door.weldBonusHp,
        maxHp: RULES.door.baseHp + RULES.door.weldBonusHp,
      }),
    };

    expect(weldedState.doors[doorKey].maxHp).toBe(60);

    let normalCur = shooterAt2;
    let weldedCur = weldedState;
    let shots = 0;
    while (!normalCur.doors[doorKey].destroyed && shots < 12) {
      normalCur = salvagerShootDoor(normalCur, doorKey, { rng: () => 0.05 }).state;
      weldedCur = salvagerShootDoor(weldedCur, doorKey, { rng: () => 0.05 }).state;
      shots++;
    }

    expect(normalCur.doors[doorKey].destroyed).toBe(true);
    // La porte soudée reste intacte quand la porte standard cède déjà
    expect(weldedCur.doors[doorKey].destroyed).toBeFalsy();
    expect(weldedCur.doors[doorKey].hp!).toBeGreaterThan(0);
  });
});

describe('Axe 2 — Souche Noueuse (Gros Spore) brise les portes bloquantes', () => {
  it('casse une porte fermée ordinaire qui barre la route et y consacre le reste de son tour', () => {
    const base = startedCorridorState();
    const doorKey = getEdgeKey(4, 8, 5, 8);
    // Ferrailleur en (3,8), Souche en (5,8) face Ouest devant le sas fermé (4,8)|(5,8)
    const state: GameState = {
      ...base,
      phase: 'SPORED',
      blips: [],
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 3, y: 8, dir: 1, ap: 4 } : { ...u, alive: false },
      ),
      spored: [makeSpored('brute-1', 5, 8, 3, 'spored_brute')],
    };

    const res = runAiTurnToCompletion(initAiTurn(state), { rng: createRng(12345).next });
    expect(res.state.doors[doorKey].destroyed).toBe(true);
    expect(res.state.doors[doorKey].open).toBe(true);
    // La Souche a consacré son tour à briser la porte : elle n'a pas encore traversé le seuil ce tour-ci
    const bruteAfter = res.state.spored.find((u) => u.id === 'brute-1')!;
    expect(bruteAfter.x).toBe(5);
    expect(bruteAfter.y).toBe(8);
  });

  it('casse une porte soudée bloquante (y compris avec cible derrière) là où un Sporulé normal échoue', () => {
    const base = startedCorridorState();
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const weldedDoors = setDoorState(base.doors, doorKey, {
      open: false,
      welded: true,
      hp: RULES.door.baseHp + RULES.door.weldBonusHp,
      maxHp: RULES.door.baseHp + RULES.door.weldBonusHp,
    });

    const bruteState: GameState = {
      ...base,
      phase: 'SPORED',
      doors: weldedDoors,
      blips: [],
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 4, y: 8, dir: 1, ap: 4 } : { ...u, alive: false },
      ),
      spored: [makeSpored('brute-1', 5, 8, 3, 'spored_brute')],
    };

    const afterBrute = runAiTurnToCompletion(initAiTurn(bruteState), { rng: createRng(99).next }).state;
    expect(afterBrute.doors[doorKey].destroyed).toBe(true);
    expect(afterBrute.doors[doorKey].welded).toBe(false);
    expect(afterBrute.doors[doorKey].open).toBe(true);
    expect(afterBrute.doors[doorKey].hp).toBe(0);
    expect(canPassBetween(afterBrute, 4, 8, 5, 8)).toBe(true);
  });

  it('ne détruit pas une porte déjà ouverte et se comporte de façon déterministe avec graine', () => {
    const base = startedCorridorState();
    const doorKey = getEdgeKey(4, 8, 5, 8);
    // Porte (4,8)|(5,8) déjà OUVERTE ; Ferrailleur en (3,8), Souche en (6,8)
    const openDoorState: GameState = {
      ...base,
      phase: 'SPORED',
      doors: setDoorState(base.doors, doorKey, { open: true }),
      blips: [],
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 3, y: 8, dir: 1, ap: 4 } : { ...u, alive: false },
      ),
      spored: [makeSpored('brute-1', 6, 8, 3, 'spored_brute')],
    };

    const run1 = runAiTurnToCompletion(initAiTurn(openDoorState), { rng: createRng(4242).next }).state;
    const run2 = runAiTurnToCompletion(initAiTurn(openDoorState), { rng: createRng(4242).next }).state;

    // La porte ouverte reste intacte (non détruite)
    expect(run1.doors[doorKey].destroyed).toBeFalsy();
    expect(run1.doors[doorKey].open).toBe(true);
    // La Souche traverse l'ouverture
    expect(run1.spored[0].x).toBeLessThan(6);

    // Reproductibilité parfaite à graine identique
    expect(run1.doors).toEqual(run2.doors);
    expect(run1.spored).toEqual(run2.spored);
    expect(run1.salvagers).toEqual(run2.salvagers);
  });
});
