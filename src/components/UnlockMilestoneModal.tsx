import {
  formatContractsLabel,
  type UnlockCategory,
  type UnlockTimelineItem,
} from '../economy/unlockTimeline';
import { ModalDialog } from './ModalDialog';
import { RoleWeaponIcon } from './RoleWeaponIcon';
import { EncyclopediaSprite } from './encyclopedia/EncyclopediaSprite';
import type { RailNodeState, TimelineMilestone } from './unlockTimelineRailLayout';

const CATEGORY_BADGE_CLASS: Readonly<Record<UnlockCategory, string>> = {
  role: 'bg-amber-950/80 border-amber-500/40 text-amber-200',
  ranged: 'bg-cyan-950/80 border-cyan-500/40 text-cyan-200',
  melee: 'bg-teal-950/80 border-teal-500/40 text-teal-200',
  armor: 'bg-indigo-950/80 border-indigo-500/40 text-indigo-200',
  kit: 'bg-orange-950/80 border-orange-500/40 text-orange-200',
  cosmetic: 'bg-pink-950/80 border-pink-500/40 text-pink-200',
};

export interface UnlockMilestoneModalProps {
  milestone: TimelineMilestone | null;
  state: RailNodeState;
  completedContracts: number;
  onClose: () => void;
}

export function MilestoneItemIcon({
  item,
  sizeClass = 'w-5 h-5',
}: {
  item: UnlockTimelineItem;
  sizeClass?: string;
}) {
  if (item.icon.kind === 'armor') {
    return (
      <EncyclopediaSprite
        sprite={{
          kind: 'salvager-loadout',
          loadoutId: item.icon.loadoutId,
          armorId: item.icon.armorId,
        }}
        alt=""
        className={sizeClass}
      />
    );
  }
  if (item.icon.kind === 'loadout') {
    return <RoleWeaponIcon loadout={item.icon.loadoutId} className={sizeClass} />;
  }
  return (
    <span className="inline-flex items-center justify-center gap-0.5 leading-none" aria-hidden="true">
      <span className="text-sm leading-none">{item.icon.emoji}</span>
      {item.icon.swatch && (
        <span
          className="w-2 h-2 rounded-full border border-white/30"
          style={{ backgroundColor: item.icon.swatch }}
        />
      )}
    </span>
  );
}

/**
 * Fiche de détail d'un palier de la frise : affiche l'état (acquis / prochain / à venir)
 * et la liste complète des éléments débloqués à ce seuil.
 */
export function UnlockMilestoneModal({
  milestone,
  state,
  completedContracts,
  onClose,
}: UnlockMilestoneModalProps) {
  const remaining = milestone
    ? Math.max(1, milestone.requiredContracts - completedContracts)
    : 0;

  return (
    <ModalDialog
      open={milestone !== null}
      onClose={onClose}
      titleId="unlock-milestone-title"
      descriptionId="unlock-milestone-desc"
      maxWidthClass="max-w-lg"
    >
      {milestone && (
        <>
          <header className="p-4 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 bg-slate-950/80">
            <div className="min-w-0">
              <h2
                id="unlock-milestone-title"
                className="font-orbitron text-base font-bold text-[var(--text-primary)] leading-snug"
              >
                Palier · {formatContractsLabel(milestone.requiredContracts)}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] sh-tabular">
                {milestone.items.length} élément{milestone.items.length > 1 ? 's' : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche du palier"
              className="sh-btn sh-btn--neutre min-h-[44px] min-w-[44px] px-3 shrink-0 font-bold"
            >
              ✕
            </button>
          </header>

          <div className="p-4 space-y-3 overflow-y-auto">
            <div
              id="unlock-milestone-desc"
              className={`rounded-lg border px-3 py-2 text-xs sm:text-sm ${
                state === 'acquired'
                  ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
                  : state === 'current'
                    ? 'bg-amber-950/50 border-amber-400/60 text-amber-100'
                    : 'bg-slate-900/80 border-[var(--border-default)] text-[var(--text-secondary)]'
              }`}
            >
              {state === 'acquired' ? (
                <span>
                  ✓ <strong>Acquis</strong> — disponible pour votre escouade (
                  {formatContractsLabel(milestone.requiredContracts)}).
                </span>
              ) : state === 'current' ? (
                <span>
                  🔓 <strong>Prochain palier</strong> — encore{' '}
                  <strong className="sh-tabular">{remaining}</strong> contrat
                  {remaining > 1 ? 's' : ''} ({completedContracts}/
                  {milestone.requiredContracts}).
                </span>
              ) : (
                <span>
                  🔒 <strong>À venir</strong> — requis :{' '}
                  <strong className="sh-tabular">{milestone.requiredContracts}</strong> contrat
                  {milestone.requiredContracts > 1 ? 's' : ''} (encore {remaining}).
                </span>
              )}
            </div>

            <ul className="space-y-1.5" aria-label="Éléments du palier">
              {milestone.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2.5 px-2.5 py-2 rounded-lg bg-slate-900/75 border border-[var(--border-subtle)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-md bg-slate-950/80 border border-slate-700/60 flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                      <MilestoneItemIcon item={item} sizeClass="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] truncate">
                        {item.name}
                      </div>
                      {item.subtitle && (
                        <div className="text-[11px] text-[var(--text-muted)] truncate">
                          {item.subtitle}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold border shrink-0 ${CATEGORY_BADGE_CLASS[item.category]}`}
                  >
                    {item.categoryLabel}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </ModalDialog>
  );
}
