import { resolveSalvagerArmor } from '../armors';
import { getDoorStructure } from '../board';
import { getEnemyProfile } from '../enemyProfile';
import { applyDuelModifier, type DuelCamp, type DuelUnitModifier } from '../sim/duelModifiers';
import { clampSkillBonus } from '../veterans';
import type {
  Door,
  MeleeWeapon as SalvagerMeleeWeapon,
  RangedWeaponId,
  Salvager,
  Spored,
  UnitD100State,
} from '../types';
import { getRangedWeapon } from '../weapons';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
} from './catalogs';
import { COVER_PENALTIES, computeCover, type CoverBoardState, type CoverInfo } from './cover';
import { SALVAGER_PRECISION_BONUS, getHitPreview } from './resolver';
import { getVisibleStatusBadges } from './statuses';
import type {
  Ammunition,
  CombatantSnapshot,
  HitPreview,
  MeleeWeapon,
  RangedLauncher,
  StatusBadgeInfo,
} from './types';

export interface D100TargetPreviewInfo {
  readonly mode: 'RANGED' | 'MELEE';
  readonly preview: HitPreview;
  readonly converted: boolean;
  readonly weaponName: string;
  readonly ammoName: string | null;
  readonly targetName: string;
  readonly distance: number;
  readonly cover: CoverInfo;
  readonly targetStatuses: readonly StatusBadgeInfo[];
}

export interface RangedPair {
  readonly launcher: RangedLauncher;
  readonly ammo: Ammunition;
}

const RANGED_MAPPING: Record<RangedWeaponId, RangedPair> = {
  HEAVY_RIVETER: {
    launcher: D100_LAUNCHERS.heavy_riveter,
    ammo: D100_AMMUNITIONS.ammo_rivet_tungsten_ap,
  },
  ROTARY_AUTOCANNON: {
    launcher: D100_LAUNCHERS.rotary_autocannon,
    ammo: D100_AMMUNITIONS.ammo_autocannon_ap,
  },
  TORCH_PURGER: {
    launcher: D100_LAUNCHERS.torch_purger,
    ammo: D100_AMMUNITIONS.ammo_thermal_gel,
  },
  ARC_PROJECTOR: {
    launcher: D100_LAUNCHERS.arc_projector,
    ammo: D100_AMMUNITIONS.ammo_arc_cell,
  },
  COHERENT_BEAM: {
    launcher: D100_LAUNCHERS.coherent_beam,
    ammo: D100_AMMUNITIONS.ammo_coherent_beam_cell,
  },
  PULSE_CARBINE: {
    launcher: D100_LAUNCHERS.pulse_carbine,
    ammo: D100_AMMUNITIONS.ammo_pulse_bolt,
  },
  HELIO_PLASMA: {
    launcher: D100_LAUNCHERS.helio_plasma,
    ammo: D100_AMMUNITIONS.ammo_plasma_cell,
  },
  MAG_RAIL: {
    launcher: D100_LAUNCHERS.mag_rail,
    ammo: D100_AMMUNITIONS.ammo_mag_slug,
  },
  CRYO_FLECHETTE: {
    launcher: D100_LAUNCHERS.cryo_flechette,
    ammo: D100_AMMUNITIONS.ammo_cryo_flechette,
  },
  SONIC_CANNON: {
    launcher: D100_LAUNCHERS.sonic_cannon,
    ammo: D100_AMMUNITIONS.ammo_sonic_wave,
  },
  GRAVITY_LANCE: {
    launcher: D100_LAUNCHERS.gravity_lance,
    ammo: D100_AMMUNITIONS.ammo_singularity_core,
  },
  SWARM_MISSILES: {
    launcher: D100_LAUNCHERS.swarm_missiles,
    ammo: D100_AMMUNITIONS.ammo_micro_missile,
  },
  THERMAL_LANCE: {
    launcher: D100_LAUNCHERS.thermal_lance,
    ammo: D100_AMMUNITIONS.ammo_thermal_lance_arc,
  },
};

const MELEE_MAPPING: Record<SalvagerMeleeWeapon, MeleeWeapon> = {
  HYDRAULIC_CLAW: D100_MELEE_WEAPONS.hydraulic_claw,
  PLASMA_CUTTER: D100_MELEE_WEAPONS.plasma_cutter,
  BREACH_SAW: D100_MELEE_WEAPONS.breach_saw,
  DUAL_SHEARS: D100_MELEE_WEAPONS.dual_shears,
  PNEUMATIC_RAM: D100_MELEE_WEAPONS.pneumatic_ram,
  CEM_PIKE: D100_MELEE_WEAPONS.cem_pike,
};

const ENEMY_MELEE_BY_BODY: Record<string, MeleeWeapon> = {
  spored_host: D100_ENEMY_MELEE_WEAPONS.fungal_claws,
  spored_creeper: D100_ENEMY_MELEE_WEAPONS.fungal_creeper_claws,
  spored_brute: D100_ENEMY_MELEE_WEAPONS.fungal_thorn_spurs,
  mycelium_mother: D100_ENEMY_MELEE_WEAPONS.fungal_scythes,
};

/** Crée l'état d100 initial d'un Ferrailleur selon son rôle, son armure et d'éventuels modificateurs. */
export function createInitialSalvagerD100State(
  salvager: Pick<Salvager, 'role' | 'armor' | 'loadout' | 'duelModifiers'>,
): UnitD100State {
  const baseBody =
    salvager.role === 'FOREMAN' ? D100_BODIES.salvager_foreman : D100_BODIES.salvager_standard;
  const armor = D100_ARMORS[resolveSalvagerArmor(salvager)];
  const maxHp = applyDuelModifier(baseBody.maxHP, 'maxHP', salvager.duelModifiers, 'SALVAGER');
  return {
    hp: maxHp,
    maxHp,
    integrity: armor.maxIntegrity,
    maxIntegrity: armor.maxIntegrity,
    energy: armor.maxEnergy,
    maxEnergy: armor.maxEnergy,
  };
}

/** Crée l'état d100 initial d'un Sporulé selon sa composition biologique et d'éventuels modificateurs. */
export function createInitialSporedD100State(
  spored: Pick<Spored, 'composition' | 'duelModifiers'>,
): UnitD100State {
  const profile = getEnemyProfile(spored);
  const body = D100_BODIES[profile.bodyId] ?? D100_BODIES.spored_host;
  const armor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  const maxHp = applyDuelModifier(body.maxHP, 'maxHP', spored.duelModifiers, 'SPORED');
  return {
    hp: maxHp,
    maxHp,
    integrity: armor.maxIntegrity,
    maxIntegrity: armor.maxIntegrity,
    energy: armor.maxEnergy,
    maxEnergy: armor.maxEnergy,
  };
}

function applyCombatantModifiers(
  baseBody: CombatantSnapshot['body'],
  baseArmor: CombatantSnapshot['armor'],
  d100: UnitD100State | undefined,
  mods: readonly DuelUnitModifier[] | undefined,
  camp: DuelCamp,
  extraRanged = 0,
  extraMelee = 0,
): CombatantSnapshot {
  const hasMods = Boolean(mods && mods.length > 0);
  const maxHP = d100
    ? d100.maxHp
    : applyDuelModifier(baseBody.maxHP, 'maxHP', mods, camp);
  const currentHP = d100 ? Math.max(0, Math.min(maxHP, d100.hp)) : maxHP;
  const rawRanged = baseBody.rangedSkill + extraRanged;
  const rawMelee = baseBody.meleeSkill + extraMelee;
  const minSkill = camp === 'SALVAGER' ? 5 : 0;
  const rangedSkill = hasMods
    ? applyDuelModifier(rawRanged, 'rangedSkill', mods, camp)
    : Math.max(minSkill, Math.min(95, rawRanged));
  const meleeSkill = hasMods
    ? applyDuelModifier(rawMelee, 'meleeSkill', mods, camp)
    : Math.max(5, Math.min(95, rawMelee));

  const body: CombatantSnapshot['body'] = {
    ...baseBody,
    maxHP,
    currentHP,
    rangedSkill,
    meleeSkill,
    ...(hasMods
      ? {
          baseDodge: applyDuelModifier(baseBody.baseDodge, 'baseDodge', mods, camp),
          initiative: applyDuelModifier(baseBody.initiative, 'initiative', mods, camp),
          baseAP: applyDuelModifier(baseBody.baseAP, 'baseAP', mods, camp),
        }
      : {}),
  };

  const armor: CombatantSnapshot['armor'] = {
    ...baseArmor,
    ...(d100
      ? {
          maxIntegrity: d100.maxIntegrity,
          currentIntegrity: Math.max(0, Math.min(d100.maxIntegrity, d100.integrity)),
          maxEnergy: d100.maxEnergy,
          currentEnergy: Math.max(0, Math.min(d100.maxEnergy, d100.energy)),
          empDisabled: d100.empDisabled ?? false,
        }
      : {}),
    ...(hasMods
      ? {
          fixedReduction: applyDuelModifier(baseArmor.fixedReduction, 'fixedReduction', mods, camp),
          absorptionPercent: applyDuelModifier(
            baseArmor.absorptionPercent,
            'absorptionPercent',
            mods,
            camp,
          ),
        }
      : {}),
  };

  return { body, armor };
}

/** Construit le snapshot d100 courant d'un Ferrailleur (lecture seule). */
export function buildSalvagerSnapshot(salvager: Salvager): CombatantSnapshot {
  const baseBody =
    salvager.role === 'FOREMAN' ? D100_BODIES.salvager_foreman : D100_BODIES.salvager_standard;
  const armorId = resolveSalvagerArmor(salvager);
  const baseArmor = D100_ARMORS[armorId];
  const affinityRanged = (salvager.affinityHitMod ?? 0) * 5;
  const affinityMelee = (salvager.affinityMeleeMod ?? 0) * 5;
  const veteranRanged = clampSkillBonus(salvager.rangedSkillBonus);
  const veteranMelee = clampSkillBonus(salvager.meleeSkillBonus);
  const roleMeleeExtra =
    salvager.role !== 'FOREMAN' ? (salvager.meleeBonus ?? 0) * 5 : 0;
  return applyCombatantModifiers(
    baseBody,
    baseArmor,
    salvager.d100,
    salvager.duelModifiers,
    'SALVAGER',
    affinityRanged + veteranRanged,
    affinityMelee + roleMeleeExtra + veteranMelee,
  );
}

/** Construit le snapshot d100 courant d'un Sporulé (ou d'un Écho par défaut). */
export function buildSporedSnapshot(
  spored: Pick<Spored, 'composition' | 'd100' | 'duelModifiers'>,
): CombatantSnapshot {
  const profile = getEnemyProfile(spored);
  const baseBody = D100_BODIES[profile.bodyId] ?? D100_BODIES.spored_host;
  const baseArmor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  return applyCombatantModifiers(
    baseBody,
    baseArmor,
    spored.d100,
    spored.duelModifiers,
    'SPORED',
  );
}

/**
 * Construit le snapshot d100 d'un sas blindé (normal ou soudé) pour les tirs à distance.
 * Les portes soudées doublent la réduction fixe, augmentent l'absorption et la structure max.
 */
export function buildDoorSnapshot(
  door: Pick<Door, 'destroyed' | 'welded' | 'hp' | 'maxHp'>,
): CombatantSnapshot {
  const { hp, maxHp } = getDoorStructure(door);
  const welded = Boolean(door.welded);
  return {
    body: {
      id: welded ? 'door_welded' : 'door_standard',
      name: welded ? 'Sas blindé soudé' : 'Sas blindé',
      maxHP: maxHp,
      currentHP: hp,
      rangedSkill: 0,
      meleeSkill: 0,
      baseDodge: 0,
      baseStrength: 0,
      baseAP: 0,
      initiative: 0,
      statusResistances: {
        BLEED: 100,
        BURN: 100,
        SEVERE_BURN: 100,
        STUN: 100,
        SERVO_LOCK: 100,
        ANNIHILATION: 100,
      },
      mass: 10,
    },
    armor: {
      id: welded ? 'door_armor_welded' : 'door_armor_standard',
      name: welded ? 'Blindage soudé' : 'Blindage de sas',
      maxIntegrity: maxHp,
      currentIntegrity: hp,
      fixedReduction: welded ? 6 : 3,
      absorptionPercent: welded ? 25 : 15,
      typeResistances: welded
        ? { KINETIC: 20, FIRE: 35, ELECTRIC: 50, PLASMA: -10, ANTIMATTER: -25 }
        : { KINETIC: 10, FIRE: 25, ELECTRIC: 50, PLASMA: -20, ANTIMATTER: -30 },
      maxEnergy: 0,
      currentEnergy: 0,
      energyDrainPerTurn: 0,
      servoStrengthBonus: 0,
      servoDodgeBonus: 0,
      unpoweredPenalty: 0,
    },
  };
}

function applyMeleeModifiers(
  base: MeleeWeapon,
  mods: readonly DuelUnitModifier[] | undefined,
  camp: DuelCamp,
): MeleeWeapon {
  if (!mods || mods.length === 0) return base;
  const minDamage = applyDuelModifier(base.minDamage, 'damage', mods, camp);
  const maxDamage = Math.max(minDamage, applyDuelModifier(base.maxDamage, 'damage', mods, camp));
  return {
    ...base,
    handlingMod: applyDuelModifier(base.handlingMod, 'accuracyMod', mods, camp),
    minDamage,
    maxDamage,
    armorPenetration: applyDuelModifier(base.armorPenetration, 'armorPenetration', mods, camp),
  };
}

/** Résout la paire Lanceur + Munition d100 d'un Ferrailleur (avec bonus éventuel de Tir Soutenu). */
export function resolveRangedPairForSalvager(
  salvager: Pick<Salvager, 'ranged' | 'isTorch' | 'duelModifiers'>,
  options?: { readonly sustained?: boolean },
): RangedPair {
  const rangedId: RangedWeaponId = getRangedWeapon(salvager) ?? 'HEAVY_RIVETER';
  const base = RANGED_MAPPING[rangedId];
  const mods = salvager.duelModifiers;
  const hasMods = Boolean(mods && mods.length > 0);
  if (!options?.sustained && !hasMods) return base;

  let launcher: RangedLauncher = options?.sustained
    ? { ...base.launcher, accuracyMod: base.launcher.accuracyMod + 10 }
    : base.launcher;
  let ammo: Ammunition = base.ammo;

  if (hasMods) {
    const optimalRange = applyDuelModifier(launcher.optimalRange, 'optimalRange', mods, 'SALVAGER');
    launcher = {
      ...launcher,
      accuracyMod: applyDuelModifier(launcher.accuracyMod, 'accuracyMod', mods, 'SALVAGER'),
      optimalRange,
      maxRange: Math.max(launcher.maxRange, optimalRange),
      burstCount: applyDuelModifier(launcher.burstCount, 'burstCount', mods, 'SALVAGER'),
    };
    const minDamage = applyDuelModifier(ammo.minDamage, 'damage', mods, 'SALVAGER');
    const maxDamage = Math.max(
      minDamage,
      applyDuelModifier(ammo.maxDamage, 'damage', mods, 'SALVAGER'),
    );
    ammo = {
      ...ammo,
      minDamage,
      maxDamage,
      armorPenetration: applyDuelModifier(ammo.armorPenetration, 'armorPenetration', mods, 'SALVAGER'),
    };
  }

  return { launcher, ammo };
}

/** Résout l'arme de mêlée d100 d'un Ferrailleur (avec bonus éventuel de Position de Garde). */
export function resolveMeleeWeaponForSalvager(
  salvager: Pick<Salvager, 'melee' | 'guard' | 'duelModifiers'>,
  options?: { readonly guarding?: boolean },
): MeleeWeapon {
  const meleeId = salvager.melee ?? 'HYDRAULIC_CLAW';
  const base = MELEE_MAPPING[meleeId];
  const guardActive = options?.guarding ?? salvager.guard;
  const withGuard = guardActive
    ? { ...base, parryBonus: Math.min(100, base.parryBonus + 15) }
    : base;
  return applyMeleeModifiers(withGuard, salvager.duelModifiers, 'SALVAGER');
}

/** Résout l'arme de mêlée naturelle d'une unité de la Verdure. */
export function resolveMeleeWeaponForSpored(
  spored: Pick<Spored, 'composition' | 'duelModifiers'>,
): MeleeWeapon {
  const profile = getEnemyProfile(spored);
  const base = ENEMY_MELEE_BY_BODY[profile.bodyId] ?? D100_ENEMY_MELEE_WEAPONS.fungal_claws;
  return applyMeleeModifiers(base, spored.duelModifiers, 'SPORED');
}

/** Paire Lanceur + Munition utilisée par la Décharge CEM (cible unique ou section). */
export function resolveCemSurgePair(wholeSection: boolean): RangedPair {
  if (!wholeSection) {
    return {
      launcher: D100_LAUNCHERS.cem_surge,
      ammo: D100_AMMUNITIONS.ammo_cem_surge,
    };
  }
  return {
    launcher: {
      ...D100_LAUNCHERS.cem_surge,
      accuracyMod: D100_LAUNCHERS.cem_surge.accuracyMod - 15,
      damageMultiplier: 0.9,
    },
    ammo: D100_AMMUNITIONS.ammo_cem_surge,
  };
}

/**
 * Construit un aperçu de tir ou de mêlée d100 pour le HUD et les contrôles tactiques
 * en s'appuyant exclusivement sur `getHitPreview` du résolveur pur.
 */
export function buildD100TargetPreview(
  salvager: Salvager,
  target: Spored,
  mode: 'RANGED' | 'MELEE',
  options?: {
    readonly board?: CoverBoardState;
    readonly coverPenalty?: number;
    readonly isArea?: boolean;
    readonly accuracyMultiplier?: number;
  },
): D100TargetPreviewInfo {
  const attacker = buildSalvagerSnapshot(salvager);
  const profile = getEnemyProfile(target);
  const defender = buildSporedSnapshot(target);
  const distance = Math.max(Math.abs(target.x - salvager.x), Math.abs(target.y - salvager.y));
  const targetStatuses = getVisibleStatusBadges(target.d100);

  if (mode === 'MELEE') {
    const weapon = resolveMeleeWeaponForSalvager(salvager);
    const cover: CoverInfo = { level: 'NONE', penalty: 0, reason: null };
    const preview = getHitPreview({
      kind: 'MELEE',
      attacker,
      defender,
      weapon,
      defenderWeapon: null,
    });
    return {
      mode: 'MELEE',
      preview,
      converted: true,
      weaponName: weapon.name,
      ammoName: null,
      targetName: profile.name,
      distance,
      cover,
      targetStatuses,
    };
  }

  const cover: CoverInfo = options?.board
    ? computeCover(options.board, salvager, target, { isArea: options.isArea })
    : {
        level:
          options?.coverPenalty && options.coverPenalty > 0
            ? options.coverPenalty >= COVER_PENALTIES.FULL
              ? 'FULL'
              : 'PARTIAL'
            : 'NONE',
        penalty: options?.coverPenalty ?? 0,
        reason: null,
      };
  const { launcher, ammo } = resolveRangedPairForSalvager(salvager, {
    sustained: salvager.sustainedTarget === target.id,
  });
  const preview = getHitPreview({
    kind: 'RANGED',
    attacker,
    defender,
    launcher,
    ammo,
    distance,
    coverPenalty: cover.penalty,
    accuracyMultiplier: options?.accuracyMultiplier,
  });
  return {
    mode: 'RANGED',
    preview,
    converted: true,
    weaponName: launcher.name,
    ammoName: ammo.name,
    targetName: profile.name,
    distance,
    cover,
    targetStatuses,
  };
}

/** Formate la plage de dégâts PV estimée par projectile (et le nombre de tirs en rafale). */
export function formatD100DamageRange(preview: HitPreview): string {
  const min = Math.round(preview.minHpDamage);
  const max = Math.round(preview.maxHpDamage);
  const range = min === max ? `${min} PV` : `${min}–${max} PV`;
  return preview.burstCount > 1 ? `${range} ×${preview.burstCount}` : range;
}

/**
 * Estime la probabilité (%) qu'une attaque d100 (en rafale ou coup unique)
 * inflige suffisamment de dégâts PV pour abattre une cible disposant de `targetHp`.
 */
export function estimateD100KillChance(preview: HitPreview, targetHp: number): number {
  if (preview.outOfRange || preview.hitThreshold <= 0) return 0;
  const avgDmg = (preview.minHpDamage + preview.maxHpDamage) / 2;
  const avgCritDmg = Math.max(avgDmg, preview.maxHpDamage * 1.5);
  if (avgCritDmg <= 0) return 0;
  const hp = Math.max(1, targetHp);
  const n = Math.max(1, preview.burstCount);
  const p = Math.max(0, Math.min(1, preview.hitThreshold / 100));
  const pCrit = Math.max(0, Math.min(p, preview.critThreshold / 100));
  const hitsNeeded = avgDmg > 0 ? Math.max(1, Math.ceil(hp / avgDmg)) : n + 1;
  if (hitsNeeded <= n) {
    let total = 0;
    for (let k = hitsNeeded; k <= n; k++) {
      let comb = 1;
      for (let i = 1; i <= k; i++) comb = (comb * (n - k + i)) / i;
      total += comb * p ** k * (1 - p) ** (n - k);
    }
    return Math.round(total * 100);
  }
  if (n * avgCritDmg < hp) {
    return Math.round(p * Math.min(0.25, (n * avgDmg) / hp) * 100);
  }
  const critCond = p > 0 ? pCrit / p : 0;
  const pAllHit = p ** n;
  const pAtLeastOneCrit = 1 - (1 - critCond) ** n;
  return Math.round(pAllHit * pAtLeastOneCrit * 100);
}

/** Chance de touche (%) estimée pour un tir en État d'Alerte contre un hôte standard à portée nominale. */
export function getD100OverwatchHitChance(
  salvager: Pick<
    Salvager,
    | 'role'
    | 'armor'
    | 'loadout'
    | 'ranged'
    | 'isTorch'
    | 'affinityHitMod'
    | 'affinityMeleeMod'
    | 'rangedSkillBonus'
    | 'meleeSkillBonus'
    | 'meleeBonus'
    | 'd100'
  >,
  nominalDistance = 4,
): number {
  const fullSalvager: Salvager = {
    id: 'preview',
    code: 'X',
    name: 'Aperçu',
    x: 0,
    y: 0,
    dir: 1,
    ap: 4,
    alive: true,
    overwatch: true,
    jammed: false,
    guard: false,
    hasBlackBox: false,
    ammo: 0,
    sustainedTarget: null,
    weapon: '',
    ...salvager,
  };
  const { launcher, ammo } = resolveRangedPairForSalvager(fullSalvager);
  const preview = getHitPreview({
    kind: 'RANGED',
    attacker: buildSalvagerSnapshot(fullSalvager),
    defender: buildSporedSnapshot({}),
    launcher,
    ammo,
    distance: nominalDistance,
    coverPenalty: 0,
  });
  return Math.round(preview.hitThreshold);
}

/** Chance de touche (%) estimée pour un tir de zone (Chalumeau Purgeur / Lance Thermique). */
export function getD100TorchHitChance(
  salvager: Pick<
    Salvager,
    | 'role'
    | 'armor'
    | 'loadout'
    | 'ranged'
    | 'isTorch'
    | 'affinityHitMod'
    | 'affinityMeleeMod'
    | 'rangedSkillBonus'
    | 'meleeSkillBonus'
    | 'meleeBonus'
    | 'd100'
  >,
  target?: Pick<Spored, 'composition' | 'd100'>,
  distance = 4,
): number {
  const fullSalvager: Salvager = {
    id: 'preview',
    code: 'X',
    name: 'Aperçu',
    x: 0,
    y: 0,
    dir: 1,
    ap: 4,
    alive: true,
    overwatch: false,
    jammed: false,
    guard: false,
    hasBlackBox: false,
    ammo: 0,
    sustainedTarget: null,
    weapon: '',
    ...salvager,
  };
  const { launcher, ammo } = resolveRangedPairForSalvager(fullSalvager);
  const preview = getHitPreview({
    kind: 'RANGED',
    attacker: buildSalvagerSnapshot(fullSalvager),
    defender: buildSporedSnapshot(target ?? {}),
    launcher,
    ammo,
    distance,
    coverPenalty: 0,
  });
  return Math.round(preview.hitThreshold);
}

export interface SalvagerPrecisionSummary {
  readonly rangedHitChance: number | null;
  readonly meleeHitChance: number;
  readonly salvagerBonus: number;
  readonly armorStabilizerBonus: number;
  readonly rangedSkill: number;
  readonly meleeSkill: number;
}

/**
 * Résume la précision nominale d'un Ferrailleur (tir à portée optimale et mêlée face à
 * un hôte standard, sans couvert) en s'appuyant exclusivement sur `getHitPreview`.
 */
export function getSalvagerPrecisionSummary(
  salvager: Pick<
    Salvager,
    | 'role'
    | 'armor'
    | 'loadout'
    | 'ranged'
    | 'melee'
    | 'isTorch'
    | 'affinityHitMod'
    | 'affinityMeleeMod'
    | 'rangedSkillBonus'
    | 'meleeSkillBonus'
    | 'meleeBonus'
    | 'd100'
    | 'duelModifiers'
  > & { guard?: boolean },
): SalvagerPrecisionSummary {
  const fullSalvager: Salvager = {
    id: 'precision-preview',
    code: 'X',
    name: 'Aperçu',
    x: 0,
    y: 0,
    dir: 1,
    ap: 4,
    alive: true,
    overwatch: false,
    jammed: false,
    hasBlackBox: false,
    ammo: 0,
    sustainedTarget: null,
    weapon: '',
    ...salvager,
    guard: salvager.guard ?? false,
  };
  const attacker = buildSalvagerSnapshot(fullSalvager);
  const defender = buildSporedSnapshot({});
  const hasRanged = getRangedWeapon(fullSalvager) !== null;
  let rangedHitChance: number | null = null;
  if (hasRanged) {
    const { launcher, ammo } = resolveRangedPairForSalvager(fullSalvager);
    const rangedPreview = getHitPreview({
      kind: 'RANGED',
      attacker,
      defender,
      launcher,
      ammo,
      distance: Math.min(4, launcher.optimalRange),
      coverPenalty: 0,
    });
    rangedHitChance = Math.round(rangedPreview.hitThreshold);
  }
  const meleeWeapon = resolveMeleeWeaponForSalvager(fullSalvager);
  const meleePreview = getHitPreview({
    kind: 'MELEE',
    attacker,
    defender,
    weapon: meleeWeapon,
    defenderWeapon: null,
  });
  return {
    rangedHitChance,
    meleeHitChance: Math.round(meleePreview.hitThreshold),
    salvagerBonus: SALVAGER_PRECISION_BONUS,
    armorStabilizerBonus: attacker.armor.stabilizerAccuracyBonus ?? 0,
    rangedSkill: attacker.body.rangedSkill,
    meleeSkill: attacker.body.meleeSkill,
  };
}

/** Chance (%) qu'un Ferrailleur pare ou esquive l'assaut frontal d'un Sporulé standard (Garde optionnelle). */
export function getD100MeleeDefenseChance(
  salvager: Salvager,
  forceGuard = false,
  enemy?: Pick<Spored, 'composition' | 'd100'>,
): number {
  const enemySnap = buildSporedSnapshot(enemy ?? {});
  const enemyWeapon = resolveMeleeWeaponForSpored(enemy ?? {});
  const defenderWeapon = resolveMeleeWeaponForSalvager(salvager, {
    guarding: forceGuard || salvager.guard,
  });
  const preview = getHitPreview({
    kind: 'MELEE',
    attacker: enemySnap,
    defender: buildSalvagerSnapshot(salvager),
    weapon: enemyWeapon,
    defenderWeapon,
  });
  return Math.max(5, 100 - Math.round(preview.hitThreshold));
}
