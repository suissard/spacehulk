import type { ReactNode } from 'react';
import { formatAffinityEffect, getIndividualAffinity, type Individual } from '../../game/individuals';
import { LOADOUT_CATALOG } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import { CURRENCY_SYMBOL } from '../../game/shop';
import { ROLE_WEAPON_ACCENT } from '../../utils/uxHelpers';
import { ModalDialog } from '../ModalDialog';
import { RoleWeaponIcon } from '../RoleWeaponIcon';
import { getLoadoutStatRows } from './equipmentStats';

export interface WeaponDetailModalProps {
  open: boolean;
  loadoutId: LoadoutId | null;
  onClose: () => void;
  statusBadge?: { label: string; className: string } | null;
  activeMember?: {
    code: string;
    name: string;
    individual: Individual | null | undefined;
    armorId?: ArmorId;
  } | null;
  squadAffinities?: ReadonlyArray<{
    code: string;
    name: string;
    individual: Individual | null | undefined;
  }>;
  unlockInfo?: {
    unlocked: boolean;
    requirementText: string;
    isMandatoryLoan?: boolean;
  } | null;
  stockInfo?: {
    enforced: boolean;
    stock: number;
    maxStock: number;
    isConsumable: boolean;
    unitPrice?: number;
  } | null;
  priceLabel?: string | null;
  alertBanner?: { tone: 'warn' | 'info'; text: string } | null;
  footer?: ReactNode;
}

export function WeaponDetailModal({
  open,
  loadoutId,
  onClose,
  statusBadge,
  activeMember,
  squadAffinities,
  unlockInfo,
  stockInfo,
  priceLabel,
  alertBanner,
  footer,
}: WeaponDetailModalProps) {
  if (!loadoutId) return null;

  const meta = LOADOUT_CATALOG[loadoutId];
  const statRows = getLoadoutStatRows(loadoutId);
  const activeAff = activeMember?.individual
    ? getIndividualAffinity(activeMember.individual, loadoutId)
    : null;

  const crewMatches = (squadAffinities ?? [])
    .map((member) => ({
      code: member.code,
      name: member.name,
      aff: getIndividualAffinity(member.individual, loadoutId),
    }))
    .filter((entry) => entry.aff !== null);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      titleId="weapon-detail-modal-title"
      descriptionId="weapon-detail-modal-desc"
      maxWidthClass="max-w-xl"
      borderClass="border-[var(--amber-500)]/75"
      title={meta.weaponLabel}
      subtitle={`${meta.roleLabel}${priceLabel ? ` · ${priceLabel}` : ''}`}
      headerIcon={
        <span className="w-11 h-11 rounded-xl border border-[var(--border-default)] bg-slate-950 flex items-center justify-center">
          <RoleWeaponIcon
            loadout={loadoutId}
            className={`w-6 h-6 ${ROLE_WEAPON_ACCENT[loadoutId]}`}
          />
        </span>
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
      closeLabel={`Fermer le détail de ${meta.weaponLabel}`}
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

      {/* Statistiques complètes */}
      <section aria-label="Statistiques de l'armement" className="space-y-2">
        <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-cyan-300">
          Statistiques tactiques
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
                className={`text-xs sm:text-sm font-bold leading-snug break-words sh-tabular ${
                  row.highlight === 'warn'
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

      {/* Affinités individuelles */}
      {(activeMember || crewMatches.length > 0) && (
        <section
          aria-label="Affinités de l'équipe sur cette arme"
          className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-2"
        >
          <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-300)]">
            Affinités d’équipage
          </h3>
          {activeMember && (
            <div className="flex items-center justify-between gap-2 flex-wrap text-xs sm:text-sm">
              <span className="text-[var(--text-secondary)]">
                Pour <strong className="text-white">{activeMember.name}</strong> ({activeMember.code}) :
              </span>
              {activeAff ? (
                <span
                  className={`px-2 py-0.5 rounded border text-xs font-bold sh-tabular ${
                    activeAff.rangedHitMod > 0 || activeAff.meleeMod > 0
                      ? 'bg-emerald-950/80 border-emerald-500/70 text-emerald-200'
                      : 'bg-orange-950/80 border-orange-500/70 text-orange-200'
                  }`}
                >
                  {formatAffinityEffect(activeAff)}
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 text-xs font-semibold text-[var(--text-secondary)]">
                  Neutre (aucun modificateur)
                </span>
              )}
            </div>
          )}

          {crewMatches.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {crewMatches.map((entry) => {
                const pos = entry.aff!.rangedHitMod > 0 || entry.aff!.meleeMod > 0;
                return (
                  <span
                    key={entry.code}
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold sh-tabular ${
                      pos
                        ? 'bg-emerald-950/75 border-emerald-500/60 text-emerald-200'
                        : 'bg-orange-950/75 border-orange-500/60 text-orange-200'
                    }`}
                  >
                    {entry.code} · {entry.name} : {formatAffinityEffect(entry.aff!)}
                  </span>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Disponibilité, prérequis et stock */}
      {(unlockInfo || stockInfo) && (
        <section
          aria-label="Disponibilité et dotation"
          className="p-3 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-1.5 text-xs sm:text-sm"
        >
          <h3 className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            Disponibilité &amp; prérequis
          </h3>
          {unlockInfo && (
            <p
              className={`leading-snug font-semibold ${
                unlockInfo.unlocked
                  ? 'text-cyan-200'
                  : unlockInfo.isMandatoryLoan
                    ? 'text-orange-200'
                    : 'text-amber-200'
              }`}
            >
              {unlockInfo.unlocked
                ? '✓ Qualification certifiée et disponible.'
                : unlockInfo.isMandatoryLoan
                  ? 'Prêt temporaire autorisé par le contrat en cours.'
                  : `🔒 ${unlockInfo.requirementText}`}
            </p>
          )}
          {stockInfo && (
            <p className="text-[var(--text-secondary)] leading-snug sh-tabular">
              {stockInfo.isConsumable ? (
                <>
                  Dotation consommable en soute :{' '}
                  <strong className="text-white">
                    {stockInfo.stock}/{stockInfo.maxStock}
                  </strong>
                  {stockInfo.unitPrice !== undefined && (
                    <> · {stockInfo.unitPrice} {CURRENCY_SYMBOL} / unité</>
                  )}
                  {stockInfo.enforced
                    ? ' (réservée en mission, perdue si le porteur tombe).'
                    : ' (libre hors ligne).'}
                </>
              ) : (
                'Dotation standard réglementaire : gratuite et illimitée.'
              )}
            </p>
          )}
        </section>
      )}

      {/* Règles & conseils tactiques */}
      <section aria-label="Mécaniques et avantages" className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="space-y-1.5">
          <h3 className="font-orbitron text-xs font-bold text-cyan-300 uppercase tracking-wide">
            Mécaniques détaillées
          </h3>
          <ul className="space-y-1 text-[var(--text-secondary)] leading-relaxed list-disc pl-4">
            {meta.mechanics.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
        <div className="space-y-1.5">
          <h3 className="font-orbitron text-xs font-bold text-amber-300 uppercase tracking-wide">
            Avantages tactiques
          </h3>
          <ul className="space-y-1 text-[var(--text-secondary)] leading-relaxed list-disc pl-4">
            {meta.advantages.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      </section>
    </ModalDialog>
  );
}
