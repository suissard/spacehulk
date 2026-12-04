/**
 * Variantes de simulation : composition d'équipe (dotation et armure par emplacement) et
 * surcharges des statistiques d'armures et d'armes de tir, pour comparer des réglages
 * d'équilibrage sur un même lot de cartes et de graines.
 *
 * Les surcharges sont appliquées en modifiant les catalogues le temps d'une partie, puis
 * restaurées : le moteur lit toutes ces valeurs via `ARMOR_CATALOG` / `RANGED_WEAPONS`.
 */
import { ARMOR_CATALOG, type ArmorDef } from '../armors';
import { RANGED_WEAPONS, type RangedWeaponDef } from '../weapons';
import type { ArmorId, LoadoutId, RangedWeaponId } from '../types';

/** Statistiques d'armure modifiables. */
export const ARMOR_STAT_KEYS = ['ap', 'meleeBonus', 'defenseDiceMod'] as const;
export type ArmorStatKey = (typeof ARMOR_STAT_KEYS)[number];

/** Statistiques d'arme de tir modifiables. */
export const WEAPON_STAT_KEYS = [
  'dice',
  'hit',
  'sustainedHit',
  'range',
  'ammo',
  'areaKill',
] as const;
export type WeaponStatKey = (typeof WEAPON_STAT_KEYS)[number];

export const ARMOR_STAT_LABELS: Readonly<Record<ArmorStatKey, string>> = {
  ap: 'PA',
  meleeBonus: 'Bonus CàC',
  defenseDiceMod: 'Mod. défense',
};

export const WEAPON_STAT_LABELS: Readonly<Record<WeaponStatKey, string>> = {
  dice: 'Dés',
  hit: 'Touche',
  sustainedHit: 'Soutenu',
  range: 'Portée',
  ammo: 'Munitions',
  areaKill: 'Zone (seuil)',
};

export type ArmorStatOverrides = Partial<Record<ArmorId, Partial<Record<ArmorStatKey, number>>>>;
export type WeaponStatOverrides = Partial<
  Record<RangedWeaponId, Partial<Record<WeaponStatKey, number>>>
>;

export interface StatOverrides {
  armors?: ArmorStatOverrides;
  weapons?: WeaponStatOverrides;
}

export interface SimVariant {
  label: string;
  /** Dotations imposées par emplacement (L/Z/G/D/N), sinon celles du contrat. */
  squad?: Partial<Record<string, LoadoutId>>;
  /** Armures imposées par emplacement. */
  squadArmors?: Partial<Record<string, ArmorId>>;
  stats?: StatOverrides;
}

/** Nombre de statistiques surchargées (pour l'affichage). */
export function countStatOverrides(stats?: StatOverrides): number {
  let n = 0;
  for (const o of Object.values(stats?.armors ?? {})) n += Object.keys(o ?? {}).length;
  for (const o of Object.values(stats?.weapons ?? {})) n += Object.keys(o ?? {}).length;
  return n;
}

/**
 * Exécute `fn` avec les statistiques surchargées, puis restaure les catalogues (même en cas
 * d'exception). Sans surcharge, appelle simplement `fn`.
 */
export function withStatOverrides<T>(stats: StatOverrides | undefined, fn: () => T): T {
  if (!stats || countStatOverrides(stats) === 0) return fn();
  const restore: (() => void)[] = [];
  const patch = <D extends object>(def: D, values: Partial<Record<string, number>>) => {
    const target = def as Record<string, unknown>;
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined || !Number.isFinite(value)) continue;
      const had = Object.prototype.hasOwnProperty.call(target, key);
      const previous = target[key];
      target[key] = value;
      restore.push(() => {
        if (had) target[key] = previous;
        else delete target[key];
      });
    }
  };
  try {
    for (const [id, values] of Object.entries(stats.armors ?? {})) {
      const def = (ARMOR_CATALOG as Record<string, ArmorDef>)[id];
      if (def && values) patch(def, values);
    }
    for (const [id, values] of Object.entries(stats.weapons ?? {})) {
      const def = (RANGED_WEAPONS as Record<string, RangedWeaponDef>)[id];
      if (def && values) patch(def, values);
    }
    return fn();
  } finally {
    for (let i = restore.length - 1; i >= 0; i--) restore[i]();
  }
}
