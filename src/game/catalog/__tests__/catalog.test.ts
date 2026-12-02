import { describe, expect, it } from 'vitest';
import { LOADOUT_ORDER } from '../../squad';
import {
  BODY_LIST,
  EQUIPMENT_LIST,
  UNIT_PRESET_LIST,
  composeUnitSpec,
  listCompatibleEquipmentForBody,
  resolveLoadoutToUnitSpec,
  resolveUnitPreset,
} from '../index';

describe('extensible unit catalog (bodies, equipment, units)', () => {
  it('registers at least 2 playable bodies, 2 enemy bodies and >= 4 weapons with normalized dual-hand anchors', () => {
    const playable = BODY_LIST.filter((b) => b.playable);
    const enemies = BODY_LIST.filter((b) => !b.playable);

    expect(playable.length).toBeGreaterThanOrEqual(2);
    expect(enemies.length).toBeGreaterThanOrEqual(2);
    expect(EQUIPMENT_LIST.length).toBeGreaterThanOrEqual(4);

    for (const body of BODY_LIST) {
      expect(body.anchors.left.x).toBeGreaterThanOrEqual(0);
      expect(body.anchors.left.x).toBeLessThanOrEqual(1);
      expect(body.anchors.left.y).toBeGreaterThanOrEqual(0);
      expect(body.anchors.left.y).toBeLessThanOrEqual(1);
      expect(body.anchors.right.x).toBeGreaterThanOrEqual(0);
      expect(body.anchors.right.x).toBeLessThanOrEqual(1);
      expect(body.anchors.right.y).toBeGreaterThanOrEqual(0);
      expect(body.anchors.right.y).toBeLessThanOrEqual(1);
      expect(body.allowedSlots).toContain('left');
      expect(body.allowedSlots).toContain('right');
    }

    for (const equip of EQUIPMENT_LIST) {
      expect(equip.anchorPoint.x).toBeGreaterThanOrEqual(0);
      expect(equip.anchorPoint.x).toBeLessThanOrEqual(1);
      expect(equip.anchorPoint.y).toBeGreaterThanOrEqual(0);
      expect(equip.anchorPoint.y).toBeLessThanOrEqual(1);
    }
  });

  it('composes all declared unit presets and all Salvager LoadoutIds cleanly', () => {
    for (const preset of UNIT_PRESET_LIST) {
      const resolved = resolveUnitPreset(preset.id);
      expect(resolved.ok).toBe(true);
      if (resolved.ok) {
        expect(resolved.body.id).toBe(preset.bodyId);
        expect(resolved.roleId).toBe(preset.roleId);
      }
    }

    for (const loadoutId of LOADOUT_ORDER) {
      const spec = resolveLoadoutToUnitSpec(loadoutId);
      const resolved = composeUnitSpec(spec);
      expect(resolved.ok).toBe(true);
      if (resolved.ok) {
        expect(resolved.body.id).toBe('exo_rig_heavy');
        expect(resolved.equipment.right).not.toBeNull();
        expect(resolved.equipment.left).not.toBeNull();
      }
    }

    const scout = resolveUnitPreset('scout_recon');
    expect(scout.ok).toBe(true);
    if (scout.ok) {
      expect(scout.body.id).toBe('salvager_scout');
      expect(scout.equipment.right?.id).toBe('rivet_carbine');
      expect(scout.equipment.left?.id).toBe('utility_blade');
    }
  });

  it('rejects incompatible equipment combinations (heavy weapon on scout, fungal on salvagers, wrong slot, unknown ids)', () => {
    // Arme lourde d'exosquelette refusée sur Éclaireur Recon
    const heavyOnScout = composeUnitSpec({
      bodyId: 'salvager_scout',
      roleId: 'INVALID',
      equipment: { right: 'rotary_autocannon', left: 'utility_blade' },
    });
    expect(heavyOnScout.ok).toBe(false);
    if (!heavyOnScout.ok) {
      expect(heavyOnScout.errors.some((e) => e.includes('heavy') || e.includes('exo-heavy'))).toBe(
        true,
      );
    }

    // Arme fongique refusée sur Ferrailleur
    const sporedOnSalvager = composeUnitSpec({
      bodyId: 'exo_rig_heavy',
      roleId: 'INVALID',
      equipment: { right: 'fungal_scythes_right', left: 'hydraulic_claw' },
    });
    expect(sporedOnSalvager.ok).toBe(false);
    if (!sporedOnSalvager.ok) {
      expect(sporedOnSalvager.errors.some((e) => e.includes('Faction incompatible'))).toBe(true);
    }

    // Arme main gauche montée dans la main droite refusée
    const wrongSlot = composeUnitSpec({
      bodyId: 'exo_rig_heavy',
      roleId: 'INVALID',
      equipment: { right: 'plasma_cutter', left: 'hydraulic_claw' },
    });
    expect(wrongSlot.ok).toBe(false);

    // Corps ou équipement inconnu refusé
    expect(
      composeUnitSpec({ bodyId: 'unknown_body', roleId: 'X', equipment: {} }).ok,
    ).toBe(false);
    expect(
      composeUnitSpec({
        bodyId: 'exo_rig_heavy',
        roleId: 'X',
        equipment: { right: 'plasma_cannon_unknown' },
      }).ok,
    ).toBe(false);
  });

  it('lists compatible equipment per body and slot without leaking incompatible items', () => {
    const scoutRight = listCompatibleEquipmentForBody('salvager_scout', 'right').map((e) => e.id);
    expect(scoutRight).toContain('rivet_carbine');
    expect(scoutRight).toContain('heavy_riveter');
    expect(scoutRight).not.toContain('rotary_autocannon');
    expect(scoutRight).not.toContain('torch_purger');
    expect(scoutRight).not.toContain('fungal_scythes_right');

    const rigLeft = listCompatibleEquipmentForBody('exo_rig_heavy', 'left').map((e) => e.id);
    expect(rigLeft).toContain('hydraulic_claw');
    expect(rigLeft).toContain('cem_pike');
    expect(rigLeft).not.toContain('utility_blade');
  });
});
