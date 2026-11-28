import type { SeededRng } from '../rng';
import type { WinType } from '../types';

export const SECTOR_PREFIXES = [
  'Pont',
  'Coursive',
  'Réacteur',
  'Reliquaire',
  'Soute',
  'Baie',
  'Conduit',
  'Secteur',
  'Bastion',
  'Nef',
  'Sas',
  'Forge',
] as const;

export const SECTOR_SUFFIXES = [
  'Omega',
  'Sanguinius',
  'Cramoisi',
  'Sin of Damnation',
  'Obsidienne',
  'Calixis',
  'Ténébreux',
  'Nocturne',
  'Auspex',
  'Ferrovia',
  'Mortis',
  'Vesper',
  'Hyperion',
  'Khorne-Bane',
  'Terminus',
  'Valkyrie',
] as const;

export function chooseWinType(missionNumber: number, rng: SeededRng): WinType {
  const types: readonly WinType[] = ['PURGE_ROOM', 'KILL_COUNT', 'CAT_RETRIEVAL', 'SURVIVE_TURNS'];
  // Garantit que les 4 types apparaissent dès les 4 premières missions tout en restant piloté par la seed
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
      shortObj: 'Purger la Salle (Flamme)',
      desc: `Secteur #${missionNumber} (${title}) : escortez Frère Zael (Lance-Flammes Lourd) jusqu'à la Salle de Contrôle verrouillée et embrasez-la pour purifier le nid Xenos.`,
    };
  }
  if (winType === 'CAT_RETRIEVAL') {
    return {
      title,
      shortObj: 'Extraire le C.A.T.',
      desc: `Secteur #${missionNumber} (${title}) : localisez et récupérez l'artefact robotique C.A.T. (icône cyan), puis ramenez-le dans votre sas de déploiement.`,
    };
  }
  if (winType === 'SURVIVE_TURNS') {
    return {
      title,
      shortObj: 'Tenir le secteur',
      desc: `Secteur #${missionNumber} (${title}) : verrouillez les coursives en État d'Alerte et tenez la position face aux vagues Genestealers jusqu'à la téléportation d'extraction.`,
    };
  }
  return {
    title,
    shortObj: 'Purge Xenos',
    desc: `Secteur #${missionNumber} (${title}) : sécurisez les carrefours du Space Hulk et éliminez le quota de Genestealers par tirs croisés.`,
  };
}
