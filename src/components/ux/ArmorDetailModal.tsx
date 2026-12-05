import type { ReactNode } from 'react';
import { ARMOR_CATALOG } from '../../game/armors';
import { LOADOUT_CATALOG } from '../../game/squad';
import { CURRENCY_SYMBOL } from '../../game/shop';
import type { ArmorId } from '../../game/types';
import { ModalDialog } from '../ModalDialog';
import {
  getArmorPreviewUri,
  getArmorStatRows,
  getTierLoadoutsForArmor,
} from './equipmentStats';

export interface ArmorDetailModalProps {
  open: boolean;
  armorId: ArmorId | null;
  onClose: () => void;
  previewUrl?: string;
  statusBadge?: { label: string; className: string } | null;
  stockInfo?: {
    isFree: boolean;
    owned: number;
    maxStock: number;
    enforced?: boolean;
  } | null;
  priceInfo?: {
    price: number;
    requiredLevels: number;
    completedLevels: number;
  } | null;
  alertBanner?: { tone: 'warn' | 'info'; text: string } | null;
  footer?: ReactNode;
}

export function ArmorDetailModal({
  open,
  armorId,
  onClose,
  previewUrl,
  statusBadge,
  stockInfo,
  priceInfo,
  alertBanner,
  footer,
}: ArmorDetailModalProps) {
  if (!armorId) return null;

  const def = ARMOR_CATALOG[armorId];
  const statRows = getArmorStatRows(armorId);
  const tierWeapons = getTierLoadoutsForArmor(armorId);
  const imgSrc = previewUrl ?? getArmorPreviewUri(armorId);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="armor-detail-modal-title"
      descriptionId="armor-detail-modal-desc"
      maxWidthClass="max-w-xl"
      borderClass="border-cyan-500/75"
      title={def.name}
      subtitle={`${def.categoryLabel} · ${def.price === 0 ? 'Gratuit & illimité' : `${def.price} ${CURRENCY_SYMBOL} / châssis`}`}
      headerIcon={
        <div className="w-12 h-12 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center p-1 overflow-hidden">
          <img src={imgSrc} alt={def.name} className="w-full h-full object-contain" />
        </div>
      }
      headerBadge={
        statusBadge ? (
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold sh-tabular ${statusBadge.className}`}
          >
            {statusBadge.label}
          </span>
        ) : undefined
      }
      closeLabel={`Fermer le détail de ${def.name}`}
      footer={footer}
    >
      {alertBanner && (
        <div
          role="status"
          className={`p-3 rounded-xl border text-xs sm:text-sm font-semibold leading-snug ${
            alertBanner.tone === 'warn'
              ? 'bg-amber-950/75 border-amber-500/80 text-amber-100'
              : 'bg-cyan-950/65 border-cyan-500/70 text-cyan-100'
          }`}
        >
          {alertBanner.text}
        </div>
      )}

      <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
        {def.description}
      </p>

      {/* Statistiques complètes */}
      <section aria-label="Statistiques du châssis" className="space-y-2">
        <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-cyan-300">
          Caractéristiques du châssis
        </h3>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {statRows.map((row) => (
            <div
              key={row.label}
              className="p-2.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] space-y-0.5"
            >
              <dt className="text-[11px] uppercase tracking-wide text-[var(--text-muted)] font-semibold">
                {row.label}
              </dt>
              <dd
                className={`text-xs sm:text-sm font-bold leading-snug sh-tabular ${
                  row.highlight === 'positive'
                    ? 'text-emerald-200'
                    : row.highlight === 'warn'
                      ? 'text-amber-200'
                      : row.highlight === 'accent'
                        ? 'text-cyan-200'
                        : 'text-[var(--text-primary)]'
                }`}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {/* Armes débloquées à ce palier */}
      {tierWeapons.length > 0 && (
        <section
          aria-label="Armement supporté à ce palier"
          className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-2"
        >
          <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-300)]">
            Armes nécessitant ce palier
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {tierWeapons.map((lid) => {
              const w = LOADOUT_CATALOG[lid];
              return (
                <span
                  key={lid}
                  className="px-2 py-1 rounded-md bg-slate-900 border border-slate-700 text-xs font-semibold text-[var(--text-secondary)]"
                >
                  {w.icon} {w.weaponLabel}
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* Disponibilité, prérequis et stock */}
      {(stockInfo || priceInfo) && (
        <section
          aria-label="Disponibilité et prérequis"
          className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-1.5 text-xs sm:text-sm"
        >
          <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Disponibilité &amp; prérequis
          </h3>
          {priceInfo && (
            <p
              className={`font-semibold leading-snug sh-tabular ${
                priceInfo.completedLevels >= priceInfo.requiredLevels
                  ? 'text-cyan-200'
                  : 'text-amber-200'
              }`}
            >
              {priceInfo.requiredLevels > 0
                ? priceInfo.completedLevels >= priceInfo.requiredLevels
                  ? `✓ Prérequis rempli : ${priceInfo.requiredLevels} contrat${priceInfo.requiredLevels > 1 ? 's' : ''} (${priceInfo.completedLevels}/${priceInfo.requiredLevels}).`
                  : `🔒 Prérequis : ${priceInfo.requiredLevels} contrat${priceInfo.requiredLevels > 1 ? 's' : ''} rempli${priceInfo.requiredLevels > 1 ? 's' : ''} (${priceInfo.completedLevels}/${priceInfo.requiredLevels}).`
                : '✓ Accessible dès le premier contrat.'}
            </p>
          )}
          {stockInfo && (
            <p className="text-[var(--text-secondary)] leading-snug sh-tabular">
              {stockInfo.isFree ? (
                'Dotation standard gratuite et illimitée pour toute l’escouade.'
              ) : (
                <>
                  En armurerie :{' '}
                  <strong className="text-white">
                    {stockInfo.owned}/{stockInfo.maxStock}
                  </strong>{' '}
                  (récupérée si le Ferrailleur survit, perdue s’il tombe en contrat).
                </>
              )}
            </p>
          )}
        </section>
      )}

      {/* Mécaniques détaillées */}
      <section aria-label="Règles du châssis" className="space-y-1.5 text-xs">
        <h3 className="font-orbitron text-xs font-bold text-cyan-300 uppercase tracking-wide">
          Règles de déploiement
        </h3>
        <ul className="space-y-1 text-[var(--text-secondary)] leading-relaxed list-disc pl-4">
          {def.mechanics.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </section>
    </ModalDialog>
  );
}
