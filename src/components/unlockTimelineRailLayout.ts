import {
  formatContractsLabel,
  type UnlockTimelineItem,
} from '../economy/unlockTimeline';

export type RailNodeState = 'acquired' | 'current' | 'future';

export interface TimelineMilestone {
  requiredContracts: number;
  items: UnlockTimelineItem[];
  representative: UnlockTimelineItem;
  remainingContracts: number;
  /** Armures débloquées à ce palier (pour mise en évidence explicite sur la frise). */
  armorItems: UnlockTimelineItem[];
  /** Vrai si ce palier débloque au moins une armure. */
  hasArmor: boolean;
}

export interface RailNodeLayout {
  milestone: TimelineMilestone;
  index: number;
  positionPct: number;
  state: RailNodeState;
  ariaLabel: string;
}

export interface RailLayout {
  nodes: RailNodeLayout[];
  fillRatio: number;
  minWidthPx: number;
  minStepPx: number;
}

export const RAIL_MIN_STEP_PX = 48;
export const RAIL_HIT_SIZE_PX = 44;
export const RAIL_HEIGHT_PX = 56;

function buildMilestoneAriaLabel(
  milestone: TimelineMilestone,
  state: RailNodeState,
): string {
  const threshold = formatContractsLabel(milestone.requiredContracts).toLowerCase();
  const previewSource = [
    ...milestone.items.filter((i) => i.category === 'role' || i.category === 'armor'),
    ...milestone.items.filter((i) => i.category !== 'role' && i.category !== 'armor'),
  ];
  const previewNames = previewSource
    .slice(0, 3)
    .map((item) => item.name)
    .join(', ');
  const extraCount = previewSource.length - 3;
  const extraSuffix =
    extraCount > 0 ? `, et ${extraCount} autre${extraCount > 1 ? 's' : ''}` : '';
  const stateLabel =
    state === 'acquired'
      ? 'Acquis'
      : state === 'current'
        ? 'Prochain palier'
        : 'À venir';
  return `palier ${threshold} : ${previewNames}${extraSuffix} — ${stateLabel}`;
}

/**
 * Regroupe les objets de la chronologie par palier de contrats requis (`requiredContracts`),
 * en conservant l'ordre canonique déjà établi par `buildUnlockTimeline`.
 */
export function groupTimelineMilestones(
  items: readonly UnlockTimelineItem[],
): TimelineMilestone[] {
  const byThreshold = new Map<number, UnlockTimelineItem[]>();
  for (const item of items) {
    const list = byThreshold.get(item.requiredContracts);
    if (list) {
      list.push(item);
    } else {
      byThreshold.set(item.requiredContracts, [item]);
    }
  }

  const thresholds = Array.from(byThreshold.keys()).sort((a, b) => a - b);
  return thresholds.map((requiredContracts) => {
    const group = byThreshold.get(requiredContracts)!;
    const remainingContracts = group.reduce(
      (maxRem, item) => Math.max(maxRem, item.remainingContracts),
      0,
    );
    const armorItems = group.filter((item) => item.category === 'armor');
    return {
      requiredContracts,
      items: group,
      representative: group[0],
      remainingContracts,
      armorItems,
      hasArmor: armorItems.length > 0,
    };
  });
}

function computeFillRatio(
  paliers: readonly TimelineMilestone[],
  completed: number,
): number {
  if (paliers.length === 0) return 0;
  if (paliers.length === 1) {
    return completed >= paliers[0].requiredContracts ? 1 : 0;
  }

  const firstReq = paliers[0].requiredContracts;
  const lastReq = paliers[paliers.length - 1].requiredContracts;
  if (completed <= firstReq) return 0;
  if (completed >= lastReq) return 1;

  for (let i = 0; i < paliers.length - 1; i += 1) {
    const currReq = paliers[i].requiredContracts;
    const nextReq = paliers[i + 1].requiredContracts;
    if (completed >= currReq && completed < nextReq) {
      const span = nextReq - currReq;
      const t = span > 0 ? (completed - currReq) / span : 0;
      const p0 = i / (paliers.length - 1);
      const p1 = (i + 1) / (paliers.length - 1);
      return p0 + t * (p1 - p0);
    }
  }

  return 1;
}

/**
 * Calcule la géométrie et les états (acquis / courant / futur) de la frise compacte.
 * Fonction pure et déterministe.
 */
export function buildRailLayout(
  paliers: readonly TimelineMilestone[],
  contratsRemplis: number,
  options?: { minStepPx?: number },
): RailLayout {
  const minStepPx = Math.max(RAIL_HIT_SIZE_PX, options?.minStepPx ?? RAIL_MIN_STEP_PX);
  const completed = Number.isFinite(contratsRemplis)
    ? Math.max(0, Math.floor(contratsRemplis))
    : 0;

  if (paliers.length === 0) {
    return { nodes: [], fillRatio: 0, minWidthPx: 0, minStepPx };
  }

  let foundCurrent = false;
  const nodes: RailNodeLayout[] = paliers.map((milestone, index) => {
    const allItemsAcquired =
      milestone.items.length > 0 &&
      milestone.items.every((item) => item.status === 'acquired');
    const isAcquired = completed >= milestone.requiredContracts || allItemsAcquired;

    let state: RailNodeState;
    if (isAcquired) {
      state = 'acquired';
    } else if (!foundCurrent) {
      state = 'current';
      foundCurrent = true;
    } else {
      state = 'future';
    }

    const positionPct =
      paliers.length === 1 ? 50 : (index / (paliers.length - 1)) * 100;

    return {
      milestone,
      index,
      positionPct,
      state,
      ariaLabel: buildMilestoneAriaLabel(milestone, state),
    };
  });

  return {
    nodes,
    fillRatio: computeFillRatio(paliers, completed),
    minWidthPx: paliers.length * minStepPx,
    minStepPx,
  };
}
