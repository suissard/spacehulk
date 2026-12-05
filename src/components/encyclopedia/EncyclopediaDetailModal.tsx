import { ModalDialog } from '../ModalDialog';
import type { EncyclopediaCategory, EncyclopediaEntry } from './encyclopediaModel';
import { EncyclopediaSprite } from './EncyclopediaSprite';

const CATEGORY_BORDER_CLASS: Readonly<Record<EncyclopediaCategory, string>> = {
  weapon: 'border-amber-500/70',
  armor: 'border-cyan-500/70',
  monster: 'border-lime-500/70',
};

const CATEGORY_BADGE_CLASS: Readonly<Record<EncyclopediaCategory, string>> = {
  weapon: 'bg-amber-950/90 border-amber-500/50 text-amber-200',
  armor: 'bg-cyan-950/90 border-cyan-500/50 text-cyan-200',
  monster: 'bg-lime-950/90 border-lime-500/50 text-lime-200',
};

export interface EncyclopediaDetailModalProps {
  entry: EncyclopediaEntry | null;
  onClose: () => void;
}

export function EncyclopediaDetailModal({ entry, onClose }: EncyclopediaDetailModalProps) {
  return (
    <ModalDialog
      open={entry !== null}
      onClose={onClose}
      titleId="encyclopedia-detail-title"
      descriptionId={entry?.description ? 'encyclopedia-detail-desc' : undefined}
      maxWidthClass="max-w-2xl"
      borderClass={entry ? CATEGORY_BORDER_CLASS[entry.category] : undefined}
    >
      {entry && (
        <>
          <header className="p-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 bg-slate-950/80">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0 p-1.5">
                <EncyclopediaSprite
                  sprite={entry.sprite}
                  alt={entry.name}
                  className="w-14 h-14 sm:w-16 sm:h-16"
                />
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide border ${CATEGORY_BADGE_CLASS[entry.category]}`}
                  >
                    {entry.categoryLabel}
                  </span>
                  {entry.priceLabel !== '—' && (
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-[var(--text-primary)]">
                      {entry.priceLabel}
                    </span>
                  )}
                </div>
                <h2
                  id="encyclopedia-detail-title"
                  className="font-orbitron text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug break-words"
                >
                  {entry.name}
                </h2>
                {entry.description && (
                  <p
                    id="encyclopedia-detail-desc"
                    className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed break-words"
                  >
                    {entry.description}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche"
              className="sh-btn sh-btn--neutre min-h-[44px] min-w-[44px] px-3 shrink-0 font-bold"
            >
              ✕
            </button>
          </header>

          <div className="p-4 overflow-y-auto flex-1 min-h-0 space-y-4">
            {entry.detailSections.map((section) => (
              <section
                key={section.title}
                aria-label={section.title}
                className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/70 p-3 space-y-2"
              >
                <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-amber-300">
                  {section.title}
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {section.stats.map((stat) => (
                    <div
                      key={`${section.title}-${stat.label}`}
                      className="flex items-baseline justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-900/90 border border-slate-800/80"
                    >
                      <dt className="text-[var(--text-muted)] break-words">{stat.label}</dt>
                      <dd className="sh-tabular font-semibold text-[var(--text-primary)] text-right break-words">
                        {stat.value}
                        {stat.unit ? ` ${stat.unit}` : ''}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}

            {entry.affinities.length > 0 && (
              <section
                aria-label="Affinités, contraintes et particularités"
                className="rounded-xl border border-[var(--border-subtle)] bg-slate-950/70 p-3 space-y-2"
              >
                <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Affinités, contraintes &amp; particularités
                </h3>
                <ul className="space-y-1 text-xs text-[var(--text-secondary)] leading-relaxed">
                  {entry.affinities.map((line) => (
                    <li key={line} className="break-words">
                      • {line}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
    </ModalDialog>
  );
}
