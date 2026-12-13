import { resolveDefaultArmorForLoadout } from './armors';
import { buildProceduralMission } from './generator';
import { mapExperimental } from './weapons';
import type {
  ArmorId,
  LoadoutId,
  MeleeWeapon,
  MissionDef,
  RangedWeapon,
  SalvagerRole,
  SalvagerTemplate,
} from './types';

const proceduralCache = new Map<number, MissionDef>();

/** Libellé canonique 1-based d'une carte de campagne (jamais la seed). */
export function formatCampaignCardLabel(cardNumber: number): string {
  const n = Number.isFinite(cardNumber) ? Math.max(1, Math.floor(cardNumber)) : 1;
  return `Carte ${n}`;
}

/** Libellé explicite d'une seed technique (URL, débogage, archive). */
export function formatSeedLabel(seed: number): string {
  const n = Number.isFinite(seed) ? Math.max(1, Math.floor(seed)) : 1;
  return `seed ${n}`;
}

/** Associe une position de campagne 1-based (`Carte N`) à une mission sans altérer sa seed. */
export function withCampaignCardIdentity(mission: MissionDef, cardNumber: number): MissionDef {
  const n = Number.isFinite(cardNumber) ? Math.max(1, Math.floor(cardNumber)) : 1;
  return {
    ...mission,
    code: formatCampaignCardLabel(n),
    campaignCardNumber: n,
  };
}

/**
 * Retourne le contrat procédural déterministe pour une graine (`>= 1`) — carte à tronçons —
 * avec mise en cache en mémoire pour éviter toute régénération répétée en UI.
 * Si `options.cardNumber` est fourni, le libellé (`code`) porte l'index de campagne (`Carte N`)
 * plutôt que la graine.
 */
export function getProceduralMission(
  missionNumber: number,
  options?: { cardNumber?: number },
): MissionDef {
  const n = Math.max(1, Math.floor(missionNumber));
  let base = proceduralCache.get(n);
  if (!base) {
    base = buildProceduralMission(n);
    proceduralCache.set(n, base);
  }
  if (typeof options?.cardNumber === 'number') {
    return withCampaignCardIdentity(base, options.cardNumber);
  }
  return base;
}

/** Résout un contrat par index 0-based : contrat procédural `index + 1`. */
export function getMissionByIndex(missionIndex: number): MissionDef {
  return getProceduralMission(Math.max(1, missionIndex + 1));
}

/** Emplacements d'équipe : identité (nom, code de livrée) indépendante de l'équipement. */
export const SQUAD_SLOTS: readonly { id: string; code: string; name: string }[] = [
  { id: 'm1', code: 'L', name: 'Chef Lask' },
  { id: 'm2', code: 'Z', name: 'Zora' },
  { id: 'm3', code: 'G', name: 'Gordo' },
  { id: 'm4', code: 'D', name: 'Dax' },
  { id: 'm5', code: 'N', name: 'Nori' },
];

export interface LoadoutDef {
  role: SalvagerRole;
  weapon: string;
  ranged: RangedWeapon;
  melee: MeleeWeapon;
  /** Bonus d'exosquelette (Chef d'équipe, vétéran) au corps-à-corps de face. */
  meleeBonus: number;
  cemMax?: number;
}

/** Équipements disponibles (profils détaillés dans `combat.ts`). */
export const LOADOUTS: Record<LoadoutId, LoadoutDef> = {
  FOREMAN_CUTTER: {
    role: 'FOREMAN',
    weapon: 'Rivetier + Découpeur Plasma',
    ranged: 'HEAVY_RIVETER',
    melee: 'PLASMA_CUTTER',
    meleeBonus: 1,
  },
  TORCH_PURGER: {
    role: 'TORCH',
    weapon: 'Chalumeau Purgeur',
    ranged: 'TORCH_PURGER',
    melee: 'HYDRAULIC_CLAW',
    meleeBonus: 0,
  },
  ROTARY_AUTOCANNON: {
    role: 'AUTOCANNON',
    weapon: 'Autocanon Rotatif',
    ranged: 'ROTARY_AUTOCANNON',
    melee: 'HYDRAULIC_CLAW',
    meleeBonus: 0,
  },
  HEAVY_RIVETER: {
    role: 'SALVAGER',
    weapon: 'Rivetier + Pince Hydraulique',
    ranged: 'HEAVY_RIVETER',
    melee: 'HYDRAULIC_CLAW',
    meleeBonus: 0,
  },
  BREACH_SAW: {
    role: 'SALVAGER',
    weapon: 'Rivetier + Scie de Brèche',
    ranged: 'HEAVY_RIVETER',
    melee: 'BREACH_SAW',
    meleeBonus: 0,
  },
  DUAL_SHEARS: {
    role: 'SHEARS',
    weapon: 'Doubles Cisailles',
    ranged: null,
    melee: 'DUAL_SHEARS',
    meleeBonus: 0,
  },
  RAM_SHIELD: {
    role: 'RAM',
    weapon: 'Bélier Pneumatique + Bouclier de Coque',
    ranged: null,
    melee: 'PNEUMATIC_RAM',
    meleeBonus: 0,
  },
  CEM_OPERATOR: {
    role: 'CEM_OP',
    weapon: 'Rivetier + Pique CEM',
    ranged: 'HEAVY_RIVETER',
    melee: 'CEM_PIKE',
    meleeBonus: 1,
    cemMax: 20,
  },
  ...mapExperimental((id, def) => ({
    role: 'SALVAGER' as const,
    weapon: `${def.name} + Pince Hydraulique`,
    ranged: id,
    melee: 'HYDRAULIC_CLAW' as const,
    meleeBonus: 0,
  })),
};

/** Équipement par défaut des 5 emplacements. */
export const DEFAULT_SQUAD_LOADOUT: Record<string, LoadoutId> = {
  L: 'FOREMAN_CUTTER',
  Z: 'TORCH_PURGER',
  G: 'ROTARY_AUTOCANNON',
  D: 'BREACH_SAW',
  N: 'HEAVY_RIVETER',
};

export function buildSalvagerTemplate(
  slot: { id: string; code: string; name: string },
  loadoutId: LoadoutId,
  armorId?: ArmorId | null,
): SalvagerTemplate {
  const l = LOADOUTS[loadoutId];
  const armor = armorId ?? resolveDefaultArmorForLoadout(loadoutId);
  return {
    id: slot.id,
    code: slot.code,
    name: slot.name,
    role: l.role,
    weapon: l.weapon,
    isTorch: l.ranged === 'TORCH_PURGER',
    meleeBonus: l.meleeBonus,
    loadout: loadoutId,
    armor,
    ranged: l.ranged,
    melee: l.melee,
    ...(l.cemMax ? { cemMax: l.cemMax } : {}),
  };
}

/** Équipe d'un contrat : emplacements fixes, équipement défini par le contrat. */
export function getSquadTemplates(mission?: Pick<MissionDef, 'squad' | 'squadArmors'>): SalvagerTemplate[] {
  return SQUAD_SLOTS.map((slot) =>
    buildSalvagerTemplate(
      slot,
      mission?.squad?.[slot.code] ?? DEFAULT_SQUAD_LOADOUT[slot.code],
      mission?.squadArmors?.[slot.code],
    ),
  );
}

/** Équipe par défaut (atelier de livrée, écrans hors mission). */
export const SQUAD_TEMPLATES: SalvagerTemplate[] = getSquadTemplates();
