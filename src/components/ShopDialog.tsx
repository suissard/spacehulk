import { useEffect, useMemo, useState } from 'react';
import {
  CURRENCY_NAME,
  CURRENCY_SYMBOL,
  SHOP_CATALOG,
  getShopItemState,
  type ShopCategory,
  type ShopItemDef,
} from '../game/shop';
import { useGame } from '../hooks/useGame';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';
import { RoleWeaponIcon } from './RoleWeaponIcon';

const CATEGORIES: readonly { id: ShopCategory; label: string; icon: string }[] = [
  { id: 'roles', label: 'Rôles', icon: '⚔️' },
  { id: 'armes', label: 'Armes', icon: '✨' },
  { id: 'apparences', label: 'Apparences', icon: '🎨' },
];

export function ShopDialog() {
  const {
    showShop,
    closeShop,
    openPaint,
    economy,
    progression,
    buyShopItem,
    equipChapterToSquad,
    equipWeaponFinishToSquad,
  } = useGame();

  const [category, setCategory] = useState<ShopCategory>('roles');
  const [confirmItem, setConfirmItem] = useState<ShopItemDef | null>(null);
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'neutral' | 'success' | 'warn';
  } | null>(null);

  useEffect(() => {
    if (!showShop) {
      setConfirmItem(null);
      setFeedback(null);
    }
  }, [showShop]);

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
    () => SHOP_CATALOG.filter((item) => item.category === category),
    [category],
  );

  const handleConfirmPurchase = () => {
    if (!confirmItem) return;
    const res = buyShopItem(confirmItem.id);
    setFeedback({
      text: res.message,
      tone: res.ok ? 'success' : 'warn',
    });
    setConfirmItem(null);
  };

  const handleEquipOwned = (item: ShopItemDef) => {
    if (item.chapterPreset) {
      equipChapterToSquad(item.chapterPreset);
      setFeedback({
        text: `Chapitre « ${item.chapterPreset.name} » appliqué à toute l’escouade.`,
        tone: 'success',
      });
      return;
    }
    if (item.weaponFinish) {
      equipWeaponFinishToSquad(item.weaponFinish);
      setFeedback({
        text: `Finition « ${item.weaponFinish.name} » appliquée aux armes de l’escouade.`,
        tone: 'success',
      });
      return;
    }
    setFeedback({
      text: `${item.name} est déjà disponible dans l’Éditeur d’escouade.`,
      tone: 'neutral',
    });
  };

  return (
    <ModalDialog
      open={showShop}
      onClose={closeShop}
      titleId="shop-dialog-title"
      descriptionId="shop-dialog-desc"
      maxWidthClass="max-w-3xl"
      borderClass="border-[var(--amber-500)]"
    >
      {/* En-tête fixe */}
      <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2
            id="shop-dialog-title"
            className="font-orbitron text-sm sm:text-base font-black text-[var(--text-primary)] tracking-wider truncate"
          >
            🛒 BOUTIQUE DU CHAPITRE
          </h2>
          <p id="shop-dialog-desc" className="text-xs text-[var(--amber-300)] font-semibold truncate">
            Monnaie gagnée uniquement en mission · Zéro bonus pay-to-win
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            title={`${CURRENCY_NAME} disponibles : ${economy.balance}`}
            aria-label={`Solde : ${economy.balance} ${CURRENCY_NAME}`}
            className="min-h-[44px] min-w-[88px] px-2.5 rounded-lg bg-slate-950/90 border border-amber-400/70 flex items-center justify-center font-orbitron text-xs sm:text-sm font-bold text-[var(--amber-300)] sh-tabular"
          >
            {formatCurrencyAmount(economy.balance)}
          </div>
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => openPaint('shop')}
            aria-label="Ouvrir l'Éditeur d'escouade"
            className="hidden sm:inline-flex font-orbitron"
          >
            ⚔️ Escouade
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="icon"
            onClick={closeShop}
            aria-label="Fermer la boutique"
            data-tooltip="Fermer la boutique"
          >
            ✕
          </ActionButton>
        </div>
      </div>

      {/* Onglets de catégories */}
      <div className="px-3 sm:px-4 pt-3 pb-2 space-y-2 shrink-0 border-b border-[var(--border-subtle)] bg-slate-950/60">
        <div
          role="tablist"
          aria-label="Catégories de la boutique"
          className="grid grid-cols-3 gap-1.5"
        >
          {CATEGORIES.map((cat) => {
            const active = cat.id === category;
            const c = countsByCategory[cat.id];
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setCategory(cat.id);
                  setConfirmItem(null);
                }}
                className={`min-h-[44px] px-2 rounded-lg border font-orbitron text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1 transition cursor-pointer ${
                  active
                    ? 'bg-red-950/90 border-amber-400 text-white shadow'
                    : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <span aria-hidden="true">{cat.icon}</span>
                <span className="truncate">{cat.label}</span>
                <span className="text-[10px] opacity-85 sh-tabular">
                  ({formatTabularCounter(c.owned, c.total)})
                </span>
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
              ? 'bg-emerald-950/85 border-emerald-500/70 text-emerald-100'
              : feedback?.tone === 'warn'
                ? 'bg-amber-950/85 border-amber-400/70 text-amber-100'
                : 'bg-slate-900/90 border-[var(--border-subtle)] text-[var(--text-secondary)]'
          }`}
        >
          <span className="truncate" title={feedback?.text}>
            {feedback?.text ??
              'Tous les rôles restent aussi déblocables gratuitement via les victoires.'}
          </span>
        </div>
      </div>

      {/* Catalogue en cartes de hauteur fixe */}
      <div className="p-3 sm:p-4 overflow-y-auto flex-1 min-h-0">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {items.map((item) => {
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
              ? 'bg-emerald-950 border-emerald-500/80 text-emerald-200'
              : isLocked
                ? 'bg-slate-900 border-slate-600 text-slate-300'
                : evalState.canBuy
                  ? 'bg-amber-950 border-amber-400 text-amber-200'
                  : 'bg-red-950/80 border-red-500/70 text-red-200';

            const swatch = item.chapterPreset?.swatch ?? item.weaponFinish?.swatch ?? null;
            const accent = item.chapterPreset?.accent ?? item.weaponFinish?.accent ?? '#fbbf24';

            return (
              <article
                key={item.id}
                className={`min-h-[196px] p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                  isConfirming
                    ? 'bg-emerald-950/35 border-emerald-400'
                    : isOwned
                      ? 'bg-slate-900/90 border-emerald-700/60'
                      : 'bg-slate-900/85 border-[var(--border-default)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0 text-base"
                      style={
                        swatch
                          ? { backgroundColor: swatch, borderColor: accent }
                          : undefined
                      }
                    >
                      {item.loadoutId ? (
                        <RoleWeaponIcon loadout={item.loadoutId} className="w-5 h-5 text-amber-300" />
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
                    className="text-[11px] text-[var(--text-muted)] truncate min-h-[1.1rem]"
                  >
                    {evalState.reason}
                  </p>
                </div>

                <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <span className="font-orbitron text-xs sm:text-sm font-black text-[var(--amber-300)] sh-tabular">
                    {isOwned ? 'Acquis' : formatCurrencyAmount(item.price)}
                  </span>

                  {isOwned ? (
                    item.chapterPreset || item.weaponFinish ? (
                      <ActionButton
                        variant="deplacement"
                        size="sm"
                        onClick={() => handleEquipOwned(item)}
                        data-tooltip="Appliquer immédiatement à toute l'escouade"
                      >
                        Appliquer
                      </ActionButton>
                    ) : (
                      <ActionButton
                        variant="neutre"
                        size="sm"
                        ariaDisabled
                        onClick={() =>
                          setFeedback({ text: evalState.reason, tone: 'neutral' })
                        }
                      >
                        Déjà possédé
                      </ActionButton>
                    )
                  ) : evalState.canBuy ? (
                    <ActionButton
                      variant="valider"
                      size="sm"
                      onClick={() => setConfirmItem(item)}
                    >
                      Acheter · {item.price} {CURRENCY_SYMBOL}
                    </ActionButton>
                  ) : (
                    <ActionButton
                      variant="neutre"
                      size="sm"
                      ariaDisabled
                      onClick={() =>
                        setFeedback({ text: evalState.reason, tone: 'warn' })
                      }
                    >
                      {isInsufficient ? 'Solde insuffisant' : 'Verrouillé'}
                    </ActionButton>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Pied fixe à hauteur réservée pour la confirmation d'achat (aucun saut) */}
      <div className="min-h-[68px] p-3 bg-slate-950/95 border-t border-[var(--border-default)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        {confirmItem ? (
          <>
            <span className="text-xs font-semibold text-[var(--text-primary)] truncate flex-1 min-w-[180px]">
              Confirmer l&apos;achat de <strong>{confirmItem.name}</strong> pour{' '}
              <strong className="text-[var(--amber-300)] sh-tabular">
                {formatCurrencyAmount(confirmItem.price)}
              </strong>{' '}
              ?
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <ActionButton
                variant="neutre"
                size="sm"
                onClick={() => setConfirmItem(null)}
              >
                Annuler
              </ActionButton>
              <ActionButton
                variant="valider"
                size="sm"
                onClick={handleConfirmPurchase}
              >
                ✓ Confirmer
              </ActionButton>
            </div>
          </>
        ) : (
          <>
            <span className="text-xs text-[var(--text-muted)] truncate sh-tabular">
              Total cumulé en campagne : {formatCurrencyAmount(economy.totalEarned)}
            </span>
            <ActionButton variant="neutre" size="sm" onClick={closeShop}>
              Fermer
            </ActionButton>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
