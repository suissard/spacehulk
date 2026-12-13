import { describe, expect, it } from 'vitest';
import { getSalvagerMaxAp } from '../armors';
import {
  buildSalvagerSnapshot,
  buildSporedSnapshot,
  createInitialSalvagerD100State,
  createInitialSporedD100State,
  resolveMeleeWeaponForSalvager,
  resolveMeleeWeaponForSpored,
  resolveRangedPairForSalvager,
} from '../d100';
import { enemyCompositionOf, getSporedMaxAp } from '../enemyProfile';
import { createDuelInitialState, runDuel } from '../sim/duel';
import {
  DUEL_MODIFIER_PRESETS,
  DUEL_MODIFIER_PROPERTIES,
  applyDuelModifier,
  instantiateModifierPreset,
  type DuelUnitModifier,
} from '../sim/duelModifiers';
import { resolveSalvagerEffectivePreview, resolveSporedEffectivePreview } from '../sim/duelModifierPreview';
import { runDuelUnitMatrix } from '../sim/duelMatrix';

describe('modificateurs de duel (calcul, bornes et traversée moteur)', () => {
  it('couvre les 13 propriétés d100 attendues (7 attaque, 6 défense)', () => {
    const attack = DUEL_MODIFIER_PROPERTIES.filter((p) => p.category === 'ATTACK').map((p) => p.key);
    const defense = DUEL_MODIFIER_PROPERTIES.filter((p) => p.category === 'DEFENSE').map((p) => p.key);

    expect(attack).toEqual([
      'rangedSkill',
      'meleeSkill',
      'damage',
      'armorPenetration',
      'burstCount',
      'optimalRange',
      'accuracyMod',
    ]);
    expect(defense).toEqual([
      'maxHP',
      'fixedReduction',
      'absorptionPercent',
      'baseDodge',
      'initiative',
      'baseAP',
    ]);
  });

  it('applique exactement les modificateurs plats et pourcentages et respecte les bornes moteur', () => {
    const mods: DuelUnitModifier[] = [
      { id: '1', property: 'maxHP', op: 'PERCENT', value: 50 },
      { id: '2', property: 'maxHP', op: 'FLAT', value: 4 },
      { id: '3', property: 'baseDodge', op: 'FLAT', value: 200 },
      { id: '4', property: 'rangedSkill', op: 'FLAT', value: -999 },
      { id: '5', property: 'armorPenetration', op: 'FLAT', value: 150 },
      { id: '6', property: 'burstCount', op: 'FLAT', value: 50 },
      { id: '7', property: 'baseAP', op: 'FLAT', value: -20 },
    ];

    expect(applyDuelModifier(26, 'maxHP', mods, 'SALVAGER')).toBe(43); // round(26*1.5 + 4)
    expect(applyDuelModifier(10, 'baseDodge', mods, 'SALVAGER')).toBe(100); // borné à 100 %
    expect(applyDuelModifier(57, 'rangedSkill', mods, 'SALVAGER')).toBe(5); // borné [5, 95]
    expect(applyDuelModifier(40, 'armorPenetration', mods, 'SALVAGER')).toBe(100); // borné [0, 100]
    expect(applyDuelModifier(2, 'burstCount', mods, 'SALVAGER')).toBe(10); // borné [1, 10]
    expect(applyDuelModifier(4, 'baseAP', mods, 'SALVAGER')).toBe(1); // borné [1, 12]

    const preview = resolveSalvagerEffectivePreview({
      loadout: 'HEAVY_RIVETER',
      modifiers: mods,
    });
    const dodgeRow = preview.find((r) => r.key === 'baseDodge')!;
    expect(dodgeRow.effective).toBe(100);
    expect(dodgeRow.clamped).toBe(true);

    const sporedPreview = resolveSporedEffectivePreview({
      monstrosity: 'spored',
      modifiers: [{ id: 's1', property: 'baseDodge', op: 'PERCENT', value: 1500 }],
    });
    expect(sporedPreview.find((r) => r.key === 'baseDodge')!.effective).toBe(100);
  });

  it('propage toutes les propriétés jusqu’au moteur d100 et reste neutre sans modificateur', () => {
    const baseline = createDuelInitialState({
      distance: 4,
      monstrosity: 'spored_brute',
      seed: 1,
    }).state;
    const salvagerBase = baseline.salvagers[0];
    const sporedBase = baseline.spored[0];

    // Neutralité avec liste vide
    const emptyModsState = createDuelInitialState({
      distance: 4,
      monstrosity: 'spored_brute',
      seed: 1,
      salvagerModifiers: [],
      sporedModifiers: [],
    }).state;
    expect(emptyModsState.salvagers[0].d100).toEqual(salvagerBase.d100);
    expect(emptyModsState.spored[0].d100).toEqual(sporedBase.d100);

    const salvMods: DuelUnitModifier[] = [
      { id: 'a1', property: 'rangedSkill', op: 'FLAT', value: 15 },
      { id: 'a2', property: 'meleeSkill', op: 'FLAT', value: 10 },
      { id: 'a3', property: 'damage', op: 'FLAT', value: 6 },
      { id: 'a4', property: 'armorPenetration', op: 'FLAT', value: 20 },
      { id: 'a5', property: 'burstCount', op: 'FLAT', value: 1 },
      { id: 'a6', property: 'optimalRange', op: 'FLAT', value: 4 },
      { id: 'a7', property: 'accuracyMod', op: 'FLAT', value: 12 },
      { id: 'd1', property: 'maxHP', op: 'PERCENT', value: 50 },
      { id: 'd2', property: 'fixedReduction', op: 'FLAT', value: 3 },
      { id: 'd3', property: 'absorptionPercent', op: 'FLAT', value: 15 },
      { id: 'd4', property: 'baseDodge', op: 'FLAT', value: 20 },
      { id: 'd5', property: 'initiative', op: 'FLAT', value: 15 },
      { id: 'd6', property: 'baseAP', op: 'FLAT', value: 2 },
    ];
    const sporedMods: DuelUnitModifier[] = [
      { id: 's1', property: 'maxHP', op: 'PERCENT', value: 50 },
      { id: 's2', property: 'damage', op: 'FLAT', value: 5 },
      { id: 's3', property: 'baseAP', op: 'FLAT', value: 2 },
    ];

    const modded = createDuelInitialState({
      distance: 4,
      monstrosity: 'spored_brute',
      seed: 1,
      salvagerModifiers: salvMods,
      sporedModifiers: sporedMods,
    }).state;
    const salvMod = modded.salvagers[0];
    const sporedMod = modded.spored[0];

    expect(salvMod.d100?.maxHp).toBe(Math.round((salvagerBase.d100?.maxHp ?? 32) * 1.5));
    expect(getSalvagerMaxAp(salvMod)).toBe(getSalvagerMaxAp(salvagerBase) + 2);
    expect(salvMod.ap).toBe(getSalvagerMaxAp(salvagerBase) + 2);

    const salvSnap = buildSalvagerSnapshot(salvMod);
    const salvBaseSnap = buildSalvagerSnapshot(salvagerBase);
    expect(salvSnap.body.rangedSkill).toBe(salvBaseSnap.body.rangedSkill + 15);
    expect(salvSnap.body.meleeSkill).toBe(salvBaseSnap.body.meleeSkill + 10);
    expect(salvSnap.body.baseDodge).toBe(salvBaseSnap.body.baseDodge + 20);
    expect(salvSnap.body.initiative).toBe(salvBaseSnap.body.initiative + 15);
    expect(salvSnap.armor.fixedReduction).toBe(salvBaseSnap.armor.fixedReduction + 3);
    expect(salvSnap.armor.absorptionPercent).toBe(salvBaseSnap.armor.absorptionPercent + 15);

    const basePair = resolveRangedPairForSalvager(salvagerBase);
    const modPair = resolveRangedPairForSalvager(salvMod);
    expect(modPair.launcher.burstCount).toBe(basePair.launcher.burstCount + 1);
    expect(modPair.launcher.optimalRange).toBe(basePair.launcher.optimalRange + 4);
    expect(modPair.launcher.accuracyMod).toBe(basePair.launcher.accuracyMod + 12);
    expect(modPair.ammo.minDamage).toBe(basePair.ammo.minDamage + 6);
    expect(modPair.ammo.armorPenetration).toBe(basePair.ammo.armorPenetration + 20);

    const baseMelee = resolveMeleeWeaponForSalvager(salvagerBase);
    const modMelee = resolveMeleeWeaponForSalvager(salvMod);
    expect(modMelee.minDamage).toBe(baseMelee.minDamage + 6);
    expect(modMelee.handlingMod).toBe(baseMelee.handlingMod + 12);

    expect(sporedMod.d100?.maxHp).toBe(Math.round((sporedBase.d100?.maxHp ?? 65) * 1.5));
    expect(getSporedMaxAp(sporedMod)).toBe(getSporedMaxAp(sporedBase) + 2);
    expect(buildSporedSnapshot(sporedMod).body.maxHP).toBe(sporedMod.d100?.maxHp);
    expect(resolveMeleeWeaponForSpored(sporedMod).minDamage).toBe(
      resolveMeleeWeaponForSpored(sporedBase).minDamage + 5,
    );

    // Vérifie aussi les fonctions createInitial* directement
    expect(
      createInitialSalvagerD100State({ role: 'SALVAGER', duelModifiers: salvMods }).maxHp,
    ).toBe(39);
    expect(
      createInitialSporedD100State({
        composition: enemyCompositionOf('spored'),
        duelModifiers: [{ id: 'x', property: 'maxHP', op: 'PERCENT', value: 50 }],
      }).maxHp,
    ).toBe(42);
  });

  it('prouve un effet réel sur les résultats mesurés (PV +50 % et dégâts) et la neutralité sans modificateur', () => {
    const baseCell = runDuelUnitMatrix({
      unit: { id: 'base', label: 'Base', loadout: 'HEAVY_RIVETER' },
      distances: [2],
      monsterCounts: [2],
      monstrosities: ['mycelium_mother'],
      iterations: 20,
    }).rows[0][0];

    const emptyModCell = runDuelUnitMatrix({
      unit: { id: 'empty', label: 'Vide', loadout: 'HEAVY_RIVETER', modifiers: [] },
      distances: [2],
      monsterCounts: [2],
      monstrosities: ['mycelium_mother'],
      iterations: 20,
      sporedModifiers: [],
    }).rows[0][0];

    // Neutralité stricte
    expect(emptyModCell.wins).toBe(baseCell.wins);
    expect(emptyModCell.avgSalvagerHp).toBe(baseCell.avgSalvagerHp);
    expect(emptyModCell.avgTurns).toBe(baseCell.avgTurns);

    // Ferrailleur avec +50 % PV et +50 % dégâts : victoire & survie nettement supérieures
    const buffedCell = runDuelUnitMatrix({
      unit: {
        id: 'buffed',
        label: 'Renforcé',
        loadout: 'HEAVY_RIVETER',
        modifiers: [
          { id: 'hp', property: 'maxHP', op: 'PERCENT', value: 50 },
          { id: 'dmg', property: 'damage', op: 'PERCENT', value: 50 },
        ],
      },
      distances: [2],
      monsterCounts: [2],
      monstrosities: ['mycelium_mother'],
      iterations: 20,
    }).rows[0][0];

    expect(buffedCell.avgSalvagerHpMax).toBe(39);
    expect(buffedCell.win.rate).toBeGreaterThan(baseCell.win.rate);
    expect(buffedCell.avgSalvagerHp).toBeGreaterThan(baseCell.avgSalvagerHp);

    // Monstre avec +100 % PV : survie du Ferrailleur en baisse ou PV restants plus bas
    const tankMonsterCell = runDuelUnitMatrix({
      unit: { id: 'base2', label: 'Base', loadout: 'HEAVY_RIVETER' },
      distances: [2],
      monstrosities: ['spored_brute'],
      iterations: 20,
      sporedModifiers: [{ id: 'mhp', property: 'maxHP', op: 'PERCENT', value: 100 }],
    }).rows[0][0];

    const baseBruteCell = runDuelUnitMatrix({
      unit: { id: 'base3', label: 'Base', loadout: 'HEAVY_RIVETER' },
      distances: [2],
      monstrosities: ['spored_brute'],
      iterations: 20,
    }).rows[0][0];

    expect(tankMonsterCell.avgMonstrosityHpMax).toBe(130);
    expect(tankMonsterCell.win.rate).toBeLessThan(baseBruteCell.win.rate);
  });

  it('instantie correctement les presets utiles des deux camps et garde le déterminisme', () => {
    const vetPreset = DUEL_MODIFIER_PRESETS.find((p) => p.id === 'salvager_veteran')!;
    const weakPreset = DUEL_MODIFIER_PRESETS.find((p) => p.id === 'spored_weakened')!;
    const vetMods = instantiateModifierPreset(vetPreset);
    const weakMods = instantiateModifierPreset(weakPreset);

    expect(vetMods.length).toBeGreaterThan(0);
    expect(weakMods.length).toBeGreaterThan(0);

    const r1 = runDuel({
      distance: 2,
      monsterCount: 2,
      monstrosity: 'spored_brute',
      seed: 13,
      salvagerModifiers: vetMods,
      sporedModifiers: weakMods,
    });
    const r2 = runDuel({
      distance: 2,
      monsterCount: 2,
      monstrosity: 'spored_brute',
      seed: 13,
      salvagerModifiers: vetMods,
      sporedModifiers: weakMods,
    });
    expect(r1).toEqual(r2);
  });
});
