import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { ActionButton } from '../components/ActionButton';
import { ArmorArmory } from '../components/ArmorArmory';
import { BoosterPanel } from '../components/BoosterPanel';
import { CurrencyCounter } from '../components/CurrencyCounter';
import { KitArmory } from '../components/KitArmory';
import { RoleWeaponIcon } from '../components/RoleWeaponIcon';
import { CosmeticDetailModal } from '../components/ux/CosmeticDetailModal';
import { WeaponDetailModal } from '../components/ux/WeaponDetailModal';
import { getLoadoutCardBadges } from '../components/ux/equipmentStats';
import { ARMOR_KIT_CATALOG, armorCount } from '../economy/armors';
import { KIT_CATALOG, KIT_LIMITS, kitCount } from '../economy/kits';
import {
  CURRENCY_SYMBOL,
  SHOP_CATALOG,
  getShopItemState,
  type ShopCategory,
  type ShopItemDef,
} from '../game/shop';
import { describeLoadoutUnlockRequirement } from '../game/unlocks';
import { useEconomy, usePlayerProfile, useUiOverlay, useUiPreferences } from '../hooks/useGame';
import type { ShopCategoryTab } from '../hooks/useUiOverlayContext';
import { celebratePurchase, flash, haptic, nope } from '../utils/juice';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { ROLE_WEAPON_ACCENT } from '../utils/uxHelpers';

const CATEGORIES: readonly { id: ShopCategoryTab; label: string; icon: string }[] = [
  { id: 'armures', label: 'Armures', icon: '🛡️' },
  { id: 'dotations', label: 'Armes', icon: '🔫' },
  { id: 'roles', label: 'Rôles', icon: '⚒️' },
  { id: 'armes', label: 'Finitions', icon: '✨' },
  { id: 'apparences', label: 'Consortiums', icon: '🎨' },
];

export interface ShopPageProps {
  inModal?: boolean;
}

export function ShopPage({ inModal = false }: ShopPageProps) {
  const { closeShop, openPaint, shopCategory, setShopCategory } = useUiOverlay();
  const {
    economy,
    economyMode,
    economyBusy,
    shopProgression: progression,
    purchasedLoadouts,
    buyShopItem,
    kitStock,
    armorStock,
  } = useEconomy();
  const { equipConsortiumToSquad, equipWeaponFinishToSquad } = usePlayerProfile();
  const { playSounds } = useUiPreferences();

  const totalKits = KIT_CATALOG.reduce((sum, k) => sum + kitCount(kitStock, k.loadoutId), 0);
  const totalArmors = ARMOR_KIT_CATALOG.reduce((sum, a) => sum + armorCount(armorStock, a.armorId), 0);

  const cardRefs = useRef(new Map<string, HTMLElement>());
  const [justBought, setJustBought] = useState<{ id: string; n: number } | null>(null);
  const [selectedItem, setSelectedItem] = useState<ShopItemDef | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'neutral' | 'success' | 'warn';
  } | null>(null);

  const countsByCategory = useMemo(() => {
    const counts: Record<ShopCategory, { owned: number; total: number }> = {
      roles: { owned: 0, total: 0 },
      armes: { owned: 0, total: 0 },
      apparences: { owned: 0, total: 0 },
    };
    for (const item of SHOP_CATALOG) {
      counts[item.category].total += 1;
      if (getShopItemState(item, economy, progression).status === 'owned') {
        counts[item.category].owned += 1;
      }
    }
    return counts;
  }, [economy, progression]);

  const items = useMemo(
    () =>
      shopCategory === 'dotations' || shopCategory === 'armures'
        ? []
        : SHOP_CATALOG.filter((item) => item.category === shopCategory),
    [shopCategory],
  );

  const canTransact = economyMode === 'local' || economyMode === 'online';
  const transactBlockedReason =
    economyMode === 'guest'
      ? 'Connectez-vous dans Paramètres pour gagner et dépenser des Crédits de Salvage.'
      : economyMode === 'offline'
        ? 'Hors ligne : solde du dernier passage, achats indisponibles.'
        : null;

  const handleConfirmPurchase = async () => {
    if (!selectedItem || economyBusy) return;
    const item = selectedItem;
    const res = await buyShopItem(item.id);
    if (res.ok) {
      playSounds(['PURCHASE']);
      celebratePurchase(cardRefs.current.get(item.id));
      setJustBought((j) => ({ id: item.id, n: (j?.n ?? 0) + 1 }));
      setSelectedItem(null);
    } else {
      playSounds(['JAM']);
      haptic(30);
      nope(cardRefs.current.get(item.id));
    }
    setFeedback({
      text: res.message,
      tone: res.ok ? 'success' : 'warn',
    });
  };

  const handleEquipOwned = (item: ShopItemDef) => {
    playSounds(['PING']);
    flash(cardRefs.current.get(item.id));
    if (item.consortiumPreset) {
      equipConsortiumToSquad(item.consortiumPreset);
      setFeedback({
        text: `Livrée « ${item.consortiumPreset.name} » appliquée à toute l’équipe.`,
        tone: 'success',
      });
      setSelectedItem(null);
      return;
    }
    if (item.weaponFinish) {
      equipWeaponFinishToSquad(item.weaponFinish);
      setFeedback({
        text: `Finition « ${item.weaponFinish.name} » appliquée aux armes de l’équipe.`,
        tone: 'success',
      });
      setSelectedItem(null);
      return;
    }
    setFeedback({
      text: `${item.name} est déjà disponible dans l’Atelier d’équipe.`,
      tone: 'neutral',
    });
  };

  const selectedEval = selectedItem ? getShopItemState(selectedItem, economy, progression) : null;
  const selectedIsOwned = selectedEval?.status === 'owned';
  const selectedIsLocked = selectedEval?.status === 'locked';
  const selectedIsInsufficient = selectedEval?.status === 'insufficient_funds';
  const selectedCanBuy = Boolean(selectedEval?.canBuy && canTransact);

  const selectedBadge = selectedEval
    ? {
        label: selectedIsOwned
          ? 'Possédé'
          : selectedIsLocked
            ? 'Verrouillé'
            : selectedEval.canBuy
              ? 'Achetable'
              : 'Solde bas',
        className: selectedIsOwned
          ? 'bg-cyan-950 border-cyan-500/80 text-cyan-200'
          : selectedIsLocked
            ? 'bg-slate-900 border-slate-600 text-slate-300'
            : selectedEval.canBuy
              ? 'bg-amber-950 border-amber-400 text-amber-200'
              : 'bg-orange-950/80 border-orange-500/70 text-orange-200',
      }
    : null;

  const renderPurchaseFooter = (item: ShopItemDef) => {
    if (!selectedEval) return null;
    if (selectedIsOwned) {
      if (item.consortiumPreset || item.weaponFinish) {
        return (
          <ActionButton
            variant="deplacement"
            size="lg"
            fullWidth
            onClick={() => handleEquipOwned(item)}
            className="font-orbitron"
          >
            Appliquer à toute l’équipe
          </ActionButton>
        );
      }
      return (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-cyan-200">{selectedEval.reason}</p>
          <ActionButton variant="neutre" size="lg" fullWidth disabled>
            ✓ Déjà possédé
          </ActionButton>
        </div>
      );
    }

    const disabledReason = !canTransact
      ? (transactBlockedReason ?? 'Achat indisponible')
      : !selectedEval.canBuy
        ? selectedEval.reason
        : null;

    return (
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--text-secondary)]">
            Prix :{' '}
            <strong className="text-amber-300 sh-tabular">
              {item.price} {CURRENCY_SYMBOL}
            </strong>
          </span>
          <span className="text-[var(--text-secondary)] sh-tabular">
            Solde : <strong className="text-amber-300">{economy.balance} {CURRENCY_SYMBOL}</strong>
          </span>
        </div>

        {disabledReason && (
          <p className="text-xs font-semibold text-amber-200 leading-snug">{disabledReason}</p>
        )}

        <ActionButton
          variant={selectedCanBuy ? 'valider' : 'neutre'}
          size="lg"
          fullWidth
          disabled={!selectedCanBuy || economyBusy}
          aria-busy={economyBusy}
          onClick={() => void handleConfirmPurchase()}
          className="font-orbitron"
        >
          {economyBusy
            ? 'Validation en cours…'
            : selectedCanBuy
              ? `✓ Confirmer l’achat · ${item.price} ${CURRENCY_SYMBOL}`
              : !canTransact
                ? economyMode === 'guest'
                  ? 'Connexion requise'
                  : 'Hors ligne'
                : selectedIsInsufficient
                  ? `Solde insuffisant (${item.price} ${CURRENCY_SYMBOL})`
                  : 'Verrouillé (prérequis non remplis)'}
        </ActionButton>
      </div>
    );
  };

  return (
    <div
      className={
        inModal
          ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
          : 'rounded-2xl border border-[var(--amber-500)]/60 bg-[var(--surface-panel)] overflow-hidden shadow-xl flex flex-col'
      }
    >
      {/* En-tête sticky : compteur de monnaie toujours visible + onglets sans troncature */}
      <div className="px-3 sm:px-4 pt-3 pb-2.5 space-y-2.5 shrink-0 border-b border-[var(--border-subtle)] bg-slate-950/75">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-xs font-orbitron font-bold uppercase tracking-wider text-[var(--text-secondary)]">
              Solde disponible
            </span>
            <CurrencyCounter balance={economy.balance} />
          </div>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => openPaint('shop')}
            className="font-orbitron"
          >
            ⚒️ Équipe
          </ActionButton>
        </div>

        <div
          role="tablist"
          aria-label="Catégories du comptoir"
          className="flex overflow-x-auto gap-1.5 pb-0.5 sm:grid sm:grid-cols-5 sm:overflow-visible"
        >
          {CATEGORIES.map((cat) => {
            const active = cat.id === shopCategory;
            const counter =
              cat.id === 'armures'
                ? `×${totalArmors}`
                : cat.id === 'dotations'
                  ? `×${totalKits}`
                  : formatTabularCounter(
                      countsByCategory[cat.id as ShopCategory].owned,
                      countsByCategory[cat.id as ShopCategory].total,
                    );
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setShopCategory(cat.id);
                  setSelectedItem(null);
                }}
                className={`min-h-[44px] shrink-0 px-3 sm:px-2 rounded-lg border font-orbitron text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? 'bg-amber-950/85 border-amber-400 text-white shadow'
                    : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span aria-hidden="true">{cat.icon}</span>
                <span>{cat.label}</span>
                <span className="text-[11px] opacity-85 sh-tabular">({counter})</span>
              </button>
            );
          })}
        </div>

        {/* Bandeau de feedback accessible */}
        <div
          role="status"
          aria-live="polite"
          className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback?.tone === 'success'
              ? 'bg-cyan-950/85 border-cyan-500/70 text-cyan-100'
              : feedback?.tone === 'warn'
                ? 'bg-amber-950/85 border-amber-400/70 text-amber-100'
                : 'bg-slate-900/90 border-[var(--border-subtle)] text-[var(--text-secondary)]'
          }`}
        >
          <span className="leading-snug break-words">
            {feedback?.text ??
              transactBlockedReason ??
              (shopCategory === 'armures'
                ? 'Touchez un châssis pour voir ses caractéristiques complètes et l’acheter.'
                : shopCategory === 'dotations'
                  ? 'Touchez une arme pour voir ses statistiques complètes et acheter des dotations.'
                  : 'Touchez une carte pour consulter le détail complet avant d’acheter.')}
          </span>
        </div>
      </div>

      {/* Catalogue en cartes compactes et lisibles */}
      <div className={inModal ? 'p-3 sm:p-4 overflow-y-auto flex-1 min-h-0' : 'p-3 sm:p-4'}>
        {shopCategory === 'armures' && (
          <ArmorArmory onFeedback={(text, tone) => setFeedback({ text, tone })} />
        )}
        {shopCategory === 'dotations' && (
          <KitArmory onFeedback={(text, tone) => setFeedback({ text, tone })} />
        )}
        {(shopCategory === 'armes' || shopCategory === 'apparences') && economyMode !== 'local' && (
          <BoosterPanel canTransact={canTransact} blockedReason={transactBlockedReason} />
        )}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {items.map((item, idx) => {
            const evalState = getShopItemState(item, economy, progression);
            const isOwned = evalState.status === 'owned';
            const isLocked = evalState.status === 'locked';

            const badgeLabel = isOwned
              ? 'Possédé'
              : isLocked
                ? 'Verrouillé'
                : evalState.canBuy
                  ? 'Achetable'
                  : 'Solde bas';
            const badgeCls = isOwned
              ? 'bg-cyan-950 border-cyan-500/80 text-cyan-200'
              : isLocked
                ? 'bg-slate-900 border-slate-600 text-slate-300'
                : evalState.canBuy
                  ? 'bg-amber-950 border-amber-400 text-amber-200'
                  : 'bg-orange-950/80 border-orange-500/70 text-orange-200';

            const swatch = item.consortiumPreset?.swatch ?? item.weaponFinish?.swatch ?? null;
            const accent = item.consortiumPreset?.accent ?? item.weaponFinish?.accent ?? '#fbbf24';
            const badges = item.loadoutId ? getLoadoutCardBadges(item.loadoutId) : [];

            return (
              <button
                key={item.id}
                type="button"
                data-shop-card={item.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(item.id, el);
                  else cardRefs.current.delete(item.id);
                }}
                onClick={() => {
                  playSounds(['PING']);
                  setSelectedItem(item);
                }}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card min-h-[132px] p-3 rounded-xl border flex flex-col justify-between gap-2.5 text-left cursor-pointer ${
                  isOwned
                    ? 'bg-slate-900/90 border-cyan-700/60'
                    : 'bg-slate-900/85 border-[var(--border-default)]'
                }`}
              >
                {justBought?.id === item.id && (
                  <span key={justBought.n} aria-hidden="true" className="sh-juice-stamp">
                    ACQUIS ✓
                  </span>
                )}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-10 h-10 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 text-base"
                      style={swatch ? { backgroundColor: swatch, borderColor: accent } : undefined}
                    >
                      {item.loadoutId ? (
                        <RoleWeaponIcon
                          loadout={item.loadoutId}
                          className={`w-5 h-5 ${ROLE_WEAPON_ACCENT[item.loadoutId]}`}
                        />
                      ) : swatch ? null : (
                        item.icon
                      )}
                    </span>
                    <div className="min-w-0">
                      <h3 className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-tight break-words">
                        {item.name}
                      </h3>
                      <div className="text-xs font-semibold text-[var(--amber-300)] leading-snug break-words">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`min-w-[78px] px-2 py-0.5 rounded-md border text-[11px] font-bold text-center shrink-0 ${badgeCls}`}
                  >
                    {badgeLabel}
                  </span>
                </div>

                {badges.length > 0 ? (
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
                ) : (
                  <p className="text-xs text-[var(--text-secondary)] leading-snug">
                    {item.description}
                  </p>
                )}

                <p className="text-[11px] text-[var(--text-muted)] leading-snug break-words">
                  {evalState.reason}
                </p>

                <div className="pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <span className="font-orbitron text-xs sm:text-sm font-black text-[var(--amber-300)] sh-tabular">
                    {isOwned ? 'Acquis' : formatCurrencyAmount(item.price)}
                  </span>
                  <span className="text-xs font-bold text-cyan-300">
                    {isOwned && (item.consortiumPreset || item.weaponFinish)
                      ? 'Détail / Appliquer →'
                      : 'Voir détail →'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pied fixe avec rappel du solde & total cumulé */}
      <div className="min-h-[56px] px-3 sm:px-4 py-2.5 bg-slate-950/95 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 flex-wrap text-xs text-[var(--text-muted)] sh-tabular">
          <span>
            Solde :{' '}
            <strong className="text-amber-300">{formatCurrencyAmount(economy.balance)}</strong>
          </span>
          <span>Total cumulé : {formatCurrencyAmount(economy.totalEarned)}</span>
        </div>
        {inModal && (
          <ActionButton variant="neutre" size="sm" onClick={closeShop}>
            Fermer
          </ActionButton>
        )}
      </div>

      {/* Modale détail Rôle / Arme */}
      <WeaponDetailModal
        open={Boolean(selectedItem?.loadoutId)}
        loadoutId={selectedItem?.loadoutId ?? null}
        onClose={() => setSelectedItem(null)}
        statusBadge={selectedBadge}
        priceLabel={
          selectedItem
            ? selectedIsOwned
              ? 'Déjà acquis'
              : `${selectedItem.price} ${CURRENCY_SYMBOL}`
            : null
        }
        unlockInfo={
          selectedItem?.loadoutId
            ? {
                unlocked: Boolean(selectedIsOwned),
                requirementText: describeLoadoutUnlockRequirement(
                  selectedItem.loadoutId,
                  progression,
                  purchasedLoadouts,
                ),
              }
            : null
        }
        stockInfo={
          selectedItem?.loadoutId
            ? {
                enforced: economyMode === 'online',
                stock: kitCount(kitStock, selectedItem.loadoutId),
                maxStock: KIT_LIMITS.maxStockPerKit,
                isConsumable: true,
              }
            : null
        }
        footer={selectedItem?.loadoutId ? renderPurchaseFooter(selectedItem) : null}
      />

      {/* Modale détail Finition / Consortium */}
      <CosmeticDetailModal
        open={Boolean(selectedItem && !selectedItem.loadoutId)}
        item={selectedItem && !selectedItem.loadoutId ? selectedItem : null}
        onClose={() => setSelectedItem(null)}
        statusBadge={selectedBadge}
        statusReason={selectedEval?.reason ?? ''}
        footer={selectedItem && !selectedItem.loadoutId ? renderPurchaseFooter(selectedItem) : null}
      />
    </div>
  );
}
