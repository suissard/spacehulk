import { useRef, useState, type CSSProperties } from 'react';
import { KIT_CATALOG, KIT_LIMITS, evaluateKitPurchase, kitCount, type KitDef } from '../economy/kits';
import { getEquipmentUnlockState } from '../economy/unlockState';
import { CURRENCY_SYMBOL } from '../game/shop';
import { LOADOUT_CATALOG } from '../game/squad';
import { useEconomy, useUiPreferences } from '../hooks/useGame';
import { celebratePurchase, haptic, nope } from '../utils/juice';
import { formatCurrencyAmount } from '../utils/layoutStability';
import { ROLE_WEAPON_ACCENT } from '../utils/uxHelpers';
import { ActionButton } from './ActionButton';
import { RoleWeaponIcon } from './RoleWeaponIcon';
import { WeaponDetailModal } from './ux/WeaponDetailModal';
import { getLoadoutCardBadges } from './ux/equipmentStats';

const QUANTITIES = [1, 3] as const;

export interface KitArmoryProps {
  onFeedback: (text: string, tone: 'neutral' | 'success' | 'warn') => void;
}

/**
 * Arsenal des dotations d'armes consommables : consultation des statistiques et
 * confirmation d'achat dans la modale de détail (jamais de dépense sur un tap direct).
 */
export function KitArmory({ onFeedback }: KitArmoryProps) {
  const {
    economy,
    economyMode,
    economyBusy,
    shopProgression,
    kitStock,
    buyKit,
  } = useEconomy();
  const { playSounds } = useUiPreferences();

  const [selectedKit, setSelectedKit] = useState<KitDef | null>(null);
  const [selectedQty, setSelectedQty] = useState<1 | 3>(1);
  const [justBought, setJustBought] = useState<{ id: string; qty: number; n: number } | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());

  const canTransact = economyMode === 'online';
  const blockedReason =
    economyMode === 'offline'
      ? 'Hors ligne : achats de dotations indisponibles.'
      : economyMode === 'online'
        ? null
        : 'Connectez-vous (Paramètres) pour acheter des dotations.';
  const transactBlockedReason = blockedReason ?? undefined;

  const openKitModal = (kit: KitDef) => {
    playSounds(['PING']);
    setSelectedKit(kit);
    setSelectedQty(1);
  };

  const confirmPurchase = async () => {
    if (!selectedKit || economyBusy) return;
    const res = await buyKit(selectedKit.loadoutId, selectedQty);
    const card = cardRefs.current.get(selectedKit.loadoutId);
    if (res.ok) {
      playSounds(['PURCHASE']);
      celebratePurchase(card);
      setJustBought((j) => ({ id: selectedKit.loadoutId, qty: selectedQty, n: (j?.n ?? 0) + 1 }));
      setSelectedKit(null);
    } else {
      playSounds(['JAM']);
      haptic(30);
      nope(card);
    }
    onFeedback(res.message, res.ok ? 'success' : 'warn');
  };

  const detailState = selectedKit
    ? getEquipmentUnlockState(
        { kind: 'kit', loadoutId: selectedKit.loadoutId, quantity: selectedQty },
        {
          progression: shopProgression,
          balance: economy.balance,
          canTransact,
          transactBlockedReason,
          kitStock,
        },
      )
    : null;
  const detailUnlocked = detailState?.unlocked ?? false;
  const detailStock = selectedKit ? kitCount(kitStock, selectedKit.loadoutId) : 0;
  const detailEval = selectedKit
    ? evaluateKitPurchase(
        selectedKit.loadoutId,
        selectedQty,
        economy.balance,
        kitStock,
        detailUnlocked,
      )
    : null;

  return (
    <div className="space-y-3">
      <details className="rounded-xl border border-amber-500/50 bg-amber-950/30 text-xs text-[var(--text-secondary)]">
        <summary className="min-h-[44px] px-3 py-2 cursor-pointer font-orbitron font-bold text-[var(--amber-300)] flex items-center justify-between gap-2">
          <span>ℹ️ Dotations d’armes — règles de réserve</span>
          <span className="font-sans text-[11px] font-semibold text-[var(--text-muted)]">
            Afficher
          </span>
        </summary>
        <ul className="list-disc pl-7 pr-3 pb-3 pt-1 space-y-1 leading-relaxed border-t border-amber-500/30">
          <li>
            Ferrailleur <strong className="text-[var(--text-primary)]">survivant</strong> : la
            dotation revient à la soute.
          </li>
          <li>
            Ferrailleur <strong className="text-orange-300">tombé</strong>, contrat abandonné ou
            relancé : la dotation est perdue, il faut la racheter.
          </li>
          <li>
            Riveteuse lourde et Chef d&apos;équipe : équipement standard illimité. Arme imposée par
            un contrat (Chalumeau Purgeur en Purge) : prêtée gratuitement.
          </li>
          <li>Sans dotation, le Ferrailleur part à la Riveteuse. Le jeu hors ligne reste libre.</li>
        </ul>
      </details>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {KIT_CATALOG.map((kit, idx) => {
          const meta = LOADOUT_CATALOG[kit.loadoutId];
          const stock = kitCount(kitStock, kit.loadoutId);
          const kitState = getEquipmentUnlockState(
            { kind: 'kit', loadoutId: kit.loadoutId, quantity: 1 },
            {
              progression: shopProgression,
              balance: economy.balance,
              canTransact,
              transactBlockedReason,
              kitStock,
            },
          );
          const unlocked = kitState.unlocked;
          const room = KIT_LIMITS.maxStockPerKit - stock;
          const badges = getLoadoutCardBadges(kit.loadoutId);
          const affordable = economy.balance >= kit.price;

          const stateLabel = !unlocked
            ? 'Verrouillé'
            : kitState.errorCode === 'STOCK_FULL'
              ? 'Stock plein'
              : kitState.errorCode === 'CANNOT_TRANSACT'
                ? economyMode === 'offline'
                  ? 'Hors ligne'
                  : 'Connexion req.'
                : kitState.canBuy
                  ? 'Achetable'
                  : 'Solde bas';

          return (
            <button
              key={kit.loadoutId}
              type="button"
              data-kit-card={kit.loadoutId}
              ref={(el) => {
                if (el) cardRefs.current.set(kit.loadoutId, el);
                else cardRefs.current.delete(kit.loadoutId);
              }}
              onClick={() => openKitModal(kit)}
              style={{ '--stagger-index': idx } as CSSProperties}
              className="sh-stagger-item sh-menu-card min-h-[112px] p-3 rounded-xl border border-[var(--border-default)] bg-slate-900/85 flex flex-col justify-between gap-2 text-left cursor-pointer"
            >
              {justBought?.id === kit.loadoutId && (
                <span key={justBought.n} aria-hidden="true" className="sh-juice-stamp">
                  +{justBought.qty} EN STOCK
                </span>
              )}

              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 ${ROLE_WEAPON_ACCENT[kit.loadoutId]}`}
                  >
                    <RoleWeaponIcon loadout={kit.loadoutId} className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-tight break-words">
                      {kit.name}
                    </h3>
                    <div className="text-xs font-semibold text-[var(--amber-300)] leading-snug">
                      {meta.roleLabel}
                    </div>
                  </div>
                </div>

                <span
                  key={`${kit.loadoutId}:${stock}`}
                  aria-label={`${stock} en stock`}
                  className={`${justBought?.id === kit.loadoutId ? 'sh-juice-bump ' : ''}min-w-[58px] px-2 py-0.5 rounded-md border text-[11px] font-bold text-center shrink-0 sh-tabular ${
                    stock > 0
                      ? 'bg-emerald-950 border-emerald-500/80 text-emerald-200'
                      : unlocked
                        ? 'bg-red-950/80 border-red-500/70 text-red-200'
                        : 'bg-slate-900 border-slate-600 text-slate-300'
                  }`}
                >
                  {unlocked ? `× ${stock}` : 'Verrouillé'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
                {badges.map((badge) => (
                  <span
                    key={badge}
                    className="px-1.5 py-0.5 rounded bg-slate-950/85 border border-slate-800 sh-tabular"
                  >
                    {badge}
                  </span>
                ))}
              </div>

              {!unlocked && kitState.unlockRequirementText && (
                <p className="text-[11px] font-semibold text-amber-300 leading-snug">
                  🔒 {kitState.unlockRequirementText}
                </p>
              )}

              <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                <span className="font-orbitron text-xs sm:text-sm font-black text-[var(--amber-300)] sh-tabular">
                  {formatCurrencyAmount(kit.price)} / unité
                </span>
                <span
                  className={`text-xs font-bold ${
                    unlocked && canTransact && room > 0 && affordable
                      ? 'text-cyan-300'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {stateLabel} · Détail →
                </span>
              </div>
            </button>
          );
        })}
      </div>

      <WeaponDetailModal
        open={selectedKit !== null}
        loadoutId={selectedKit?.loadoutId ?? null}
        onClose={() => setSelectedKit(null)}
        statusBadge={
          selectedKit
            ? {
                label: detailUnlocked
                  ? `En stock : ${detailStock}/${KIT_LIMITS.maxStockPerKit}`
                  : 'Rôle verrouillé',
                className: detailUnlocked
                  ? 'bg-cyan-950 border-cyan-500/70 text-cyan-200'
                  : 'bg-slate-900 border-slate-600 text-slate-300',
              }
            : null
        }
        priceLabel={selectedKit ? `${selectedKit.price} ${CURRENCY_SYMBOL} / unité` : null}
        unlockInfo={
          selectedKit && detailState
            ? {
                unlocked: detailUnlocked,
                requirementText:
                  detailState.unlockRequirementText ?? 'Disponible dès le début.',
              }
            : null
        }
        stockInfo={
          selectedKit
            ? {
                enforced: true,
                stock: detailStock,
                maxStock: KIT_LIMITS.maxStockPerKit,
                isConsumable: true,
                unitPrice: selectedKit.price,
              }
            : null
        }
        footer={
          selectedKit && (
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
                        +{qty} · {qty * selectedKit.price} {CURRENCY_SYMBOL}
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
                onClick={() => void confirmPurchase()}
                className="font-orbitron"
              >
                {economyBusy
                  ? 'Validation en cours…'
                  : !canTransact
                    ? (blockedReason ?? 'Achat indisponible')
                    : !detailEval?.ok
                      ? (detailEval?.errorCode === 'INSUFFICIENT_FUNDS'
                          ? `Solde insuffisant (${selectedQty * selectedKit.price} ${CURRENCY_SYMBOL})`
                          : detailEval?.errorCode === 'ROLE_LOCKED'
                            ? 'Rôle verrouillé'
                            : 'Armurerie pleine')
                      : `✓ Confirmer l’achat ×${selectedQty} · ${selectedQty * selectedKit.price} ${CURRENCY_SYMBOL}`}
              </ActionButton>
            </div>
          )
        }
      />
    </div>
  );
}
