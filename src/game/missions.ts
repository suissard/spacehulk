import { generateMission } from './generator';
import type {
  LoadoutId,
  MarineRole,
  MarineTemplate,
  MeleeWeapon,
  MissionDef,
  RangedWeapon,
} from './types';

// Tuiles : 0=Vide/Mur, 1=Couloir/Salle, 3=Salle de Contrôle, 4=Déploiement/Extraction, 5=Entrée Xenos
export const MISSIONS: MissionDef[] = [
  {
    id: 'mission1',
    code: 'MISSION I',
    title: 'Mission Suicide',
    shortObj: 'Purger la Salle (Flamme)',
    desc: "Carte officielle (Launch Control Room) : amenez Frère Zael (Lance-Flammes Lourd) jusqu'à la Salle de Contrôle au nord-est et embrasez-la pour purifier le nid Xenos.",
    winType: 'PURGE_ROOM',
    winTarget: 1,
    catPos: null,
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
    marines: [
      { x: 4, y: 8, dir: 1 }, // L : Lorenzo
      { x: 3, y: 8, dir: 1 }, // Z : Zael
      { x: 2, y: 8, dir: 1 }, // G : Goriel
      { x: 1, y: 8, dir: 1 }, // D : Deino
      { x: 0, y: 8, dir: 1 }, // N : Noctis
    ],
    initialBlips: [
      { x: 19, y: 5 },
      { x: 16, y: 12 },
    ],
  },
  {
    id: 'mission2',
    code: 'MISSION II',
    title: 'Extermination',
    shortObj: 'Éliminer 10 Xenos',
    desc: "Progressez dans le complexe de couloirs en croix et abattez au moins 10 Genestealers grâce à vos tirs croisés en État d'Alerte.",
    winType: 'KILL_COUNT',
    squad: { D: 'LIGHTNING_CLAWS', N: 'THUNDER_HAMMER' },
    winTarget: 10,
    catPos: null,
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
    marines: [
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
    code: 'MISSION III',
    title: 'Sauvetage du C.A.T.',
    shortObj: 'Extraire le C.A.T.',
    desc: "Récupérez l'unité robotique C.A.T. (icône cyan) dans la salle est en marchant dessus, puis ramenez-la dans la zone de déploiement ouest.",
    winType: 'CAT_RETRIEVAL',
    squad: { N: 'LIBRARIAN' },
    winTarget: 1,
    catPos: { x: 14, y: 6 },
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
    marines: [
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
    code: 'MISSION IV',
    title: 'Le Piège (Défense)',
    shortObj: 'Survivre 6 tours',
    desc: "Votre escouade est encerclée au centre d'un carrefour blindé ! Verrouillez les couloirs en Alerte et survivez 6 tours complets jusqu'à la téléportation.",
    winType: 'SURVIVE_TURNS',
    squad: { D: 'THUNDER_HAMMER', N: 'LIBRARIAN' },
    broodlord: true,
    winTarget: 6,
    catPos: null,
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
    marines: [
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
 * Retourne la mission procédurale déterministe pour un numéro de mission (>= 1),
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
 * Résout une mission par index 0-based :
 * - 0..3 : les 4 missions historiques officielles (compatibilité stricte conservée)
 * - >= 4 : missions procédurales générées pour seed = index + 1
 */
export function getMissionByIndex(missionIndex: number): MissionDef {
  if (missionIndex >= 0 && missionIndex < MISSIONS.length) {
    return MISSIONS[missionIndex];
  }
  return getProceduralMission(Math.max(1, missionIndex + 1));
}

/** Emplacements d'escouade : identité (nom, code de peinture) indépendante de l'équipement. */
export const SQUAD_SLOTS: readonly { id: string; code: string; name: string }[] = [
  { id: 'm1', code: 'L', name: 'Sgt. Lorenzo' },
  { id: 'm2', code: 'Z', name: 'Frère Zael' },
  { id: 'm3', code: 'G', name: 'Frère Goriel' },
  { id: 'm4', code: 'D', name: 'Frère Deino' },
  { id: 'm5', code: 'N', name: 'Frère Noctis' },
];

export interface LoadoutDef {
  role: MarineRole;
  weapon: string;
  ranged: RangedWeapon;
  melee: MeleeWeapon;
  /** Bonus de figurine (Sergent, vétéran) au corps-à-corps de face. */
  meleeBonus: number;
  psiMax?: number;
}

/** Équipements disponibles (profils détaillés dans `combat.ts`). */
export const LOADOUTS: Record<LoadoutId, LoadoutDef> = {
  SERGEANT_SWORD: {
    role: 'SERGEANT',
    weapon: 'Fulgurant + Épée Énergétique',
    ranged: 'STORM_BOLTER',
    melee: 'POWER_SWORD',
    meleeBonus: 1,
  },
  HEAVY_FLAMER: {
    role: 'FLAMER',
    weapon: 'Lance-Flammes Lourd',
    ranged: 'HEAVY_FLAMER',
    melee: 'POWER_FIST',
    meleeBonus: 0,
  },
  ASSAULT_CANNON: {
    role: 'ASSAULT_CANNON',
    weapon: "Canon d'Assaut",
    ranged: 'ASSAULT_CANNON',
    melee: 'POWER_FIST',
    meleeBonus: 0,
  },
  STORM_BOLTER: {
    role: 'MARINE',
    weapon: 'Fulgurant + Gantelet',
    ranged: 'STORM_BOLTER',
    melee: 'POWER_FIST',
    meleeBonus: 0,
  },
  CHAINFIST: {
    role: 'MARINE',
    weapon: 'Fulgurant + Poing Tronçonneur',
    ranged: 'STORM_BOLTER',
    melee: 'CHAINFIST',
    meleeBonus: 0,
  },
  LIGHTNING_CLAWS: {
    role: 'CLAWS',
    weapon: 'Griffes Éclair',
    ranged: null,
    melee: 'LIGHTNING_CLAWS',
    meleeBonus: 0,
  },
  THUNDER_HAMMER: {
    role: 'HAMMER',
    weapon: 'Marteau Tonnerre + Bouclier Tempête',
    ranged: null,
    melee: 'THUNDER_HAMMER',
    meleeBonus: 0,
  },
  LIBRARIAN: {
    role: 'LIBRARIAN',
    weapon: 'Fulgurant + Hache de Force',
    ranged: 'STORM_BOLTER',
    melee: 'FORCE_AXE',
    meleeBonus: 1,
    psiMax: 20,
  },
};

/** Équipement par défaut des 5 emplacements. */
export const DEFAULT_SQUAD_LOADOUT: Record<string, LoadoutId> = {
  L: 'SERGEANT_SWORD',
  Z: 'HEAVY_FLAMER',
  G: 'ASSAULT_CANNON',
  D: 'CHAINFIST',
  N: 'STORM_BOLTER',
};

export function buildMarineTemplate(
  slot: { id: string; code: string; name: string },
  loadoutId: LoadoutId,
): MarineTemplate {
  const l = LOADOUTS[loadoutId];
  return {
    id: slot.id,
    code: slot.code,
    name: slot.name,
    role: l.role,
    weapon: l.weapon,
    isFlamer: l.ranged === 'HEAVY_FLAMER',
    meleeBonus: l.meleeBonus,
    loadout: loadoutId,
    ranged: l.ranged,
    melee: l.melee,
    ...(l.psiMax ? { psiMax: l.psiMax } : {}),
  };
}

/** Escouade d'une mission : emplacements fixes, équipement défini par la mission. */
export function getSquadTemplates(mission?: Pick<MissionDef, 'squad'>): MarineTemplate[] {
  return SQUAD_SLOTS.map((slot) =>
    buildMarineTemplate(slot, mission?.squad?.[slot.code] ?? DEFAULT_SQUAD_LOADOUT[slot.code]),
  );
}

/** Escouade par défaut (atelier de peinture, écrans hors mission). */
export const SQUAD_TEMPLATES: MarineTemplate[] = getSquadTemplates();
