import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { getFlamerBlastTiles } from '../../game/combat';
import { createInitialState, handleCanvasClick, startMission } from '../../game/engine';
import { CLASSIC_MISSIONS, getProceduralMission } from '../../game/missions';
import type { GameState } from '../../game/types';
import {
  explainActionUnavailable,
  explainCanvasClick,
  formatMarineWeapon,
  getCatRetrievalFocus,
  getFiringArcTiles,
  getMarineStatusInfo,
  getObjectiveSummary,
  getSquadRemainingAp,
  toggleControlAccordion,
} from '../uxHelpers';

const fixedRng = () => 0.5;

function makeMissionState(missionIndex = 0): GameState {
  return startMission(createInitialState(missionIndex), missionIndex, true, {
    rng: fixedRng,
  }).state;
}

describe('uxHelpers: presentation and feedback diagnostics', () => {
  it('formats flamer ammo dynamically and preserves standard weapons', () => {
    const state = makeMissionState(0);
    const lorenzo = state.marines[0];
    const zael = state.marines[1];

    expect(formatMarineWeapon(lorenzo)).toBe('Fulgurant + Épée Énergétique');
    expect(formatMarineWeapon(zael)).toBe('Lance-Flammes (6/6)');
    expect(formatMarineWeapon({ ...zael, ammo: 2 })).toBe('Lance-Flammes (2/6)');
  });

  it('produces distinct accessible canvas symbols and tones for each Marine status', () => {
    const state = makeMissionState(0);
    const base = state.marines[0];

    const jammed = getMarineStatusInfo({ ...base, jammed: true });
    const ow = getMarineStatusInfo({ ...base, overwatch: true });
    const guard = getMarineStatusInfo({ ...base, guard: true });
    const cat = getMarineStatusInfo({ ...base, hasCat: true });
    const spent = getMarineStatusInfo({ ...base, ap: 0 });
    const ready = getMarineStatusInfo(base);

    expect(jammed.canvasSymbol).toBe('!');
    expect(ow.canvasSymbol).toBe('A');
    expect(guard.canvasSymbol).toBe('G');
    expect(cat.canvasSymbol).toBe('C');
    expect(new Set([jammed.canvasSymbol, ow.canvasSymbol, guard.canvasSymbol, cat.canvasSymbol]).size).toBe(4);
    expect(spent.tone).toBe('spent');
    expect(ready.tone).toBe('ready');
  });

  it('computes squad remaining AP across living Marines only', () => {
    const state = makeMissionState(0);
    expect(getSquadRemainingAp(state)).toBe(20);

    const modified: GameState = {
      ...state,
      marines: state.marines.map((m, idx) =>
        idx === 0 ? { ...m, ap: 1 } : idx === 1 ? { ...m, alive: false, ap: 4 } : m,
      ),
    };
    expect(getSquadRemainingAp(modified)).toBe(13);
  });

  it('summarizes dynamic mission objectives for all four win types', () => {
    const m1 = makeMissionState(0);
    expect(getObjectiveSummary(m1)).toContain('Purger');

    const m2 = { ...makeMissionState(1), kills: 4 };
    expect(getObjectiveSummary(m2)).toBe('Xenos : 4/10');

    const m3 = makeMissionState(2);
    expect(getObjectiveSummary(m3)).toContain('C.A.T.');
    const m3Carrying: GameState = {
      ...m3,
      marines: m3.marines.map((m, i) => (i === 0 ? { ...m, hasCat: true } : m)),
    };
    expect(getObjectiveSummary(m3Carrying)).toContain('Extraire C.A.T. (L)');

    const m4 = { ...makeMissionState(3), turn: 3 };
    expect(getObjectiveSummary(m4)).toBe('Survivre : Tour 3/6');
  });

  it('computes firing arc tiles and 3x3 flamer blast preview respecting walls and doors', () => {
    const base = makeMissionState(0);
    // Devant Lorenzo (4,8), la porte (4,8)|(5,8) est fermée -> 0 case visible au-delà
    expect(getFiringArcTiles(base, base.marines[0]).length).toBe(0);

    const doorKey = getEdgeKey(4, 8, 5, 8);
    const opened: GameState = {
      ...base,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
    };
    const arcTiles = getFiringArcTiles(opened, opened.marines[0]);
    expect(arcTiles.some((t) => t.x === 5 && t.y === 8)).toBe(true);
    expect(arcTiles.some((t) => t.x === 6 && t.y === 7)).toBe(true);

    // Zone 3x3 autour de la Salle de Contrôle (15,1) -> toutes les 9 cases sont praticables
    const blast = getFlamerBlastTiles(base, 15, 1);
    expect(blast.length).toBe(9);
  });

  it('explains invalid canvas clicks concretely and accepts valid actions', () => {
    const base = makeMissionState(0);
    // Clic sur un autre Marine -> accepté
    expect(explainCanvasClick(base, 3, 8)).toEqual({ accepted: true, reason: null });

    // Clic sur une porte fermée juste devant Lorenzo (4,8) -> (5,8) -> accepté
    expect(explainCanvasClick(base, 5, 8)).toEqual({ accepted: true, reason: null });

    // Clic sur une cloison (mur) -> refus explicite
    const wallDiag = explainCanvasClick(base, 0, 0);
    expect(wallDiag.accepted).toBe(false);
    expect(wallDiag.reason).toContain('Cloison');

    // Clic sur un Genestealer hors arc frontal -> demande de pivoter
    const withRearStealer: GameState = {
      ...base,
      marines: base.marines.map((m, i) => (i === 0 ? { ...m, x: 6, y: 8, dir: 1 } : m)),
      stealers: [{ id: 's1', x: 6, y: 9, dir: 0, ap: 6, actedThisTurn: false, alive: true }],
    };
    const rearDiag = explainCanvasClick(withRearStealer, 6, 9);
    expect(rearDiag.accepted).toBe(false);
    expect(rearDiag.reason).toContain('Pivotez');

    // Clic pendant la phase Genestealer -> indique de patienter
    const aiPhaseDiag = explainCanvasClick({ ...base, phase: 'STEALERS' }, 5, 8);
    expect(aiPhaseDiag.accepted).toBe(false);
    expect(aiPhaseDiag.reason).toContain('Genestealer');
  });

  it('explains why tactical buttons are unavailable', () => {
    const base = makeMissionState(0);
    const lorenzo = base.marines[0];
    const zael = base.marines[1];

    expect(explainActionUnavailable('FWD', base, lorenzo)).toContain('Porte fermée');
    expect(explainActionUnavailable('OVERWATCH', base, zael)).toContain('Lance-Flammes');
    expect(explainActionUnavailable('FIRE', base, lorenzo)).toContain('Aucun Genestealer');
    expect(explainActionUnavailable('SPEND_CP', { ...base, cp: 0 }, lorenzo)).toContain('Points de Commandement');
    expect(
      explainActionUnavailable('FIRE', base, { ...lorenzo, jammed: true, ap: 0 }),
    ).toContain('désenrayer');
  });
});

describe('explainCanvasClick ↔ handleCanvasClick', () => {
  it('accepte un clic seulement quand le moteur exécute une action', () => {
    const base = makeMissionState(0);
    // Genestealer juste devant Lorenzo, derrière la porte fermée : le clic ouvre la porte.
    const behindDoor: GameState = {
      ...base,
      stealers: [{ id: 's1', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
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

describe('CAT_RETRIEVAL extraction zone and focus transitions', () => {
  it('defines extractionZone on classic and procedural CAT_RETRIEVAL missions only', () => {
    for (const m of CLASSIC_MISSIONS) {
      if (m.winType === 'CAT_RETRIEVAL') {
        expect(m.extractionZone).toBeDefined();
        expect(m.extractionZone!.length).toBeGreaterThan(0);
        for (const p of m.extractionZone!) {
          expect(m.map[p.y][p.x]).toBe(4);
        }
      } else {
        expect(m.extractionZone).toBeUndefined();
      }
    }

    let seenCatProcedural = 0;
    let seenOtherProcedural = 0;
    for (let n = 1; n <= 30; n++) {
      const pm = getProceduralMission(n);
      if (pm.winType === 'CAT_RETRIEVAL') {
        seenCatProcedural++;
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
    expect(seenCatProcedural).toBeGreaterThan(0);
    expect(seenOtherProcedural).toBeGreaterThan(0);
  });

  it('switches visual focus from C.A.T. pickup to extraction zone delivery when carried', () => {
    const m1 = makeMissionState(0);
    expect(getCatRetrievalFocus(m1)).toEqual({ kind: 'NONE' });

    const m3 = makeMissionState(2);
    const beforePickup = getCatRetrievalFocus(m3);
    expect(beforePickup.kind).toBe('PICKUP_CAT');
    if (beforePickup.kind === 'PICKUP_CAT') {
      expect(beforePickup.catPos).toEqual(m3.catPos);
      expect(beforePickup.extractionZone.length).toBe(6);
    }

    const carrying: GameState = {
      ...m3,
      catPos: null,
      marines: m3.marines.map((m, idx) => (idx === 0 ? { ...m, hasCat: true } : m)),
    };
    const afterPickup = getCatRetrievalFocus(carrying);
    expect(afterPickup.kind).toBe('DELIVER_CAT');
    if (afterPickup.kind === 'DELIVER_CAT') {
      expect(afterPickup.carrierId).toBe(m3.marines[0].id);
      expect(afterPickup.extractionZone.length).toBe(6);
    }
    expect(getObjectiveSummary(carrying)).toContain('Porter le C.A.T. vers la zone');
  });
});
