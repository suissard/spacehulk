/**
 * Vérification indépendante des formules du résolveur d100, écrite à partir de
 * `docs/spec-combat-d100.md` (et non du code), en recalculant chaque
 * intermédiaire à la main. Suite de conformité indépendante : les valeurs attendues sont calculées à la main
depuis la spécification, jamais recopiées de l'implémentation.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENERGY_SETTINGS } from '../energy';
import { resolveAttack, getHitPreview } from '../resolver';
import type {
  Ammunition,
  CombatantSnapshot,
  PoweredArmor,
  RangedLauncher,
} from '../types';

const launcher: RangedLauncher = {
  id: 'L', name: 'L', compatibleAmmoCategory: 'BALLISTIC_RIFLE',
  accuracyMod: 5, optimalRange: 10, maxRange: 20, rangeFalloffPerTile: 4,
  burstCount: 1, apCost: 2, magazineSize: 10, currentAmmoCount: 10,
  reloadApCost: 1, damageMultiplier: 1.15, critBonus: 3,
};

const ammoKinetic: Ammunition = {
  id: 'A', name: 'A', ammoCategory: 'BALLISTIC_RIFLE', damageType: 'KINETIC',
  minDamage: 14, maxDamage: 20, armorPenetration: 45, armorWearMultiplier: 0.4,
  energyDrainMultiplier: 0, accuracyMod: 0, rangeMod: 2, critChance: 8,
  statusEffect: null,
};

function combatant(over: Partial<PoweredArmor> = {}, bodyOver: Record<string, number> = {}): CombatantSnapshot {
  return {
    body: {
      id: 'b', name: 'b', maxHP: 20, currentHP: 20,
      rangedSkill: 60, meleeSkill: 50, baseDodge: 10, baseStrength: 5,
      baseAP: 4, initiative: 5, statusResistances: {},
      ...bodyOver,
    },
    armor: {
      id: 'a', name: 'a', maxIntegrity: 100, currentIntegrity: 50,
      fixedReduction: 8, absorptionPercent: 30,
      typeResistances: { KINETIC: -20 },
      maxEnergy: 10, currentEnergy: 10, energyDrainPerTurn: 1,
      servoStrengthBonus: 3, servoDodgeBonus: 4, unpoweredPenalty: 30,
      ...over,
    },
  };
}

// Couvre la mécanique de batterie dormante : l'énergie illimitée est coupée le temps du fichier.
beforeAll(() => {
  ENERGY_SETTINGS.unlimited = false;
});
afterAll(() => {
  ENERGY_SETTINGS.unlimited = true;
});

describe('vérification indépendante — formules de la spec', () => {
  it('Étape 2 : seuil de touche = skill + accMod + ammoAcc − esquive − portée, borné [5,95]', () => {
    const input = { kind: 'RANGED' as const, attacker: combatant(), defender: combatant(), launcher, ammo: ammoKinetic, distance: 12 };
    const p = getHitPreview(input);
    // 60 + 5 + 0 − (10 + 4 servo) − (12 − (10 + 2))*4 = 60+5−14−0 = 51
    expect(p.defenderStats.effectiveDodge).toBe(14);
    expect(p.rangePenalty).toBe(0);
    expect(p.rawHitThreshold).toBe(51);
    expect(p.hitThreshold).toBe(51);
    expect(p.critThreshold).toBe(11); // 8 ammo + 3 lanceur

    // au-delà de la portée optimale + ammo.rangeMod
    const far = getHitPreview({ ...input, distance: 16 });
    // (16 − 12) * 4 = 16 de malus ⇒ 60+5−14−16 = 35
    expect(far.rangePenalty).toBe(16);
    expect(far.hitThreshold).toBe(35);
  });

  it('Étape 2 : bornes 5 et 95', () => {
    const input = { kind: 'RANGED' as const, attacker: combatant({}, { rangedSkill: 200 }), defender: combatant({}, { baseDodge: 0 }), launcher, ammo: ammoKinetic, distance: 5 };
    expect(getHitPreview(input).hitThreshold).toBe(95);
    const low = { ...input, attacker: combatant({}, { rangedSkill: -500 }), defender: combatant({}, { baseDodge: 50 }) };
    expect(getHitPreview(low).hitThreshold).toBe(5);
  });

  it('Étape 1 : servomoteurs hors tension ⇒ Force = baseStrength, Esquive = baseDodge − malus', () => {
    const off = combatant({ currentEnergy: 0 });
    const p = getHitPreview({ kind: 'RANGED', attacker: combatant(), defender: off, launcher, ammo: ammoKinetic, distance: 5 });
    expect(p.defenderStats.isPowered).toBe(false);
    expect(p.defenderStats.effectiveDodge).toBe(Math.max(0, 10 - 30)); // 0
    expect(p.attackerStats.effectiveStrength).toBe(5 + 3); // alimenté

    const emp = combatant({ empDisabled: true });
    expect(getHitPreview({ kind: 'RANGED', attacker: combatant(), defender: emp, launcher, ammo: ammoKinetic, distance: 5 }).defenderStats.isPowered).toBe(false);
  });

  it('Étapes 3-5 : D_brut, RD_eff, A_eff, D_PV, usure et drain recalculés à la main', () => {
    const input = { kind: 'RANGED' as const, attacker: combatant(), defender: combatant(), launcher, ammo: ammoKinetic, distance: 5 };
    const res = resolveAttack(input, () => 0.5); // 1er tirage : 51 ⇒ touche (51 <= 51)
    const pr = res.projectiles[0];
    expect(pr.hit).toBe(true);
    expect(pr.isCriticalHit).toBe(false);

    const F = 50 / 100;                  // intégrité 50 %
    const P = 45;                        // pas de critique ⇒ pas de +25
    const rdEff = 8 * F * (1 - P / 100); // 8*0.5*0.55 = 2.2
    const aEff = 30 * F * (1 - P / 100); // 30*0.5*0.55 = 8.25
    expect(pr.effectiveFixedReduction).toBeCloseTo(rdEff, 6);
    expect(pr.effectiveAbsorptionPercent).toBeCloseTo(aEff, 6);

    const brut = pr.rawDamage;
    expect(brut).toBeGreaterThanOrEqual(14 * 1.15);
    expect(brut).toBeLessThanOrEqual(20 * 1.15);
    const d1 = Math.max(0, brut - rdEff);
    const hp = d1 * (1 - aEff / 100) * (1 + 20 / 100); // résistance KINETIC = −20 ⇒ vulnérabilité
    expect(pr.hpDamage).toBeCloseTo(hp, 6);
    expect(pr.armorWear).toBeCloseTo(brut * 0.4, 6);   // usure sur D_brut
    expect(pr.energyDrain).toBeCloseTo(brut * 0, 6);
  });

  it('Étape 2 : coup critique ⇒ dégâts ×1,5 et pénétration +25', () => {
    const res = resolveAttack(
      { kind: 'RANGED', attacker: combatant(), defender: combatant(), launcher, ammo: ammoKinetic, distance: 5 },
      () => 0, // tirage 1 ⇒ critique (1 <= 11)
    );
    const pr = res.projectiles[0];
    expect(pr.isCriticalHit).toBe(true);
    const P = 45 + 25; // 70
    expect(pr.effectiveFixedReduction).toBeCloseTo(8 * 0.5 * (1 - P / 100), 6); // 1.2
    expect(pr.rawDamage).toBeGreaterThanOrEqual(14 * 1.15 * 1.5);
    expect(pr.rawDamage).toBeLessThanOrEqual(20 * 1.15 * 1.5);
  });

  it('Étape 5 : usure et drain s’appliquent même si les dégâts PV sont nuls', () => {
    const tank = combatant({ fixedReduction: 500, absorptionPercent: 0 });
    const res = resolveAttack(
      { kind: 'RANGED', attacker: combatant(), defender: tank, launcher,
        ammo: { ...ammoKinetic, damageType: 'ELECTRIC', energyDrainMultiplier: 2, statusEffect: null }, distance: 5 },
      () => 0.5,
    );
    const pr = res.projectiles[0];
    expect(pr.hpDamage).toBe(0);
    expect(pr.armorWear).toBeGreaterThan(0);
    expect(pr.energyDrain).toBeGreaterThan(0);
    expect(res.finalDefenderEnergy).toBeLessThan(10);
  });

  it('Étape 2 : 96+ est un échec critique même avec un seuil de 95', () => {
    const input = { kind: 'RANGED' as const, attacker: combatant({}, { rangedSkill: 200 }), defender: combatant({}, { baseDodge: 0 }), launcher, ammo: ammoKinetic, distance: 5 };
    const res = resolveAttack(input, () => 0.96); // tirage 97
    expect(res.projectiles[0].roll).toBe(97);
    expect(res.projectiles[0].isCriticalFailure).toBe(true);
    expect(res.projectiles[0].hit).toBe(false);
  });

  it('preview et résolution partagent le même seuil', () => {
    const input = { kind: 'RANGED' as const, attacker: combatant(), defender: combatant(), launcher, ammo: ammoKinetic, distance: 12 };
    const p = getHitPreview(input);
    const r = resolveAttack(input, () => 0.5);
    expect(r.preview.hitThreshold).toBe(p.hitThreshold);
    expect(r.preview.critThreshold).toBe(p.critThreshold);
  });
});
