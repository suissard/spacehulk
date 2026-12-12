import type { CampaignSpikeKind } from '../game/campaign';
import { DEFAULT_DIFFICULTY_LADDER, type DifficultyLadder } from '../game/difficultyLadder';
import type { ProceduralWinType } from '../game/generator/naming';
import { getDifficultyTierLabel, type DifficultyTier } from '../game/seedCatalog';

export interface TierVisualSpec {
  readonly tier: DifficultyTier;
  readonly label: string;
  readonly badgeClass: string;
}

const TIER_BADGE_CLASSES: readonly string[] = [
  'bg-slate-900/90 border-slate-500/70 text-slate-200',
  'bg-cyan-950/75 border-cyan-500/70 text-cyan-200',
  'bg-amber-950/75 border-amber-500/75 text-amber-200',
  'bg-orange-950/80 border-orange-500/80 text-orange-200',
  'bg-red-950/85 border-red-500/85 text-red-200',
  'bg-rose-950/85 border-rose-500/85 text-rose-200',
  'bg-fuchsia-950/85 border-fuchsia-500/85 text-fuchsia-200',
  'bg-purple-950/85 border-purple-500/85 text-purple-200',
  'bg-violet-950/85 border-violet-400/90 text-violet-200',
];

export interface SpikeVisualSpec {
  readonly kind: CampaignSpikeKind;
  readonly shortLabel: string;
  readonly fullLabel: string;
  readonly srText: string;
  readonly badgeClass: string;
  readonly cardClass: string;
}

const SPIKE_VISUALS: Readonly<Record<CampaignSpikeKind, SpikeVisualSpec>> = {
  none: {
    kind: 'none',
    shortLabel: '',
    fullLabel: '',
    srText: '',
    badgeClass: '',
    cardClass: 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]',
  },
  minor: {
    kind: 'minor',
    shortLabel: '▲ PIC',
    fullLabel: 'Pic mineur',
    srText: 'Pic de difficulté mineur',
    badgeClass: 'bg-amber-950/90 border-amber-400/85 text-amber-200',
    cardClass:
      'bg-amber-950/30 border-amber-500/80 hover:border-amber-400 shadow-[inset_0_0_0_1px_rgba(245,158,11,0.2)]',
  },
  major: {
    kind: 'major',
    shortLabel: '▲▲ MAJEUR',
    fullLabel: 'Pic majeur',
    srText: 'Pic de difficulté majeur',
    badgeClass: 'bg-orange-950/90 border-orange-400/90 text-orange-200',
    cardClass:
      'bg-orange-950/40 border-orange-500/85 hover:border-orange-400 shadow-[inset_0_0_0_1px_rgba(249,115,22,0.28)]',
  },
  combined: {
    kind: 'combined',
    shortLabel: '▲▲ CUMUL',
    fullLabel: 'Pic majeur cumulé',
    srText: 'Pic de difficulté majeur cumulé',
    badgeClass: 'bg-red-950/90 border-red-400/90 text-red-200',
    cardClass:
      'bg-red-950/40 border-red-500/85 hover:border-red-400 shadow-[inset_0_0_0_1px_rgba(239,68,68,0.3)]',
  },
};

const MISSION_TYPE_SHORT_LABELS: Readonly<Record<ProceduralWinType, string>> = {
  PURGE_ROOM: 'Purge',
  KILL_COUNT: 'Élimination',
  BOX_RETRIEVAL: 'Boîte Noire',
  DEFEND: 'Défense',
  ASSASSINATION: 'Assassinat',
  SECURE: 'Sécurisation',
};

export function getTierVisual(
  tier: DifficultyTier,
  ladder: DifficultyLadder = DEFAULT_DIFFICULTY_LADDER,
): TierVisualSpec {
  const index = Math.max(0, Math.min(TIER_BADGE_CLASSES.length - 1, Math.round(tier) - 1));
  return {
    tier,
    label: getDifficultyTierLabel(tier, ladder),
    badgeClass: TIER_BADGE_CLASSES[index] ?? TIER_BADGE_CLASSES[0],
  };
}

export function getSpikeVisual(kind: CampaignSpikeKind): SpikeVisualSpec {
  return SPIKE_VISUALS[kind] ?? SPIKE_VISUALS.none;
}

export function getMissionTypeShortLabel(type: ProceduralWinType): string {
  return MISSION_TYPE_SHORT_LABELS[type] ?? type;
}
