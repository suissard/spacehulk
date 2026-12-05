import { KIT_CATALOG, type KitDef } from './kits';
import { ARMOR_CATALOG, ARMOR_ORDER, type ArmorDef } from '../game/armors';
import { SHOP_CATALOG, type ShopItemDef } from '../game/shop';
import { LOADOUT_CATALOG } from '../game/squad';
import type { ArmorId, LoadoutId, RangedWeaponId } from '../game/types';
import { ROLE_UNLOCK_SCHEDULE, type RoleUnlockRule } from '../game/unlocks';
import {
  MELEE_WEAPONS_CATALOG,
  RANGED_TO_LOADOUT,
  RANGED_WEAPONS,
  describeWeaponSummary,
  type MeleeWeaponMeta,
  type RangedWeaponDef,
} from '../game/weapons';

export type UnlockCategory = 'role' | 'ranged' | 'melee' | 'armor' | 'kit' | 'cosmetic';

export type UnlockStatus = 'acquired' | 'next' | 'locked';

export type UnlockIconRef =
  | { kind: 'loadout'; loadoutId: LoadoutId }
  | { kind: 'armor'; armorId: ArmorId; loadoutId: LoadoutId }
  | { kind: 'cosmetic'; emoji: string; swatch?: string; accent?: string };

export interface UnlockTimelineItem {
  id: string;
  sourceId: string;
  name: string;
  shortName: string;
  subtitle?: string;
  description?: string;
  category: UnlockCategory;
  categoryLabel: string;
  icon: UnlockIconRef;
  requiredContracts: number;
  status: UnlockStatus;
  remainingContracts: number;
  encyclopediaId?: string;
  shopItemId?: string;
  loadoutId?: LoadoutId;
  armorId?: ArmorId;
  altTutorialId?: string;
  priceCredits?: number;
}

export interface TimelineRangedEntry {
  def: RangedWeaponDef;
  loadoutId?: LoadoutId;
  requiredLevels?: number;
}

export interface TimelineMeleeEntry extends MeleeWeaponMeta {
  requiredLevels?: number;
}

export interface TimelineKitEntry extends KitDef {
  requiredLevels?: number;
}

export interface UnlockTimelineCatalogs {
  roles: readonly RoleUnlockRule[];
  rangedWeapons: readonly TimelineRangedEntry[];
  meleeWeapons: readonly TimelineMeleeEntry[];
  armors: readonly ArmorDef[];
  kits: readonly TimelineKitEntry[];
  shopCosmetics: readonly ShopItemDef[];
}

export interface UnlockTimelineOptions {
  /** Nombre de contrats réussis (hors chantier d'instruction). */
  completedContracts: number;
  /** Optionnel : rôles déjà débloqués (ex. via Tuto IV ou achat anticipé au Comptoir). */
  unlockedLoadouts?: ReadonlySet<LoadoutId>;
  /** Optionnel : identifiants d'articles de boutique déjà achetés (`weapon:...`, `skin:...`). */
  purchasedShopIds?: ReadonlySet<string>;
  /** Optionnel : catalogues injectables (tests de dynamisme ou surcharges). */
  catalogs?: Partial<UnlockTimelineCatalogs>;
}

export const UNLOCK_CATEGORY_ORDER: readonly UnlockCategory[] = [
  'role',
  'ranged',
  'melee',
  'armor',
  'kit',
  'cosmetic',
];

export const UNLOCK_CATEGORY_LABELS: Readonly<Record<UnlockCategory, string>> = {
  role: 'Rôle',
  ranged: 'Arme à distance',
  melee: 'Arme de mêlée',
  armor: 'Armure',
  kit: 'Dotation',
  cosmetic: 'Finition & Consortium',
};

const CATEGORY_RANK: Readonly<Record<UnlockCategory, number>> = Object.fromEntries(
  UNLOCK_CATEGORY_ORDER.map((cat, idx) => [cat, idx]),
) as Record<UnlockCategory, number>;

const ARMOR_SHOWCASE_LOADOUT: Readonly<Record<ArmorId, LoadoutId>> = {
  LIGHT: 'PULSE_CARBINE',
  MEDIUM: 'FOREMAN_CUTTER',
  HEAVY: 'ROTARY_AUTOCANNON',
  SUPER_HEAVY: 'SWARM_MISSILES',
};

export function getDefaultUnlockTimelineCatalogs(): UnlockTimelineCatalogs {
  const rangedWeapons: TimelineRangedEntry[] = (
    Object.keys(RANGED_WEAPONS) as RangedWeaponId[]
  ).map((id) => ({
    def: RANGED_WEAPONS[id],
    loadoutId: RANGED_TO_LOADOUT[id],
  }));

  const armors: ArmorDef[] = ARMOR_ORDER.map((id) => ARMOR_CATALOG[id]);
  const shopCosmetics = SHOP_CATALOG.filter(
    (item) => item.category === 'armes' || item.category === 'apparences',
  );

  return {
    roles: ROLE_UNLOCK_SCHEDULE,
    rangedWeapons,
    meleeWeapons: MELEE_WEAPONS_CATALOG,
    armors,
    kits: KIT_CATALOG,
    shopCosmetics,
  };
}

function buildRoleMinLevelsLookup(roles: readonly RoleUnlockRule[]): Map<LoadoutId, number> {
  const map = new Map<LoadoutId, number>();
  for (const rule of roles) {
    map.set(rule.loadoutId, rule.minLevelsCompleted);
  }
  return map;
}

interface RawTimelineEntry {
  id: string;
  sourceId: string;
  name: string;
  shortName: string;
  subtitle?: string;
  description?: string;
  category: UnlockCategory;
  categoryLabel: string;
  icon: UnlockIconRef;
  requiredContracts: number;
  encyclopediaId?: string;
  shopItemId?: string;
  loadoutId?: LoadoutId;
  armorId?: ArmorId;
  altTutorialId?: string;
  priceCredits?: number;
}

function resolveContractsForLoadout(
  explicit: number | undefined,
  loadoutId: LoadoutId | undefined,
  roleLevels: ReadonlyMap<LoadoutId, number>,
): number | null {
  if (typeof explicit === 'number' && Number.isFinite(explicit)) {
    return Math.max(0, Math.floor(explicit));
  }
  if (loadoutId && roleLevels.has(loadoutId)) {
    return Math.max(0, Math.floor(roleLevels.get(loadoutId)!));
  }
  return null;
}

/**
 * Construit la chronologie complète des déblocages à partir des catalogues du jeu.
 * Fonction pure, déterministe et sans effet de bord.
 */
export function buildUnlockTimeline(options: UnlockTimelineOptions): UnlockTimelineItem[] {
  const completed = Number.isFinite(options.completedContracts)
    ? Math.max(0, Math.floor(options.completedContracts))
    : 0;
  const defaults = getDefaultUnlockTimelineCatalogs();
  const catalogs: UnlockTimelineCatalogs = {
    roles: options.catalogs?.roles ?? defaults.roles,
    rangedWeapons: options.catalogs?.rangedWeapons ?? defaults.rangedWeapons,
    meleeWeapons: options.catalogs?.meleeWeapons ?? defaults.meleeWeapons,
    armors: options.catalogs?.armors ?? defaults.armors,
    kits: options.catalogs?.kits ?? defaults.kits,
    shopCosmetics: options.catalogs?.shopCosmetics ?? defaults.shopCosmetics,
  };

  const roleLevels = buildRoleMinLevelsLookup(catalogs.roles);
  const raw: RawTimelineEntry[] = [];

  // 1. Rôles
  for (const rule of catalogs.roles) {
    const meta = LOADOUT_CATALOG[rule.loadoutId];
    raw.push({
      id: `role:${rule.loadoutId}`,
      sourceId: rule.loadoutId,
      name: meta?.roleLabel ?? rule.loadoutId,
      shortName: meta?.shortLabel ?? rule.loadoutId,
      subtitle: meta?.weaponLabel,
      description: meta?.mechanicSummary,
      category: 'role',
      categoryLabel: UNLOCK_CATEGORY_LABELS.role,
      icon: { kind: 'loadout', loadoutId: rule.loadoutId },
      requiredContracts: Math.max(0, Math.floor(rule.minLevelsCompleted)),
      loadoutId: rule.loadoutId,
      altTutorialId: rule.altTutorialId,
    });
  }

  // 2. Armes à distance
  for (const entry of catalogs.rangedWeapons) {
    const loadoutId = entry.loadoutId ?? (entry.def.id as LoadoutId);
    const req = resolveContractsForLoadout(entry.requiredLevels, loadoutId, roleLevels);
    if (req === null) continue;
    raw.push({
      id: `ranged:${entry.def.id}`,
      sourceId: entry.def.id,
      name: entry.def.name,
      shortName: entry.def.shortName,
      subtitle: describeWeaponSummary(entry.def),
      category: 'ranged',
      categoryLabel: UNLOCK_CATEGORY_LABELS.ranged,
      icon: { kind: 'loadout', loadoutId },
      requiredContracts: req,
      encyclopediaId: `weapon:${entry.def.id}`,
      loadoutId,
    });
  }

  // 3. Armes de mêlée
  for (const melee of catalogs.meleeWeapons) {
    const req = resolveContractsForLoadout(melee.requiredLevels, melee.loadoutId, roleLevels);
    if (req === null) continue;
    raw.push({
      id: `melee:${melee.id}`,
      sourceId: melee.id,
      name: melee.name,
      shortName: melee.shortName,
      subtitle: `${melee.dice} dé${melee.dice > 1 ? 's' : ''}${melee.frontBonus > 0 ? ` · +${melee.frontBonus} face` : ''}`,
      category: 'melee',
      categoryLabel: UNLOCK_CATEGORY_LABELS.melee,
      icon: { kind: 'loadout', loadoutId: melee.loadoutId },
      requiredContracts: req,
      encyclopediaId: `weapon:${melee.id}`,
      loadoutId: melee.loadoutId,
    });
  }

  // 4. Armures
  for (const armor of catalogs.armors) {
    raw.push({
      id: `armor:${armor.id}`,
      sourceId: armor.id,
      name: armor.name,
      shortName: armor.shortName,
      subtitle: `${armor.categoryLabel} · ${armor.ap} PA`,
      description: armor.description,
      category: 'armor',
      categoryLabel: UNLOCK_CATEGORY_LABELS.armor,
      icon: {
        kind: 'armor',
        armorId: armor.id,
        loadoutId: ARMOR_SHOWCASE_LOADOUT[armor.id] ?? 'FOREMAN_CUTTER',
      },
      requiredContracts: Math.max(0, Math.floor(armor.requiredLevels)),
      encyclopediaId: `armor:${armor.id}`,
      armorId: armor.id,
      priceCredits: armor.price,
    });
  }

  // 5. Dotations consommables
  for (const kit of catalogs.kits) {
    const req = resolveContractsForLoadout(kit.requiredLevels, kit.loadoutId, roleLevels);
    if (req === null) continue;
    const roleMeta = LOADOUT_CATALOG[kit.loadoutId];
    raw.push({
      id: `kit:${kit.loadoutId}`,
      sourceId: kit.loadoutId,
      name: kit.name,
      shortName: roleMeta?.shortLabel ?? kit.name,
      subtitle: `Dotation · ${kit.price} ¤`,
      description: `Équipement consommable requis pour déployer un ${roleMeta?.roleLabel ?? kit.loadoutId}.`,
      category: 'kit',
      categoryLabel: UNLOCK_CATEGORY_LABELS.kit,
      icon: { kind: 'loadout', loadoutId: kit.loadoutId },
      requiredContracts: req,
      loadoutId: kit.loadoutId,
      priceCredits: kit.price,
    });
  }

  // 6. Finitions & Consortiums (boutique)
  for (const item of catalogs.shopCosmetics) {
    const req = resolveContractsForLoadout(item.requiredLevels, item.requiredLoadout, roleLevels);
    if (req === null) continue;
    const swatch = item.weaponFinish?.swatch ?? item.consortiumPreset?.swatch;
    const accent = item.weaponFinish?.accent ?? item.consortiumPreset?.accent;
    raw.push({
      id: `cosmetic:${item.id}`,
      sourceId: item.id,
      name: item.name,
      shortName: item.name,
      subtitle: item.subtitle,
      description: item.description,
      category: 'cosmetic',
      categoryLabel: item.category === 'armes' ? 'Finition' : 'Consortium',
      icon: {
        kind: 'cosmetic',
        emoji: item.icon,
        swatch,
        accent,
      },
      requiredContracts: req,
      shopItemId: item.id,
      loadoutId: item.requiredLoadout,
      priceCredits: item.price,
    });
  }

  // Déterminer l'acquisition réelle avant calcul du prochain palier
  const isAcquired = (entry: RawTimelineEntry): boolean => {
    if (completed >= entry.requiredContracts) return true;
    if (entry.shopItemId && options.purchasedShopIds?.has(entry.shopItemId)) return true;
    if (
      entry.loadoutId &&
      entry.category !== 'armor' &&
      options.unlockedLoadouts?.has(entry.loadoutId)
    ) {
      return true;
    }
    return false;
  };

  let minNextContracts = Infinity;
  const acquiredMap = new Map<string, boolean>();
  for (const entry of raw) {
    const acq = isAcquired(entry);
    acquiredMap.set(entry.id, acq);
    if (!acq && entry.requiredContracts < minNextContracts) {
      minNextContracts = entry.requiredContracts;
    }
  }

  const items: UnlockTimelineItem[] = raw.map((entry) => {
    const acq = acquiredMap.get(entry.id) ?? false;
    const status: UnlockStatus = acq
      ? 'acquired'
      : entry.requiredContracts === minNextContracts
        ? 'next'
        : 'locked';
    const remainingContracts = acq ? 0 : Math.max(1, entry.requiredContracts - completed);
    return {
      ...entry,
      status,
      remainingContracts,
    };
  });

  items.sort((a, b) => {
    if (a.requiredContracts !== b.requiredContracts) {
      return a.requiredContracts - b.requiredContracts;
    }
    const catDiff = CATEGORY_RANK[a.category] - CATEGORY_RANK[b.category];
    if (catDiff !== 0) return catDiff;
    const nameDiff = a.name.localeCompare(b.name, 'fr');
    if (nameDiff !== 0) return nameDiff;
    return a.id.localeCompare(b.id, 'fr');
  });

  return items;
}

/**
 * Retourne un aperçu compact (par défaut 6 éléments) centré sur les prochains
 * déblocages, ou les derniers acquis si tout est débloqué.
 */
export function getTimelinePreviewItems(
  items: readonly UnlockTimelineItem[],
  limit = 6,
): UnlockTimelineItem[] {
  if (limit <= 0 || items.length === 0) return [];
  const upcoming = items.filter((item) => item.status !== 'acquired');
  if (upcoming.length > 0) {
    return upcoming.slice(0, limit);
  }
  return items.slice(Math.max(0, items.length - limit));
}

export interface NextTimelineMilestone {
  requiredContracts: number;
  remainingContracts: number;
  items: UnlockTimelineItem[];
}

export function getNextTimelineMilestone(
  items: readonly UnlockTimelineItem[],
): NextTimelineMilestone | null {
  const nextItems = items.filter((item) => item.status === 'next');
  if (nextItems.length === 0) return null;
  return {
    requiredContracts: nextItems[0].requiredContracts,
    remainingContracts: nextItems[0].remainingContracts,
    items: nextItems,
  };
}

export function formatContractsLabel(count: number): string {
  if (count <= 0) return 'Départ';
  return `${count} contrat${count > 1 ? 's' : ''}`;
}
