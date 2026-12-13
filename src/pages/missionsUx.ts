import type { ProgressionData } from '../domain/progression';
import type { CampaignCard } from '../game/campaign';
import type { ProceduralWinType } from '../game/generator/naming';
import { getProceduralProgressKey } from '../utils/progression';

export type PlayedSeedFilter = 'all' | 'unplayed' | 'played';

export interface MissionFilters {
  tier: number | 'all';
  type: ProceduralWinType | 'all';
  played: PlayedSeedFilter;
}

export const DEFAULT_MISSION_FILTERS: MissionFilters = {
  tier: 'all',
  type: 'all',
  played: 'all',
};

export const MISSION_TYPE_OPTIONS: readonly ProceduralWinType[] = [
  'PURGE_ROOM',
  'KILL_COUNT',
  'BOX_RETRIEVAL',
  'DEFEND',
  'ASSASSINATION',
  'SECURE',
];

export function hasActiveMissionFilters(filters: MissionFilters): boolean {
  return filters.tier !== 'all' || filters.type !== 'all' || filters.played !== 'all';
}

export function isSeedAlreadyPlayed(
  seed: number,
  progression: ProgressionData,
  playedSeeds: ReadonlySet<number>,
): boolean {
  return playedSeeds.has(seed) || Boolean(progression.completed[getProceduralProgressKey(seed)]);
}

export function filterCampaignCards(
  cards: readonly CampaignCard[],
  filters: MissionFilters,
  progression: ProgressionData,
  playedSeeds: ReadonlySet<number>,
): CampaignCard[] {
  if (!hasActiveMissionFilters(filters)) return [...cards];
  return cards.filter((card) => {
    if (filters.tier !== 'all' && card.tier !== filters.tier) return false;
    if (filters.type !== 'all' && card.missionType !== filters.type) return false;
    if (filters.played !== 'all') {
      const played = isSeedAlreadyPlayed(card.seed, progression, playedSeeds);
      if (filters.played === 'played' && !played) return false;
      if (filters.played === 'unplayed' && played) return false;
    }
    return true;
  });
}

export type ContractsKeyAction =
  | { type: 'prev_page' }
  | { type: 'next_page' }
  | { type: 'select_in_page'; index: number }
  | { type: 'deploy_selected' };

export interface ContractsKeyboardInput {
  key: string;
  isFormField: boolean;
  isInteractiveControl?: boolean;
  activeIndexInPage: number;
  pageCount: number;
  hasPrevPage: boolean;
  hasNextPage: boolean;
}

/**
 * Résout un raccourci clavier sur la page Contrats :
 * - Flèche Gauche / PageUp : page précédente
 * - Flèche Droite / PageDown : page suivante
 * - Flèche Haut / Bas : déplace la sélection entre les cartes visibles
 * - Entrée : déploie immédiatement la carte sélectionnée
 */
export function resolveContractsKeyboardAction(
  input: ContractsKeyboardInput,
): ContractsKeyAction | null {
  if (input.isFormField) return null;
  switch (input.key) {
    case 'ArrowLeft':
    case 'PageUp':
      return input.hasPrevPage ? { type: 'prev_page' } : null;
    case 'ArrowRight':
    case 'PageDown':
      return input.hasNextPage ? { type: 'next_page' } : null;
    case 'ArrowDown':
      if (input.pageCount <= 0) return null;
      return {
        type: 'select_in_page',
        index: Math.min(input.pageCount - 1, Math.max(0, input.activeIndexInPage) + 1),
      };
    case 'ArrowUp':
      if (input.pageCount <= 0) return null;
      return {
        type: 'select_in_page',
        index: Math.max(0, (input.activeIndexInPage < 0 ? 0 : input.activeIndexInPage) - 1),
      };
    case 'Enter':
      if (input.isInteractiveControl) return null;
      return input.pageCount > 0 ? { type: 'deploy_selected' } : null;
    default:
      return null;
  }
}
