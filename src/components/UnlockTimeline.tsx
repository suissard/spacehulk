import { Fragment, useState, type CSSProperties } from 'react';
import {
  formatContractsLabel,
  getNextTimelineMilestone,
  type UnlockCategory,
  type UnlockTimelineItem,
} from '../economy/unlockTimeline';
import { RoleWeaponIcon } from './RoleWeaponIcon';
import { UnlockDetailModal } from './UnlockDetailModal';
import { EncyclopediaSprite } from './encyclopedia/EncyclopediaSprite';

const CATEGORY_TOP_BORDER: Readonly<Record<UnlockCategory, string>> = {
  role: 'border-t-amber-400',
  ranged: 'border-t-cyan-400',
  melee: 'border-t-teal-400',
  armor: 'border-t-indigo-400',
  kit: 'border-t-orange-400',
  cosmetic: 'border-t-pink-400',
};

const CATEGORY_ICON_COLOR: Readonly<Record<UnlockCategory, string>> = {
  role: 'text-amber-200',
  ranged: 'text-cyan-200',
  melee: 'text-teal-200',
  armor: 'text-indigo-200',
  kit: 'text-orange-200',
  cosmetic: 'text-pink-200',
};

export interface UnlockTimelineProps {
  items: readonly UnlockTimelineItem[];
  completedContracts: number;
  showPlayerMarker?: boolean;
  showNextAnnouncement?: boolean;
  ariaLabel?: string;
}

function renderCardIcon(item: UnlockTimelineItem) {
  if (item.icon.kind === 'armor') {
    return (
      <EncyclopediaSprite
        sprite={{
          kind: 'salvager-loadout',
          loadoutId: item.icon.loadoutId,
          armorId: item.icon.armorId,
        }}
        alt=""
        className="w-8 h-8"
      />
    );
  }
  if (item.icon.kind === 'loadout') {
    return (
      <RoleWeaponIcon
        loadout={item.icon.loadoutId}
        className={`w-6 h-6 ${CATEGORY_ICON_COLOR[item.category]}`}
      />
    );
  }
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      <span className="text-lg leading-none">{item.icon.emoji}</span>
      {item.icon.swatch && (
        <span
          className="w-2.5 h-2.5 rounded-full border border-white/30"
          style={{ backgroundColor: item.icon.swatch }}
        />
      )}
    </span>
  );
}

function PlayerPositionMarker({ completedContracts }: { completedContracts: number }) {
  return (
    <li
      aria-current="step"
      data-timeline-marker="player"
      className="shrink-0 flex flex-col items-center justify-center px-2 py-2 rounded-xl bg-cyan-950/60 border border-cyan-400/70 text-center min-w-[82px]"
    >
      <span className="text-[10px] font-orbitron font-bold uppercase tracking-wide text-cyan-300">
        Vous êtes ici
      </span>
      <span className="font-orbitron text-xs font-black text-[var(--text-primary)] sh-tabular mt-0.5">
        {completedContracts} contrat{completedContracts > 1 ? 's' : ''}
      </span>
    </li>
  );
}

export function UnlockTimeline({
  items,
  completedContracts,
  showPlayerMarker = true,
  showNextAnnouncement = true,
  ariaLabel = 'Chronologie de déblocage du matériel',
}: UnlockTimelineProps) {
  const [selectedItem, setSelectedItem] = useState<UnlockTimelineItem | null>(null);

  const nextMilestone = getNextTimelineMilestone(items);
  const firstUpcomingIdx = items.findIndex((item) => item.status !== 'acquired');
  const markerInsertIdx = firstUpcomingIdx === -1 ? items.length : firstUpcomingIdx;

  return (
    <div className="min-w-0 w-full space-y-2">
      {showNextAnnouncement && (
        <div
          aria-live="polite"
          className="text-xs text-[var(--text-secondary)] flex items-center justify-between gap-2 flex-wrap"
        >
          {nextMilestone ? (
            <span>
              🔓 Prochain palier :{' '}
              <strong className="text-[var(--amber-300)]">
                {nextMilestone.items[0].shortName}
                {nextMilestone.items.length > 1
                  ? ` (+${nextMilestone.items.length - 1})`
                  : ''}
              </strong>{' '}
              dans{' '}
              <span className="font-semibold text-[var(--text-primary)] sh-tabular">
                {nextMilestone.remainingContracts} contrat
                {nextMilestone.remainingContracts > 1 ? 's' : ''}
              </span>
            </span>
          ) : items.length > 0 ? (
            <span className="text-emerald-300 font-semibold">
              ✓ Arsenal complet débloqué
            </span>
          ) : null}
        </div>
      )}

      <ul
        role="list"
        aria-label={ariaLabel}
        className="sh-timeline-rail flex items-stretch gap-2 pb-2 w-full min-w-0"
      >
        {items.map((item, idx) => {
          const isAcquired = item.status === 'acquired';
          const isNext = item.status === 'next';
          const statusLabel = isAcquired
            ? 'Acquis'
            : formatContractsLabel(item.requiredContracts);

          const cardStyleClass = isNext
            ? 'bg-amber-950/45 border-amber-400/80 shadow-[0_0_16px_rgba(251,191,36,0.22)]'
            : isAcquired
              ? 'bg-slate-900/90 border-emerald-500/40'
              : 'bg-slate-950/75 border-[var(--border-default)] opacity-75';

          return (
            <Fragment key={item.id}>
              {showPlayerMarker && idx === markerInsertIdx && (
                <PlayerPositionMarker completedContracts={completedContracts} />
              )}
              <li
                style={{ '--stagger-index': idx } as CSSProperties}
                className="sh-timeline-item shrink-0 flex"
              >
                <button
                  type="button"
                  onClick={() => setSelectedItem(item)}
                  aria-label={`${item.name} (${item.categoryLabel}) — ${
                    isAcquired
                      ? 'Acquis'
                      : isNext
                        ? `Prochain déblocage, ${formatContractsLabel(item.requiredContracts)}`
                        : formatContractsLabel(item.requiredContracts)
                  }`}
                  className={`min-h-[44px] w-[124px] p-2.5 rounded-xl border border-t-2 ${CATEGORY_TOP_BORDER[item.category]} ${cardStyleClass} flex flex-col items-start justify-between gap-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] focus-visible:outline-offset-2`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span className="w-8 h-8 rounded-lg bg-slate-950/80 border border-slate-700/70 flex items-center justify-center shrink-0">
                      {renderCardIcon(item)}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide shrink-0 ${
                        isAcquired
                          ? 'bg-emerald-950/90 text-emerald-300 border border-emerald-500/40'
                          : isNext
                            ? 'bg-amber-950/90 text-amber-200 border border-amber-400/60'
                            : 'bg-slate-900 text-[var(--text-muted)] border border-slate-700/60'
                      }`}
                    >
                      {isAcquired ? '✓ Acquis' : isNext ? 'Prochain' : 'Verrou'}
                    </span>
                  </div>

                  <div className="w-full min-w-0 space-y-0.5">
                    <div className="text-[10px] uppercase tracking-wide text-[var(--text-muted)] leading-tight">
                      {item.categoryLabel}
                    </div>
                    <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] leading-tight break-words">
                      {item.shortName}
                    </div>
                  </div>

                  <div
                    className={`text-[11px] font-semibold sh-tabular ${
                      isAcquired
                        ? 'text-emerald-300'
                        : isNext
                          ? 'text-amber-300'
                          : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {statusLabel}
                  </div>
                </button>
              </li>
            </Fragment>
          );
        })}
        {showPlayerMarker && markerInsertIdx === items.length && (
          <PlayerPositionMarker completedContracts={completedContracts} />
        )}
      </ul>

      <UnlockDetailModal
        item={selectedItem}
        completedContracts={completedContracts}
        onClose={() => setSelectedItem(null)}
      />
    </div>
  );
}
