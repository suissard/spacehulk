import { resolveDefaultArmorForLoadout } from './armors';
import { generateMission } from './generator';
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

// Tuiles : 0=Cloison/Vide, 1=Coursive/Baie, 3=Baie des Réacteurs, 4=Sas/Extraction, 5=Brèche Sporulée
export const MISSIONS: MissionDef[] = [
  {
    id: 'mission1',
    code: 'CONTRAT I',
    title: 'Brèche Thermique',
    shortObj: 'Purger la Baie (Chalumeau)',
    desc: "Épave « Cargo-88 » : escortez Zora (Chalumeau Purgeur) jusqu'à la Baie des Réacteurs au nord-est et incinérez la colonie fongique.",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 3, 3, 3, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
      [4, 4, 4, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 5],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 5, 1, 5, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [4, 8, 5, 8],
      [7, 8, 8, 8],
      [6, 9, 6, 10],
      [6, 12, 6, 13],
      [7, 14, 8, 14],
      [11, 6, 12, 6],
      [15, 2, 15, 3],
    ],
    salvagers: [
      { x: 4, y: 8, dir: 1 }, // L : Chef Lask
      { x: 3, y: 8, dir: 1 }, // Z : Zora
      { x: 2, y: 8, dir: 1 }, // G : Gordo
      { x: 1, y: 8, dir: 1 }, // D : Dax
      { x: 0, y: 8, dir: 1 }, // N : Nori
    ],
    initialBlips: [
      { x: 19, y: 5 },
      { x: 16, y: 12 },
    ],
  },
  {
    id: 'mission2',
    code: 'CONTRAT II',
    title: 'Nettoyage de Coursive',
    shortObj: 'Abattre 10 Sporulés',
    desc: "Progressez dans le complexe de coursives en croix et abattez au moins 10 Sporulés grâce à vos tirs croisés en État d'Alerte.",
    winType: 'KILL_COUNT',
    squad: { D: 'DUAL_SHEARS', N: 'RAM_SHIELD' },
    winTarget: 10,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5],
      [0, 4, 4, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0],
    ],
    doors: [
      [2, 6, 3, 6],
      [7, 6, 8, 6],
      [12, 6, 13, 6],
      [6, 3, 6, 4],
      [11, 3, 11, 4],
      [6, 8, 6, 9],
      [11, 8, 11, 9],
    ],
    salvagers: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 },
    ],
    initialBlips: [
      { x: 6, y: 1 },
      { x: 11, y: 11 },
      { x: 15, y: 6 },
    ],
  },
  {
    id: 'mission3',
    code: 'CONTRAT III',
    title: 'Extraction Boîte Noire',
    shortObj: 'Extraire la Boîte Noire',
    desc: "Récupérez la Boîte Noire B-09 (icône cyan) dans la soute est en marchant dessus, puis ramenez-la dans le sas d'extraction ouest.",
    winType: 'BOX_RETRIEVAL',
    squad: { N: 'CEM_OPERATOR' },
    winTarget: 1,
    blackBoxPos: { x: 14, y: 6 },
    extractionZone: [
      { x: 1, y: 5 },
      { x: 2, y: 5 },
      { x: 1, y: 6 },
      { x: 2, y: 6 },
      { x: 1, y: 7 },
      { x: 2, y: 7 },
    ],
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 4, 4, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 5, 0, 0],
    ],
    doors: [
      [2, 6, 3, 6],
      [6, 6, 7, 6],
      [9, 6, 10, 6],
      [12, 6, 13, 6],
      [8, 3, 8, 4],
      [14, 3, 14, 4],
      [8, 8, 8, 9],
      [14, 8, 14, 9],
    ],
    salvagers: [
      { x: 2, y: 6, dir: 1 },
      { x: 2, y: 5, dir: 1 },
      { x: 2, y: 7, dir: 1 },
      { x: 1, y: 6, dir: 1 },
      { x: 1, y: 5, dir: 1 },
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 14, y: 2 },
      { x: 8, y: 11 },
    ],
  },
  {
    id: 'mission4',
    code: 'CONTRAT IV',
    title: 'Sas Verrouillé (Défense)',
    shortObj: 'Survivre 6 tours',
    desc: "Votre équipe est cernée au cœur d'un carrefour pressurisé ! Verrouillez les coursives en Alerte et tenez 6 tours complets jusqu'au retour de la navette remorqueuse.",
    winType: 'SURVIVE_TURNS',
    squad: { D: 'RAM_SHIELD', N: 'CEM_OPERATOR' },
    myceliumMother: true,
    winTarget: 6,
    blackBoxPos: null,
    map: [
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [5, 1, 1, 1, 1, 1, 1, 4, 4, 4, 1, 1, 1, 1, 1, 1, 5],
      [0, 0, 0, 0, 1, 0, 0, 4, 4, 4, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    ],
    doors: [
      [8, 4, 8, 5],
      [8, 7, 8, 8],
      [6, 6, 7, 6],
      [9, 6, 10, 6],
    ],
    salvagers: [
      { x: 8, y: 5, dir: 0 },
      { x: 8, y: 6, dir: 1 },
      { x: 9, y: 6, dir: 1 },
      { x: 8, y: 7, dir: 2 },
      { x: 7, y: 6, dir: 3 },
    ],
    initialBlips: [
      { x: 8, y: 1 },
      { x: 15, y: 6 },
      { x: 1, y: 6 },
    ],
  },
];

export const CLASSIC_MISSIONS: readonly MissionDef[] = MISSIONS;

const proceduralCache = new Map<number, MissionDef>();

/**
 * Retourne le contrat procédural déterministe pour un numéro (>= 1),
 * avec mise en cache en mémoire pour éviter toute régénération répétée en UI.
 */
export function getProceduralMission(missionNumber: number): MissionDef {
  const n = Math.max(1, Math.floor(missionNumber));
  const cached = proceduralCache.get(n);
  if (cached) return cached;
  const generated = generateMission(n);
  proceduralCache.set(n, generated);
  return generated;
}

/**
 * Résout un contrat par index 0-based :
 * - 0..3 : les 4 contrats historiques de la compagnie
 * - >= 4 : contrats procéduraux générés pour seed = index + 1
 */
export function getMissionByIndex(missionIndex: number): MissionDef {
  if (missionIndex >= 0 && missionIndex < MISSIONS.length) {
    return MISSIONS[missionIndex];
  }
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
