import { useState } from 'react';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../game/armors';
import { CURRENCY_SYMBOL } from '../game/shop';
import type { ArmorId } from '../game/types';
import { ARMOR_LIMITS, armorCount, evaluateArmorPurchase } from '../economy/armors';
import { getEquipmentUnlockState } from '../economy/unlockState';
import { useEconomy, useUiPreferences } from '../hooks/useGame';
import { getCompletedLevelsCount } from '../utils/progression';
import { ActionButton } from './ActionButton';
import { ArmorDetailModal } from './ux/ArmorDetailModal';
import { getArmorPreviewUri } from './ux/equipmentStats';

const QUANTITIES = [1, 3] as const;

export interface ArmorArmoryProps {
  onFeedback: (text: string, tone: 'neutral' | 'success' | 'warn') => void;
}

export function ArmorArmory({ onFeedback }: ArmorArmoryProps) {
  const { economy, economyMode, economyBusy, shopProgression, armorStock, buyArmor } = useEconomy();
  const { playSounds } = useUiPreferences();

  const [selectedArmorId, setSelectedArmorId] = useState<ArmorId | null>(null);
  const [selectedQty, setSelectedQty] = useState<1 | 3>(1);

  const completedLevels = getCompletedLevelsCount(shopProgression);
  const canTransact = economyMode === 'local' || economyMode === 'online';
  const blockedReason =
    economyMode === 'guest'
      ? 'Connexion requise (Paramètres) pour acheter des châssis.'
      : economyMode === 'offline'
        ? 'Hors ligne : achats indisponibles.'
        : null;

  const openArmorModal = (armorId: ArmorId) => {
    setSelectedArmorId(armorId);
    setSelectedQty(1);
  };

  const handleConfirmPurchase = async () => {
    if (!selectedArmorId || economyBusy) return;
    const res = await buyArmor(selectedArmorId, selectedQty);
    playSounds([res.ok ? 'PURCHASE' : 'JAM']);
    onFeedback(res.message, res.ok ? 'success' : 'warn');
    if (res.ok) {
      setSelectedArmorId(null);
    }
  };

  const detailDef = selectedArmorId ? ARMOR_CATALOG[selectedArmorId] : null;
  const detailIsStandard = detailDef ? detailDef.price === 0 : false;
  const detailOwned = selectedArmorId ? armorCount(armorStock, selectedArmorId) : 0;
  const detailEval =
    selectedArmorId && detailDef && !detailIsStandard
      ? evaluateArmorPurchase(
          selectedArmorId,
          selectedQty,
          economy.balance,
          armorStock,
          completedLevels,
        )
      : null;

  return (
    <div className="space-y-3 mb-2">
      <details className="rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-[var(--text-secondary)]">
        <summary className="min-h-[44px] px-3 py-2 cursor-pointer font-semibold flex items-center justify-between gap-2 text-amber-300">
          <span>ℹ️ Châssis &amp; Servomoteurs — règles des armures</span>
          <span className="text-[11px] text-[var(--text-muted)]">Afficher</span>
        </summary>
        <div className="px-3 pb-3 pt-1 leading-relaxed border-t border-slate-800/80">
          Les armures spécialisées sont <strong>consommables</strong> (récupérées si le Ferrailleur
          survit, perdues s&apos;il tombe). Le Scaphandre Standard <strong>« Bastion »</strong>{' '}
          reste gratuit et illimité. Les armes les plus lourdes exigent des servomoteurs lourds ou
          industriels.
        </div>
      </details>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {ARMOR_ORDER.map((armorId) => {
          const def = ARMOR_CATALOG[armorId];
          const isStandard = def.price === 0;
          const owned = armorCount(armorStock, armorId);
          const unlockState = getEquipmentUnlockState(
            { kind: 'armor', armorId, quantity: 1 },
            {
              progression: shopProgression,
              completedLevels,
              balance: economy.balance,
              canTransact,
              transactBlockedReason: blockedReason ?? undefined,
              armorStock,
            },
          );
          const eval1 = isStandard
            ? null
            : evaluateArmorPurchase(armorId, 1, economy.balance, armorStock, completedLevels);

          const statusLabel = isStandard
            ? 'Illimité'
            : unlockState.status === 'locked'
              ? 'Verrouillé'
              : unlockState.errorCode === 'STOCK_FULL'
                ? 'Stock plein'
                : unlockState.errorCode === 'CANNOT_TRANSACT'
                  ? economyMode === 'offline'
                    ? 'Hors ligne'
                    : 'Connexion req.'
                  : unlockState.errorCode === 'INSUFFICIENT_FUNDS'
                    ? 'Solde bas'
                    : 'Disponible';
          const statusCls = isStandard
            ? 'bg-emerald-950/80 border-emerald-500/60 text-emerald-200'
            : unlockState.canBuy
              ? 'bg-amber-950/85 border-amber-400 text-amber-200'
              : unlockState.errorCode === 'INSUFFICIENT_FUNDS'
                ? 'bg-orange-950/80 border-orange-500/70 text-orange-200'
                : 'bg-slate-900 border-slate-600 text-slate-300';

          return (
            <button
              key={armorId}
              type="button"
              data-armor-shop-card={armorId}
              onClick={() => openArmorModal(armorId)}
              className="sh-menu-card min-h-[88px] rounded-xl border border-[var(--border-default)] bg-slate-950/90 p-3 flex flex-col justify-between gap-2.5 text-left cursor-pointer"
            >
              <div className="flex items-start gap-3">
                <div className="w-16 h-16 shrink-0 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center p-1 overflow-hidden">
                  <img
                    src={getArmorPreviewUri(armorId)}
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-orbitron text-xs sm:text-sm font-bold text-white leading-tight break-words">
                      {def.icon} {def.name}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 sh-tabular ${statusCls}`}
                    >
                      {statusLabel}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                    <span className={`px-1.5 py-0.5 rounded border bg-slate-900/90 ${def.accentClass}`}>
                      ⚙ {def.servoLabel}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-200 sh-tabular">
                      ⚡ {def.ap} PA
                    </span>
                    {def.meleeBonus > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-600/60 text-amber-200">
                        +{def.meleeBonus} Mêlée
                      </span>
                    )}
                    {def.defenseDiceMod < 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-600/60 text-cyan-200">
                        {def.defenseDiceMod} dé ennemi
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] font-medium text-emerald-200">
                    🎯 +{def.stabilizerBonus} % précision — {def.stabilizerReason}
                  </p>

                  {unlockState.status === 'locked' && unlockState.unlockRequirementText && (
                    <p className="text-[11px] font-semibold text-amber-300">
                      🔒 {unlockState.unlockRequirementText}
                    </p>
                  )}

                  <p className="text-xs text-[var(--text-secondary)] leading-snug">
                    {def.description}
                  </p>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between gap-2 flex-wrap">
                {isStandard ? (
                  <span className="text-xs font-semibold text-emerald-300">
                    ✓ Dotation réglementaire gratuite
                  </span>
                ) : (
                  <>
                    <div className="text-xs text-[var(--text-muted)] space-y-0.5">
                      {eval1 && !eval1.ok && eval1.errorCode === 'LEVEL_LOCKED' ? (
                        <div className="text-amber-300 font-semibold">{eval1.message}</div>
                      ) : (
                        <div>
                          Stock :{' '}
                          <strong className="text-cyan-200 sh-tabular">
                            {owned}/{ARMOR_LIMITS.maxStockPerArmor}
                          </strong>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-orbitron text-xs font-black text-amber-300 sh-tabular">
                        ×1 ({def.price} {CURRENCY_SYMBOL})
                      </span>
                      <span className="text-xs font-bold text-cyan-300">Détail →</span>
                    </div>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <ArmorDetailModal
        open={selectedArmorId !== null}
        armorId={selectedArmorId}
        onClose={() => setSelectedArmorId(null)}
        previewUrl={selectedArmorId ? getArmorPreviewUri(selectedArmorId) : undefined}
        statusBadge={
          detailDef
            ? {
                label: detailIsStandard
                  ? 'Illimité'
                  : `Stock : ${detailOwned}/${ARMOR_LIMITS.maxStockPerArmor}`,
                className: detailIsStandard
                  ? 'bg-emerald-950 border-emerald-500/70 text-emerald-200'
                  : 'bg-cyan-950 border-cyan-500/70 text-cyan-200',
              }
            : null
        }
        stockInfo={
          detailDef
            ? {
                isFree: detailIsStandard,
                owned: detailOwned,
                maxStock: ARMOR_LIMITS.maxStockPerArmor,
              }
            : null
        }
        priceInfo={
          detailDef
            ? {
                price: detailDef.price,
                requiredLevels: detailDef.requiredLevels,
                completedLevels,
              }
            : null
        }
        footer={
          detailDef &&
          (detailIsStandard ? (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-emerald-300">
                ✓ Toujours disponible gratuitement pour toute l’équipe.
              </span>
              <ActionButton variant="neutre" size="md" onClick={() => setSelectedArmorId(null)}>
                Fermer
              </ActionButton>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2" role="group" aria-label="Quantité à acheter">
                  {QUANTITIES.map((qty) => {
                    const active = selectedQty === qty;
                    return (
                      <button
                        key={qty}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedQty(qty)}
                        className={`min-h-[44px] px-3 rounded-lg border font-orbitron text-xs font-bold cursor-pointer transition sh-tabular ${
                          active
                            ? 'bg-amber-950 border-amber-400 text-white'
                            : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        ×{qty} ({qty * detailDef.price} {CURRENCY_SYMBOL})
                      </button>
                    );
                  })}
                </div>
                <span className="text-xs text-[var(--text-secondary)] sh-tabular">
                  Solde : <strong className="text-amber-300">{economy.balance} {CURRENCY_SYMBOL}</strong>
                </span>
              </div>

              {(!canTransact || (detailEval && !detailEval.ok)) && (
                <p className="text-xs font-semibold text-amber-200 leading-snug">
                  {!canTransact ? blockedReason : detailEval?.message}
                </p>
              )}

              <ActionButton
                variant={canTransact && detailEval?.ok ? 'valider' : 'neutre'}
                size="lg"
                fullWidth
                disabled={!canTransact || economyBusy || !detailEval?.ok}
                aria-busy={economyBusy}
                onClick={() => void handleConfirmPurchase()}
                className="font-orbitron"
              >
                {economyBusy
                  ? 'Validation en cours…'
                  : !canTransact
                    ? (blockedReason ?? 'Achat indisponible')
                    : !detailEval?.ok
                      ? (detailEval?.errorCode === 'INSUFFICIENT_FUNDS'
                          ? `Solde insuffisant (${selectedQty * detailDef.price} ${CURRENCY_SYMBOL})`
                          : detailEval?.errorCode === 'LEVEL_LOCKED'
                            ? `Verrouillé (${detailDef.requiredLevels} contrats requis)`
                            : 'Stock plein')
                      : `✓ Confirmer l’achat ×${selectedQty} · ${selectedQty * detailDef.price} ${CURRENCY_SYMBOL}`}
              </ActionButton>
            </div>
          ))
        }
      />
    </div>
  );
}
