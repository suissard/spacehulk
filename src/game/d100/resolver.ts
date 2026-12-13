import { isAmmoCompatible } from './catalogs';
import { isEnergyUnlimited } from './energy';
import type {
  AttackInput,
  CharacterBody,
  CombatResult,
  DamageType,
  EffectiveCombatantStats,
  HitPreview,
  PoweredArmor,
  ProjectileResult,
  StatusAttemptResult,
  StatusEffectSpec,
  StatusEffectType,
} from './types';

export function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/** Lance un d100 uniforme dans [1, 100] à partir d'un PRNG dans [0, 1). */
export function rollD100(rng: () => number): number {
  const u = clamp(rng(), 0, 1 - Number.EPSILON);
  return Math.floor(u * 100) + 1;
}

/** Tire une valeur continue dans [min, max] en consommant exactement 1 appel PRNG. */
export function rollRange(min: number, max: number, rng: () => number): number {
  const u = clamp(rng(), 0, 1);
  if (max <= min) return min;
  return min + u * (max - min);
}

/**
 * Étape 1 : État des servomoteurs et statistiques effectives d'un combattant.
 * `isPowered = currentEnergy > 0 && !empDisabled`.
 */
export function computeEffectiveStats(
  body: CharacterBody,
  armor: PoweredArmor,
): EffectiveCombatantStats {
  const isPowered = armor.currentEnergy > 0 && !(armor.empDisabled ?? false);
  if (isPowered) {
    return {
      isPowered: true,
      effectiveStrength: body.baseStrength + armor.servoStrengthBonus,
      effectiveDodge: body.baseDodge + armor.servoDodgeBonus,
      effectiveInitiative: body.initiative,
    };
  }
  return {
    isPowered: false,
    effectiveStrength: body.baseStrength,
    effectiveDodge: Math.max(0, body.baseDodge - armor.unpoweredPenalty),
    effectiveInitiative: body.initiative - armor.unpoweredPenalty,
  };
}

export interface ArmorFilteringResult {
  readonly integrityFactor: number;
  readonly effectivePenetration: number;
  readonly effectiveFixedReduction: number;
  readonly effectiveAbsorptionPercent: number;
  readonly damageAfterFixedReduction: number;
  readonly typeResistancePercent: number;
  readonly hpDamage: number;
}

/**
 * Étape 4 : Filtrage des dégâts bruts par le blindage (RD, Absorption, Pénétration, R_type).
 */
export function filterDamageThroughArmor(
  rawDamage: number,
  damageType: DamageType,
  basePenetration: number,
  critPenetrationBonus: number,
  armor: PoweredArmor,
  currentIntegrity: number,
  minResidualDamage = false,
): ArmorFilteringResult {
  const integrityFactor =
    armor.maxIntegrity <= 0 ? 0 : clamp(currentIntegrity / armor.maxIntegrity, 0, 1);
  const effectivePenetration = Math.min(
    100,
    clamp(basePenetration, 0, 100) + Math.max(0, critPenetrationBonus),
  );
  const penFactor = 1 - effectivePenetration / 100;
  const effectiveFixedReduction = armor.fixedReduction * integrityFactor * penFactor;
  const effectiveAbsorptionPercent = armor.absorptionPercent * integrityFactor * penFactor;

  const damageAfterFixedReduction = Math.max(0, rawDamage - effectiveFixedReduction);
  const typeResistancePercent = armor.typeResistances[damageType] ?? 0;
  const typeMultiplier = Math.max(0, 1 - typeResistancePercent / 100);

  let hpDamage =
    damageAfterFixedReduction * (1 - effectiveAbsorptionPercent / 100) * typeMultiplier;

  if (minResidualDamage && rawDamage > 0 && typeMultiplier > 0 && hpDamage < 1) {
    hpDamage = 1;
  }

  return {
    integrityFactor,
    effectivePenetration,
    effectiveFixedReduction,
    effectiveAbsorptionPercent,
    damageAfterFixedReduction,
    typeResistancePercent,
    hpDamage,
  };
}

/**
 * Bonus de précision de base appliqué aux Ferrailleurs (en points d100, toutes armes,
 * tous profils) au point unique de calcul du seuil de touche (`getHitPreview`).
 */
export const SALVAGER_PRECISION_BONUS = 20;

/**
 * Prévisualisation pure d'une attaque (Étapes 1 et 2 exactes, plus plage de dégâts estimée).
 * Utilisée à la fois par l'UI et directement par `resolveAttack` (source unique).
 */
export function getHitPreview(input: AttackInput): HitPreview {
  const attackerStats = computeEffectiveStats(input.attacker.body, input.attacker.armor);
  const defenderStats = computeEffectiveStats(input.defender.body, input.defender.armor);
  const minResidualDamage = input.rules?.minResidualDamage ?? false;
  const salvagerPrecisionBonus =
    input.attacker.body.faction === 'SALVAGER' ? SALVAGER_PRECISION_BONUS : 0;

  if (input.kind === 'RANGED') {
    if (!isAmmoCompatible(input.launcher, input.ammo)) {
      throw new Error(
        `Munition incompatible : "${input.ammo.id}" (${input.ammo.ammoCategory}) ne peut pas être chargée dans "${input.launcher.id}" (${input.launcher.compatibleAmmoCategory}).`,
      );
    }

    const effectiveOptimalRange = input.launcher.optimalRange + input.ammo.rangeMod;
    const rangePenalty =
      Math.max(0, input.distance - effectiveOptimalRange) * input.launcher.rangeFalloffPerTile;
    const coverPenalty = input.coverPenalty ?? 0;
    const accuracyMultiplier = input.accuracyMultiplier ?? 1;
    const armorStabilizerBonus = input.attacker.armor.stabilizerAccuracyBonus ?? 0;
    const rawHitThreshold =
      (input.attacker.body.rangedSkill +
        salvagerPrecisionBonus +
        armorStabilizerBonus +
        input.launcher.accuracyMod +
        input.ammo.accuracyMod -
        defenderStats.effectiveDodge -
        rangePenalty -
        coverPenalty) *
      accuracyMultiplier;
    const hitThreshold = clamp(rawHitThreshold, 5, 95);
    const critThreshold = Math.max(0, input.ammo.critChance + input.launcher.critBonus);

    const minRawDamage = input.ammo.minDamage * input.launcher.damageMultiplier;
    const maxRawDamage = input.ammo.maxDamage * input.launcher.damageMultiplier;
    const minFiltered = filterDamageThroughArmor(
      minRawDamage,
      input.ammo.damageType,
      input.ammo.armorPenetration,
      0,
      input.defender.armor,
      input.defender.armor.currentIntegrity,
      minResidualDamage,
    );
    const maxFiltered = filterDamageThroughArmor(
      maxRawDamage,
      input.ammo.damageType,
      input.ammo.armorPenetration,
      0,
      input.defender.armor,
      input.defender.armor.currentIntegrity,
      minResidualDamage,
    );

    return {
      kind: 'RANGED',
      attackerStats,
      defenderStats,
      rawHitThreshold,
      hitThreshold,
      critThreshold,
      burstCount: input.launcher.burstCount,
      rangePenalty,
      coverPenalty,
      parryBonus: 0,
      outOfRange: input.distance > input.launcher.maxRange,
      minRawDamage,
      maxRawDamage,
      minHpDamage: minFiltered.hpDamage,
      maxHpDamage: maxFiltered.hpDamage,
      damageType: input.ammo.damageType,
    };
  }

  const parryBonus = input.defenderWeapon?.parryBonus ?? 0;
  const rawHitThreshold =
    input.attacker.body.meleeSkill +
    salvagerPrecisionBonus +
    input.weapon.handlingMod -
    defenderStats.effectiveDodge -
    parryBonus;
  const hitThreshold = clamp(rawHitThreshold, 5, 95);
  const critThreshold = Math.max(0, input.weapon.critChance ?? 5);

  const strengthBonus = attackerStats.effectiveStrength * input.weapon.strengthScaling;
  const minRawDamage = input.weapon.minDamage + strengthBonus;
  const maxRawDamage = input.weapon.maxDamage + strengthBonus;
  const minFiltered = filterDamageThroughArmor(
    minRawDamage,
    input.weapon.damageType,
    input.weapon.armorPenetration,
    0,
    input.defender.armor,
    input.defender.armor.currentIntegrity,
    minResidualDamage,
  );
  const maxFiltered = filterDamageThroughArmor(
    maxRawDamage,
    input.weapon.damageType,
    input.weapon.armorPenetration,
    0,
    input.defender.armor,
    input.defender.armor.currentIntegrity,
    minResidualDamage,
  );

  return {
    kind: 'MELEE',
    attackerStats,
    defenderStats,
    rawHitThreshold,
    hitThreshold,
    critThreshold,
    burstCount: 1,
    rangePenalty: 0,
    coverPenalty: 0,
    parryBonus,
    outOfRange: false,
    minRawDamage,
    maxRawDamage,
    minHpDamage: minFiltered.hpDamage,
    maxHpDamage: maxFiltered.hpDamage,
    damageType: input.weapon.damageType,
  };
}

function resolveStatusAttempt(
  effect: StatusEffectSpec | null | undefined,
  defenderBody: CharacterBody,
  rng: () => number,
): StatusAttemptResult | null {
  if (!effect) return null;
  const targetResistance = defenderBody.statusResistances[effect.type] ?? 0;
  const effectiveThreshold = clamp(effect.applyChance - targetResistance, 0, 100);
  if (effectiveThreshold <= 0) {
    return {
      type: effect.type,
      applyChance: effect.applyChance,
      targetResistance,
      effectiveThreshold: 0,
      roll: null,
      applied: false,
    };
  }
  const roll = rollD100(rng);
  return {
    type: effect.type,
    applyChance: effect.applyChance,
    targetResistance,
    effectiveThreshold,
    roll,
    applied: roll <= effectiveThreshold,
  };
}

/**
 * Résout une attaque complète selon les 5 étapes séquentielles de la spécification d100.
 * Pur : ne mute aucune entité d'entrée et consomme exclusivement `rng`.
 */
export function resolveAttack(input: AttackInput, rng: () => number): CombatResult {
  const preview = getHitPreview(input);
  const minResidualDamage = input.rules?.minResidualDamage ?? false;

  const damageType = preview.damageType;
  const minBaseDamage =
    input.kind === 'RANGED' ? input.ammo.minDamage : input.weapon.minDamage;
  const maxBaseDamage =
    input.kind === 'RANGED' ? input.ammo.maxDamage : input.weapon.maxDamage;
  const basePenetration =
    input.kind === 'RANGED' ? input.ammo.armorPenetration : input.weapon.armorPenetration;
  const wearMultiplier =
    input.kind === 'RANGED'
      ? input.ammo.armorWearMultiplier
      : input.weapon.armorWearMultiplier;
  const energyDrainMultiplier = isEnergyUnlimited()
    ? 0
    : input.kind === 'RANGED'
      ? input.ammo.energyDrainMultiplier
      : (input.weapon.energyDrainMultiplier ?? 0);
  const statusEffect =
    input.kind === 'RANGED' ? input.ammo.statusEffect : (input.weapon.statusEffect ?? null);

  let remainingHP = input.defender.body.currentHP;
  let remainingIntegrity = input.defender.armor.currentIntegrity;
  let remainingEnergy = input.defender.armor.currentEnergy;

  const projectiles: ProjectileResult[] = [];
  const appliedStatuses: StatusEffectType[] = [];
  let hits = 0;
  let criticalHits = 0;
  let criticalFailures = 0;
  let totalRawDamage = 0;
  let totalHpDamage = 0;
  let totalArmorWear = 0;
  let totalEnergyDrain = 0;

  for (let index = 0; index < preview.burstCount; index++) {
    const roll = rollD100(rng);
    const isCriticalFailure = roll >= 96;
    const hit = !isCriticalFailure && roll <= preview.hitThreshold;
    const isCriticalHit = hit && roll <= preview.critThreshold;

    if (!hit) {
      if (isCriticalFailure) criticalFailures++;
      const missFilter = filterDamageThroughArmor(
        0,
        damageType,
        basePenetration,
        0,
        input.defender.armor,
        remainingIntegrity,
        false,
      );
      projectiles.push({
        index,
        roll,
        hitThreshold: preview.hitThreshold,
        critThreshold: preview.critThreshold,
        hit: false,
        isCriticalHit: false,
        isCriticalFailure,
        damageType,
        integrityFactor: missFilter.integrityFactor,
        effectivePenetration: missFilter.effectivePenetration,
        effectiveFixedReduction: missFilter.effectiveFixedReduction,
        effectiveAbsorptionPercent: missFilter.effectiveAbsorptionPercent,
        typeResistancePercent: missFilter.typeResistancePercent,
        rawDamage: 0,
        damageAfterFixedReduction: 0,
        hpDamage: 0,
        armorWear: 0,
        energyDrain: 0,
        statusAttempt: null,
        defenderHPAfter: remainingHP,
        defenderIntegrityAfter: remainingIntegrity,
        defenderEnergyAfter: remainingEnergy,
      });
      continue;
    }

    hits++;
    if (isCriticalHit) criticalHits++;

    // Étape 3 : Dégâts bruts
    const critMultiplier = isCriticalHit ? 1.5 : 1.0;
    const critPenBonus = isCriticalHit ? 25 : 0;
    const rolledBase = rollRange(minBaseDamage, maxBaseDamage, rng);
    const rawDamage =
      input.kind === 'RANGED'
        ? rolledBase * input.launcher.damageMultiplier * critMultiplier
        : (rolledBase +
            preview.attackerStats.effectiveStrength * input.weapon.strengthScaling) *
          critMultiplier;

    // Étape 4 : Filtrage par l'armure assistée
    const filtered = filterDamageThroughArmor(
      rawDamage,
      damageType,
      basePenetration,
      critPenBonus,
      input.defender.armor,
      remainingIntegrity,
      minResidualDamage,
    );
    remainingHP = Math.max(0, remainingHP - filtered.hpDamage);

    // Étape 5 : Dégradation d'intégrité, drain d'énergie (sur D_brut) et statut
    const armorWear = rawDamage * wearMultiplier;
    remainingIntegrity = Math.max(0, remainingIntegrity - armorWear);

    const energyDrain = rawDamage * energyDrainMultiplier;
    remainingEnergy = Math.max(0, remainingEnergy - energyDrain);

    const statusAttempt = resolveStatusAttempt(statusEffect, input.defender.body, rng);
    if (statusAttempt?.applied) {
      appliedStatuses.push(statusAttempt.type);
    }

    totalRawDamage += rawDamage;
    totalHpDamage += filtered.hpDamage;
    totalArmorWear += armorWear;
    totalEnergyDrain += energyDrain;

    projectiles.push({
      index,
      roll,
      hitThreshold: preview.hitThreshold,
      critThreshold: preview.critThreshold,
      hit: true,
      isCriticalHit,
      isCriticalFailure: false,
      damageType,
      integrityFactor: filtered.integrityFactor,
      effectivePenetration: filtered.effectivePenetration,
      effectiveFixedReduction: filtered.effectiveFixedReduction,
      effectiveAbsorptionPercent: filtered.effectiveAbsorptionPercent,
      typeResistancePercent: filtered.typeResistancePercent,
      rawDamage,
      damageAfterFixedReduction: filtered.damageAfterFixedReduction,
      hpDamage: filtered.hpDamage,
      armorWear,
      energyDrain,
      statusAttempt,
      defenderHPAfter: remainingHP,
      defenderIntegrityAfter: remainingIntegrity,
      defenderEnergyAfter: remainingEnergy,
    });
  }

  const attackerEnergyCost =
    input.kind === 'MELEE' && !isEnergyUnlimited() ? (input.weapon.energyCostPerSwing ?? 0) : 0;
  const attackerEnergySpent = Math.min(input.attacker.armor.currentEnergy, attackerEnergyCost);
  const finalAttackerEnergy = Math.max(0, input.attacker.armor.currentEnergy - attackerEnergySpent);

  return {
    preview,
    projectiles,
    hits,
    criticalHits,
    criticalFailures,
    totalRawDamage,
    totalHpDamage,
    totalArmorWear,
    totalEnergyDrain,
    appliedStatuses,
    attackerEnergySpent,
    finalAttackerEnergy,
    finalDefenderHP: remainingHP,
    finalDefenderIntegrity: remainingIntegrity,
    finalDefenderEnergy: remainingEnergy,
  };
}
