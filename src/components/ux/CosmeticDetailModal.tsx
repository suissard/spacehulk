import type { ReactNode } from 'react';
import { CURRENCY_SYMBOL, applyWeaponFinishToPalette, type ShopItemDef } from '../../game/shop';
import { DEFAULT_SALVAGE_PALETTE } from '../../paint/palette';
import { composeSalvagerSvg } from '../../paint/salvagerSvg';
import { ModalDialog } from '../ModalDialog';

export interface CosmeticDetailModalProps {
  open: boolean;
  item: ShopItemDef | null;
  onClose: () => void;
  statusBadge?: { label: string; className: string } | null;
  statusReason: string;
  footer?: ReactNode;
}

export function CosmeticDetailModal({
  open,
  item,
  onClose,
  statusBadge,
  statusReason,
  footer,
}: CosmeticDetailModalProps) {
  if (!item) return null;

  const palette = item.consortiumPreset
    ? item.consortiumPreset.palette
    : item.weaponFinish
      ? applyWeaponFinishToPalette(DEFAULT_SALVAGE_PALETTE, item.weaponFinish)
      : DEFAULT_SALVAGE_PALETTE;
  const previewSrc = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
    composeSalvagerSvg('FOREMAN_CUTTER', palette, 'MEDIUM'),
  )}`;

  const swatch = item.consortiumPreset?.swatch ?? item.weaponFinish?.swatch ?? null;
  const accent = item.consortiumPreset?.accent ?? item.weaponFinish?.accent ?? '#fbbf24';

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="cosmetic-detail-modal-title"
      descriptionId="cosmetic-detail-modal-desc"
      maxWidthClass="max-w-lg"
      borderClass="border-[var(--amber-500)]/75"
      title={item.name}
      subtitle={`${item.subtitle} · ${item.price} ${CURRENCY_SYMBOL}`}
      headerIcon={
        <span
          aria-hidden="true"
          className="w-11 h-11 rounded-xl border bg-slate-950 flex items-center justify-center text-lg"
          style={swatch ? { backgroundColor: swatch, borderColor: accent } : undefined}
        >
          {!swatch && item.icon}
        </span>
      }
      headerBadge={
        statusBadge ? (
          <span
            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${statusBadge.className}`}
          >
            {statusBadge.label}
          </span>
        ) : undefined
      }
      closeLabel={`Fermer le détail de ${item.name}`}
      footer={footer}
    >
      <div className="flex flex-col sm:flex-row items-center gap-4 p-3 rounded-xl bg-slate-950/90 border border-[var(--border-subtle)]">
        <div className="w-24 h-24 shrink-0 rounded-xl bg-[radial-gradient(circle_at_center,#1e293b_0%,#05080f_82%)] border border-[var(--border-strong)] flex items-center justify-center p-2">
          <img
            src={previewSrc}
            alt={`Aperçu de ${item.name}`}
            className="w-full h-full object-contain"
          />
        </div>
        <div className="space-y-2 text-xs sm:text-sm min-w-0 flex-1">
          <p id="cosmetic-detail-modal-desc" className="text-[var(--text-secondary)] leading-relaxed">
            {item.description}
          </p>
          <p className="text-xs font-semibold text-cyan-200 leading-snug">{statusReason}</p>
        </div>
      </div>

      <p className="text-xs text-[var(--text-muted)] leading-snug">
        Objet purement esthétique : aucun bonus statistique en combat. Une fois acquis, applicable
        à toute l’équipe en un geste ou personnalisable par Ferrailleur dans l’Atelier.
      </p>
    </ModalDialog>
  );
}
