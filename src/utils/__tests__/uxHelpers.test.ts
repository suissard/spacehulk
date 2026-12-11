import { describe, expect, it } from 'vitest';
import {
  findHitActionableDoors,
  getActionableDoorsForSalvager,
  getEdgeKey,
} from '../../game/board';
import { getTorchBlastTiles } from '../../game/combat';
import {
  createInitialState,
  dispatchGameAction,
  handleCanvasClick,
  startMission,
} from '../../game/engine';
import { getProceduralMission } from '../../game/missions';
import type { GameState } from '../../game/types';
import {
  explainActionUnavailable,
  explainCanvasClick,
  formatSalvagerWeapon,
  getBoxRetrievalFocus,
  getFiringArcTiles,
  getObjectiveSummary,
  getSalvagerStatusInfo,
  getSquadRemainingAp,
  toggleControlAccordion,
} from '../uxHelpers';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

const fixedRng = () => 0.5;

function makeMissionState(missionIndex = 0): GameState {
  const mission = REFERENCE_MISSIONS[missionIndex];
  return startMission(
    createInitialState(missionIndex, mission),
    missionIndex,
    true,
    {
      rng: fixedRng,
    },
    mission,
  ).state;
}

describe('uxHelpers: presentation and feedback diagnostics', () => {
  it('formats torch ammo dynamically and preserves standard weapons', () => {
    const state = makeMissionState(0);
    const lask = state.salvagers[0];
    const zora = state.salvagers[1];

    expect(formatSalvagerWeapon(lask)).toBe('Rivetier + Découpeur Plasma');
    expect(formatSalvagerWeapon(zora)).toBe('Chalumeau (6/6)');
    expect(formatSalvagerWeapon({ ...zora, ammo: 2 })).toBe('Chalumeau (2/6)');
  });

  it('produces distinct accessible canvas symbols and tones for each Salvager status', () => {
    const state = makeMissionState(0);
    const base = state.salvagers[0];

    const jammed = getSalvagerStatusInfo({ ...base, jammed: true });
    const ow = getSalvagerStatusInfo({ ...base, overwatch: true });
    const guard = getSalvagerStatusInfo({ ...base, guard: true });
    const box = getSalvagerStatusInfo({ ...base, hasBlackBox: true });
    const spent = getSalvagerStatusInfo({ ...base, ap: 0 });
    const ready = getSalvagerStatusInfo(base);

    expect(jammed.canvasSymbol).toBe('!');
    expect(ow.canvasSymbol).toBe('A');
    expect(guard.canvasSymbol).toBe('G');
    expect(box.canvasSymbol).toBe('B');
    expect(
      new Set([jammed.canvasSymbol, ow.canvasSymbol, guard.canvasSymbol, box.canvasSymbol]).size,
    ).toBe(4);
    expect(spent.tone).toBe('spent');
    expect(ready.tone).toBe('ready');
  });

  it('computes squad remaining AP across living Salvagers only', () => {
    const state = makeMissionState(0);
    expect(getSquadRemainingAp(state)).toBe(20);

    const modified: GameState = {
      ...state,
      salvagers: state.salvagers.map((m, idx) =>
        idx === 0 ? { ...m, ap: 1 } : idx === 1 ? { ...m, alive: false, ap: 4 } : m,
      ),
    };
    expect(getSquadRemainingAp(modified)).toBe(13);
  });

  it('summarizes dynamic contract objectives for all four win types', () => {
    const m1 = makeMissionState(0);
    expect(getObjectiveSummary(m1)).toContain('Purger');

    const m2 = { ...makeMissionState(1), kills: 4 };
    expect(getObjectiveSummary(m2)).toBe('Sporulés : 4/10');

    const m3 = makeMissionState(2);
    expect(getObjectiveSummary(m3)).toContain('Boîte Noire');
    const m3Carrying: GameState = {
      ...m3,
      salvagers: m3.salvagers.map((m, i) => (i === 0 ? { ...m, hasBlackBox: true } : m)),
    };
    expect(getObjectiveSummary(m3Carrying)).toContain('Extraire balise (L)');

    const m4 = { ...makeMissionState(3), turn: 3 };
    expect(getObjectiveSummary(m4)).toBe('Survivre : Tour 3/6');
  });

  it('computes firing arc tiles and 3x3 torch blast preview respecting walls and doors', () => {
    const base = makeMissionState(0);
    // Devant Lask (4,8), la porte (4,8)|(5,8) est fermée -> 0 case visible au-delà
    expect(getFiringArcTiles(base, base.salvagers[0]).length).toBe(0);

    const doorKey = getEdgeKey(4, 8, 5, 8);
    const opened: GameState = {
      ...base,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
    };
    const arcTiles = getFiringArcTiles(opened, opened.salvagers[0]);
    expect(arcTiles.some((t) => t.x === 5 && t.y === 8)).toBe(true);
    expect(arcTiles.some((t) => t.x === 6 && t.y === 7)).toBe(true);

    // Zone 3x3 autour de la Baie des Réacteurs (15,1) -> toutes les 9 cases sont praticables
    const blast = getTorchBlastTiles(base, 15, 1);
    expect(blast.length).toBe(9);
  });

  it('explains invalid canvas clicks concretely and accepts valid actions', () => {
    const base = makeMissionState(0);
    // Clic sur un autre Ferrailleur -> accepté
    expect(explainCanvasClick(base, 3, 8)).toEqual({ accepted: true, reason: null });

    // Clic sur un sas fermé juste devant Lask (4,8) -> (5,8) -> accepté
    expect(explainCanvasClick(base, 5, 8)).toEqual({ accepted: true, reason: null });

    // Clic sur une cloison (mur) -> refus explicite
    const wallDiag = explainCanvasClick(base, 0, 0);
    expect(wallDiag.accepted).toBe(false);
    expect(wallDiag.reason).toContain('Cloison');

    // Clic sur un Sporulé hors arc frontal -> demande de pivoter
    const withRearSpored: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, i) => (i === 0 ? { ...m, x: 6, y: 8, dir: 1 } : m)),
      spored: [{ id: 's1', x: 6, y: 9, dir: 0, ap: 6, actedThisTurn: false, alive: true }],
    };
    const rearDiag = explainCanvasClick(withRearSpored, 6, 9);
    expect(rearDiag.accepted).toBe(false);
    expect(rearDiag.reason).toContain('Pivotez');

    // Clic pendant la phase Sporulée -> indique de patienter
    const aiPhaseDiag = explainCanvasClick({ ...base, phase: 'SPORED' }, 5, 8);
    expect(aiPhaseDiag.accepted).toBe(false);
    expect(aiPhaseDiag.reason).toContain('Sporulée');
  });

  it('explains why tactical buttons are unavailable', () => {
    const base = makeMissionState(0);
    const lask = base.salvagers[0];
    const zora = base.salvagers[1];

    expect(explainActionUnavailable('FWD', base, lask)).toContain('Sas fermé');
    expect(explainActionUnavailable('OVERWATCH', base, zora)).toContain('Chalumeau');
    expect(explainActionUnavailable('FIRE', base, lask)).toContain('Aucun Sporulé');
    expect(explainActionUnavailable('SPEND_CP', { ...base, cp: 0 }, lask)).toContain(
      'Points de Commandement',
    );
    expect(explainActionUnavailable('FIRE', base, { ...lask, jammed: true, ap: 0 })).toContain(
      'désenrayer',
    );
  });
});

describe('explainCanvasClick ↔ handleCanvasClick', () => {
  it('accepte un clic seulement quand le moteur exécute une action', () => {
    const base = makeMissionState(0);
    // Sporulé juste devant Lask, derrière le sas fermé : le clic ouvre le sas.
    const behindDoor: GameState = {
      ...base,
      spored: [{ id: 's1', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };
    expect(explainCanvasClick(behindDoor, 5, 8).accepted).toBe(true);
    const res = handleCanvasClick(behindDoor, 5, 8, { rng: fixedRng });
    expect(res.state.doors[getEdgeKey(4, 8, 5, 8)].open).toBe(true);

    for (let y = 0; y < base.rows; y++) {
      for (let x = 0; x < base.cols; x++) {
        const diag = explainCanvasClick(behindDoor, x, y);
        const changed = handleCanvasClick(behindDoor, x, y, { rng: fixedRng }).state !== behindDoor;
        if (diag.accepted) expect(changed).toBe(true);
      }
    }
  });
});

describe('toggleControlAccordion', () => {
  it('opens a closed group, collapses the previous one on switch, and folds when clicked twice', () => {
    expect(toggleControlAccordion(null, 'combat')).toBe('combat');
    expect(toggleControlAccordion('combat', 'equipment')).toBe('equipment');
    expect(toggleControlAccordion('equipment', 'combat')).toBe('combat');
    expect(toggleControlAccordion('combat', 'combat')).toBeNull();
  });
});

describe('BOX_RETRIEVAL extraction zone and focus transitions', () => {
  it('defines extractionZone on missions requiring extraction (BOX_RETRIEVAL, DEFEND, or distant extraction)', () => {
    for (const m of REFERENCE_MISSIONS) {
      if (m.winType === 'BOX_RETRIEVAL') {
        expect(m.extractionZone).toBeDefined();
        expect(m.extractionZone!.length).toBeGreaterThan(0);
        for (const p of m.extractionZone!) {
          expect(m.map[p.y][p.x]).toBe(4);
        }
      } else {
        expect(m.extractionZone).toBeUndefined();
      }
    }

    let seenBoxProcedural = 0;
    let seenDefendProcedural = 0;
    let seenOtherProcedural = 0;
    for (let n = 1; n <= 30; n++) {
      const pm = getProceduralMission(n);
      if (pm.winType === 'BOX_RETRIEVAL' || pm.winType === 'DEFEND' || pm.isExtractionAtEntry === false) {
        if (pm.winType === 'BOX_RETRIEVAL') seenBoxProcedural++;
        if (pm.winType === 'DEFEND') seenDefendProcedural++;
        expect(pm.extractionZone).toBeDefined();
        expect(pm.extractionZone!.length).toBeGreaterThan(0);
        for (const p of pm.extractionZone!) {
          expect(pm.map[p.y][p.x]).toBe(4);
        }
      } else {
        seenOtherProcedural++;
        expect(pm.extractionZone).toBeUndefined();
      }
    }
    expect(seenBoxProcedural).toBeGreaterThan(0);
    expect(seenDefendProcedural).toBeGreaterThan(0);
    expect(seenOtherProcedural).toBeGreaterThan(0);
  });

  it('switches visual focus from Black Box pickup to extraction zone delivery when carried', () => {
    const m1 = makeMissionState(0);
    expect(getBoxRetrievalFocus(m1)).toEqual({ kind: 'NONE' });

    const m3 = makeMissionState(2);
    const beforePickup = getBoxRetrievalFocus(m3);
    expect(beforePickup.kind).toBe('PICKUP_BOX');
    if (beforePickup.kind === 'PICKUP_BOX') {
      expect(beforePickup.blackBoxPos).toEqual(m3.blackBoxPos);
      expect(beforePickup.extractionZone.length).toBe(6);
    }

    const carrying: GameState = {
      ...m3,
      blackBoxPos: null,
      salvagers: m3.salvagers.map((m, idx) => (idx === 0 ? { ...m, hasBlackBox: true } : m)),
    };
    const afterPickup = getBoxRetrievalFocus(carrying);
    expect(afterPickup.kind).toBe('DELIVER_BOX');
    if (afterPickup.kind === 'DELIVER_BOX') {
      expect(afterPickup.carrierId).toBe(m3.salvagers[0].id);
      expect(afterPickup.extractionZone.length).toBe(6);
    }
    expect(getObjectiveSummary(carrying)).toContain('Porter la Boîte Noire vers le sas');
  });
});

describe('actionable doors enumeration, directional labels, hit-testing and targeted toggle', () => {
  it('returns 0, 1, or multiple actionable doors with directional labels and respects AP / destroyed / fire rules', () => {
    const base = makeMissionState(0);
    // Lask est en (4,8) face à l'Est (dir=1) : 1 porte devant lui (4,8)|(5,8)
    const oneDoor = getActionableDoorsForSalvager(base, base.salvagers[0]);
    expect(oneDoor).toHaveLength(1);
    expect(oneDoor[0].key).toBe(getEdgeKey(4, 8, 5, 8));
    expect(oneDoor[0].label).toBe("Sas à l'est");
    expect(oneDoor[0].actionLabel).toBe('Ouvrir');
    expect(oneDoor[0].edgeCenter).toEqual({ x: 5, y: 8.5 });

    // 0 PA -> 0 porte actionnable
    const noAp = getActionableDoorsForSalvager(base, { ...base.salvagers[0], ap: 0 });
    expect(noAp).toHaveLength(0);

    // Porte tournée dos au sas (Ouest, dir=3) -> 0 sas dans l'arc frontal
    const facingAway = getActionableDoorsForSalvager(base, { ...base.salvagers[0], dir: 3 });
    expect(facingAway).toHaveLength(0);

    // Porte détruite ou fermée contre le feu -> exclue
    const frontKey = getEdgeKey(4, 8, 5, 8);
    const destroyedState: GameState = {
      ...base,
      doors: {
        ...base.doors,
        [frontKey]: { ...base.doors[frontKey], destroyed: true, open: true },
      },
    };
    expect(getActionableDoorsForSalvager(destroyedState, destroyedState.salvagers[0])).toHaveLength(
      0,
    );

    const fireState: GameState = {
      ...base,
      fireTiles: { '5,8': true },
    };
    expect(getActionableDoorsForSalvager(fireState, fireState.salvagers[0])).toHaveLength(0);

    // Plusieurs sas dans l'arc frontal (Est, Nord-Est, Sud-Est)
    const neKey = getEdgeKey(5, 8, 5, 7);
    const seKey = getEdgeKey(5, 8, 5, 9);
    const multiState: GameState = {
      ...base,
      doors: {
        ...base.doors,
        [neKey]: { x1: 5, y1: 8, x2: 5, y2: 7, open: true },
        [seKey]: { x1: 5, y1: 8, x2: 5, y2: 9, open: false },
      },
    };
    const multiDoors = getActionableDoorsForSalvager(multiState, multiState.salvagers[0]);
    expect(multiDoors).toHaveLength(3);
    expect(multiDoors.map((d) => d.key)).toEqual([frontKey, neKey, seKey]);
    expect(multiDoors.map((d) => d.label)).toEqual([
      "Sas à l'est",
      'Sas au nord-est',
      'Sas au sud-est',
    ]);
    expect(multiDoors.map((d) => d.actionLabel)).toEqual(['Ouvrir', 'Fermer', 'Ouvrir']);
  });

  it('toggles only the chosen door and resolves edge hit-testing & ambiguous tile clicks', () => {
    const base = makeMissionState(0);
    const frontKey = getEdgeKey(4, 8, 5, 8);
    const neKey = getEdgeKey(5, 8, 5, 7);
    const seKey = getEdgeKey(5, 8, 5, 9);

    const multiState: GameState = {
      ...base,
      doors: {
        ...base.doors,
        [frontKey]: { ...base.doors[frontKey], open: true },
        [neKey]: { x1: 5, y1: 8, x2: 5, y2: 7, open: false },
        [seKey]: { x1: 5, y1: 8, x2: 5, y2: 9, open: false },
      },
    };

    const doors = getActionableDoorsForSalvager(multiState, multiState.salvagers[0]);
    const chosen = doors.find((d) => d.key === seKey)!;
    expect(chosen).toBeDefined();

    // Hit-test exact sur l'arête dessinée du sas sud-est (5.5, 9.0)
    const edgeHits = findHitActionableDoors(chosen.edgeCenter.x, chosen.edgeCenter.y, doors);
    expect(edgeHits).toHaveLength(1);
    expect(edgeHits[0].key).toBe(seKey);

    // L'action appliquée avec doorKey ouvre uniquement le sas choisi
    const after = dispatchGameAction(multiState, {
      type: 'TOGGLE_DOOR',
      doorKey: chosen.key,
    }).state;
    expect(after.doors[seKey].open).toBe(true);
    expect(after.doors[neKey].open).toBe(false);
    expect(after.doors[frontKey].open).toBe(true);

    // Clic sur une case bordée par plusieurs sas (5,7) quand le Ferrailleur ne peut pas s'y déplacer
    // (ex: 1 PA restant : assez pour ouvrir un sas, pas pour entrer) -> propose le choix sans refus muet
    const blockedState: GameState = {
      ...multiState,
      doors: {
        ...multiState.doors,
        [frontKey]: { ...multiState.doors[frontKey], open: false },
      },
      salvagers: multiState.salvagers.map((u, idx) => (idx === 0 ? { ...u, ap: 1 } : u)),
    };
    const diag = explainCanvasClick(blockedState, 5, 7);
    expect(diag.reason).toBeNull();
    expect(diag.doorChoices?.some((d) => d.key === neKey)).toBe(true);
  });
});
