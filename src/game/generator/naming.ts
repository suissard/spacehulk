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

export function chooseWinType(missionNumber: number, rng: SeededRng): WinType {
  const types: readonly WinType[] = ['PURGE_ROOM', 'KILL_COUNT', 'BOX_RETRIEVAL', 'SURVIVE_TURNS'];
  // Garantit que les 4 types apparaissent dès les 4 premiers contrats tout en restant piloté par la seed
  if (missionNumber <= 4) {
    return types[(missionNumber - 1) % types.length];
  }
  return rng.pick(types);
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
  return {
    title,
    shortObj: 'Nettoyage Fongique',
    desc: `Secteur #${missionNumber} (${title}) : sécurisez les carrefours de l'épave et abattez le quota de Sporulés par tirs croisés.`,
  };
}
