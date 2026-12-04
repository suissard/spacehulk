import { describe, expect, it } from 'vitest';
import { checkSalvagerAction } from '../actions';
import {
  autoPlaceSpored,
  initAiTurn,
  passReaction,
  runAiTurnToCompletion,
  stepAiTurn,
} from '../ai';
import { computeSalvagerDistanceField, fieldAt } from '../aiPlanning';
import {
  buildBoardFromMission,
  computeSections,
  findHitActionableDoors,
  getActionableDoorsForSalvager,
  getActionableDoorsTouchingTile,
  getDoorGroupKeys,
  getEdgeKey,
  getWideDoorTwinEdge,
  groupDoorsForRender,
  sameSection,
  setDoorState,
} from '../board';
import { attackDoor, explodeAutocannon } from '../combat';
import {
  createInitialState,
  dispatchGameAction,
  salvagerToggleDoor,
  startMission,
} from '../engine';
import { buildProceduralMission } from '../generator';
import { validateGeneratedMission } from '../generator/validation';

import { bfsPath, getStepNeighbors, hasLineOfSight } from '../pathfinding';
import { RULES } from '../rules';
import type { Door, GameState, MissionDef, TileType } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function makeRng(rolls: number[], fallback = 1): () => number {
  let idx = 0;
  return () => {
    const face = rolls[idx] ?? fallback;
    idx++;
    return (face - 0.5) / 6;
  };
}

/**
 * Couloir de 2 cases de large (lignes 2 et 3), zone de déploiement à gauche, entrée à droite,
 * barré par un sas de 2 cases entre les colonnes 5 et 6.
 */
const ROW: TileType[] = [4, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5];
const WALL: TileType[] = ROW.map(() => 0 as TileType);
const WIDE_MISSION: MissionDef = {
  ...REFERENCE_MISSIONS[1],
  id: 'test-wide-doors',
  map: [WALL, WALL, ROW, ROW, WALL, WALL].map((r) => [...r]),
  doors: [],
  wideDoors: [[5, 2, 6, 2]],
  salvagers: [
    { x: 0, y: 2, dir: 1 },
    { x: 1, y: 2, dir: 1 },
    { x: 2, y: 2, dir: 1 },
    { x: 0, y: 3, dir: 1 },
    { x: 1, y: 3, dir: 1 },
  ],
  initialBlips: [{ x: 12, y: 2 }],
  blackBoxPos: null,
};

const KEY_A = getEdgeKey(5, 2, 6, 2);
const KEY_B = getEdgeKey(5, 3, 6, 3);

function started(): GameState {
  const s = startMission(
    createInitialState(1, REFERENCE_MISSIONS[1]),
    1,
    true,
    { rng: () => 0.5 },
    WIDE_MISSION,
  ).state;
  return { ...s, entryPoints: [], blips: [], spored: [] };
}

/** m1 placé en (x, y) face à `dir`, sélectionné. */
function withLead(s: GameState, x: number, y: number, dir: 0 | 1 | 2 | 3): GameState {
  return {
    ...s,
    selectedSalvagerId: 'm1',
    salvagers: s.salvagers.map((m) => (m.id === 'm1' ? { ...m, x, y, dir } : m)),
  };
}

function bothOpen(s: Pick<GameState, 'doors'>): [boolean, boolean] {
  return [s.doors[KEY_A].open, s.doors[KEY_B].open];
}

describe('Sas de 2 cases : construction et helpers', () => {
  it('crée deux battants jumelés, le principal en haut / à gauche', () => {
    const board = buildBoardFromMission(WIDE_MISSION);
    expect(Object.keys(board.doors)).toHaveLength(2);
    expect(board.doors[KEY_A]).toMatchObject({
      x1: 5,
      y1: 2,
      x2: 6,
      y2: 2,
      open: false,
      pair: KEY_B,
    });
    expect(board.doors[KEY_B]).toMatchObject({
      x1: 5,
      y1: 3,
      x2: 6,
      y2: 3,
      open: false,
      pair: KEY_A,
    });
    expect(getDoorGroupKeys(board.doors, KEY_B)).toEqual([KEY_A, KEY_B]);
    expect(getDoorGroupKeys(board.doors, KEY_A)).toEqual([KEY_A, KEY_B]);
    expect(getDoorGroupKeys(board.doors, 'inconnue')).toEqual([]);
  });

  it('calcule le second battant le long de l’arête, quel que soit le sens de saisie', () => {
    expect(getWideDoorTwinEdge(5, 2, 6, 2)).toEqual([5, 3, 6, 3]);
    expect(getWideDoorTwinEdge(6, 2, 5, 2)).toEqual([5, 3, 6, 3]);
    expect(getWideDoorTwinEdge(3, 4, 3, 5)).toEqual([4, 4, 4, 5]);
  });

  it('setDoorState applique le changement aux deux battants sans muter l’entrée', () => {
    const { doors } = buildBoardFromMission(WIDE_MISSION);
    const next = setDoorState(doors, KEY_B, { open: true });
    expect(next[KEY_A].open).toBe(true);
    expect(next[KEY_B].open).toBe(true);
    expect(doors[KEY_A].open).toBe(false);
    expect(setDoorState(doors, 'inconnue', { open: true })).toBe(doors);
  });

  it('laisse une porte simple inchangée par le jumelage', () => {
    const simple: Record<string, Door> = { k: { x1: 0, y1: 0, x2: 1, y2: 0, open: false } };
    expect(getDoorGroupKeys(simple, 'k')).toEqual(['k']);
    expect(setDoorState(simple, 'k', { open: true }).k.open).toBe(true);
  });
});

describe('Sas de 2 cases : actions du Ferrailleur', () => {
  it('ouvre et ferme les deux battants simultanément (clé principale ou jumelle)', () => {
    const s = withLead(started(), 5, 2, 1);
    const opened = dispatchGameAction(s, { type: 'TOGGLE_DOOR', doorKey: null }).state;
    expect(bothOpen(opened)).toEqual([true, true]);
    const closed = salvagerToggleDoor(opened, KEY_B).state;
    expect(bothOpen(closed)).toEqual([false, false]);
    // Une seule action payée pour la paire.
    expect(closed.salvagers.find((m) => m.id === 'm1')!.ap).toBe(
      RULES.salvagerAp - 2 * RULES.salvagerCosts.door,
    );
  });

  it('propose la paire une seule fois, avec ses deux battants', () => {
    const s = withLead(started(), 5, 2, 1);
    const m = s.salvagers.find((u) => u.id === 'm1')!;
    const choices = getActionableDoorsForSalvager(s, m);
    expect(choices).toHaveLength(1);
    expect(choices[0].key).toBe(KEY_A);
    expect(choices[0].members).toHaveLength(2);
    expect(choices[0].edgeCenter).toEqual({ x: 6, y: 3 });
    // Les cases des deux battants permettent de choisir la porte.
    expect(getActionableDoorsTouchingTile(s, m, 6, 3)).toHaveLength(1);
    // Le hit-test couvre toute la longueur du sas.
    expect(findHitActionableDoors(6, 2.5, choices)).toHaveLength(1);
    expect(findHitActionableDoors(6, 3.5, choices)).toHaveLength(1);
    expect(findHitActionableDoors(6, 3, choices)).toHaveLength(1);
  });

  it('refuse d’ouvrir la paire si l’un des battants touche une case en feu', () => {
    const base = withLead(started(), 5, 2, 1);
    const s: GameState = { ...base, fireTiles: { '6,3': true } };
    const m = s.salvagers.find((u) => u.id === 'm1')!;
    expect(getActionableDoorsForSalvager(s, m)).toHaveLength(0);
    expect(checkSalvagerAction(s, m, 'DOOR', { doorKey: KEY_A }).ok).toBe(false);
    // Fermer reste possible.
    const open: GameState = { ...s, doors: setDoorState(s.doors, KEY_A, { open: true }) };
    expect(getActionableDoorsForSalvager(open, m)).toHaveLength(1);
  });

  it('détruit les deux battants au corps-à-corps', () => {
    const s = withLead(started(), 5, 3, 1);
    const res = attackDoor(s, 'm1', KEY_B, { rng: makeRng([6]) });
    expect(res.state.doors[KEY_A]).toMatchObject({ open: true, destroyed: true });
    expect(res.state.doors[KEY_B]).toMatchObject({ open: true, destroyed: true });
    const miss = attackDoor(s, 'm1', KEY_B, { rng: makeRng([2]) });
    expect(bothOpen(miss.state)).toEqual([false, false]);
  });

  it('l’explosion de l’Autocanon ne lance qu’un dé pour la paire et la détruit entière', () => {
    const base = withLead(started(), 4, 2, 1);
    const s: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? m : { ...m, alive: false })),
    };
    const boom = explodeAutocannon(s, 'm1', { rng: makeRng([6]) });
    expect(boom.state.doors[KEY_A]).toMatchObject({ open: true, destroyed: true });
    expect(boom.state.doors[KEY_B]).toMatchObject({ open: true, destroyed: true });
    // Premier dé raté : le second (6) ne doit pas toucher l'autre battant.
    const dud = explodeAutocannon(s, 'm1', { rng: makeRng([1, 6, 6, 6]) });
    expect(bothOpen(dud.state)).toEqual([false, false]);
    expect(dud.state.doors[KEY_B].destroyed).toBeFalsy();
  });
});

describe('Sas de 2 cases : ligne de vue, déplacements, sections', () => {
  it('bloque la ligne de vue sur les deux battants quand il est fermé', () => {
    const s = started();
    expect(hasLineOfSight(s, 3, 2, 1, 9, 2, 12)).toBe(false);
    expect(hasLineOfSight(s, 3, 3, 1, 9, 3, 12)).toBe(false);
    expect(hasLineOfSight(s, 3, 2, 1, 9, 3, 12)).toBe(false);
    const open: GameState = { ...s, doors: setDoorState(s.doors, KEY_A, { open: true }) };
    expect(hasLineOfSight(open, 3, 2, 1, 9, 2, 12)).toBe(true);
    expect(hasLineOfSight(open, 3, 3, 1, 9, 3, 12)).toBe(true);
  });

  it('bloque le passage (BFS et voisins) sur les deux battants, diagonales comprises', () => {
    const s = started();
    expect(bfsPath(s, 4, 2, 8, 3, false)).toBeNull();
    expect(bfsPath(s, 4, 2, 8, 3, true)).not.toBeNull();
    const n52 = getStepNeighbors(s, 5, 2, false).map((n) => `${n.x},${n.y}`);
    expect(n52).not.toContain('6,2');
    expect(n52).not.toContain('6,3');
    const n53 = getStepNeighbors(s, 5, 3, true).find((n) => n.x === 6 && n.y === 3);
    expect(n53).toEqual({ x: 6, y: 3, door: true });

    const open: GameState = { ...s, doors: setDoorState(s.doors, KEY_B, { open: true }) };
    const path = bfsPath(open, 4, 2, 8, 3, false);
    expect(path).not.toBeNull();
    expect(getStepNeighbors(open, 5, 2, false).map((n) => `${n.x},${n.y}`)).toEqual(
      expect.arrayContaining(['6,2', '6,3']),
    );
  });

  it('fait payer l’ouverture une seule fois à l’IA de la Verdure en franchissant le sas', () => {
    const s = withLead(started(), 4, 2, 1);
    const onlyLead: GameState = {
      ...s,
      salvagers: s.salvagers.map((m) => (m.id === 'm1' ? m : { ...m, alive: false })),
    };
    const field = computeSalvagerDistanceField(onlyLead);
    const step = RULES.sporedCosts.step;
    const door = RULES.sporedCosts.door;
    // (5,2) -> (4,2) : 1 pas ; (6,2) et (6,3) : un franchissement de porte chacun, jamais deux.
    expect(fieldAt(field, 6, 2)).toBe(2 * step + door);
    expect(fieldAt(field, 6, 3)).toBe(2 * step + door);
    expect(fieldAt(field, 8, 3)).toBe(4 * step + door);
  });

  it('sépare les deux côtés du sas en sections distinctes', () => {
    const s = started();
    expect(sameSection(s, 5, 2, 6, 2)).toBe(false);
    expect(sameSection(s, 5, 3, 6, 3)).toBe(false);
    expect(sameSection(s, 5, 2, 5, 3)).toBe(true);
    expect(sameSection(s, 6, 2, 6, 3)).toBe(true);
    expect(computeSections(s.grid, s.doors)).toEqual(s.sections);
  });
});

/** Un pas d'IA, en levant comme `runAiTurnToCompletion` les fenêtres de réaction et de placement. */
function aiStep(s: GameState): { state: GameState; done: boolean } {
  let cur = s;
  if (cur.placement) cur = autoPlaceSpored(cur);
  if (cur.reaction) cur = passReaction(cur);
  return stepAiTurn(cur, { rng: () => 0.5 });
}

describe('Sas de 2 cases : IA de la Verdure', () => {
  it('un Sporulé au contact ouvre les deux battants et ne paie qu’une ouverture', () => {
    const lead = withLead(started(), 5, 2, 1);
    let s: GameState = initAiTurn({
      ...lead,
      spored: [
        { id: 's1', x: 6, y: 2, dir: 3, ap: RULES.sporedAp, actedThisTurn: false, alive: true },
      ],
    });
    let apBefore: number = RULES.sporedAp;
    for (let i = 0; i < 20 && !s.doors[KEY_A].open; i++) {
      apBefore = s.spored.find((u) => u.id === 's1')!.ap;
      s = aiStep(s).state;
      expect(s.doors[KEY_A].open).toBe(s.doors[KEY_B].open);
    }
    expect(bothOpen(s)).toEqual([true, true]);
    const st = s.spored.find((u) => u.id === 's1')!;
    expect(apBefore - st.ap).toBe(RULES.sporedCosts.door);
  });

  it('les battants restent toujours dans le même état pendant un tour adverse complet', () => {
    // Un écho révélé derrière le sas : les Sporulés l'ouvrent puis chargent.
    const base = withLead(started(), 3, 2, 1);
    let s: GameState = initAiTurn({
      ...base,
      blips: [{ id: 'b1', x: 7, y: 2, count: 2, alive: true }],
    });
    let opened = false;
    let done = false;
    for (let i = 0; i < 200 && !done; i++) {
      const res = aiStep(s);
      s = res.state;
      done = res.done && !s.placement;
      expect(s.doors[KEY_A].open).toBe(s.doors[KEY_B].open);
      expect(Boolean(s.doors[KEY_A].destroyed)).toBe(Boolean(s.doors[KEY_B].destroyed));
      opened ||= s.doors[KEY_A].open;
    }
    expect(done).toBe(true);
    expect(opened).toBe(true);
  });

  it('est déterministe à graine égale', () => {
    const base = withLead(started(), 2, 3, 1);
    const s: GameState = {
      ...base,
      spored: [
        { id: 's1', x: 9, y: 2, dir: 3, ap: RULES.sporedAp, actedThisTurn: false, alive: true },
      ],
    };
    const a = runAiTurnToCompletion(s, { rng: makeRng([4, 2, 6, 3, 5, 1], 3) });
    const b = runAiTurnToCompletion(s, { rng: makeRng([4, 2, 6, 3, 5, 1], 3) });
    expect(JSON.stringify(a.state.doors)).toBe(JSON.stringify(b.state.doors));
    expect(JSON.stringify(a.state.spored)).toBe(JSON.stringify(b.state.spored));
    expect(a.state.doors[KEY_A].open).toBe(a.state.doors[KEY_B].open);
  });
});

describe('Sas de 2 cases : rendu groupé', () => {
  it('groupDoorsForRender ne donne qu’un vantail de 2 cases par sas', () => {
    const { doors } = buildBoardFromMission({ ...WIDE_MISSION, doors: [[10, 2, 11, 2]] });
    const groups = groupDoorsForRender(doors);
    expect(groups).toHaveLength(2);
    const wide = groups.find((g) => g.span === 2)!;
    expect(wide.key).toBe(KEY_A);
    expect(wide.keys).toEqual([KEY_A, KEY_B]);
    expect(wide.door).toBe(doors[KEY_A]);
    const simple = groups.find((g) => g.span === 1)!;
    expect(simple.key).toBe(getEdgeKey(10, 2, 11, 2));
    // L'ordre des clés n'influe pas sur le résultat.
    const reversed = Object.fromEntries(Object.entries(doors).reverse());
    expect(
      groupDoorsForRender(reversed)
        .map((g) => g.key)
        .sort(),
    ).toEqual(groups.map((g) => g.key).sort());
  });
});

describe('Sas de 2 cases : validation des missions générées', () => {
  it('accepte des sas valides et compte chaque sas comme une porte', () => {
    const mission: MissionDef = { ...buildProceduralMission(3), wideDoors: undefined };
    const res = validateGeneratedMission(mission);
    const withWide: MissionDef = { ...mission, wideDoors: [] };
    expect(validateGeneratedMission(withWide).metrics.doorCount).toBe(res.metrics.doorCount);
    const wide = validateGeneratedMission(WIDE_MISSION);
    expect(wide.metrics.doorCount).toBe(1);
    expect(wide.violations.filter((v) => v.includes('sas large'))).toEqual([]);
  });

  it('refuse un sas dont un battant est sur un mur, non adjacent ou en double', () => {
    const onWall = validateGeneratedMission({ ...WIDE_MISSION, wideDoors: [[5, 3, 6, 3]] });
    expect(onWall.violations.some((v) => v.startsWith('second battant de sas large sur mur'))).toBe(
      true,
    );
    const notAdj = validateGeneratedMission({ ...WIDE_MISSION, wideDoors: [[5, 2, 7, 2]] });
    expect(notAdj.violations.some((v) => v.startsWith('sas large non adjacente'))).toBe(true);
    const dup = validateGeneratedMission({ ...WIDE_MISSION, doors: [[5, 3, 6, 3]] });
    expect(dup.violations.some((v) => v.includes('en double'))).toBe(true);
  });
});
