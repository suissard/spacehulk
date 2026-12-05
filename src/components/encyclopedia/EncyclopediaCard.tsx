import type { EncyclopediaCategory, EncyclopediaEntry } from './encyclopediaModel';
import { EncyclopediaSprite } from './EncyclopediaSprite';

const CATEGORY_BADGE_CLASS: Readonly<Record<EncyclopediaCategory, string>> = {
  weapon: 'bg-amber-950/90 border-amber-500/50 text-amber-200',
  armor: 'bg-cyan-950/90 border-cyan-500/50 text-cyan-200',
  monster: 'bg-lime-950/90 border-lime-500/50 text-lime-200',
};

export interface EncyclopediaCardProps {
  entry: EncyclopediaEntry;
  onSelect: (entry: EncyclopediaEntry) => void;
}

export function EncyclopediaCard({ entry, onSelect }: EncyclopediaCardProps) {
  return (
    <button
      type="button"
      onClick={() => onSelect(entry)}
      data-encyclopedia-card={entry.id}
      data-category={entry.category}
      className="w-full min-w-0 min-h-[76px] p-3 rounded-xl border border-[var(--border-subtle)] bg-slate-900/85 hover:border-amber-400/60 hover:bg-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-colors text-left flex items-start gap-3"
    >
      <div className="w-14 h-14 rounded-lg bg-slate-950/90 border border-slate-800 flex items-center justify-center shrink-0 p-1">
        <EncyclopediaSprite sprite={entry.sprite} alt={entry.name} className="w-12 h-12" />
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border ${CATEGORY_BADGE_CLASS[entry.category]}`}
          >
            {entry.categoryLabel}
          </span>
          {entry.priceLabel !== '—' && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-800/90 text-[var(--text-secondary)]">
              {entry.priceLabel}
            </span>
          )}
        </div>

        <h3 className="font-orbitron text-sm font-bold text-[var(--text-primary)] leading-snug break-words">
          {entry.name}
        </h3>

        <p className="text-xs text-[var(--text-secondary)] leading-snug break-words">
          {entry.summary}
        </p>
      </div>
    </button>
  );
}
