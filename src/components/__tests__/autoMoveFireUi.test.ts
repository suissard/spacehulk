import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { createInitialSporedD100State } from '../../game/d100';
import { applyGameAction, createInitialState, startMission } from '../../game/engine';
import type { Spored } from '../../game/types';
import { buildSalvagerTemplate } from '../../game/missions';
import {
  computeSalvagerReachableTiles,
  formatMovePreviewAutoShotLabel,
  planSalvagerMove,
} from '../../game/movePreview';
import { LOADOUT_CATALOG } from '../../game/squad';
import { RANGED_WEAPONS, describeWeaponRules, isAutoMoveFireWeapon, weaponStartingAmmo } from '../../game/weapons';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { getVisibleControlIds } from '../../utils/uxHelpers';
import { UnitDetailSheet } from '../UnitDetailSheet';
import { getLoadoutCardBadges, getLoadoutStatRows } from '../ux/equipmentStats';

describe('Interface — tir automatique en avançant (test 9)', () => {
  it('bouton « Avancer et tirer » absent de getVisibleControlIds même avec cible en vue après pas avant', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const tpl = buildSalvagerTemplate({ id: 'm1', code: 'G', name: 'Gordo' }, 'ROTARY_AUTOCANNON');
    const state = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1'
          ? { ...u, ...tpl, x: 4, y: 8, dir: 1 as const, ap: 4, ammo: weaponStartingAmmo(tpl.ranged) }
          : { ...u, alive: false },
      ),
      spored: [{ id: 's1', x: 7, y: 8, dir: 3 as const, ap: 6, actedThisTurn: false, alive: true }],
      selectedSalvagerId: 'm1',
    };

    const visible = getVisibleControlIds(state, false);
    expect((visible as ReadonlySet<string>).has('shoot-and-move')).toBe(false);
    expect(visible.has('fire')).toBe(true);
  });

  it('fiches d’arme et fiche d’unité signalent les armes lourdes sujettes au tir automatique', () => {
    expect(isAutoMoveFireWeapon('ROTARY_AUTOCANNON')).toBe(true);
    expect(isAutoMoveFireWeapon('HELIO_PLASMA')).toBe(true);
    expect(isAutoMoveFireWeapon('HEAVY_RIVETER')).toBe(false);
    expect(isAutoMoveFireWeapon('TORCH_PURGER')).toBe(false);

    // Badges et tableau de stats des fiches d'arme
    expect(getLoadoutCardBadges('ROTARY_AUTOCANNON')).toContain('Lourde · Tir auto');
    expect(getLoadoutCardBadges('HEAVY_RIVETER')).not.toContain('Lourde · Tir auto');
    const autoRows = getLoadoutStatRows('ROTARY_AUTOCANNON');
    expect(autoRows.some((r) => r.label === 'Tir en avançant' && r.value.includes('Automatique'))).toBe(true);
    const riveterRows = getLoadoutStatRows('HEAVY_RIVETER');
    expect(riveterRows.some((r) => r.label === 'Tir en avançant')).toBe(false);

    // Mécaniques et règles d'arme
    expect(LOADOUT_CATALOG.ROTARY_AUTOCANNON.mechanics.join(' ')).toContain('tire automatiquement');
    expect(describeWeaponRules(RANGED_WEAPONS.HELIO_PLASMA).join(' ')).toContain('tir automatique');
    expect(describeWeaponRules(RANGED_WEAPONS.HEAVY_RIVETER).join(' ')).not.toContain('tir automatique');

    // Fiche d'unité en mission (UnitDetailSheet)
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 19,
    }).state;
    const gordo = base.salvagers.find((m) => m.loadout === 'ROTARY_AUTOCANNON')!;
    const htmlHeavy = renderToStaticMarkup(
      createElement(UnitDetailSheet, { state: base, salvager: gordo, onClose: () => {} }),
    );
    expect(htmlHeavy).toContain('Arme lourde · Tir auto en avançant');

    const lask = base.salvagers.find((m) => m.loadout === 'FOREMAN_CUTTER')!;
    const htmlRiveter = renderToStaticMarkup(
      createElement(UnitDetailSheet, { state: base, salvager: lask, onClose: () => {} }),
    );
    expect(htmlRiveter).not.toContain('Tir auto en avançant');
  });

  it('aperçu de déplacement annonce le tir automatique sur les cases avant/diagonales avec ennemi en vue', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const d2 = getEdgeKey(7, 8, 8, 8);
    const tpl = buildSalvagerTemplate({ id: 'm1', code: 'G', name: 'Gordo' }, 'ROTARY_AUTOCANNON');
    const sp: Spored = { id: 's1', x: 8, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true };
    const state = {
      ...base,
      doors: {
        ...base.doors,
        [d1]: { ...base.doors[d1], open: true },
        [d2]: { ...base.doors[d2], open: true },
      },
      blips: [],
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1'
          ? { ...u, ...tpl, x: 4, y: 8, dir: 1 as const, ap: 4, ammo: weaponStartingAmmo(tpl.ranged) }
          : { ...u, alive: false },
      ),
      spored: [{ ...sp, d100: createInitialSporedD100State(sp) }],
      selectedSalvagerId: 'm1',
    };
    const m = state.salvagers[0];

    // Avancer de 1, 2, 3 cases → annonce respectivement 1, 2 et 3 tirs auto
    const preview1 = planSalvagerMove(state, m, 5, 8);
    expect(preview1.possible).toBe(true);
    expect(preview1.autoShotCount).toBe(1);
    expect(preview1.autoShots).toHaveLength(1);
    expect(formatMovePreviewAutoShotLabel(preview1, true)).toContain('1 tir auto');

    const preview2 = planSalvagerMove(state, m, 6, 8);
    expect(preview2.possible).toBe(true);
    expect(preview2.autoShotCount).toBe(2);
    expect(preview2.autoShots).toHaveLength(2);
    expect(formatMovePreviewAutoShotLabel(preview2, true)).toContain('2 tirs auto');

    const preview3 = planSalvagerMove(state, m, 7, 8);
    expect(preview3.possible).toBe(true);
    expect(preview3.autoShot).not.toBeNull();
    expect(preview3.autoShotCount).toBe(3);
    expect(preview3.autoShots.map((s) => s.from)).toEqual([
      { x: 5, y: 8 },
      { x: 6, y: 8 },
      { x: 7, y: 8 },
    ]);
    expect(preview3.autoShot!.from).toEqual({ x: 5, y: 8 });
    expect(preview3.autoShot!.targetId).toBe('s1');
    expect(preview3.autoShot!.weaponShortName).toBe('Autocanon');
    expect(preview3.autoShot!.hitThreshold).toBeGreaterThanOrEqual(5);
    expect(formatMovePreviewAutoShotLabel(preview3, true)).toContain('3 tirs auto');

    // Reculer vers (3,8) → 0 tir annoncé explicitement pour une arme lourde
    const previewBack = planSalvagerMove(state, m, 3, 8);
    expect(previewBack.possible).toBe(true);
    expect(previewBack.autoShot).toBeNull();
    expect(previewBack.autoShotCount).toBe(0);
    expect(formatMovePreviewAutoShotLabel(previewBack, true)).toContain('0 tir auto');

    // Cases atteignables signalent triggersAutoShot + autoShotCount sur l'avant mais pas sur l'arrière
    const reachable = computeSalvagerReachableTiles(state, m);
    expect(reachable.find((r) => r.x === 5 && r.y === 8)?.triggersAutoShot).toBe(true);
    expect(reachable.find((r) => r.x === 5 && r.y === 8)?.autoShotCount).toBe(1);
    expect(reachable.find((r) => r.x === 6 && r.y === 8)?.autoShotCount).toBe(2);
    expect(reachable.find((r) => r.x === 7 && r.y === 8)?.autoShotCount).toBe(3);
    expect(reachable.find((r) => r.x === 3 && r.y === 8)?.triggersAutoShot).toBeUndefined();
    expect(reachable.find((r) => r.x === 3 && r.y === 8)?.autoShotCount).toBeUndefined();
  });
});
