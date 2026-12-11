import type { SeededRng } from '../rng';
import type { WinType } from '../types';
import { computeDifficultyProfile } from './difficulty';

export type ProceduralWinType = Exclude<WinType, 'REACH_EXIT' | 'SURVIVE_TURNS'>;

export const SECTOR_PREFIXES = [
  'Pont',
  'Coursive',
  'Réacteur',
  'Module',
  'Soute',
  'Baie',
  'Conduit',
  'Secteur',
  'Quai',
  'Dôme',
  'Sas',
  'Fonderie',
] as const;

export const SECTOR_SUFFIXES = [
  'Kestrel-7',
  'Ferraille-4',
  'Rouille-9',
  'Dérive-Zéro',
  'Obsidienne',
  'Orbitale',
  'Soudure',
  'Carbone',
  'Lidar-12',
  'Ferrovia',
  'Basse-Pression',
  'Vesper',
  'Hélios-B',
  'Cargo-91',
  'Terminus',
  'Titan-III',
] as const;

const INTRO_WIN_TYPES: readonly ProceduralWinType[] = [
  'PURGE_ROOM',
  'KILL_COUNT',
  'BOX_RETRIEVAL',
  'DEFEND',
];

export const ALL_PROCEDURAL_WIN_TYPES: readonly ProceduralWinType[] = [
  ...INTRO_WIN_TYPES,
  'ASSASSINATION',
  'SECURE',
];

/**
 * Pondération des types de contrats par palier de difficulté (1..5).
 *
 * - Palier 1 (Initiation, contrats #1..#3) : `DEFEND`, `ASSASSINATION` et `SECURE` sont exclus (poids 0)
 *   afin de présenter les mécaniques fondamentales avant les contrats lourds ou à zone tenue.
 * - Paliers 2 à 4 : les types lourds montent progressivement en fréquence.
 * - Palier 5 (Cauchemar, #35+) : tirage uniforme entre les 6 types.
 */
export const WIN_TYPE_WEIGHTS_BY_TIER: Readonly<
  Record<number, Readonly<Record<ProceduralWinType, number>>>
> = {
  1: { PURGE_ROOM: 1, KILL_COUNT: 1, BOX_RETRIEVAL: 1, DEFEND: 0, ASSASSINATION: 0, SECURE: 0 },
  2: { PURGE_ROOM: 2, KILL_COUNT: 2, BOX_RETRIEVAL: 2, DEFEND: 1, ASSASSINATION: 1, SECURE: 1 },
  3: { PURGE_ROOM: 3, KILL_COUNT: 3, BOX_RETRIEVAL: 3, DEFEND: 2, ASSASSINATION: 2, SECURE: 2 },
  4: { PURGE_ROOM: 4, KILL_COUNT: 4, BOX_RETRIEVAL: 4, DEFEND: 3, ASSASSINATION: 3, SECURE: 3 },
  5: { PURGE_ROOM: 1, KILL_COUNT: 1, BOX_RETRIEVAL: 1, DEFEND: 1, ASSASSINATION: 1, SECURE: 1 },
};

/** Tire un type de contrat pondéré selon le palier de difficulté (`1..5`). */
export function chooseWinTypeByTier(tier: number, rng: SeededRng): ProceduralWinType {
  const clampedTier = Math.max(1, Math.min(5, Math.floor(tier)));
  const weights = WIN_TYPE_WEIGHTS_BY_TIER[clampedTier] ?? WIN_TYPE_WEIGHTS_BY_TIER[5];
  const totalWeight = ALL_PROCEDURAL_WIN_TYPES.reduce((sum, wt) => sum + weights[wt], 0);
  if (totalWeight <= 0) {
    return rng.pick(INTRO_WIN_TYPES);
  }
  let cursor = rng.next() * totalWeight;
  for (const wt of ALL_PROCEDURAL_WIN_TYPES) {
    const w = weights[wt];
    if (w <= 0) continue;
    cursor -= w;
    if (cursor < 0) return wt;
  }
  return ALL_PROCEDURAL_WIN_TYPES[0];
}

export function chooseWinType(missionNumber: number, rng: SeededRng): ProceduralWinType {
  const n = Math.max(1, Math.floor(missionNumber));
  // Contrats 1..4 : découverte ordonnée des 4 types de base (aucun type lourd en Initiation).
  if (n <= INTRO_WIN_TYPES.length) {
    return INTRO_WIN_TYPES[n - 1];
  }
  const tier = computeDifficultyProfile(n).tier;
  return chooseWinTypeByTier(tier, rng);
}

export function makeMissionTitle(
  missionNumber: number,
  winType: WinType,
  rng: SeededRng,
): {
  title: string;
  shortObj: string;
  desc: string;
} {
  const prefix = rng.pick(SECTOR_PREFIXES);
  const suffix = rng.pick(SECTOR_SUFFIXES);
  const title = `${prefix} ${suffix}`;

  if (winType === 'PURGE_ROOM') {
    return {
      title,
      shortObj: 'Purger la Baie (Chalumeau)',
      desc: `Secteur #${missionNumber} (${title}) : escortez Zora (Chalumeau Purgeur) jusqu'à la Baie des Réacteurs verrouillée et incinérez la souche fongique.`,
    };
  }
  if (winType === 'BOX_RETRIEVAL') {
    return {
      title,
      shortObj: 'Extraire la Boîte Noire',
      desc: `Secteur #${missionNumber} (${title}) : localisez et récupérez la Boîte Noire B-09 (icône cyan), puis ramenez-la dans votre sas d'extraction.`,
    };
  }
  if (winType === 'DEFEND') {
    return {
      title,
      shortObj: 'Tenir la zone fortifiée',
      desc: `Secteur #${missionNumber} (${title}) : investissez la zone centrale, verrouillez ses sas et tenez la position sans relâche avant de vous replier vers l'extraction.`,
    };
  }
  if (winType === 'SURVIVE_TURNS') {
    return {
      title,
      shortObj: 'Tenir le secteur',
      desc: `Secteur #${missionNumber} (${title}) : verrouillez les coursives en État d'Alerte et tenez la position face aux vagues de Sporulés jusqu'au largage du treuil d'extraction.`,
    };
  }
  if (winType === 'ASSASSINATION') {
    return {
      title,
      shortObj: 'Éliminer la Souche Alpha',
      desc: `Secteur #${missionNumber} (${title}) : infiltrez la salle du nid fongique et abattez le spécimen Alpha qui commande l'essaim.`,
    };
  }
  if (winType === 'SECURE') {
    return {
      title,
      shortObj: 'Sceller les brèches',
      desc: `Secteur #${missionNumber} (${title}) : progressez vers les brèches d'accès et scellez les cloisons (2 PA) pour couper les renforts ennemis.`,
    };
  }
  return {
    title,
    shortObj: 'Nettoyage Fongique',
    desc: `Secteur #${missionNumber} (${title}) : sécurisez les carrefours de l'épave et abattez le quota de Sporulés par tirs croisés.`,
  };
}
