import { describe, expect, it } from 'vitest';
import { initAiTurn } from '../../game/ai';
import {
  applyGameAction,
  createInitialState,
  salvagerGuard,
  salvagerOverwatch,
  salvagerToggleDoor,
  startMission,
} from '../../game/engine';
import { LOADOUT_ORDER } from '../../game/squad';
import {
  ROLE_WEAPON_ACCENT,
  computeSalvagerLocatorSegment,
  getVisibleControlIds,
} from '../../utils/uxHelpers';
import { RoleWeaponIcon } from '../RoleWeaponIcon';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

const fixedRng = () => 0.5;

describe('dynamic filtering of tactical buttons (getVisibleControlIds)', () => {
  it('shows door/breach when facing a closed door, and hides fire/door when in an empty corridor without targets', () => {
    const m1 = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: fixedRng,
    }).state;
    // Lask démarre en (4,8) face à la porte fermée (4,8)|(5,8), avec 4 PA et 4 PC
    const atClosedDoor = getVisibleControlIds(m1, false);
    expect(atClosedDoor.has('door')).toBe(true);
    expect(atClosedDoor.has('attack-door')).toBe(true);
    expect(atClosedDoor.has('fire')).toBe(false); // aucun Sporulé visible -> Tirer masqué !
    expect(atClosedDoor.has('overwatch')).toBe(true);
    expect(atClosedDoor.has('guard')).toBe(true);
    expect(atClosedDoor.has('reroll-cp')).toBe(false); // PC fixes : plus de relance
    expect(atClosedDoor.has('spend-cp')).toBe(true);
    expect(atClosedDoor.has('undo')).toBe(false); // canUndo=false -> bouton Annuler masqué
    expect(atClosedDoor.has('ladder')).toBe(false); // pas d'échelle -> masqué

    // Une fois la porte ouverte et Lask reculé loin des portes sans cible visible (2,8) : ni Porte ni Tirer
    const opened = salvagerToggleDoor(m1, null).state;
    const openCorridor = {
      ...opened,
      cp: 0,
      salvagers: opened.salvagers.map((u, i) => (i === 0 ? { ...u, x: 2, y: 8, ap: 3 } : u)),
    };
    const inOpenCorridor = getVisibleControlIds(openCorridor, true);
    expect(inOpenCorridor.has('door')).toBe(false);
    expect(inOpenCorridor.has('fire')).toBe(false);
    expect(inOpenCorridor.has('spend-cp')).toBe(false); // 0 PC -> +1 PA masqué
    expect(inOpenCorridor.has('undo')).toBe(true);
  });

  it('never shows Overwatch on Torch Purger, Shears or Ram, and hides Overwatch/Guard once already active', () => {
    const m1 = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: fixedRng,
    }).state;

    // Zora (m2, Chalumeau Purgeur) : Alerte toujours masquée, Chalumeau affiché
    const zoraSelected = applyGameAction(m1, { type: 'SELECT_SALVAGER', salvagerId: 'm2' }).state;
    const zoraBtns = getVisibleControlIds(zoraSelected, false);
    expect(zoraBtns.has('overwatch')).toBe(false);
    expect(zoraBtns.has('fire')).toBe(true);

    // Doubles Cisailles (Mission II, m2) sans ennemi au contact : ni Tirer ni Alerte
    const m2 = startMission(createInitialState(1, REFERENCE_MISSIONS[1]), 1, false, {
      rng: fixedRng,
    }).state;
    const shearsSelected = applyGameAction(m2, { type: 'SELECT_SALVAGER', salvagerId: 'm2' }).state;
    const shearsBtns = getVisibleControlIds(shearsSelected, false);
    expect(shearsBtns.has('overwatch')).toBe(false);
    expect(shearsBtns.has('fire')).toBe(false);

    // Dès que l'Alerte ou la Garde est activée, son bouton disparaît
    const overwatchOn = salvagerOverwatch(m1).state;
    expect(getVisibleControlIds(overwatchOn, false).has('overwatch')).toBe(false);
    const guardOn = salvagerGuard(overwatchOn).state;
    expect(getVisibleControlIds(guardOn, false).has('guard')).toBe(false);
  });

  it('hides all Salvager buttons during the Spored turn (outside reactions) and shows only skip-ai', () => {
    const m1 = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: fixedRng,
    }).state;
    const sporedTurn = initAiTurn(m1);
    const btns = getVisibleControlIds(sporedTurn, true);
    expect(Array.from(btns)).toEqual(['skip-ai']);
  });

  it('shows CEM Operator powers only when usable (hides Analyze at 0 cpSpent and all powers after use)', () => {
    // Contrat III : Gordo (m3) est Opérateur CEM
    const m3 = startMission(createInitialState(2, REFERENCE_MISSIONS[2]), 2, false, {
      rng: fixedRng,
    }).state;
    const cemState = applyGameAction(m3, { type: 'SELECT_SALVAGER', salvagerId: 'm3' }).state;

    const initialCemBtns = getVisibleControlIds(cemState, false);
    expect(initialCemBtns.has('cem-analyze')).toBe(false); // cpSpent = 0
    expect(initialCemBtns.has('cem-barrier')).toBe(true);
    expect(initialCemBtns.has('cem-surge')).toBe(true);
    expect(initialCemBtns.has('cem-surge-section')).toBe(true);

    const afterSpentCp = { ...cemState, cpSpent: 1 };
    expect(getVisibleControlIds(afterSpentCp, false).has('cem-analyze')).toBe(true);

    const afterCemUsed = { ...afterSpentCp, cemUsed: true };
    const usedBtns = getVisibleControlIds(afterCemUsed, false);
    expect(usedBtns.has('cem-analyze')).toBe(false);
    expect(usedBtns.has('cem-barrier')).toBe(false);
    expect(usedBtns.has('cem-surge')).toBe(false);
  });
});

describe('RoleWeaponIcon SVG emblems and Salvager locator dashed segment', () => {
  it('renders a distinct SVG weapon icon element and accent color for every LoadoutId', () => {
    for (const loadout of LOADOUT_ORDER) {
      expect(ROLE_WEAPON_ACCENT[loadout]).toMatch(/^text-/);
      const el = RoleWeaponIcon({ loadout });
      expect(el).toBeTruthy();
      expect(el.type).toBe('svg');
      expect(el.props['data-weapon-icon']).toBe(loadout);
    }
  });

  it('computes exact dashed line coordinates from SquadBar chip edge to Salvager canvas tile', () => {
    // Grille 20×16, tuiles 40×40 px + bordure 1px -> canvasRect 802×642 en (50, 60)
    const canvasRect = { left: 50, top: 60, width: 802, height: 642 };
    // Puce dans la barre latérale droite en (900, 140), taille 56×50
    const chipRect = { left: 900, top: 140, width: 56, height: 50 };

    // Ferrailleur en (4, 8) -> centre de case = (50 + 1 + 4.5*40, 60 + 1 + 8.5*40) = (231, 401)
    const seg = computeSalvagerLocatorSegment(chipRect, canvasRect, 20, 16, 4, 8, 1);
    expect(seg).not.toBeNull();
    expect(seg!.x2).toBe(231);
    expect(seg!.y2).toBe(401);
    // Point d'attache sur le bord gauche/bas de la puce (le plus proche de la cible)
    expect(seg!.x1).toBe(900);
    expect(seg!.y1).toBe(190);
    expect(seg!.targetRadius).toBeGreaterThanOrEqual(13);

    // Dimensions dégénérées -> null
    expect(computeSalvagerLocatorSegment(chipRect, canvasRect, 0, 16, 4, 8)).toBeNull();
  });
});
