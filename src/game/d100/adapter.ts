import { resolveSalvagerArmor } from '../armors';
import { getEnemyProfile } from '../enemyProfile';
import type {
  MeleeWeapon as D6MeleeWeapon,
  RangedWeaponId,
  Salvager,
  Spored,
} from '../types';
import { getRangedWeapon, getWeaponDef, weaponRange } from '../weapons';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
} from './catalogs';
import { getHitPreview } from './resolver';
import type {
  Ammunition,
  CombatantSnapshot,
  HitPreview,
  MeleeWeapon,
  RangedLauncher,
} from './types';

export interface D100TargetPreviewInfo {
  readonly mode: 'RANGED' | 'MELEE';
  readonly preview: HitPreview;
  readonly converted: boolean;
  readonly weaponName: string;
  readonly ammoName: string | null;
  readonly targetName: string;
  readonly distance: number;
}

const RANGED_MAPPING: Partial<
  Record<RangedWeaponId, { readonly launcher: RangedLauncher; readonly ammo: Ammunition }>
> = {
  HEAVY_RIVETER: {
    launcher: D100_LAUNCHERS.heavy_riveter,
    ammo: D100_AMMUNITIONS.ammo_rivet_tungsten_ap,
  },
  TORCH_PURGER: {
    launcher: D100_LAUNCHERS.torch_purger,
    ammo: D100_AMMUNITIONS.ammo_thermal_gel,
  },
  HELIO_PLASMA: {
    launcher: D100_LAUNCHERS.helio_plasma,
    ammo: D100_AMMUNITIONS.ammo_plasma_cell,
  },
  ARC_PROJECTOR: {
    launcher: D100_LAUNCHERS.arc_projector,
    ammo: D100_AMMUNITIONS.ammo_arc_cell,
  },
};

const MELEE_MAPPING: Partial<Record<D6MeleeWeapon, MeleeWeapon>> = {
  PLASMA_CUTTER: D100_MELEE_WEAPONS.plasma_cutter,
  HYDRAULIC_CLAW: D100_MELEE_WEAPONS.hydraulic_claw,
};

function salvagerSnapshot(salvager: Salvager): CombatantSnapshot {
  const baseBody =
    salvager.role === 'FOREMAN' ? D100_BODIES.salvager_foreman : D100_BODIES.salvager_standard;
  const armorId = resolveSalvagerArmor(salvager);
  const armor = D100_ARMORS[armorId];
  const affinityRanged = (salvager.affinityHitMod ?? 0) * 5;
  const affinityMelee = (salvager.affinityMeleeMod ?? 0) * 5;
  return {
    body: {
      ...baseBody,
      rangedSkill: Math.max(5, Math.min(95, baseBody.rangedSkill + affinityRanged)),
      meleeSkill: Math.max(5, Math.min(95, baseBody.meleeSkill + affinityMelee)),
    },
    armor,
  };
}

function sporedSnapshot(spored: Spored): {
  readonly snapshot: CombatantSnapshot;
  readonly targetName: string;
} {
  const profile = getEnemyProfile(spored);
  const body = D100_BODIES[profile.bodyId] ?? D100_BODIES.spored_host;
  const armor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  return {
    snapshot: { body, armor },
    targetName: profile.name,
  };
}

function fallbackRangedPair(weaponId: RangedWeaponId): {
  readonly launcher: RangedLauncher;
  readonly ammo: Ammunition;
} {
  const def = getWeaponDef(weaponId);
  const maxR = Math.min(20, weaponRange(weaponId));
  return {
    launcher: {
      id: `generic_${weaponId.toLowerCase()}`,
      name: def?.name ?? 'Arme de tir',
      compatibleAmmoCategory: 'BALLISTIC_RIFLE',
      accuracyMod: 0,
      optimalRange: Math.max(4, Math.floor(maxR * 0.6)),
      maxRange: maxR,
      rangeFalloffPerTile: 4,
      burstCount: Math.max(1, def?.dice ?? 1),
      apCost: def?.mode === 'AREA' ? 2 : 1,
      magazineSize: def?.ammo ?? 20,
      currentAmmoCount: def?.ammo ?? 20,
      reloadApCost: 2,
      damageMultiplier: 1.0,
      critBonus: 0,
    },
    ammo: D100_AMMUNITIONS.ammo_rivet_tungsten_ap,
  };
}

function fallbackMeleeWeapon(weapon: D6MeleeWeapon | undefined): MeleeWeapon {
  return {
    ...D100_MELEE_WEAPONS.hydraulic_claw,
    id: `generic_${(weapon ?? 'hydraulic_claw').toLowerCase()}`,
    name: weapon ?? 'Outil de mêlée',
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
  options?: { readonly coverPenalty?: number },
): D100TargetPreviewInfo {
  const attacker = salvagerSnapshot(salvager);
  const { snapshot: defender, targetName } = sporedSnapshot(target);
  const distance = Math.max(Math.abs(target.x - salvager.x), Math.abs(target.y - salvager.y));

  if (mode === 'MELEE') {
    const meleeId = salvager.melee ?? 'HYDRAULIC_CLAW';
    const mapped = MELEE_MAPPING[meleeId];
    const weapon = mapped ?? fallbackMeleeWeapon(salvager.melee);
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
      converted: mapped !== undefined,
      weaponName: weapon.name,
      ammoName: null,
      targetName,
      distance,
    };
  }

  const rangedId: RangedWeaponId = getRangedWeapon(salvager) ?? 'HEAVY_RIVETER';
  const mapped = RANGED_MAPPING[rangedId];
  const { launcher, ammo } = mapped ?? fallbackRangedPair(rangedId);
  const preview = getHitPreview({
    kind: 'RANGED',
    attacker,
    defender,
    launcher,
    ammo,
    distance,
    coverPenalty: options?.coverPenalty ?? 0,
  });
  return {
    mode: 'RANGED',
    preview,
    converted: mapped !== undefined,
    weaponName: launcher.name,
    ammoName: ammo.name,
    targetName,
    distance,
  };
}

/** Formate la plage de dégâts PV estimée par projectile (et le nombre de tirs en rafale). */
export function formatD100DamageRange(preview: HitPreview): string {
  const min = Math.round(preview.minHpDamage);
  const max = Math.round(preview.maxHpDamage);
  const range = min === max ? `${min} PV` : `${min}–${max} PV`;
  return preview.burstCount > 1 ? `${range} ×${preview.burstCount}` : range;
}
