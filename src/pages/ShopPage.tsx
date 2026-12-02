import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { ActionButton } from '../components/ActionButton';
import { RoleWeaponIcon } from '../components/RoleWeaponIcon';
import {
  CURRENCY_SYMBOL,
  SHOP_CATALOG,
  getShopItemState,
  type ShopCategory,
  type ShopItemDef,
} from '../game/shop';
import { ArmorArmory } from '../components/ArmorArmory';
import { BoosterPanel } from '../components/BoosterPanel';
import { KitArmory } from '../components/KitArmory';
import { ARMOR_KIT_CATALOG, armorCount } from '../economy/armors';
import { KIT_CATALOG, kitCount } from '../economy/kits';
import { useEconomy, usePreferences, useUiOverlay } from '../hooks/useGame';
import type { ShopCategoryTab } from '../hooks/useUiOverlayContext';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { celebratePurchase, flash, haptic, nope } from '../utils/juice';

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
    buyShopItem,
    kitStock,
    armorStock,
  } = useEconomy();
  const totalKits = KIT_CATALOG.reduce((sum, k) => sum + kitCount(kitStock, k.loadoutId), 0);
  const totalArmors = ARMOR_KIT_CATALOG.reduce((sum, a) => sum + armorCount(armorStock, a.armorId), 0);
  const { equipConsortiumToSquad, equipWeaponFinishToSquad, playSounds } = usePreferences();
  const cardRefs = useRef(new Map<string, HTMLElement>());
  const [justBought, setJustBought] = useState<{ id: string; n: number } | null>(null);

  const [confirmItem, setConfirmItem] = useState<ShopItemDef | null>(null);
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
    if (!confirmItem || economyBusy) return;
    const item = confirmItem;
    const res = await buyShopItem(item.id);
    if (res.ok) {
      playSounds(['PURCHASE']);
      celebratePurchase(cardRefs.current.get(item.id));
      setJustBought((j) => ({ id: item.id, n: (j?.n ?? 0) + 1 }));
    } else {
      playSounds(['JAM']);
      haptic(30);
      nope(cardRefs.current.get(item.id));
    }
    setFeedback({
      text: res.message,
      tone: res.ok ? 'success' : 'warn',
    });
    setConfirmItem(null);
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
      return;
    }
    if (item.weaponFinish) {
      equipWeaponFinishToSquad(item.weaponFinish);
      setFeedback({
        text: `Finition « ${item.weaponFinish.name} » appliquée aux armes de l’équipe.`,
        tone: 'success',
      });
      return;
    }
    setFeedback({
      text: `${item.name} est déjà disponible dans l’Atelier d’équipe.`,
      tone: 'neutral',
    });
  };

  return (
    <div
      className={
        inModal
          ? 'flex flex-col flex-1 min-h-0 overflow-hidden'
          : 'rounded-2xl border border-[var(--amber-500)]/60 bg-[var(--surface-panel)] overflow-hidden shadow-xl flex flex-col'
      }
    >
      {/* Onglets de catégories */}
      <div className="px-3 sm:px-4 pt-3 pb-2 space-y-2 shrink-0 border-b border-[var(--border-subtle)] bg-slate-950/60">
        <div
          role="tablist"
          aria-label="Catégories du comptoir"
          className="grid grid-cols-2 sm:grid-cols-5 gap-1.5"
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
                  setConfirmItem(null);
                }}
                className={`min-h-[44px] px-2 rounded-lg border font-orbitron text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-amber-950/85 border-amber-400 text-white shadow'
                    : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span aria-hidden="true">{cat.icon}</span>
                <span className="truncate">{cat.label}</span>
                <span className="text-[10px] opacity-85 sh-tabular">({counter})</span>
              </button>
            );
          })}
        </div>

        {/* Bandeau de feedback à hauteur réservée (jamais de saut vertical) */}
        <div
          role="status"
          aria-live="polite"
          className={`min-h-[42px] px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback?.tone === 'success'
              ? 'bg-cyan-950/85 border-cyan-500/70 text-cyan-100'
              : feedback?.tone === 'warn'
                ? 'bg-amber-950/85 border-amber-400/70 text-amber-100'
                : 'bg-slate-900/90 border-[var(--border-subtle)] text-[var(--text-secondary)]'
          }`}
        >
          <span className="leading-snug break-words" title={feedback?.text}>
            {feedback?.text ??
              transactBlockedReason ??
              (shopCategory === 'armures'
                ? 'Achetez des châssis blindés (Légère, Lourde, Colosse) pour équiper l’arsenal lourd.'
                : shopCategory === 'dotations'
                  ? 'Les armes des spécialistes tombés en contrat sont perdues : gardez une réserve.'
                  : 'Tous les rôles restent aussi déblocables gratuitement via les contrats.')}
          </span>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => openPaint('shop')}
            className="shrink-0 hidden sm:inline-flex font-orbitron"
          >
            ⚒️ Équipe
          </ActionButton>
        </div>
      </div>

      {/* Catalogue en cartes de hauteur fixe */}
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
            const isInsufficient = evalState.status === 'insufficient_funds';
            const isConfirming = confirmItem?.id === item.id;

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

            return (
              <article
                key={item.id}
                ref={(el) => {
                  if (el) cardRefs.current.set(item.id, el);
                  else cardRefs.current.delete(item.id);
                }}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card min-h-[196px] p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                  isConfirming
                    ? 'bg-cyan-950/35 border-cyan-400 sh-juice-confirming'
                    : isOwned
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
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 text-base"
                      style={swatch ? { backgroundColor: swatch, borderColor: accent } : undefined}
                    >
                      {item.loadoutId ? (
                        <RoleWeaponIcon
                          loadout={item.loadoutId}
                          className="w-5 h-5 text-amber-300"
                        />
                      ) : swatch ? null : (
                        item.icon
                      )}
                    </span>
                    <div className="min-w-0">
                      <h3
                        title={item.name}
                        className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate"
                      >
                        {item.name}
                      </h3>
                      <div
                        title={item.subtitle}
                        className="text-[11px] font-semibold text-[var(--amber-300)] truncate"
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`min-w-[82px] px-2 py-0.5 rounded-md border text-[11px] font-bold text-center shrink-0 ${badgeCls}`}
                  >
                    {badgeLabel}
                  </span>
                </div>

                <div className="space-y-1">
                  <p
                    title={item.description}
                    className="text-xs text-[var(--text-secondary)] leading-snug line-clamp-2 min-h-[2.25rem]"
                  >
                    {item.description}
                  </p>
                  <p
                    title={evalState.reason}
                    className="text-[11px] text-[var(--text-muted)] leading-snug break-words min-h-[1.1rem]"
                  >
                    {evalState.reason}
                  </p>
                </div>

                <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <span className="font-orbitron text-xs sm:text-sm font-black text-[var(--amber-300)] sh-tabular">
                    {isOwned ? 'Acquis' : formatCurrencyAmount(item.price)}
                  </span>

                  {isConfirming ? (
                    <div className="flex items-center gap-1.5">
                      <ActionButton variant="neutre" size="sm" onClick={() => setConfirmItem(null)}>
                        Annuler
                      </ActionButton>
                      <ActionButton
                        variant="valider"
                        size="sm"
                        onClick={() => void handleConfirmPurchase()}
                        disabled={economyBusy}
                        aria-busy={economyBusy}
                      >
                        {economyBusy ? 'Validation…' : `✓ Confirmer · ${item.price} ${CURRENCY_SYMBOL}`}
                      </ActionButton>
                    </div>
                  ) : isOwned ? (
                    item.consortiumPreset || item.weaponFinish ? (
                      <ActionButton
                        variant="deplacement"
                        size="sm"
                        onClick={() => handleEquipOwned(item)}
                        data-tooltip="Appliquer immédiatement à toute l'équipe"
                      >
                        Appliquer
                      </ActionButton>
                    ) : (
                      <ActionButton
                        variant="neutre"
                        size="sm"
                        ariaDisabled
                        onClick={() => setFeedback({ text: evalState.reason, tone: 'neutral' })}
                      >
                        Déjà possédé
                      </ActionButton>
                    )
                  ) : evalState.canBuy && canTransact ? (
                    <ActionButton
                      variant="valider"
                      size="sm"
                      onClick={() => {
                        playSounds(['PING']);
                        setConfirmItem(item);
                      }}
                    >
                      Acheter · {item.price} {CURRENCY_SYMBOL}
                    </ActionButton>
                  ) : (
                    <ActionButton
                      variant="neutre"
                      size="sm"
                      ariaDisabled
                      onClick={(e) => {
                        nope(e.currentTarget);
                        haptic(20);
                        setFeedback({
                          text: evalState.canBuy ? (transactBlockedReason ?? '') : evalState.reason,
                          tone: 'warn',
                        });
                      }}
                    >
                      {evalState.canBuy
                        ? economyMode === 'guest'
                          ? 'Connexion requise'
                          : 'Hors ligne'
                        : isInsufficient
                          ? 'Solde insuffisant'
                          : 'Verrouillé'}
                    </ActionButton>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Pied fixe (la confirmation d'achat se fait dans la carte, toujours visible) */}
      <div className="min-h-[56px] p-3 bg-slate-950/95 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="text-xs text-[var(--text-muted)] truncate sh-tabular">
          Total cumulé en campagne : {formatCurrencyAmount(economy.totalEarned)}
        </span>
        {inModal && (
          <ActionButton variant="neutre" size="sm" onClick={closeShop}>
            Fermer
          </ActionButton>
        )}
      </div>
    </div>
  );
}
