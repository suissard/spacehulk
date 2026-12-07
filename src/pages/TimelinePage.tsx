import { useMemo } from 'react';
import { ArchivesTabs } from '../components/ArchivesTabs';
import { MilestoneItemIcon } from '../components/UnlockMilestoneModal';
import { UnlockTimelineRail } from '../components/UnlockTimelineRail';
import { groupTimelineMilestones } from '../components/unlockTimelineRailLayout';
import { buildUnlockTimeline, formatContractsLabel } from '../economy/unlockTimeline';
import { useEconomy, usePlayerProfile } from '../hooks/useGame';
import { getCompletedLevelsCount } from '../utils/progression';

export interface TimelinePageProps {
  inModal?: boolean;
}

export function TimelinePage({ inModal = false }: TimelinePageProps) {
  const { progression } = usePlayerProfile();
  const { unlockedLoadouts, economy } = useEconomy();

  const completedLevels = getCompletedLevelsCount(progression);
  const unlockedSet = useMemo(() => new Set(unlockedLoadouts), [unlockedLoadouts]);
  const purchasedShopSet = useMemo(
    () => new Set(economy.purchasedIds),
    [economy.purchasedIds],
  );

  const allItems = useMemo(
    () =>
      buildUnlockTimeline({
        completedContracts: completedLevels,
        unlockedLoadouts: unlockedSet,
        purchasedShopIds: purchasedShopSet,
      }),
    [completedLevels, unlockedSet, purchasedShopSet],
  );

  const milestones = useMemo(() => groupTimelineMilestones(allItems), [allItems]);

  return (
    <div className="sh-page-enter space-y-4 min-w-0 w-full">
      <ArchivesTabs inModal={inModal} />
      <section
        aria-label={inModal ? 'Frise chronologique (modale)' : 'Frise chronologique complète'}
        className="min-w-0 w-full"
      >
        <UnlockTimelineRail
          milestones={milestones}
          completedContracts={completedLevels}
        />
      </section>

      <details className="min-w-0">
        <summary className="min-h-[44px] inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] select-none">
          <span>
            Liste détaillée ({milestones.length} paliers · {allItems.length} éléments)
          </span>
        </summary>

        <div className="mt-2 space-y-3">
          {milestones.map((milestone) => {
            const isAcquired = completedLevels >= milestone.requiredContracts;
            return (
              <div key={milestone.requiredContracts} className="space-y-1">
                <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] sh-tabular">
                  {formatContractsLabel(milestone.requiredContracts)}
                  {isAcquired ? ' · Acquis' : ''}
                </div>
                <ul className="space-y-1">
                  {milestone.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/50 border border-[var(--border-subtle)] text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-5 h-5 flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                          <MilestoneItemIcon item={item} sizeClass="w-4 h-4" />
                        </span>
                        <span className="text-[var(--text-primary)] truncate">
                          {item.name}
                        </span>
                      </span>
                      <span className="text-[11px] text-[var(--text-muted)] shrink-0">
                        {item.categoryLabel}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </details>
    </div>
  );
}
