/** Sélection des cartes d'un lot de simulation (formulaire partagé). */
import type { MapSource } from '../../game/sim/jobs';
import type { MissionDef, WinType } from '../../game/types';
import type { DevRecord } from '../../net/devTools';

export type SegWinType = Exclude<WinType, 'REACH_EXIT'> | 'ANY';

/** Sélection des cartes d'un lot (contrats du jeu, tronçons, éditeur). */
export interface MapForm {
  campaignOn: boolean;
  campaignFrom: number;
  campaignTo: number;
  segmentsOn: boolean;
  segFrom: number;
  segTo: number;
  segLevel: number;
  segCellsAuto: boolean;
  segCols: number;
  segRows: number;
  segWinType: SegWinType;
  segWide: number;
  useCustomSegments: boolean;
  editorMaps: string[];
}

export const DEFAULT_MAP_FORM: MapForm = {
  campaignOn: true,
  campaignFrom: 1,
  campaignTo: 6,
  segmentsOn: true,
  segFrom: 1,
  segTo: 6,
  segLevel: 6,
  segCellsAuto: true,
  segCols: 3,
  segRows: 2,
  segWinType: 'ANY',
  segWide: 35,
  useCustomSegments: true,
  editorMaps: [],
};

export const WIN_TYPE_OPTIONS: readonly { value: SegWinType; label: string }[] = [
  { value: 'ANY', label: 'Tiré par la graine' },
  { value: 'PURGE_ROOM', label: 'Purge de la Baie' },
  { value: 'BOX_RETRIEVAL', label: 'Boîte Noire' },
  { value: 'KILL_COUNT', label: 'Abattages' },
  { value: 'SURVIVE_TURNS', label: 'Survie' },
  { value: 'ASSASSINATION', label: 'Assassinat' },
  { value: 'SECURE', label: 'Sécurisation' },
  { value: 'DEFEND', label: 'Défense de zone' },
];

export function buildMaps(
  form: MapForm,
  editorMaps: readonly DevRecord<MissionDef>[],
): MapSource[] {
  const maps: MapSource[] = [];
  if (form.campaignOn) {
    for (let n = form.campaignFrom; n <= form.campaignTo; n++)
      maps.push({ kind: 'campaign', number: n });
  }
  if (form.segmentsOn) {
    for (let seed = form.segFrom; seed <= form.segTo; seed++) {
      maps.push({
        kind: 'segments',
        seed,
        level: form.segLevel,
        ...(form.segCellsAuto ? {} : { cells: { cols: form.segCols, rows: form.segRows } }),
        ...(form.segWinType === 'ANY' ? {} : { winType: form.segWinType }),
        wideChance: form.segWide / 100,
      });
    }
  }
  for (const rec of editorMaps) {
    if (form.editorMaps.includes(rec.id))
      maps.push({ kind: 'mission', mission: { ...rec.data, generator: 'editor' } });
  }
  return maps;
}
