import {
  mergePaletteWithDefaults,
  type ConsortiumPreset,
  type PaintPalette,
} from '../domain/paintPalette';
import {
  getCompletedLevelsCount,
  getMissionProgressKey,
  type ProgressionData,
} from '../domain/progression';
import { computeDifficultyProfile } from './generator';
import { LOADOUT_CATALOG } from './squad';
import type { LoadoutId, MissionDef } from './types';
import { isLoadoutUnlocked } from './unlocks';

export const ECONOMY_STORAGE_KEY = 'terranullius_economy_v1';
export const ECONOMY_SCHEMA_VERSION = 1 as const;
export const CURRENCY_NAME = 'Crédits de Salvage';
export const CURRENCY_SYMBOL = '¤';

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
  consortiumPreset?: ConsortiumPreset;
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
  salvagersAlive: number;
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

export const SHOP_CONSORTIUM_PRESETS: readonly ConsortiumPreset[] = [
  {
    id: 'laiton-lourd',
    name: 'Directoire Laiton',
    subtitle: 'Exosquelette laiton brossé',
    swatch: '#d97706',
    accent: '#fef08a',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#d97706',
        casque: '#f59e0b',
        epauliereDroite: '#d97706',
        bordureEpauliereDroite: '#7c2d12',
        epauliereGauche: '#d97706',
        bordureEpauliereGauche: '#fef08a',
        brasDroit: '#d97706',
        brasGauche: '#b45309',
        jambeDroite: '#b45309',
        jambeGauche: '#d97706',
        armeDroite: '#475569',
        armeDroiteMetal: '#94a3b8',
        armeGauche: '#d97706',
        armeGaucheDoigts: '#fbbf24',
        armeGaucheEnergie: '#22d3ee',
        yeux: '#22d3ee',
        yeuxReflet: '#cffafe',
        ornements: '#fef08a',
        contours: '#2a1804',
      }),
    ),
  },
  {
    id: 'noir-carbone',
    name: 'Équipe Nuit-Zéro',
    subtitle: 'Carbone mat & bandes danger',
    swatch: '#111827',
    accent: '#f59e0b',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#111827',
        casque: '#1f2937',
        epauliereDroite: '#111827',
        bordureEpauliereDroite: '#f59e0b',
        epauliereGauche: '#111827',
        bordureEpauliereGauche: '#f59e0b',
        brasDroit: '#111827',
        brasGauche: '#111827',
        jambeDroite: '#090d16',
        jambeGauche: '#111827',
        armeDroite: '#9a4219',
        armeDroiteMetal: '#64748b',
        armeGauche: '#111827',
        armeGaucheDoigts: '#f59e0b',
        armeGaucheEnergie: '#fbbf24',
        yeux: '#22d3ee',
        yeuxReflet: '#ecfeff',
        ornements: '#e2e8f0',
        contours: '#020617',
      }),
    ),
  },
  {
    id: 'braise-soudure',
    name: 'Syndicat Pyro-Soudure',
    subtitle: 'Obsidienne & casque titane',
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
    id: 'chrome-directoire',
    name: 'Corps Inspecteur',
    subtitle: 'Laiton chromé & garniture cyan',
    swatch: '#ca8a04',
    accent: '#06b6d4',
    palette: Object.freeze(
      mergePaletteWithDefaults({
        tronc: '#ca8a04',
        casque: '#eab308',
        epauliereDroite: '#ca8a04',
        bordureEpauliereDroite: '#0e7490',
        epauliereGauche: '#ca8a04',
        bordureEpauliereGauche: '#f8fafc',
        brasDroit: '#ca8a04',
        brasGauche: '#ca8a04',
        jambeDroite: '#a16207',
        jambeGauche: '#ca8a04',
        armeDroite: '#164e63',
        armeDroiteMetal: '#cbd5e1',
        armeGauche: '#ca8a04',
        armeGaucheDoigts: '#fde047',
        armeGaucheEnergie: '#22d3ee',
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
    id: 'cuivre-usine',
    name: 'Cuivre Usiné',
    subtitle: 'Capot cuivré & acier poli',
    swatch: '#eab308',
    accent: '#fde68a',
    weaponSlots: {
      armeDroite: '#ca8a04',
      armeDroiteMetal: '#94a3b8',
      armeGauche: '#ca8a04',
      armeGaucheDoigts: '#facc15',
      armeGaucheEnergie: '#22d3ee',
    },
  },
  {
    id: 'neon-cyan',
    name: 'Arc Lidar Cyan',
    subtitle: 'Lame & condensateur cyan néon',
    swatch: '#06b6d4',
    accent: '#a5f3fc',
    weaponSlots: {
      armeDroite: '#1e293b',
      armeDroiteMetal: '#64748b',
      armeGauche: '#155e75',
      armeGaucheDoigts: '#06b6d4',
      armeGaucheEnergie: '#22d3ee',
    },
  },
  {
    id: 'chalumeau-forge',
    name: 'Forge Industrielle',
    subtitle: 'Bronze thermique & braises',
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
    id: 'bobine-cem',
    name: 'Bobinage CEM',
    subtitle: 'Acier trempé & bobine cobalt',
    swatch: '#3b82f6',
    accent: '#bfdbfe',
    weaponSlots: {
      armeDroite: '#172554',
      armeDroiteMetal: '#94a3b8',
      armeGauche: '#1e3a8a',
      armeGaucheDoigts: '#60a5fa',
      armeGaucheEnergie: '#38bdf8',
    },
  },
] as const;

const WEAPON_FINISH_BY_ID: Readonly<Record<string, WeaponFinishDef>> = Object.fromEntries(
  WEAPON_FINISHES.map((w) => [w.id, w]),
);

const SHOP_CONSORTIUM_BY_ID: Readonly<Record<string, ConsortiumPreset>> = Object.fromEntries(
  SHOP_CONSORTIUM_PRESETS.map((c) => [c.id, c]),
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
  // Rôles (certification anticipée cohérente avec unlocks.ts — aucun avantage pay-to-win)
  {
    id: 'role:TORCH_PURGER',
    category: 'roles',
    name: LOADOUT_CATALOG.TORCH_PURGER.roleLabel,
    subtitle: LOADOUT_CATALOG.TORCH_PURGER.weaponLabel,
    description: 'Purge de zone à courte portée (6 cartouches, tue sur 2+). Déblocable aussi au Chantier IV ou après 1 contrat.',
    price: 75,
    icon: LOADOUT_CATALOG.TORCH_PURGER.icon,
    requiredLevels: 0,
    loadoutId: 'TORCH_PURGER',
  },
  {
    id: 'role:BREACH_SAW',
    category: 'roles',
    name: LOADOUT_CATALOG.BREACH_SAW.roleLabel,
    subtitle: LOADOUT_CATALOG.BREACH_SAW.weaponLabel,
    description: 'Découpe automatique des sas blindés en 1 PA tout en conservant le Rivetier Lourd.',
    price: 110,
    icon: LOADOUT_CATALOG.BREACH_SAW.icon,
    requiredLevels: 0,
    loadoutId: 'BREACH_SAW',
  },
  {
    id: 'role:ROTARY_AUTOCANNON',
    category: 'roles',
    name: LOADOUT_CATALOG.ROTARY_AUTOCANNON.roleLabel,
    subtitle: LOADOUT_CATALOG.ROTARY_AUTOCANNON.weaponLabel,
    description: 'Rafale 3D6 sur 5+ avec Alerte sans enrayage et 1 rechargement tactique.',
    price: 150,
    icon: LOADOUT_CATALOG.ROTARY_AUTOCANNON.icon,
    requiredLevels: 1,
    loadoutId: 'ROTARY_AUTOCANNON',
  },
  {
    id: 'role:DUAL_SHEARS',
    category: 'roles',
    name: LOADOUT_CATALOG.DUAL_SHEARS.roleLabel,
    subtitle: LOADOUT_CATALOG.DUAL_SHEARS.weaponLabel,
    description: 'Spécialiste contact : double cisaille haute pénétration pour verrouiller les goulets.',
    price: 200,
    icon: LOADOUT_CATALOG.DUAL_SHEARS.icon,
    requiredLevels: 2,
    loadoutId: 'DUAL_SHEARS',
  },
  {
    id: 'role:RAM_SHIELD',
    category: 'roles',
    name: LOADOUT_CATALOG.RAM_SHIELD.roleLabel,
    subtitle: LOADOUT_CATALOG.RAM_SHIELD.weaponLabel,
    description: '+1 en mêlée de face et Bouclier de Coque (-1 dé ennemi en défense).',
    price: 260,
    icon: LOADOUT_CATALOG.RAM_SHIELD.icon,
    requiredLevels: 3,
    loadoutId: 'RAM_SHIELD',
  },
  {
    id: 'role:CEM_OPERATOR',
    category: 'roles',
    name: LOADOUT_CATALOG.CEM_OPERATOR.roleLabel,
    subtitle: LOADOUT_CATALOG.CEM_OPERATOR.weaponLabel,
    description: 'Maîtrise des modules CEM (Analyse, Barrière, Décharge) et Pique CEM.',
    price: 340,
    icon: LOADOUT_CATALOG.CEM_OPERATOR.icon,
    requiredLevels: 4,
    loadoutId: 'CEM_OPERATOR',
  },
  {
    id: 'role:PULSE_CARBINE',
    category: 'roles',
    name: LOADOUT_CATALOG.PULSE_CARBINE.roleLabel,
    subtitle: LOADOUT_CATALOG.PULSE_CARBINE.weaponLabel,
    description: 'Mise à niveau du Rivetier : rafale à 3 coups, Alerte fiable.',
    price: 100,
    icon: LOADOUT_CATALOG.PULSE_CARBINE.icon,
    requiredLevels: 0,
    loadoutId: 'PULSE_CARBINE',
  },
  {
    id: 'role:ARC_PROJECTOR',
    category: 'roles',
    name: LOADOUT_CATALOG.ARC_PROJECTOR.roleLabel,
    subtitle: LOADOUT_CATALOG.ARC_PROJECTOR.weaponLabel,
    description: 'Arc électrique à courte portée qui rebondit sur un Sporulé adjacent.',
    price: 160,
    icon: LOADOUT_CATALOG.ARC_PROJECTOR.icon,
    requiredLevels: 1,
    loadoutId: 'ARC_PROJECTOR',
  },
  {
    id: 'role:CRYO_FLECHETTE',
    category: 'roles',
    name: LOADOUT_CATALOG.CRYO_FLECHETTE.roleLabel,
    subtitle: LOADOUT_CATALOG.CRYO_FLECHETTE.weaponLabel,
    description: 'Nuée de fléchettes à courte portée, Alerte sans enrayage et gel.',
    price: 150,
    icon: LOADOUT_CATALOG.CRYO_FLECHETTE.icon,
    requiredLevels: 1,
    loadoutId: 'CRYO_FLECHETTE',
  },
  {
    id: 'role:COHERENT_BEAM',
    category: 'roles',
    name: LOADOUT_CATALOG.COHERENT_BEAM.roleLabel,
    subtitle: LOADOUT_CATALOG.COHERENT_BEAM.weaponLabel,
    description: 'Tir de précision haute vélocité à toute distance, sans Alerte.',
    price: 200,
    icon: LOADOUT_CATALOG.COHERENT_BEAM.icon,
    requiredLevels: 2,
    loadoutId: 'COHERENT_BEAM',
  },
  {
    id: 'role:SONIC_CANNON',
    category: 'roles',
    name: LOADOUT_CATALOG.SONIC_CANNON.roleLabel,
    subtitle: LOADOUT_CATALOG.SONIC_CANNON.weaponLabel,
    description: 'Onde de choc qui repousse les Sporulés survivants.',
    price: 210,
    icon: LOADOUT_CATALOG.SONIC_CANNON.icon,
    requiredLevels: 2,
    loadoutId: 'SONIC_CANNON',
  },
  {
    id: 'role:HELIO_PLASMA',
    category: 'roles',
    name: LOADOUT_CATALOG.HELIO_PLASMA.roleLabel,
    subtitle: LOADOUT_CATALOG.HELIO_PLASMA.weaponLabel,
    description: 'Cellule plasma haute pénétration, 8 charges, surchauffe sur échec critique.',
    price: 260,
    icon: LOADOUT_CATALOG.HELIO_PLASMA.icon,
    requiredLevels: 3,
    loadoutId: 'HELIO_PLASMA',
  },
  {
    id: 'role:THERMAL_LANCE',
    category: 'roles',
    name: LOADOUT_CATALOG.THERMAL_LANCE.roleLabel,
    subtitle: LOADOUT_CATALOG.THERMAL_LANCE.weaponLabel,
    description: 'Purge de section sans feu persistant (4 charges, portée 8).',
    price: 240,
    icon: LOADOUT_CATALOG.THERMAL_LANCE.icon,
    requiredLevels: 3,
    loadoutId: 'THERMAL_LANCE',
  },
  {
    id: 'role:SWARM_MISSILES',
    category: 'roles',
    name: LOADOUT_CATALOG.SWARM_MISSILES.roleLabel,
    subtitle: LOADOUT_CATALOG.SWARM_MISSILES.weaponLabel,
    description: 'Explosion sur la cible et les 8 cases voisines (alliés compris).',
    price: 300,
    icon: LOADOUT_CATALOG.SWARM_MISSILES.icon,
    requiredLevels: 4,
    loadoutId: 'SWARM_MISSILES',
  },
  {
    id: 'role:MAG_RAIL',
    category: 'roles',
    name: LOADOUT_CATALOG.MAG_RAIL.roleLabel,
    subtitle: LOADOUT_CATALOG.MAG_RAIL.weaponLabel,
    description: 'Projectile perforant qui frappe aussi le Sporulé suivant.',
    price: 320,
    icon: LOADOUT_CATALOG.MAG_RAIL.icon,
    requiredLevels: 4,
    loadoutId: 'MAG_RAIL',
  },
  {
    id: 'role:GRAVITY_LANCE',
    category: 'roles',
    name: LOADOUT_CATALOG.GRAVITY_LANCE.roleLabel,
    subtitle: LOADOUT_CATALOG.GRAVITY_LANCE.weaponLabel,
    description: 'Une seule touche abat le Mycète-Mère ou une Souche. 3 charges.',
    price: 380,
    icon: LOADOUT_CATALOG.GRAVITY_LANCE.icon,
    requiredLevels: 5,
    loadoutId: 'GRAVITY_LANCE',
  },

  // Armes (finitions cosmétiques SVG, zéro bonus statistique)
  {
    id: 'weapon:cuivre-usine',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['cuivre-usine'].name,
    subtitle: WEAPON_FINISH_BY_ID['cuivre-usine'].subtitle,
    description: 'Finition cosmétique cuivre usiné & acier poli appliquée aux outils droit et gauche.',
    price: 60,
    icon: '✨',
    requiredLevels: 0,
    weaponFinish: WEAPON_FINISH_BY_ID['cuivre-usine'],
  },
  {
    id: 'weapon:neon-cyan',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['neon-cyan'].name,
    subtitle: WEAPON_FINISH_BY_ID['neon-cyan'].subtitle,
    description: 'Lame et condensateur teintés cyan Lidar sur vos Ferrailleurs.',
    price: 90,
    icon: '💠',
    requiredLevels: 1,
    weaponFinish: WEAPON_FINISH_BY_ID['neon-cyan'],
  },
  {
    id: 'weapon:chalumeau-forge',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['chalumeau-forge'].name,
    subtitle: WEAPON_FINISH_BY_ID['chalumeau-forge'].subtitle,
    description: 'Patine bronze thermique et champ incandescent (cosmétique uniquement).',
    price: 120,
    icon: '🔥',
    requiredLoadout: 'TORCH_PURGER',
    weaponFinish: WEAPON_FINISH_BY_ID['chalumeau-forge'],
  },
  {
    id: 'weapon:bobine-cem',
    category: 'armes',
    name: WEAPON_FINISH_BY_ID['bobine-cem'].name,
    subtitle: WEAPON_FINISH_BY_ID['bobine-cem'].subtitle,
    description: 'Bobinage cobalt et champ électromagnétique bleu pour vos outils CEM (cosmétique).',
    price: 160,
    icon: '📡',
    requiredLoadout: 'CEM_OPERATOR',
    weaponFinish: WEAPON_FINISH_BY_ID['bobine-cem'],
  },

  // Apparences (4 livrées exclusives en plus des 10 consortiums gratuits)
  {
    id: 'skin:laiton-lourd',
    category: 'apparences',
    name: SHOP_CONSORTIUM_BY_ID['laiton-lourd'].name,
    subtitle: SHOP_CONSORTIUM_BY_ID['laiton-lourd'].subtitle,
    description: 'Livrée laiton brossé du Directoire utilisable dans l’atelier d’équipage.',
    price: 80,
    icon: '🛡️',
    requiredLevels: 0,
    consortiumPreset: SHOP_CONSORTIUM_BY_ID['laiton-lourd'],
  },
  {
    id: 'skin:noir-carbone',
    category: 'apparences',
    name: SHOP_CONSORTIUM_BY_ID['noir-carbone'].name,
    subtitle: SHOP_CONSORTIUM_BY_ID['noir-carbone'].subtitle,
    description: 'Coque noir carbone mat et bandes d’alerte ambre pour intervention de nuit.',
    price: 110,
    icon: '⚔️',
    requiredLevels: 1,
    consortiumPreset: SHOP_CONSORTIUM_BY_ID['noir-carbone'],
  },
  {
    id: 'skin:braise-soudure',
    category: 'apparences',
    name: SHOP_CONSORTIUM_BY_ID['braise-soudure'].name,
    subtitle: SHOP_CONSORTIUM_BY_ID['braise-soudure'].subtitle,
    description: 'Exosquelette obsidienne, casque titane et liseré orange de soudure.',
    price: 150,
    icon: '🔥',
    requiredLevels: 3,
    consortiumPreset: SHOP_CONSORTIUM_BY_ID['braise-soudure'],
  },
  {
    id: 'skin:chrome-directoire',
    category: 'apparences',
    name: SHOP_CONSORTIUM_BY_ID['chrome-directoire'].name,
    subtitle: SHOP_CONSORTIUM_BY_ID['chrome-directoire'].subtitle,
    description: 'Livrée laiton chromé et capteurs cyan réservée aux chefs de pont chevronnés.',
    price: 220,
    icon: '👑',
    requiredLevels: 5,
    consortiumPreset: SHOP_CONSORTIUM_BY_ID['chrome-directoire'],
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

/**
 * Calcule la récompense en Crédits de Salvage pour un contrat rempli.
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
  const salvagersAlive = Math.max(0, Math.min(squadTotal, Math.floor(params.salvagersAlive)));
  const intactBonus = salvagersAlive === squadTotal ? 15 : 0;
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

export function getPurchasedConsortiumPresets(economy: EconomyData): ConsortiumPreset[] {
  const result: ConsortiumPreset[] = [];
  for (const id of economy.purchasedIds) {
    const item = ITEM_BY_ID[id];
    if (item?.consortiumPreset) {
      result.push(item.consortiumPreset);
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
      reason: 'Déjà acquis dans votre inventaire.',
    };
  }

  if (item.loadoutId && isLoadoutUnlocked(item.loadoutId, progression)) {
    return {
      status: 'owned',
      ownedViaProgression: true,
      canBuy: false,
      reason: 'Déjà certifié grâce à vos contrats remplis.',
    };
  }

  const completedLevels = getCompletedLevelsCount(progression);
  if (item.requiredLevels !== undefined && completedLevels < item.requiredLevels) {
    return {
      status: 'locked',
      ownedViaProgression: false,
      canBuy: false,
      reason: `Prérequis : ${item.requiredLevels} contrat${item.requiredLevels > 1 ? 's' : ''} rempli${item.requiredLevels > 1 ? 's' : ''} (${completedLevels}/${item.requiredLevels}).`,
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
      reason: `Prérequis : débloquer la qualification ${reqMeta.roleLabel} (${reqMeta.weaponLabel}).`,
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
 * Estime la récompense de base d'un contrat avant son lancement (pour l'accueil et le briefing).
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
    salvagersAlive: 0,
    squadTotal: 5,
  }).base;
}

/**
 * Compte unique des articles actuellement achetables au comptoir (badge Accueil & Nav).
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
