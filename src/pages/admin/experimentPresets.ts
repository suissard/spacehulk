import {
  isCategorical,
  suggestedLevels,
  type BaseSquad,
  type FactorDef,
  type FactorTarget,
  type PackedSamples,
} from '../../game/sim/experiment';
import type { SimVariant } from '../../game/sim/variants';
import type { MapForm } from './simMapForm';

/** Ligne de l'éditeur : le texte des niveaux numériques est conservé tel que saisi. */
export interface FactorRow {
  id: number;
  target: FactorTarget;
  text: string;
  picks: string[];
}

let nextRowId = 1;

export function makeFactorRow(target: FactorTarget, levels = suggestedLevels(target)): FactorRow {
  return {
    id: nextRowId++,
    target,
    text: isCategorical(target) ? '' : levels.join(', '),
    picks: isCategorical(target) ? levels.map(String) : [],
  };
}

function parseLevels(text: string): number[] {
  const seen = new Set<number>();
  for (const part of text.split(/[,;\s]+/)) {
    if (!part) continue;
    const n = Number(part.replace(',', '.'));
    if (Number.isFinite(n)) seen.add(Math.round(n));
  }
  return [...seen];
}

export function rowToFactor(row: FactorRow): FactorDef {
  return {
    target: row.target,
    levels: isCategorical(row.target) ? [...row.picks] : parseLevels(row.text),
  };
}

export interface SavedExperiment {
  experiment: { name: string; factors: FactorDef[]; base?: BaseSquad };
  samples: PackedSamples;
}

export interface ExperimentRun {
  name: string;
  factors: FactorDef[];
  base?: BaseSquad;
}

export const BASE_LABEL = 'Escouade de base';

/** Débit indicatif du mode rapide (parties / s) pour estimer la durée. */
export const EST_GAMES_PER_SECOND = 20;

/** Escouade de base sans entrées vides (sérialisable, comparée entre lancements). */
export function baseSquad(v: SimVariant): BaseSquad {
  const clean = (o?: Record<string, unknown>) =>
    o && Object.keys(o).length ? (o as Record<string, never>) : undefined;
  return { squad: clean(v.squad), squadArmors: clean(v.squadArmors) };
}

export const EXPERIMENT_PRESETS: readonly {
  id: string;
  label: string;
  name: string;
  maps: Partial<MapForm>;
  factors: [FactorTarget, (number | string)[]][];
}[] = [
  {
    id: 'purge',
    label: 'Hypothèse Purge',
    name: 'Rendre la Purge plus accessible',
    maps: { campaignOn: false, segmentsOn: true, segWinType: 'PURGE_ROOM', segFrom: 1, segTo: 8 },
    factors: [
      [{ kind: 'turns' }, [0, 4, 8]],
      [{ kind: 'balance', key: 'reinforcePerTurn' }, [0, 1, 2]],
      [{ kind: 'weapon', id: 'TORCH_PURGER', key: 'range' }, [8, 12, 16]],
      [{ kind: 'generation', key: 'minSpawnDistance' }, [8, 11, 14]],
    ],
  },
  {
    id: 'box',
    label: 'Hypothèse Boîte Noire',
    name: 'Rendre la Boîte Noire plus accessible',
    maps: {
      campaignOn: false,
      segmentsOn: true,
      segWinType: 'BOX_RETRIEVAL',
      segFrom: 1,
      segTo: 8,
    },
    factors: [
      [{ kind: 'turns' }, [0, 4, 8]],
      [{ kind: 'balance', key: 'reinforcePerTurn' }, [0, 1, 2]],
      [{ kind: 'balance', key: 'cpBonus' }, [0, 1, 2]],
      [{ kind: 'generation', key: 'minSpawnDistance' }, [8, 11, 14]],
    ],
  },
];
