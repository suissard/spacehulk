import { describe, expect, it } from 'vitest';
import { initAiTurn } from '../../game/ai';
import {
  applyGameAction,
  createInitialState,
  marineGuard,
  marineOverwatch,
  marineToggleDoor,
  startMission,
} from '../../game/engine';
import { LOADOUT_ORDER } from '../../game/squad';
import {
  ROLE_WEAPON_ACCENT,
  computeTerminatorLocatorSegment,
  getVisibleControlIds,
} from '../../utils/uxHelpers';
import { RoleWeaponIcon } from '../RoleWeaponIcon';

const fixedRng = () => 0.5;

describe('dynamic filtering of tactical buttons (getVisibleControlIds)', () => {
  it('shows door/breach when facing a closed door, and hides fire/door when in an empty corridor without targets', () => {
    const m1 = startMission(createInitialState(0), 0, false, { rng: fixedRng }).state;
    // Lorenzo démarre en (4,8) face à la porte fermée (4,8)|(5,8), avec 4 PA et 4 PC
    const atClosedDoor = getVisibleControlIds(m1, false);
    expect(atClosedDoor.has('door')).toBe(true);
    expect(atClosedDoor.has('attack-door')).toBe(true);
    expect(atClosedDoor.has('fire')).toBe(false); // aucun Xenos visible -> Tirer masqué !
    expect(atClosedDoor.has('overwatch')).toBe(true);
    expect(atClosedDoor.has('guard')).toBe(true);
    expect(atClosedDoor.has('reroll-cp')).toBe(true);
    expect(atClosedDoor.has('spend-cp')).toBe(true);
    expect(atClosedDoor.has('undo')).toBe(false); // canUndo=false -> bouton Annuler masqué
    expect(atClosedDoor.has('ladder')).toBe(false); // pas d'échelle -> masqué

    // Une fois la porte ouverte et Lorenzo reculé loin des portes sans cible visible (2,8) : ni Porte ni Tirer
    const opened = marineToggleDoor(m1, null).state;
    const openCorridor = {
      ...opened,
      cp: 0,
      marines: opened.marines.map((u, i) => (i === 0 ? { ...u, x: 2, y: 8, ap: 3 } : u)),
    };
    const inOpenCorridor = getVisibleControlIds(openCorridor, true);
    expect(inOpenCorridor.has('door')).toBe(false);
    expect(inOpenCorridor.has('fire')).toBe(false);
    expect(inOpenCorridor.has('spend-cp')).toBe(false); // 0 PC -> +1 PA masqué
    expect(inOpenCorridor.has('undo')).toBe(true);
  });

  it('never shows Overwatch on Heavy Flamer, Claws or Hammer, and hides Overwatch/Guard once already active', () => {
    const m1 = startMission(createInitialState(0), 0, false, { rng: fixedRng }).state;

    // Zael (m2, Lance-Flammes Lourd) : Alerte toujours masquée, Flamme affichée
    const zaelSelected = applyGameAction(m1, { type: 'SELECT_MARINE', marineId: 'm2' }).state;
    const zaelBtns = getVisibleControlIds(zaelSelected, false);
    expect(zaelBtns.has('overwatch')).toBe(false);
    expect(zaelBtns.has('fire')).toBe(true);

    // Griffes Éclair (Mission II, m4) sans ennemi au contact : ni Tirer ni Alerte
    const m2 = startMission(createInitialState(1), 1, false, { rng: fixedRng }).state;
    const clawsSelected = applyGameAction(m2, { type: 'SELECT_MARINE', marineId: 'm4' }).state;
    const clawsBtns = getVisibleControlIds(clawsSelected, false);
    expect(clawsBtns.has('overwatch')).toBe(false);
    expect(clawsBtns.has('fire')).toBe(false);

    // Dès que l'Alerte ou la Garde est activée, son bouton disparaît
    const overwatchOn = marineOverwatch(m1).state;
    expect(getVisibleControlIds(overwatchOn, false).has('overwatch')).toBe(false);
    const guardOn = marineGuard(overwatchOn).state;
    expect(getVisibleControlIds(guardOn, false).has('guard')).toBe(false);
  });

  it('hides all Marine buttons during the Genestealer turn (outside reactions) and shows only skip-ai', () => {
    const m1 = startMission(createInitialState(0), 0, false, { rng: fixedRng }).state;
    const xenosTurn = initAiTurn(m1);
    const btns = getVisibleControlIds(xenosTurn, true);
    expect(Array.from(btns)).toEqual(['skip-ai']);
  });

  it('shows Librarian psychic powers only when usable (hides Prescience at 0 cpSpent and all powers after use)', () => {
    // Mission III : Noctis (m5) est Archiviste
    const m3 = startMission(createInitialState(2), 2, false, { rng: fixedRng }).state;
    const libState = applyGameAction(m3, { type: 'SELECT_MARINE', marineId: 'm5' }).state;

    const initialLibBtns = getVisibleControlIds(libState, false);
    expect(initialLibBtns.has('psi-prescience')).toBe(false); // cpSpent = 0
    expect(initialLibBtns.has('psi-barrier')).toBe(true);
    expect(initialLibBtns.has('psi-storm')).toBe(true);
    expect(initialLibBtns.has('psi-storm-section')).toBe(true);

    const afterSpentCp = { ...libState, cpSpent: 1 };
    expect(getVisibleControlIds(afterSpentCp, false).has('psi-prescience')).toBe(true);

    const afterPsiUsed = { ...afterSpentCp, psychicUsed: true };
    const usedBtns = getVisibleControlIds(afterPsiUsed, false);
    expect(usedBtns.has('psi-prescience')).toBe(false);
    expect(usedBtns.has('psi-barrier')).toBe(false);
    expect(usedBtns.has('psi-storm')).toBe(false);
  });
});

describe('RoleWeaponIcon SVG emblems and Terminator locator dashed segment', () => {
  it('renders a distinct SVG weapon icon element and accent color for every LoadoutId', () => {
    for (const loadout of LOADOUT_ORDER) {
      expect(ROLE_WEAPON_ACCENT[loadout]).toMatch(/^text-/);
      const el = RoleWeaponIcon({ loadout });
      expect(el).toBeTruthy();
      expect(el.type).toBe('svg');
      expect(el.props['data-weapon-icon']).toBe(loadout);
    }
  });

  it('computes exact dashed line coordinates from SquadBar chip edge to Terminator canvas tile', () => {
    // Grille 20×16, tuiles 40×40 px + bordure 1px -> canvasRect 802×642 en (50, 60)
    const canvasRect = { left: 50, top: 60, width: 802, height: 642 };
    // Puce dans la barre latérale droite en (900, 140), taille 56×50
    const chipRect = { left: 900, top: 140, width: 56, height: 50 };

    // Terminator en (4, 8) -> centre de case = (50 + 1 + 4.5*40, 60 + 1 + 8.5*40) = (231, 401)
    const seg = computeTerminatorLocatorSegment(chipRect, canvasRect, 20, 16, 4, 8, 1);
    expect(seg).not.toBeNull();
    expect(seg!.x2).toBe(231);
    expect(seg!.y2).toBe(401);
    // Point d'attache sur le bord gauche/bas de la puce (le plus proche de la cible)
    expect(seg!.x1).toBe(900);
    expect(seg!.y1).toBe(190);
    expect(seg!.targetRadius).toBeGreaterThanOrEqual(13);

    // Dimensions dégénérées -> null
    expect(computeTerminatorLocatorSegment(chipRect, canvasRect, 0, 16, 4, 8)).toBeNull();
  });
});
