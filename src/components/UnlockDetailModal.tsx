import { useMemo } from 'react';
import {
  formatContractsLabel,
  type UnlockCategory,
  type UnlockTimelineItem,
} from '../economy/unlockTimeline';
import { ModalDialog } from './ModalDialog';
import { RoleWeaponIcon } from './RoleWeaponIcon';
import { EncyclopediaSprite } from './encyclopedia/EncyclopediaSprite';
import { buildEncyclopediaEntries, type EncyclopediaEntry } from './encyclopedia/encyclopediaModel';

const CATEGORY_BORDER_CLASS: Readonly<Record<UnlockCategory, string>> = {
  role: 'border-amber-500/70',
  ranged: 'border-cyan-500/70',
  melee: 'border-teal-500/70',
  armor: 'border-indigo-500/70',
  kit: 'border-orange-500/70',
  cosmetic: 'border-pink-500/70',
};

const CATEGORY_BADGE_CLASS: Readonly<Record<UnlockCategory, string>> = {
  role: 'bg-amber-950/90 border-amber-500/50 text-amber-200',
  ranged: 'bg-cyan-950/90 border-cyan-500/50 text-cyan-200',
  melee: 'bg-teal-950/90 border-teal-500/50 text-teal-200',
  armor: 'bg-indigo-950/90 border-indigo-500/50 text-indigo-200',
  kit: 'bg-orange-950/90 border-orange-500/50 text-orange-200',
  cosmetic: 'bg-pink-950/90 border-pink-500/50 text-pink-200',
};

export interface UnlockDetailModalProps {
  item: UnlockTimelineItem | null;
  completedContracts: number;
  onClose: () => void;
}

function renderItemHeaderIcon(
  item: UnlockTimelineItem,
  encyclopediaEntry: EncyclopediaEntry | null,
) {
  if (encyclopediaEntry) {
    return (
      <EncyclopediaSprite
        sprite={encyclopediaEntry.sprite}
        alt={item.name}
        className="w-12 h-12 sm:w-14 sm:h-14"
      />
    );
  }
  if (item.icon.kind === 'armor') {
    return (
      <EncyclopediaSprite
        sprite={{ kind: 'salvager-loadout', loadoutId: item.icon.loadoutId, armorId: item.icon.armorId }}
        alt={item.name}
        className="w-12 h-12 sm:w-14 sm:h-14"
      />
    );
  }
  if (item.icon.kind === 'loadout') {
    return <RoleWeaponIcon loadout={item.icon.loadoutId} className="w-9 h-9 text-amber-200" />;
  }
  return (
    <div className="flex flex-col items-center justify-center gap-1">
      <span className="text-2xl leading-none" aria-hidden="true">
        {item.icon.emoji}
      </span>
      {item.icon.swatch && (
        <span
          aria-hidden="true"
          className="w-6 h-2 rounded-full border border-white/25"
          style={{
            background: item.icon.accent
              ? `linear-gradient(90deg, ${item.icon.swatch} 60%, ${item.icon.accent} 60%)`
              : item.icon.swatch,
          }}
        />
      )}
    </div>
  );
}

export function UnlockDetailModal({
  item,
  completedContracts,
  onClose,
}: UnlockDetailModalProps) {
  const encyclopediaById = useMemo(() => {
    const map = new Map<string, EncyclopediaEntry>();
    for (const entry of buildEncyclopediaEntries()) {
      map.set(entry.id, entry);
    }
    return map;
  }, []);

  const encyclopediaEntry =
    item?.encyclopediaId ? (encyclopediaById.get(item.encyclopediaId) ?? null) : null;

  return (
    <ModalDialog
      open={item !== null}
      onClose={onClose}
      titleId="unlock-detail-title"
      descriptionId="unlock-detail-desc"
      maxWidthClass="max-w-lg"
      borderClass={item ? CATEGORY_BORDER_CLASS[item.category] : undefined}
    >
      {item && (
        <>
          <header className="p-4 border-b border-[var(--border-subtle)] flex items-start justify-between gap-3 bg-slate-950/80">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-slate-900 border border-slate-700/80 flex items-center justify-center shrink-0 p-1.5">
                {renderItemHeaderIcon(item, encyclopediaEntry)}
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide border ${CATEGORY_BADGE_CLASS[item.category]}`}
                  >
                    {item.categoryLabel}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-slate-800 text-[var(--text-primary)] sh-tabular">
                    {formatContractsLabel(item.requiredContracts)}
                  </span>
                </div>
                <h2
                  id="unlock-detail-title"
                  className="font-orbitron text-base sm:text-lg font-bold text-[var(--text-primary)] leading-snug break-words"
                >
                  {item.name}
                </h2>
                {item.subtitle && (
                  <p className="text-xs text-[var(--text-secondary)] break-words">
                    {item.subtitle}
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

          <div className="p-4 space-y-3.5 overflow-y-auto">
            {/* Statut de déblocage */}
            <div
              id="unlock-detail-desc"
              className={`rounded-xl border px-3 py-2.5 text-xs sm:text-sm leading-relaxed ${
                item.status === 'acquired'
                  ? 'bg-emerald-950/45 border-emerald-500/50 text-emerald-200'
                  : item.status === 'next'
                    ? 'bg-amber-950/55 border-amber-400/70 text-amber-100'
                    : 'bg-slate-900/80 border-[var(--border-default)] text-[var(--text-secondary)]'
              }`}
            >
              {item.status === 'acquired' ? (
                <span>
                  ✓ <strong>Acquis</strong> — disponible pour votre escouade (
                  {formatContractsLabel(item.requiredContracts)}).
                </span>
              ) : item.status === 'next' ? (
                <span>
                  🔓 <strong>Prochain déblocage</strong> — encore{' '}
                  <strong className="sh-tabular">{item.remainingContracts}</strong> contrat
                  {item.remainingContracts > 1 ? 's' : ''} ({completedContracts}/
                  {item.requiredContracts}).
                </span>
              ) : (
                <span>
                  🔒 <strong>Verrouillé</strong> — requis :{' '}
                  <strong className="sh-tabular">{item.requiredContracts}</strong> contrat
                  {item.requiredContracts > 1 ? 's' : ''} (encore {item.remainingContracts}).
                </span>
              )}
              {item.altTutorialId && item.status !== 'acquired' && (
                <div className="mt-1 text-xs text-cyan-200">
                  Astuce : se débloque aussi en terminant le Chantier IV.
                </div>
              )}
            </div>

            {/* Description / règles */}
            {(encyclopediaEntry?.description || item.description) && (
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed break-words">
                {encyclopediaEntry?.description || item.description}
              </p>
            )}

            {/* Caractéristiques issues de l'encyclopédie si disponibles */}
            {encyclopediaEntry && encyclopediaEntry.primaryStats.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {encyclopediaEntry.primaryStats.map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-lg bg-slate-900/85 border border-[var(--border-subtle)] px-2.5 py-2 min-w-0"
                  >
                    <div className="text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
                      {stat.label}
                    </div>
                    <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] sh-tabular break-words">
                      {stat.value}
                      {stat.unit ? ` ${stat.unit}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {encyclopediaEntry && encyclopediaEntry.detailSections.length > 0 && (
              <div className="space-y-2.5">
                {encyclopediaEntry.detailSections.slice(0, 2).map((sec) => (
                  <div
                    key={sec.title}
                    className="rounded-xl bg-slate-950/60 border border-[var(--border-subtle)] p-3 space-y-1.5"
                  >
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--text-muted)]">
                      {sec.title}
                    </div>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      {sec.stats.map((s) => (
                        <div key={s.label} className="flex items-center justify-between gap-2">
                          <dt className="text-[var(--text-secondary)]">{s.label}</dt>
                          <dd className="font-semibold text-[var(--text-primary)] sh-tabular">
                            {s.value}
                            {s.unit ? ` ${s.unit}` : ''}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </ModalDialog>
  );
}
