import type { SeededRng } from '../rng';
import type { WinType } from '../types';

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

const HISTORICAL_WIN_TYPES: readonly WinType[] = [
  'PURGE_ROOM',
  'KILL_COUNT',
  'BOX_RETRIEVAL',
  'SURVIVE_TURNS',
];

const ALL_WIN_TYPES: readonly WinType[] = [
  ...HISTORICAL_WIN_TYPES,
  'ASSASSINATION',
  'SECURE',
];

export function chooseWinType(missionNumber: number, rng: SeededRng): WinType {
  // Contrats 1..50 : tirage historique inchangé pour préserver à l'octet près les cartes figées.
  if (missionNumber <= 4) {
    return HISTORICAL_WIN_TYPES[(missionNumber - 1) % HISTORICAL_WIN_TYPES.length];
  }
  if (missionNumber <= 50) {
    return rng.pick(HISTORICAL_WIN_TYPES);
  }
  return rng.pick(ALL_WIN_TYPES);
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
