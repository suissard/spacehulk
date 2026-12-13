import type { CampaignCard, CampaignSpikeKind } from '../game/campaign';
import { formatCampaignCardLabel } from '../game/missions';
import type { DifficultyLadder } from '../game/difficultyLadder';
import { computeDifficultyProfile, type ProceduralWinType } from '../game/generator';
import { getProceduralMission } from '../game/missions';
import { getDifficultyTierLabel, type DifficultyTier } from '../game/seedCatalog';
import type { ProgressionData } from '../domain/progression';
import { getProceduralProgressKey } from '../utils/progression';

/** Nombre de cartes à venir dont seule la difficulté (palier + D) est dévoilée. */
export const TIMELINE_UPCOMING_COUNT = 3;

/** Nombre de cartes verrouillées affichées au-delà de l'horizon pour matérialiser le cadenas. */
export const TIMELINE_LOCKED_TAIL = 2;

/** Nombre maximal de cartes passées affichées à gauche du centre de la fenêtre glissante. */
export const TIMELINE_PAST_RADIUS = 3;

/** Nombre maximal de cartes rendues simultanément dans la fenêtre glissante (évite 200+ pastilles). */
export const TIMELINE_MAX_VISIBLE_CARDS =
  TIMELINE_PAST_RADIUS + 1 + TIMELINE_UPCOMING_COUNT + TIMELINE_LOCKED_TAIL;

export type MissionTimelineNodeState = 'past' | 'current' | 'upcoming' | 'locked';

export interface PlayableTimelineNode {
  state: 'past' | 'current';
  index: number;
  cardNumber: number;
  /** Libellé 1-based (`Carte 1`, `Carte 12`, …), jamais la seed. */
  label: string;
  seed: number;
  completed: boolean;
  tier: DifficultyTier;
  tierLabel: string;
  dangerScore: number;
  spikeKind: CampaignSpikeKind;
  missionType: ProceduralWinType;
  title: string;
  shortObj: string;
  bestTurns?: number;
  bestKills?: number;
  bestSalvagersAlive?: number;
}

/**
 * Carte à venir : par construction, AUCUN champ type, nom ni aperçu de carte n'existe.
 * Seule la difficulté (palier + D + éventuel pic) est exposée.
 */
export interface UpcomingTimelineNode {
  state: 'upcoming';
  index: number;
  cardNumber: number;
  label: string;
  tier: DifficultyTier;
  tierLabel: string;
  dangerScore: number;
  spikeKind: CampaignSpikeKind;
}

/**
 * Carte verrouillée au-delà de l'horizon : aucune difficulté, aucun type, aucun nom.
 */
export interface LockedTimelineNode {
  state: 'locked';
  index: number;
  cardNumber: number;
  label: string;
}

export type MissionTimelineNode =
  | PlayableTimelineNode
  | UpcomingTimelineNode
  | LockedTimelineNode;

export interface MissionTimelineWindow {
  /** Index 0-based de la carte en cours (frontière de progression). */
  currentIndex: number;
  /** Numéro 1-based de la carte en cours. */
  currentCardNumber: number;
  /** Index 0-based actuellement centré dans la fenêtre glissante (<= currentIndex). */
  viewCenterIndex: number;
  /** Nombre total de cartes dans la campagne (ex. 200+). */
  totalCards: number;
  /** Indique s'il existe des cartes passées plus anciennes hors fenêtre à gauche. */
  hasOlderHistory: boolean;
  /** Indique si la fenêtre est décalée dans le passé et peut revenir vers la carte en cours. */
  hasNewerHistory: boolean;
  /** Indice (dans `nodes`) de la carte en cours si elle est visible, sinon -1. */
  currentNodePosition: number;
  /** Cartes de la fenêtre glissante dans l'ordre chronologique. */
  nodes: readonly MissionTimelineNode[];
}

export interface BuildTimelineWindowInput {
  /** Cartes issues du catalogue (null ou vide en mode repli générateur). */
  campaignCards: readonly CampaignCard[] | null;
  /** Longueur logique de la campagne (ex. 200+). */
  totalCards: number;
  /** Index 0-based de la carte en cours. */
  currentIndex: number;
  /** Index 0-based sur lequel centrer la fenêtre (borné à `[0, currentIndex]`). */
  viewCenterIndex?: number;
  progression: ProgressionData;
  difficultyLadder: DifficultyLadder;
}

export function clampTimelineIndex(value: number, maxExclusive: number): number {
  const limit = Math.max(1, Math.floor(maxExclusive));
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(limit - 1, Math.floor(value)));
}

/**
 * Détermine l'index 0-based de la carte en cours :
 * - si `savedCampaignIndex` est défini, il est utilisé comme frontière (permet de reprendre au point sauvegardé),
 * - sinon la première carte non complétée de la campagne.
 */
export function resolveCurrentCampaignIndex(
  campaignCards: readonly CampaignCard[] | null,
  progression: ProgressionData,
  savedCampaignIndex: number | null,
  totalCards: number,
): number {
  if (savedCampaignIndex !== null && Number.isFinite(savedCampaignIndex)) {
    return clampTimelineIndex(savedCampaignIndex, totalCards);
  }
  if (campaignCards && campaignCards.length > 0) {
    const firstUncompleted = campaignCards.findIndex(
      (c) => !progression.completed[getProceduralProgressKey(c.seed)],
    );
    return firstUncompleted >= 0 ? firstUncompleted : campaignCards.length - 1;
  }
  // Mode repli générateur : premier numéro non complété (1-based -> 0-based).
  let n = 1;
  while (n < totalCards && progression.completed[getProceduralProgressKey(n)]) {
    n += 1;
  }
  return clampTimelineIndex(n - 1, totalCards);
}

/**
 * Construit la fenêtre glissante de la chronologie des missions.
 *
 * Choix architectural : fenêtre glissante bornée (`TIMELINE_MAX_VISIBLE_CARDS = 9` cartes max)
 * avec défilement horizontal / pas-à-pas dans l'historique. Cela garantit une lecture claire
 * même sur une campagne de 200+ cartes (jamais 200 pastilles), tout en centrant la carte en cours
 * et en garantissant strictement le brouillard vers l'avant (3 cartes difficulté seule, puis cadenas).
 */
export function buildMissionTimelineWindow(
  input: BuildTimelineWindowInput,
): MissionTimelineWindow {
  const { campaignCards, progression, difficultyLadder } = input;
  const totalCards = Math.max(
    TIMELINE_UPCOMING_COUNT + TIMELINE_LOCKED_TAIL + 1,
    campaignCards?.length ?? 0,
    Math.floor(input.totalCards),
  );
  const currentIndex = clampTimelineIndex(input.currentIndex, totalCards);
  const rawCenter = input.viewCenterIndex ?? currentIndex;
  const viewCenterIndex = Math.max(0, Math.min(currentIndex, Math.floor(rawCenter)));

  const maxRevealedIndex = Math.min(
    totalCards - 1,
    currentIndex + TIMELINE_UPCOMING_COUNT + TIMELINE_LOCKED_TAIL,
  );

  // Fenêtre centrée sur `viewCenterIndex` : jusqu'à `TIMELINE_PAST_RADIUS` cartes passées à gauche,
  // et vers la droite jusqu'à la limite visuelle (courante + 3 à venir + 2 verrouillées).
  const startIndex = Math.max(0, viewCenterIndex - TIMELINE_PAST_RADIUS);
  const endIndex =
    viewCenterIndex === currentIndex
      ? maxRevealedIndex
      : Math.min(maxRevealedIndex, startIndex + TIMELINE_MAX_VISIBLE_CARDS - 1);

  const nodes: MissionTimelineNode[] = [];

  for (let i = startIndex; i <= endIndex; i += 1) {
    const cardNumber = i + 1;
    const label = formatCampaignCardLabel(cardNumber);

    // 1. Au-delà de l'horizon : verrouillé sans révéler la difficulté
    if (i > currentIndex + TIMELINE_UPCOMING_COUNT) {
      nodes.push({
        state: 'locked',
        index: i,
        cardNumber,
        label,
      });
      continue;
    }

    const catalogCard = campaignCards?.[i] ?? null;

    // 2. Horizon proche (1..3 cartes après la carte en cours) : difficulté uniquement (palier + D)
    if (i > currentIndex) {
      if (catalogCard) {
        nodes.push({
          state: 'upcoming',
          index: i,
          cardNumber,
          label,
          tier: catalogCard.tier,
          tierLabel: catalogCard.tierLabel,
          dangerScore: catalogCard.dangerScore,
          spikeKind: catalogCard.spikeKind,
        });
      } else {
        const profile = computeDifficultyProfile(cardNumber);
        nodes.push({
          state: 'upcoming',
          index: i,
          cardNumber,
          label,
          tier: profile.tier,
          tierLabel: getDifficultyTierLabel(profile.tier, difficultyLadder),
          dangerScore: profile.difficultyBudget,
          spikeKind: 'none',
        });
      }
      continue;
    }

    // 3. Carte en cours ou historique (jouable / rejouable)
    const state: 'past' | 'current' = i < currentIndex ? 'past' : 'current';
    const seed = catalogCard ? catalogCard.seed : cardNumber;
    const mission = getProceduralMission(seed, { cardNumber });
    const record = progression.completed[getProceduralProgressKey(seed)];
    const completed = Boolean(record);

    if (catalogCard) {
      nodes.push({
        state,
        index: i,
        cardNumber,
        label,
        seed,
        completed,
        tier: catalogCard.tier,
        tierLabel: catalogCard.tierLabel,
        dangerScore: catalogCard.dangerScore,
        spikeKind: catalogCard.spikeKind,
        missionType: catalogCard.missionType,
        title: mission.title,
        shortObj: mission.shortObj,
        ...(record
          ? {
              bestTurns: record.bestTurns,
              bestKills: record.bestKills,
              bestSalvagersAlive: record.bestSalvagersAlive,
            }
          : {}),
      });
    } else {
      const profile = computeDifficultyProfile(seed);
      nodes.push({
        state,
        index: i,
        cardNumber,
        label,
        seed,
        completed,
        tier: profile.tier,
        tierLabel: getDifficultyTierLabel(profile.tier, difficultyLadder),
        dangerScore: profile.difficultyBudget,
        spikeKind: 'none',
        missionType: mission.winType as ProceduralWinType,
        title: mission.title,
        shortObj: mission.shortObj,
        ...(record
          ? {
              bestTurns: record.bestTurns,
              bestKills: record.bestKills,
              bestSalvagersAlive: record.bestSalvagersAlive,
            }
          : {}),
      });
    }
  }

  return {
    currentIndex,
    currentCardNumber: currentIndex + 1,
    viewCenterIndex,
    totalCards,
    hasOlderHistory: startIndex > 0,
    hasNewerHistory: viewCenterIndex < currentIndex,
    currentNodePosition: nodes.findIndex((n) => n.index === currentIndex),
    nodes,
  };
}

export type TimelineKeyboardAction =
  | { type: 'focus_index'; index: number; shiftWindowCenter?: number }
  | { type: 'deploy_index'; index: number };

export interface TimelineKeyboardInput {
  key: string;
  isFormField: boolean;
  isInteractiveControl?: boolean;
  focusedIndex: number;
  currentIndex: number;
  visibleNodes: readonly MissionTimelineNode[];
}

/**
 * Résout la navigation clavier sur la chronologie des missions :
 * - `ArrowLeft` / `ArrowRight` : parcourt les cartes (et décale la fenêtre dans l'historique au bord gauche) ;
 * - `Home` : saute à la Carte 1 (index 0) ;
 * - `End` : revient immédiatement sur la carte en cours (`currentIndex`) ;
 * - `Enter` / ` ` : déploie la carte focalisée uniquement si elle est jouable (`past` ou `current`).
 */
export function resolveTimelineKeyboardAction(
  input: TimelineKeyboardInput,
): TimelineKeyboardAction | null {
  if (input.isFormField || input.visibleNodes.length === 0) return null;

  const { key, focusedIndex, currentIndex, visibleNodes } = input;
  const posInWindow = visibleNodes.findIndex((n) => n.index === focusedIndex);
  const firstVisible = visibleNodes[0];
  const lastVisible = visibleNodes[visibleNodes.length - 1];

  if (key === 'ArrowLeft') {
    if (posInWindow > 0) {
      return { type: 'focus_index', index: visibleNodes[posInWindow - 1].index };
    }
    if (firstVisible.index > 0) {
      const target = firstVisible.index - 1;
      return { type: 'focus_index', index: target, shiftWindowCenter: target };
    }
    return null;
  }

  if (key === 'ArrowRight') {
    if (posInWindow >= 0 && posInWindow < visibleNodes.length - 1) {
      return { type: 'focus_index', index: visibleNodes[posInWindow + 1].index };
    }
    if (lastVisible.index < currentIndex) {
      const target = Math.min(currentIndex, lastVisible.index + 1);
      return { type: 'focus_index', index: target, shiftWindowCenter: target };
    }
    return null;
  }

  if (key === 'Home') {
    return { type: 'focus_index', index: 0, shiftWindowCenter: 0 };
  }

  if (key === 'End') {
    return { type: 'focus_index', index: currentIndex, shiftWindowCenter: currentIndex };
  }

  if ((key === 'Enter' || key === ' ') && !input.isInteractiveControl) {
    const node = visibleNodes.find((n) => n.index === focusedIndex);
    if (node && (node.state === 'current' || node.state === 'past')) {
      return { type: 'deploy_index', index: node.index };
    }
    return null;
  }

  return null;
}

/** Retourne vrai si une carte de la chronologie peut être lancée ou rejouée. */
export function isTimelineNodePlayable(node: MissionTimelineNode): node is PlayableTimelineNode {
  return node.state === 'current' || node.state === 'past';
}

export interface TimelineCenterMetrics {
  /** Position gauche (px) de la carte cible dans le repère défilable de la piste. */
  cardLeft: number;
  /** Largeur (px) de la carte cible. */
  cardWidth: number;
  /** Largeur visible (px) du conteneur (`clientWidth`). */
  viewportWidth: number;
  /** Largeur totale défilable (px) du conteneur (`scrollWidth`). */
  scrollWidth: number;
}

/**
 * Calcule le `scrollLeft` optimal pour centrer horizontalement la carte cible dans la
 * chronologie, borné à `[0, max(0, scrollWidth - viewportWidth)]` (début, milieu, 150e carte, mobile).
 */
export function computeCenteredTimelineScrollLeft(metrics: TimelineCenterMetrics): number {
  const { cardLeft, cardWidth, viewportWidth, scrollWidth } = metrics;
  if (
    !Number.isFinite(cardLeft) ||
    !Number.isFinite(cardWidth) ||
    !Number.isFinite(viewportWidth) ||
    !Number.isFinite(scrollWidth)
  ) {
    return 0;
  }
  const maxScroll = Math.max(0, scrollWidth - viewportWidth);
  if (maxScroll <= 0 || cardWidth <= 0 || viewportWidth <= 0) return 0;
  const desired = cardLeft + cardWidth / 2 - viewportWidth / 2;
  return Math.max(0, Math.min(maxScroll, Math.round(desired)));
}
