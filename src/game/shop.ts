import {
  mergePaletteWithDefaults,
  type ChapterPreset,
  type PaintPalette,
} from '../paint/palette';
import {
  getCompletedLevelsCount,
  getMissionProgressKey,
  type ProgressionData,
} from '../utils/progression';
import { computeDifficultyProfile } from './generator';
import { LOADOUT_CATALOG } from './squad';
import type { LoadoutId, MissionDef } from './types';
import { isLoadoutUnlocked } from './unlocks';

export const ECONOMY_STORAGE_KEY = 'spacehulk_economy_v1';
export const ECONOMY_SCHEMA_VERSION = 1 as const;
export const CURRENCY_NAME = 'Sceaux de Pureté';
export const CURRENCY_SYMBOL = '⚜';

export type ShopCategory = 'roles' | 'armes' | 'apparences';

export interface WeaponFinishDef {
  id: string;
  name: string;
  subtitle: string;
  swatch: string;
  accent: string;
  weaponSlots: Pick<
    PaintPalette,
    'armeDroite' | 'armeDroiteMetal' | 'armeGauche' | 'armeGaucheDoigts' | 'armeGaucheEnergie'
  >;
}

export interface ShopItemDef {
  id: string;
  category: ShopCategory;
  name: string;
  subtitle: string;
  description: string;
  price: number;
  icon: string;
  requiredLevels?: number;
  requiredLoadout?: LoadoutId;
  loadoutId?: LoadoutId;
  chapterPreset?: ChapterPreset;
  weaponFinish?: WeaponFinishDef;
}

export interface EconomyData {
  version: typeof ECONOMY_SCHEMA_VERSION;
  balance: number;
  totalEarned: number;
  purchasedIds: string[];
}

export interface MissionRewardParams {
  isTutorial?: boolean;
  isProcedural?: boolean;
  tier?: number;
  isFirstClear: boolean;
  kills: number;
  marinesAlive: number;
  squadTotal: number;
}

export interface MissionRewardBreakdown {
  base: number;
  intactBonus: number;
  killsBonus: number;
  total: number;
  isFirstClear: boolean;
}

export type ShopItemStatus = 'owned' | 'available' | 'locked' | 'insufficient_funds';

export interface ShopItemEvaluation {
  status: ShopItemStatus;
  ownedViaProgression: boolean;
  canBuy: boolean;
  reason: string;
}

export type PurchaseErrorCode =
  | 'UNKNOWN_ITEM'
  | 'ALREADY_OWNED'
  | 'PREREQUISITE_MISSING'
  | 'INSUFFICIENT_FUNDS';

export interface PurchaseResult {
  ok: boolean;
  economy: EconomyData;
  item: ShopItemDef | null;
  errorCode?: PurchaseErrorCode;
  message: string;
}

export const SHOP_CHAPTER_PRESETS: readonly ChapterPreset[] = [
  {
    id: 'sanguinary-gold',
    name: 'Garde Sanguinienne',
    subtitle: 'Armure d’or d’élite',
    swatch: '#d97706',
    accent: '#fef08a',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#d97706',
        casque: '#f59e0b',
        epauliereDroite: '#d97706',
        bordureEpauliereDroite: '#7f1d1d',
        epauliereGauche: '#d97706',
        bordureEpauliereGauche: '#fef08a',
        brasDroit: '#d97706',
        brasGauche: '#b45309',
        jambeDroite: '#b45309',
        jambeGauche: '#d97706',
        armeDroite: '#7f1d1d',
        armeDroiteMetal: '#94a3b8',
        armeGauche: '#d97706',
        armeGaucheDoigts: '#fbbf24',
        armeGaucheEnergie: '#60a5fa',
        yeux: '#ef4444',
        yeuxReflet: '#fecaca',
        ornements: '#fef08a',
        contours: '#2a1804',
      }),
    ),
  },
  {
    id: 'death-company',
    name: 'Compagnie de la Mort',
    subtitle: 'Noir & croix écarlates',
    swatch: '#111827',
    accent: '#dc2626',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#111827',
        casque: '#1f2937',
        epauliereDroite: '#111827',
        bordureEpauliereDroite: '#dc2626',
        epauliereGauche: '#111827',
        bordureEpauliereGauche: '#dc2626',
        brasDroit: '#111827',
        brasGauche: '#111827',
        jambeDroite: '#090d16',
        jambeGauche: '#111827',
        armeDroite: '#991b1b',
        armeDroiteMetal: '#64748b',
        armeGauche: '#111827',
        armeGaucheDoigts: '#dc2626',
        armeGaucheEnergie: '#f87171',
        yeux: '#ef4444',
        yeuxReflet: '#fee2e2',
        ornements: '#e2e8f0',
        contours: '#020617',
      }),
    ),
  },
  {
    id: 'legion-damned',
    name: 'Légion des Damnés',
    subtitle: 'Spectre d’obsidienne & feu',
    swatch: '#0f172a',
    accent: '#f97316',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#0f172a',
        casque: '#e2e8f0',
        epauliereDroite: '#0f172a',
        bordureEpauliereDroite: '#f97316',
        epauliereGauche: '#0f172a',
        bordureEpauliereGauche: '#f97316',
        brasDroit: '#0f172a',
        brasGauche: '#0f172a',
        jambeDroite: '#020617',
        jambeGauche: '#0f172a',
        armeDroite: '#334155',
        armeDroiteMetal: '#94a3b8',
        armeGauche: '#0f172a',
        armeGaucheDoigts: '#f97316',
        armeGaucheEnergie: '#fb923c',
        yeux: '#f97316',
        yeuxReflet: '#fed7aa',
        ornements: '#f8fafc',
        contours: '#020617',
      }),
    ),
  },
  {
    id: 'custodes-auramite',
    name: 'Auramite Impériale',
    subtitle: 'Or impérial & pourpre',
    swatch: '#ca8a04',
    accent: '#9333ea',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#ca8a04',
        casque: '#eab308',
        epauliereDroite: '#ca8a04',
        bordureEpauliereDroite: '#7e22ce',
        epauliereGauche: '#ca8a04',
        bordureEpauliereGauche: '#f8fafc',
        brasDroit: '#ca8a04',
        brasGauche: '#ca8a04',
        jambeDroite: '#a16207',
        jambeGauche: '#ca8a04',
        armeDroite: '#6b21a8',
        armeDroiteMetal: '#cbd5e1',
        armeGauche: '#ca8a04',
        armeGaucheDoigts: '#fde047',
        armeGaucheEnergie: '#38bdf8',
        yeux: '#22d3ee',
        yeuxReflet: '#cffafe',
        ornements: '#f8fafc',
        contours: '#1c1917',
      }),
    ),
  },
] as const;

export const WEAPON_FINISHES: readonly WeaponFinishDef[] = [
  {
    id: 'bolter-or',
    name: 'Dorure Relique',
    subtitle: 'Capot doré & acier poli',
    swatch: '#eab308',
    accent: '#fde68a',
    weaponSlots: {
      armeDroite: '#ca8a04',
      armeDroiteMetal: '#94a3b8',
      armeGauche: '#ca8a04',
      armeGaucheDoigts: '#facc15',
      armeGaucheEnergie: '#38bdf8',
    },
  },
  {
    id: 'plasma-emeraude',
    name: 'Champ Émeraude',
    subtitle: 'Arc énergétique vert auspex',
    swatch: '#10b981',
    accent: '#a7f3d0',
    weaponSlots: {
      armeDroite: '#1e293b',
      armeDroiteMetal: '#64748b',
      armeGauche: '#065f46',
      armeGaucheDoigts: '#10b981',
      armeGaucheEnergie: '#34d399',
    },
  },
  {
    id: 'pyro-forge',
    name: 'Forge Pyroclaste',
    subtitle: 'Bronze volcanique & braises',
    swatch: '#ea580c',
    accent: '#fed7aa',
    weaponSlots: {
      armeDroite: '#7c2d12',
      armeDroiteMetal: '#475569',
      armeGauche: '#9a3412',
      armeGaucheDoigts: '#f97316',
      armeGaucheEnergie: '#fbbf24',
    },
  },
  {
    id: 'warp-amethyste',
    name: 'Relique Warp',
    subtitle: 'Énergie psychique améthyste',
    swatch: '#9333ea',
    accent: '#e9d5ff',
    weaponSlots: {
      armeDroite: '#3b0764',
      armeDroiteMetal: '#94a3b8',
      armeGauche: '#581c87',
      armeGaucheDoigts: '#a855f7',
      armeGaucheEnergie: '#e879f9',
    },
  },
] as const;

const WEAPON_FINISH_BY_ID: Readonly<Record<string, WeaponFinishDef>> = Object.fromEntries(
  WEAPON_FINISHES.map((w) => [w.id, w]),
);

const SHOP_CHAPTER_BY_ID: Readonly<Record<string, ChapterPreset>> = Object.fromEntries(
  SHOP_CHAPTER_PRESETS.map((c) => [c.id, c]),
);

export function applyWeaponFinishToPalette(
  palette: PaintPalette,
  finish: WeaponFinishDef,
): PaintPalette {
  return mergePaletteWithDefaults({
    ...palette,
    ...finish.weaponSlots,
  });
}

export const SHOP_CATALOG: readonly ShopItemDef[] = [
  // Rôles (déblocage anticipé cohérent avec unlocks.ts — aucun avantage pay-to-win)
  {
    id: 'role:HEAVY_FLAMER',
    category: 'roles',
    name: LOADOUT_CATALOG.HEAVY_FLAMER.roleLabel,
    subtitle: LOADOUT_CATALOG.HEAVY_FLAMER.weaponLabel,
    description: 'Purge de zone à courte portée (6 charges, tue sur 2+). Déblocable aussi au Tuto IV ou après 1 niveau.',
    price: 75,
    icon: LOADOUT_CATALOG.HEAVY_FLAMER.icon,
    requiredLevels: 0,
    loadoutId: 'HEAVY_FLAMER',
  },
  {
    id: 'role:CHAINFIST',
    category: 'roles',
    name: LOADOUT_CATALOG.CHAINFIST.roleLabel,
    subtitle: LOADOUT_CATALOG.CHAINFIST.weaponLabel,
    description: 'Brèche automatique des portes blindées en 1 PA tout en conservant le Fulgurant.',
    price: 110,
    icon: LOADOUT_CATALOG.CHAINFIST.icon,
    requiredLevels: 0,
    loadoutId: 'CHAINFIST',
  },
  {
    id: 'role:ASSAULT_CANNON',
    category: 'roles',
    name: LOADOUT_CATALOG.ASSAULT_CANNON.roleLabel,
    subtitle: LOADOUT_CATALOG.ASSAULT_CANNON.weaponLabel,
    description: 'Rafale 3D6 sur 5+ avec Alerte sans enrayage et 1 rechargement tactique.',
    price: 150,
    icon: LOADOUT_CATALOG.ASSAULT_CANNON.icon,
    requiredLevels: 1,
    loadoutId: 'ASSAULT_CANNON',
  },
  {
    id: 'role:LIGHTNING_CLAWS',
    category: 'roles',
    name: LOADOUT_CATALOG.LIGHTNING_CLAWS.roleLabel,
    subtitle: LOADOUT_CATALOG.LIGHTNING_CLAWS.weaponLabel,
    description: 'Duelliste pur : 2D6 au corps-à-corps de face (+1) pour verrouiller les goulets.',
    price: 200,
    icon: LOADOUT_CATALOG.LIGHTNING_CLAWS.icon,
    requiredLevels: 2,
    loadoutId: 'LIGHTNING_CLAWS',
  },
  {
    id: 'role:THUNDER_HAMMER',
    category: 'roles',
    name: LOADOUT_CATALOG.THUNDER_HAMMER.roleLabel,
    subtitle: LOADOUT_CATALOG.THUNDER_HAMMER.weaponLabel,
    description: '+1 en mêlée de face et Bouclier Tempête (-1 dé ennemi en défense).',
    price: 260,
    icon: LOADOUT_CATALOG.THUNDER_HAMMER.icon,
    requiredLevels: 3,
    loadoutId: 'THUNDER_HAMMER',
  },
  {
    id: 'role:LIBRARIAN',
    category: 'roles',
    name: LOADOUT_CATALOG.LIBRARIAN.roleLabel,
    subtitle: LOADOUT_CATALOG.LIBRARIAN.weaponLabel,
    description: 'Maîtrise des pouvoirs Psi (Prescience, Barrière, Tempête) et Hache de Force.',
    price: 340,
    icon: LOADOUT_CATALOG.LIBRARIAN.icon,
    requiredLevels: 4,
    loadoutId: 'LIBRARIAN',
  },

  // Armes (finitions cosmétiques SVG, zéro bonus statistique)
  {
    id: 'weapon:bolter-or',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['bolter-or'].name,
    subtitle: WEAPON_FINISH_BY_ID['bolter-or'].subtitle,
    description: 'Finition cosmétique or & acier poli appliquée aux armes droite et gauche.',
    price: 60,
    icon: '✨',
    requiredLevels: 0,
    weaponFinish: WEAPON_FINISH_BY_ID['bolter-or'],
  },
  {
    id: 'weapon:plasma-emeraude',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['plasma-emeraude'].name,
    subtitle: WEAPON_FINISH_BY_ID['plasma-emeraude'].subtitle,
    description: 'Lame et champ énergétique teintés vert auspex sur vos Terminators.',
    price: 90,
    icon: '💚',
    requiredLevels: 1,
    weaponFinish: WEAPON_FINISH_BY_ID['plasma-emeraude'],
  },
  {
    id: 'weapon:pyro-forge',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['pyro-forge'].name,
    subtitle: WEAPON_FINISH_BY_ID['pyro-forge'].subtitle,
    description: 'Patine bronze volcanique et champ incandescent (cosmétique uniquement).',
    price: 120,
    icon: '🔥',
    requiredLoadout: 'HEAVY_FLAMER',
    weaponFinish: WEAPON_FINISH_BY_ID['pyro-forge'],
  },
  {
    id: 'weapon:warp-amethyste',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['warp-amethyste'].name,
    subtitle: WEAPON_FINISH_BY_ID['warp-amethyste'].subtitle,
    description: 'Gravures améthyste & champ psychique violet pour vos reliques (cosmétique).',
    price: 160,
    icon: '🔮',
    requiredLoadout: 'LIBRARIAN',
    weaponFinish: WEAPON_FINISH_BY_ID['warp-amethyste'],
  },

  // Apparences (4 Chapitres exclusifs en plus des 10 Chapitres gratuits)
  {
    id: 'skin:sanguinary-gold',
    category: 'apparences',
    name: SHOP_CHAPTER_BY_ID['sanguinary-gold'].name,
    subtitle: SHOP_CHAPTER_BY_ID['sanguinary-gold'].subtitle,
    description: 'Livrée d’or des vétérans d’élite Blood Angels utilisable dans l’éditeur.',
    price: 80,
    icon: '🛡️',
    requiredLevels: 0,
    chapterPreset: SHOP_CHAPTER_BY_ID['sanguinary-gold'],
  },
  {
    id: 'skin:death-company',
    category: 'apparences',
    name: SHOP_CHAPTER_BY_ID['death-company'].name,
    subtitle: SHOP_CHAPTER_BY_ID['death-company'].subtitle,
    description: 'Armure noire cérémonielle marquée de rouge sang pour l’assaut.',
    price: 110,
    icon: '⚔️',
    requiredLevels: 1,
    chapterPreset: SHOP_CHAPTER_BY_ID['death-company'],
  },
  {
    id: 'skin:legion-damned',
    category: 'apparences',
    name: SHOP_CHAPTER_BY_ID['legion-damned'].name,
    subtitle: SHOP_CHAPTER_BY_ID['legion-damned'].subtitle,
    description: 'Armure noire spectrale, casque osseux et ornements incandescents.',
    price: 150,
    icon: '💀',
    requiredLevels: 3,
    chapterPreset: SHOP_CHAPTER_BY_ID['legion-damned'],
  },
  {
    id: 'skin:custodes-auramite',
    category: 'apparences',
    name: SHOP_CHAPTER_BY_ID['custodes-auramite'].name,
    subtitle: SHOP_CHAPTER_BY_ID['custodes-auramite'].subtitle,
    description: 'Livrée d’auramite impériale réservée aux capitaines aguerris.',
    price: 220,
    icon: '👑',
    requiredLevels: 5,
    chapterPreset: SHOP_CHAPTER_BY_ID['custodes-auramite'],
  },
] as const;

const ITEM_BY_ID: Readonly<Record<string, ShopItemDef>> = Object.fromEntries(
  SHOP_CATALOG.map((item) => [item.id, item]),
);

export function getShopItemById(id: string): ShopItemDef | null {
  return ITEM_BY_ID[id] ?? null;
}

export function createEmptyEconomy(): EconomyData {
  return {
    version: ECONOMY_SCHEMA_VERSION,
    balance: 0,
    totalEarned: 0,
    purchasedIds: [],
  };
}

function isFiniteNonNegInt(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/**
 * Parse et assainit l'état économique versionné depuis `localStorage`.
 * Ne lève jamais d'exception sur JSON corrompu, version inconnue ou entrées invalides.
 */
export function parseEconomy(raw: string | null): EconomyData {
  if (!raw || typeof raw !== 'string') {
    return createEmptyEconomy();
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return createEmptyEconomy();
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== ECONOMY_SCHEMA_VERSION) {
      return createEmptyEconomy();
    }

    const balance = isFiniteNonNegInt(obj.balance) ? Math.floor(obj.balance) : 0;
    const totalEarned = Math.max(
      balance,
      isFiniteNonNegInt(obj.totalEarned) ? Math.floor(obj.totalEarned) : balance,
    );

    const purchasedSet = new Set<string>();
    if (Array.isArray(obj.purchasedIds)) {
      for (const id of obj.purchasedIds) {
        if (typeof id === 'string' && id in ITEM_BY_ID) {
          purchasedSet.add(id);
        }
      }
    }

    return {
      version: ECONOMY_SCHEMA_VERSION,
      balance,
      totalEarned,
      purchasedIds: Array.from(purchasedSet),
    };
  } catch {
    return createEmptyEconomy();
  }
}

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadEconomy(
  storage: Pick<Storage, 'getItem'> | null | undefined = getDefaultStorage(),
): EconomyData {
  if (!storage) return createEmptyEconomy();
  try {
    return parseEconomy(storage.getItem(ECONOMY_STORAGE_KEY));
  } catch {
    return createEmptyEconomy();
  }
}

export function saveEconomy(
  data: EconomyData,
  storage: Pick<Storage, 'setItem'> | null | undefined = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const cleanBalance = isFiniteNonNegInt(data.balance) ? Math.floor(data.balance) : 0;
    const cleanTotal = Math.max(
      cleanBalance,
      isFiniteNonNegInt(data.totalEarned) ? Math.floor(data.totalEarned) : cleanBalance,
    );
    const cleanIds = Array.from(
      new Set(data.purchasedIds.filter((id) => typeof id === 'string' && id in ITEM_BY_ID)),
    );
    storage.setItem(
      ECONOMY_STORAGE_KEY,
      JSON.stringify({
        version: ECONOMY_SCHEMA_VERSION,
        balance: cleanBalance,
        totalEarned: cleanTotal,
        purchasedIds: cleanIds,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Calcule la récompense en Sceaux de Pureté pour une victoire.
 */
export function calculateMissionReward(params: MissionRewardParams): MissionRewardBreakdown {
  if (params.isTutorial) {
    const base = params.isFirstClear ? 25 : 5;
    return {
      base,
      intactBonus: 0,
      killsBonus: 0,
      total: base,
      isFirstClear: params.isFirstClear,
    };
  }

  let firstBase = 60;
  if (params.isProcedural) {
    const tier = Math.max(1, Math.min(5, Math.floor(params.tier ?? 1)));
    firstBase = 40 + tier * 15;
  }

  const base = params.isFirstClear ? firstBase : Math.round(firstBase * 0.35);
  const squadTotal = Math.max(1, Math.floor(params.squadTotal));
  const marinesAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.marinesAlive)));
  const intactBonus = marinesAlive === squadTotal ? 15 : 0;
  const kills = Math.max(0, Math.floor(params.kills));
  const killsBonus = Math.min(30, kills * 2);

  return {
    base,
    intactBonus,
    killsBonus,
    total: base + intactBonus + killsBonus,
    isFirstClear: params.isFirstClear,
  };
}

export function creditCurrency(economy: EconomyData, amount: number): EconomyData {
  if (!Number.isFinite(amount) || amount <= 0) return economy;
  const gain = Math.floor(amount);
  return {
    ...economy,
    balance: economy.balance + gain,
    totalEarned: economy.totalEarned + gain,
  };
}

export function getPurchasedLoadoutIds(economy: EconomyData): LoadoutId[] {
  const result: LoadoutId[] = [];
  for (const id of economy.purchasedIds) {
    const item = ITEM_BY_ID[id];
    if (item?.loadoutId) {
      result.push(item.loadoutId);
    }
  }
  return result;
}

export function getPurchasedChapterPresets(economy: EconomyData): ChapterPreset[] {
  const result: ChapterPreset[] = [];
  for (const id of economy.purchasedIds) {
    const item = ITEM_BY_ID[id];
    if (item?.chapterPreset) {
      result.push(item.chapterPreset);
    }
  }
  return result;
}

export function getPurchasedWeaponFinishes(economy: EconomyData): WeaponFinishDef[] {
  const result: WeaponFinishDef[] = [];
  for (const id of economy.purchasedIds) {
    const item = ITEM_BY_ID[id];
    if (item?.weaponFinish) {
      result.push(item.weaponFinish);
    }
  }
  return result;
}

export function getShopItemState(
  item: ShopItemDef,
  economy: EconomyData,
  progression: ProgressionData,
): ShopItemEvaluation {
  const purchasedSet = new Set(economy.purchasedIds);
  const purchasedLoadouts = getPurchasedLoadoutIds(economy);

  if (purchasedSet.has(item.id)) {
    return {
      status: 'owned',
      ownedViaProgression: false,
      canBuy: false,
      reason: 'Déjà possédé dans votre arsenal.',
    };
  }

  if (item.loadoutId && isLoadoutUnlocked(item.loadoutId, progression)) {
    return {
      status: 'owned',
      ownedViaProgression: true,
      canBuy: false,
      reason: 'Déjà débloqué grâce à vos victoires en mission.',
    };
  }

  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== undefined && completedLevels < item.requiredLevels) {
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : ${item.requiredLevels} mission${item.requiredLevels > 1 ? 's' : ''} réussie${item.requiredLevels > 1 ? 's' : ''} (${completedLevels}/${item.requiredLevels}).`,
    };
  }

  if (
    item.requiredLoadout &&
    !isLoadoutUnlocked(item.requiredLoadout, progression, purchasedLoadouts)
  ) {
    const reqMeta = LOADOUT_CATALOG[item.requiredLoadout];
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : débloquer le rôle ${reqMeta.roleLabel} (${reqMeta.weaponLabel}).`,
    };
  }

  if (economy.balance < item.price) {
    const missing = item.price - economy.balance;
    return {
      status: 'insufficient_funds',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Solde insuffisant : il manque ${missing} ${CURRENCY_SYMBOL} (${economy.balance}/${item.price}).`,
    };
  }

  return {
    status: 'available',
    ownedViaProgression: false,
    canBuy: true,
    reason: `Disponible pour ${item.price} ${CURRENCY_SYMBOL}.`,
  };
}

export function purchaseShopItem(
  economy: EconomyData,
  itemId: string,
  progression: ProgressionData,
): PurchaseResult {
  const item = getShopItemById(itemId);
  if (!item) {
    return {
      ok: false,
      economy,
      item: null,
      errorCode: 'UNKNOWN_ITEM',
      message: 'Article introuvable dans le catalogue.',
    };
  }

  const evaluation = getShopItemState(item, economy, progression);
  if (evaluation.status === 'owned') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'ALREADY_OWNED',
      message: evaluation.reason,
    };
  }
  if (evaluation.status === 'locked') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'PREREQUISITE_MISSING',
      message: evaluation.reason,
    };
  }
  if (evaluation.status === 'insufficient_funds') {
    return {
      ok: false,
      economy,
      item,
      errorCode: 'INSUFFICIENT_FUNDS',
      message: evaluation.reason,
    };
  }

  const nextEconomy: EconomyData = {
    ...economy,
    balance: economy.balance - item.price,
    purchasedIds: [...economy.purchasedIds, item.id],
  };

  return {
    ok: true,
    economy: nextEconomy,
    item,
    message: `${item.name} acquis pour ${item.price} ${CURRENCY_SYMBOL}.`,
  };
}

/**
 * Estime la récompense de base d'une mission avant son lancement (pour l'accueil et le briefing).
 */
export function estimateNextMissionReward(
  mission: Pick<MissionDef, 'id' | 'isProcedural' | 'isTutorial' | 'missionNumber'>,
  progression: ProgressionData,
): number {
  const key = getMissionProgressKey(mission);
  const isFirstClear = !progression.completed[key];
  const tier =
    mission.isProcedural && typeof mission.missionNumber === 'number'
      ? computeDifficultyProfile(mission.missionNumber).tier
      : 1;
  return calculateMissionReward({
    isTutorial: mission.isTutorial,
    isProcedural: mission.isProcedural,
    tier,
    isFirstClear,
    kills: 0,
    marinesAlive: 0,
    squadTotal: 5,
  }).base;
}

/**
 * Compte unique des articles actuellement achetables dans la boutique (badge Accueil & Nav).
 * Retourne toujours 0 quand les transactions sont bloquées (`guest` ou `offline`).
 */
export function selectBuyableCount(
  economy: EconomyData,
  progression: ProgressionData,
  economyMode: 'local' | 'guest' | 'online' | 'offline',
): number {
  if (economyMode !== 'local' && economyMode !== 'online') return 0;
  let count = 0;
  for (const item of SHOP_CATALOG) {
    if (getShopItemState(item, economy, progression).canBuy) count += 1;
  }
  return count;
}
