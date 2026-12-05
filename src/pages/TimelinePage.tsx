import { useMemo, useState } from 'react';
import { UnlockTimeline } from '../components/UnlockTimeline';
import {
  UNLOCK_CATEGORY_LABELS,
  UNLOCK_CATEGORY_ORDER,
  buildUnlockTimeline,
  getNextTimelineMilestone,
  type UnlockCategory,
  type UnlockStatus,
} from '../economy/unlockTimeline';
import { useGame } from '../hooks/useGame';
import { formatTabularCounter } from '../utils/layoutStability';
import { getCompletedLevelsCount } from '../utils/progression';

type StatusFilter = 'all' | UnlockStatus;
type CategoryFilter = 'all' | UnlockCategory;

const STATUS_FILTER_OPTIONS: readonly { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'Tous' },
  { id: 'next', label: 'Prochains' },
  { id: 'locked', label: 'Verrouillés' },
  { id: 'acquired', label: 'Acquis' },
];

const CATEGORY_DOT_CLASS: Readonly<Record<UnlockCategory, string>> = {
  role: 'bg-amber-400',
  ranged: 'bg-cyan-400',
  melee: 'bg-teal-400',
  armor: 'bg-indigo-400',
  kit: 'bg-orange-400',
  cosmetic: 'bg-pink-400',
};

export interface TimelinePageProps {
  inModal?: boolean;
}

export function TimelinePage({ inModal = false }: TimelinePageProps) {
  const { progression, unlockedLoadouts, economy } = useGame();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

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

  const acquiredCount = useMemo(
    () => allItems.filter((item) => item.status === 'acquired').length,
    [allItems],
  );
  const nextMilestone = useMemo(() => getNextTimelineMilestone(allItems), [allItems]);

  const filteredItems = useMemo(
    () =>
      allItems.filter((item) => {
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        return true;
      }),
    [allItems, statusFilter, categoryFilter],
  );

  return (
    <div className="sh-page-enter space-y-4 min-w-0 w-full">
      {/* En-tête : compteur de contrats et résumé */}
      <section
        aria-label="Progression des déblocages"
        className="rounded-xl bg-slate-900/90 border border-[var(--border-default)] p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
      >
        <div className="rounded-lg bg-slate-950/75 border border-[var(--border-subtle)] px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
            Contrats remplis
          </div>
          <div className="font-orbitron text-lg font-black text-cyan-300 sh-tabular">
            {completedLevels}
          </div>
        </div>
        <div className="rounded-lg bg-slate-950/75 border border-[var(--border-subtle)] px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
            Matériel acquis
          </div>
          <div className="font-orbitron text-lg font-black text-emerald-300 sh-tabular">
            {formatTabularCounter(acquiredCount, allItems.length)}
          </div>
        </div>
        <div className="rounded-lg bg-slate-950/75 border border-[var(--border-subtle)] px-3 py-2">
          <div className="text-[11px] uppercase tracking-wide text-[var(--text-muted)]">
            Prochain palier
          </div>
          <div className="font-orbitron text-sm font-bold text-[var(--amber-300)] sh-tabular">
            {nextMilestone
              ? `${nextMilestone.requiredContracts} contrat${nextMilestone.requiredContracts > 1 ? 's' : ''} (${nextMilestone.items.length} obj.)`
              : 'Tout débloqué'}
          </div>
        </div>
      </section>

      {/* Filtres */}
      <section
        aria-label="Filtres de la chronologie"
        className="rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] p-3 space-y-2.5"
      >
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrer par état">
          {STATUS_FILTER_OPTIONS.map((opt) => {
            const active = statusFilter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(opt.id)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-orbitron font-bold border transition-colors ${
                  active
                    ? 'bg-amber-950/80 border-amber-400 text-amber-200'
                    : 'bg-slate-900/80 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Filtrer par catégorie"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              categoryFilter === 'all'
                ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200'
                : 'bg-slate-900/80 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Toutes ({allItems.length})
          </button>
          {UNLOCK_CATEGORY_ORDER.map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-cyan-950/80 border-cyan-400 text-cyan-200'
                    : 'bg-slate-900/80 border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${CATEGORY_DOT_CLASS[cat]}`}
                />
                {UNLOCK_CATEGORY_LABELS[cat]}
              </button>
            );
          })}
        </div>
      </section>

      {/* Frise complète */}
      <section
        aria-label={inModal ? 'Frise chronologique (modale)' : 'Frise chronologique complète'}
        className="rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] p-3 sm:p-4 space-y-2.5 min-w-0"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h2 className="font-orbitron text-xs sm:text-sm font-bold uppercase tracking-wide text-[var(--text-primary)]">
            Frise du matériel ({filteredItems.length})
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">
            Touchez une carte pour ouvrir sa fiche technique
          </span>
        </div>

        {filteredItems.length > 0 ? (
          <UnlockTimeline
            items={filteredItems}
            completedContracts={completedLevels}
            showPlayerMarker={statusFilter === 'all'}
          />
        ) : (
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] py-4 text-center">
            Aucun élément ne correspond à ces filtres.
          </p>
        )}
      </section>
    </div>
  );
}
