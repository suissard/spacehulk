import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  MilestoneItemIcon,
  UnlockMilestoneModal,
} from './UnlockMilestoneModal';
import {
  RAIL_HEIGHT_PX,
  buildRailLayout,
  type RailLayout,
  type RailNodeLayout,
  type RailNodeState,
  type TimelineMilestone,
} from './unlockTimelineRailLayout';

export interface UnlockTimelineRailProps {
  milestones: readonly TimelineMilestone[];
  completedContracts: number;
  onSelectMilestone?: (milestone: TimelineMilestone) => void;
  ariaLabel?: string;
}

export interface UnlockTimelineRailTrackProps {
  layout: RailLayout;
  onSelectNode: (node: RailNodeLayout) => void;
  ariaLabel?: string;
}

function handleRailKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number, total: number) {
  let targetIndex = -1;
  if (event.key === 'ArrowRight') {
    targetIndex = Math.min(total - 1, index + 1);
  } else if (event.key === 'ArrowLeft') {
    targetIndex = Math.max(0, index - 1);
  } else if (event.key === 'Home') {
    targetIndex = 0;
  } else if (event.key === 'End') {
    targetIndex = total - 1;
  }

  if (targetIndex === -1 || targetIndex === index) return;
  event.preventDefault();
  const list = event.currentTarget.closest('[role="list"]');
  const buttons = list?.querySelectorAll<HTMLButtonElement>('button[data-milestone-node]');
  buttons?.[targetIndex]?.focus();
}

const NODE_RING_CLASS: Readonly<Record<RailNodeState, string>> = {
  acquired:
    'bg-slate-900 border-emerald-400/75 text-emerald-200',
  current:
    'bg-amber-950/90 border-amber-400 text-amber-200',
  future:
    'bg-slate-950/85 border-slate-700/80 text-slate-400 opacity-60',
};

/**
 * Rendu pur de la barre horizontale et de ses points d'étape (hauteur ≤ 64 px).
 */
export function UnlockTimelineRailTrack({
  layout,
  onSelectNode,
  ariaLabel = 'Chronologie de déblocage par paliers',
}: UnlockTimelineRailTrackProps) {
  if (layout.nodes.length === 0) return null;

  const fillPercent = Math.round(layout.fillRatio * 10000) / 100;

  return (
    <div className="sh-timeline-rail w-full min-w-0">
      <div
        className="relative w-full"
        style={{
          minWidth: `${layout.minWidthPx}px`,
          height: `${RAIL_HEIGHT_PX}px`,
        }}
      >
        {/* Trait horizontal fin (fond atténué + partie gauche remplie) */}
        <div
          aria-hidden="true"
          data-rail-track="true"
          className="pointer-events-none absolute left-[22px] right-[22px] top-[32px] h-[2px] rounded-full bg-slate-700/70 overflow-hidden"
        >
          <div
            data-rail-fill="true"
            className="h-full bg-emerald-400/80 transition-[width] duration-200"
            style={{ width: `${fillPercent}%` }}
          />
        </div>

        <ul
          role="list"
          aria-label={ariaLabel}
          className="relative flex items-start justify-between w-full h-full m-0 p-0 list-none"
        >
          {layout.nodes.map((node) => {
            const { milestone, state, index } = node;
            const isAcquired = state === 'acquired';

            return (
              <li key={milestone.requiredContracts} className="shrink-0 flex">
                <button
                  type="button"
                  data-milestone-node={milestone.requiredContracts}
                  data-milestone-state={state}
                  aria-label={node.ariaLabel}
                  aria-current={state === 'current' ? 'step' : undefined}
                  onClick={() => onSelectNode(node)}
                  onKeyDown={(e) => handleRailKeyDown(e, index, layout.nodes.length)}
                  className="group relative min-w-[44px] w-[44px] min-h-[44px] h-[56px] pt-0.5 flex flex-col items-center justify-start bg-transparent border-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] focus-visible:outline-offset-0 rounded-md"
                >
                  <span
                    className={`text-[11px] leading-[14px] font-semibold sh-tabular select-none ${
                      state === 'current'
                        ? 'text-amber-300'
                        : isAcquired
                          ? 'text-emerald-300/90'
                          : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {milestone.requiredContracts}
                  </span>

                  <span
                    className={`relative mt-[2px] w-[30px] h-[30px] rounded-full border flex items-center justify-center transition-colors group-hover:border-cyan-300/80 ${NODE_RING_CLASS[state]}`}
                  >
                    <MilestoneItemIcon item={milestone.representative} sizeClass="w-5 h-5" />
                    {milestone.hasArmor && (
                      <span
                        aria-hidden="true"
                        data-milestone-armor-badge={milestone.requiredContracts}
                        title={milestone.armorItems.map((a) => a.name).join(', ')}
                        className="absolute -bottom-1 -left-1 w-4 h-4 rounded-full bg-indigo-950 border border-indigo-400/80 text-[9px] leading-none flex items-center justify-center"
                      >
                        🛡️
                      </span>
                    )}
                    {isAcquired && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-black leading-none flex items-center justify-center"
                      >
                        ✓
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

/**
 * Frise compacte et discrète : barre horizontale avec points d'étape par palier.
 * Ouvre la fiche du palier via ModalDialog au clic si `onSelectMilestone` n'est pas fourni.
 */
export function UnlockTimelineRail({
  milestones,
  completedContracts,
  onSelectMilestone,
  ariaLabel,
}: UnlockTimelineRailProps) {
  const [selectedNode, setSelectedNode] = useState<RailNodeLayout | null>(null);

  const layout = useMemo(
    () => buildRailLayout(milestones, completedContracts),
    [milestones, completedContracts],
  );

  const handleSelectNode = (node: RailNodeLayout) => {
    if (onSelectMilestone) {
      onSelectMilestone(node.milestone);
      return;
    }
    setSelectedNode(node);
  };

  return (
    <>
      <UnlockTimelineRailTrack
        layout={layout}
        onSelectNode={handleSelectNode}
        ariaLabel={ariaLabel}
      />

      {!onSelectMilestone && (
        <UnlockMilestoneModal
          milestone={selectedNode?.milestone ?? null}
          state={selectedNode?.state ?? 'future'}
          completedContracts={completedContracts}
          onClose={() => setSelectedNode(null)}
        />
      )}
    </>
  );
}
