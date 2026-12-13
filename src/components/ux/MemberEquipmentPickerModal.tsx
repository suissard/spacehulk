import { useMemo, useState } from 'react';
import { ARMOR_CATALOG } from '../../game/armors';
import { CURRENCY_SYMBOL } from '../../game/shop';
import { LOADOUT_CATALOG } from '../../game/squad';
import type { ArmorId, LoadoutId } from '../../game/types';
import type { Individual } from '../../game/individuals';
import type { ProgressionData } from '../../domain/progression';
import { useEconomy, useUiPreferences } from '../../hooks/useGame';
import { ROLE_WEAPON_ACCENT } from '../../utils/uxHelpers';
import { ActionButton } from '../ActionButton';
import { ModalDialog } from '../ModalDialog';
import { RoleWeaponIcon } from '../RoleWeaponIcon';
import {
  getFilteredMemberArmors,
  getFilteredMemberWeapons,
  type MemberArmorOption,
  type MemberWeaponOption,
} from './memberEquipmentFilter';

export type MemberPickerMode = 'weapon' | 'armor';

export interface MemberEquipmentPickerModalProps {
  open: boolean;
  mode: MemberPickerMode;
  memberCode: string;
  memberName: string;
  currentLoadoutId: LoadoutId;
  currentArmorId: ArmorId;
  individual: Individual | null | undefined;
  progression: ProgressionData;
  completedLevels: number;
  mandatoryIds: ReadonlySet<LoadoutId>;
  armorsSystemUnlocked: boolean;
  onEquipWeapon: (loadoutId: LoadoutId, overrideArmorId?: ArmorId) => void;
  onEquipArmor: (armorId: ArmorId) => void;
  onClose: () => void;
}

/**
 * Sélecteur ciblé pour UN Ferrailleur (mode Arme ou mode Armure) :
 * n'affiche que les options compatibles, débloquées et abordables, avec coût et effet,
 * et permet d'acheter + équiper directement sans quitter l'Escouade.
 */
export function MemberEquipmentPickerModal({
  open,
  mode,
  memberCode,
  memberName,
  currentLoadoutId,
  currentArmorId,
  individual,
  progression,
  completedLevels,
  mandatoryIds,
  armorsSystemUnlocked,
  onEquipWeapon,
  onEquipArmor,
  onClose,
}: MemberEquipmentPickerModalProps) {
  const {
    economy,
    economyMode,
    economyBusy,
    purchasedLoadouts,
    kitStock,
    kitsEnforced,
    armorStock,
    armorsEnforced,
    buyKit,
    buyArmor,
  } = useEconomy();
  const { playSounds } = useUiPreferences();

  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'success' | 'warn';
  } | null>(null);

  const canBuyKit = economyMode === 'online';
  const canBuyArmor = economyMode === 'local' || economyMode === 'online';
  const kitBlockedReason =
    economyMode === 'offline'
      ? 'Hors ligne : achat de dotation indisponible.'
      : 'Connectez-vous (Paramètres) pour acheter cette dotation.';
  const armorBlockedReason =
    economyMode === 'offline'
      ? 'Hors ligne : achat d’armure indisponible.'
      : 'Connectez-vous (Paramètres) pour acheter cette armure.';

  const weaponResult = useMemo(
    () =>
      getFilteredMemberWeapons({
        memberArmorId: currentArmorId,
        currentLoadoutId,
        individual,
        progression,
        purchasedLoadouts,
        mandatoryIds,
        kitStock,
        kitsEnforced,
        balance: economy.balance,
        canTransact: canBuyKit,
        transactBlockedReason: kitBlockedReason,
      }),
    [
      currentArmorId,
      currentLoadoutId,
      individual,
      progression,
      purchasedLoadouts,
      mandatoryIds,
      kitStock,
      kitsEnforced,
      economy.balance,
      canBuyKit,
      kitBlockedReason,
    ],
  );

  const armorResult = useMemo(
    () =>
      getFilteredMemberArmors({
        memberLoadoutId: currentLoadoutId,
        currentArmorId,
        completedLevels,
        armorStock,
        armorsEnforced,
        armorsSystemUnlocked,
        balance: economy.balance,
        canTransact: canBuyArmor,
        transactBlockedReason: armorBlockedReason,
      }),
    [
      currentLoadoutId,
      currentArmorId,
      completedLevels,
      armorStock,
      armorsEnforced,
      armorsSystemUnlocked,
      economy.balance,
      canBuyArmor,
      armorBlockedReason,
    ],
  );

  const activeArmorDef = ARMOR_CATALOG[currentArmorId];
  const activeWeaponMeta = LOADOUT_CATALOG[currentLoadoutId];

  const handleSelectWeapon = async (opt: MemberWeaponOption) => {
    if (opt.equipped || economyBusy) return;
    if (opt.needsPurchase) {
      if (!opt.canBuyNow) {
        setFeedback({
          text:
            economyMode === 'offline'
              ? 'Hors ligne : achat de dotation indisponible.'
              : 'Connectez-vous (Paramètres) pour acheter cette dotation.',
          tone: 'warn',
        });
        return;
      }
      const res = await buyKit(opt.loadoutId, 1);
      playSounds([res.ok ? 'PURCHASE' : 'JAM']);
      if (!res.ok) {
        setFeedback({ text: res.message, tone: 'warn' });
        return;
      }
      onEquipWeapon(opt.loadoutId, opt.autoUpgradeArmorId);
      setFeedback({ text: `${opt.weaponLabel} achetée et équipée sur ${memberName}.`, tone: 'success' });
      onClose();
      return;
    }
    playSounds(['PING']);
    onEquipWeapon(opt.loadoutId, opt.autoUpgradeArmorId);
    onClose();
  };

  const handleSelectArmor = async (opt: MemberArmorOption) => {
    if (opt.equipped || economyBusy) return;
    if (opt.needsPurchase) {
      if (!opt.canBuyNow) {
        setFeedback({
          text:
            economyMode === 'offline'
              ? 'Hors ligne : achat d’armure indisponible.'
              : 'Connectez-vous (Paramètres) pour acheter cette armure.',
          tone: 'warn',
        });
        return;
      }
      const res = await buyArmor(opt.armorId, 1);
      playSounds([res.ok ? 'PURCHASE' : 'JAM']);
      if (!res.ok) {
        setFeedback({ text: res.message, tone: 'warn' });
        return;
      }
      onEquipArmor(opt.armorId);
      setFeedback({ text: `${opt.shortName} achetée et équipée sur ${memberName}.`, tone: 'success' });
      onClose();
      return;
    }
    playSounds(['PING']);
    onEquipArmor(opt.armorId);
    onClose();
  };

  const hiddenParts: string[] = [];
  const counts = mode === 'weapon' ? weaponResult : armorResult;
  if (counts.hiddenIncompatibleCount > 0) {
    hiddenParts.push(
      `${counts.hiddenIncompatibleCount} incompatible${counts.hiddenIncompatibleCount > 1 ? 's' : ''}`,
    );
  }
  if (counts.hiddenLockedCount > 0) {
    hiddenParts.push(
      `${counts.hiddenLockedCount} verrouillée${counts.hiddenLockedCount > 1 ? 's' : ''}`,
    );
  }
  if (counts.hiddenUnaffordableCount > 0) {
    hiddenParts.push(`${counts.hiddenUnaffordableCount} hors budget`);
  }

  return (
    <ModalDialog
      open={open}
      onClose={() => {
        setFeedback(null);
        onClose();
      }}
      titleId="member-equipment-picker-title"
      descriptionId="member-equipment-picker-desc"
      maxWidthClass="max-w-lg"
      borderClass="border border-[var(--amber-500)]/80"
    >
      <div
        data-equipment-picker={mode}
        data-picker-member={memberCode}
        className="flex flex-col max-h-[82dvh]"
      >
        <div className="p-3.5 bg-gradient-to-r from-amber-950/75 via-stone-900 to-slate-950 border-b border-[var(--border-default)] flex items-start justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2
              id="member-equipment-picker-title"
              className="font-orbitron text-sm font-black text-[var(--text-primary)] tracking-wide"
            >
              {mode === 'weapon' ? `⚔️ Arme — ${memberName}` : `🛡️ Armure — ${memberName}`}
            </h2>
            <p
              id="member-equipment-picker-desc"
              className="text-xs text-[var(--text-secondary)] mt-0.5 sh-tabular"
            >
              {mode === 'weapon'
                ? `Compatible avec ${activeArmorDef.shortName} · Solde : ${economy.balance} ${CURRENCY_SYMBOL}`
                : `Compatible avec ${activeWeaponMeta.shortLabel} · Solde : ${economy.balance} ${CURRENCY_SYMBOL}`}
            </p>
          </div>
          <button
            type="button"
            aria-label="Fermer le sélecteur d'équipement"
            onClick={() => {
              setFeedback(null);
              onClose();
            }}
            className="sh-btn sh-btn--neutre sh-btn--icon shrink-0"
          >
            ✕
          </button>
        </div>

        {feedback && (
          <div
            role="status"
            aria-live="polite"
            className={`mx-3.5 mt-3 px-2.5 py-2 rounded-lg border text-xs font-semibold ${
              feedback.tone === 'success'
                ? 'bg-cyan-950/85 border-cyan-500/70 text-cyan-100'
                : 'bg-amber-950/85 border-amber-500/70 text-amber-100'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <div className="p-3.5 overflow-y-auto space-y-2 flex-1 min-h-0">
          {mode === 'weapon'
            ? weaponResult.items.map((opt) => (
                <div
                  key={opt.loadoutId}
                  data-picker-weapon={opt.loadoutId}
                  className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    opt.equipped
                      ? 'bg-amber-950/70 border-[var(--amber-400)]'
                      : 'bg-slate-900/90 border-[var(--border-default)]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className={`w-9 h-9 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 ${ROLE_WEAPON_ACCENT[opt.loadoutId]}`}
                    >
                      <RoleWeaponIcon loadout={opt.loadoutId} className="w-5 h-5" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-orbitron text-xs font-bold text-[var(--text-primary)]">
                          {opt.weaponLabel}
                        </span>
                        <span className="text-[11px] font-semibold text-[var(--amber-300)]">
                          ({opt.roleLabel})
                        </span>
                        {opt.affinityLabel && (
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-bold sh-tabular ${
                              opt.affinityPositive
                                ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
                                : opt.affinityNegative
                                  ? 'bg-orange-950/80 border-orange-500/60 text-orange-200'
                                  : 'bg-slate-950 border-slate-700 text-slate-300'
                            }`}
                          >
                            {opt.affinityLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                        {opt.mechanicSummary}
                      </p>
                      <div className="flex flex-wrap gap-1 text-[10px] font-semibold text-[var(--text-secondary)]">
                        {opt.effectBadges.map((badge) => (
                          <span
                            key={badge}
                            className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 sh-tabular"
                          >
                            {badge}
                          </span>
                        ))}
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-amber-500/40 text-amber-200 sh-tabular">
                          Coût : {opt.costLabel}
                        </span>
                      </div>
                      {opt.needsPurchase && !opt.canBuyNow && opt.purchaseBlockReason && (
                        <p className="text-[11px] font-medium text-amber-300">
                          🔒 {opt.purchaseBlockReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <ActionButton
                    variant={opt.equipped ? 'neutre' : 'valider'}
                    size="sm"
                    disabled={opt.equipped || economyBusy || (opt.needsPurchase && !opt.canBuyNow)}
                    onClick={() => void handleSelectWeapon(opt)}
                    className="font-orbitron shrink-0"
                  >
                    {opt.equipped
                      ? '✓ Équipée'
                      : opt.needsPurchase
                        ? `Acheter (${opt.unitPrice} ${CURRENCY_SYMBOL})`
                        : 'Équiper'}
                  </ActionButton>
                </div>
              ))
            : armorResult.items.map((opt) => (
                <div
                  key={opt.armorId}
                  data-picker-armor={opt.armorId}
                  className={`p-2.5 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                    opt.equipped
                      ? 'bg-cyan-950/70 border-cyan-400'
                      : 'bg-slate-900/90 border-[var(--border-default)]'
                  }`}
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-11 h-11 rounded-lg bg-slate-950 border border-slate-700 shrink-0 flex items-center justify-center p-1 overflow-hidden">
                      <img
                        src={opt.previewUrl}
                        alt=""
                        aria-hidden="true"
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="font-orbitron text-xs font-bold text-[var(--text-primary)]">
                        {opt.icon} {opt.name}
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                        {opt.effectSummary}
                      </p>
                      <div className="flex flex-wrap gap-1 text-[10px] font-semibold text-[var(--text-secondary)]">
                        {opt.effectBadges.map((badge) => (
                          <span
                            key={badge}
                            className="px-1.5 py-0.5 rounded bg-slate-950 border border-slate-800 sh-tabular"
                          >
                            {badge}
                          </span>
                        ))}
                        <span className="px-1.5 py-0.5 rounded bg-slate-950 border border-amber-500/40 text-amber-200 sh-tabular">
                          Coût : {opt.costLabel}
                        </span>
                      </div>
                      {opt.needsPurchase && !opt.canBuyNow && opt.purchaseBlockReason && (
                        <p className="text-[11px] font-medium text-amber-300">
                          🔒 {opt.purchaseBlockReason}
                        </p>
                      )}
                    </div>
                  </div>

                  <ActionButton
                    variant={opt.equipped ? 'neutre' : 'valider'}
                    size="sm"
                    disabled={opt.equipped || economyBusy || (opt.needsPurchase && !opt.canBuyNow)}
                    onClick={() => void handleSelectArmor(opt)}
                    className="font-orbitron shrink-0"
                  >
                    {opt.equipped
                      ? '✓ Équipée'
                      : opt.needsPurchase
                        ? `Acheter (${opt.unitPrice} ${CURRENCY_SYMBOL})`
                        : 'Équiper'}
                  </ActionButton>
                </div>
              ))}
        </div>

        <div className="px-3.5 py-2.5 bg-slate-950/95 border-t border-[var(--border-default)] flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-muted)] shrink-0">
          <span>
            {hiddenParts.length > 0
              ? `Filtré pour ${memberName} (${hiddenParts.join(' · ')} masquées)`
              : `Toutes les options compatibles sont affichées pour ${memberName}.`}
          </span>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => {
              setFeedback(null);
              onClose();
            }}
          >
            Fermer
          </ActionButton>
        </div>
      </div>
    </ModalDialog>
  );
}
