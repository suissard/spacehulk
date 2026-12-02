import { useRef, useState, type CSSProperties } from 'react';
import { ActionButton } from './ActionButton';
import { RoleWeaponIcon } from './RoleWeaponIcon';
import { KIT_CATALOG, KIT_LIMITS, kitCount, type KitDef } from '../economy/kits';
import { LOADOUT_CATALOG } from '../game/squad';
import { useEconomy } from '../hooks/useEconomyContext';
import { usePreferences } from '../hooks/usePreferencesContext';
import { celebratePurchase, haptic, nope } from '../utils/juice';
import { formatCurrencyAmount } from '../utils/layoutStability';

const QUANTITIES = [1, 3] as const;

export interface KitArmoryProps {
  onFeedback: (text: string, tone: 'neutral' | 'success' | 'warn') => void;
}

/**
 * Arsenal des dotations d'armes consommables : une dotation par spécialiste
 * déployé, rendue s'il survit, perdue s'il tombe (voir `src/economy/kits.ts`).
 */
export function KitArmory({ onFeedback }: KitArmoryProps) {
  const { economy, economyMode, economyBusy, kitStock, unlockedLoadouts, buyKit } = useEconomy();
  const { playSounds } = usePreferences();
  const [pending, setPending] = useState<{ kit: KitDef; quantity: number } | null>(null);
  const [justBought, setJustBought] = useState<{ id: string; qty: number; n: number } | null>(null);
  const cardRefs = useRef(new Map<string, HTMLElement>());

  const canTransact = economyMode === 'online';
  const blockedReason =
    economyMode === 'offline'
      ? 'Hors ligne : achats de dotations indisponibles.'
      : economyMode === 'online'
        ? null
        : 'Connectez-vous (Paramètres) pour acheter des dotations.';

  const confirm = async () => {
    if (!pending || economyBusy) return;
    const { kit, quantity } = pending;
    const res = await buyKit(kit.loadoutId, quantity);
    const card = cardRefs.current.get(kit.loadoutId);
    if (res.ok) {
      playSounds(['PURCHASE']);
      celebratePurchase(card);
      setJustBought((j) => ({ id: kit.loadoutId, qty: quantity, n: (j?.n ?? 0) + 1 }));
    } else {
      playSounds(['JAM']);
      haptic(30);
      nope(card);
    }
    onFeedback(res.message, res.ok ? 'success' : 'warn');
    setPending(null);
  };

  return (
    <div className="space-y-2.5">
      <section
        aria-label="Fonctionnement des dotations"
        className="p-3 rounded-xl border border-amber-500/50 bg-amber-950/30 text-xs text-[var(--text-secondary)] leading-relaxed space-y-1"
      >
        <p className="font-orbitron font-bold text-[var(--amber-300)]">
          Dotations d’armes : chaque spécialiste engagé en emporte une
        </p>
        <ul className="list-disc pl-4 space-y-0.5">
          <li>
            Ferrailleur <strong className="text-[var(--text-primary)]">survivant</strong> : la
            dotation revient à la soute.
          </li>
          <li>
            Ferrailleur <strong className="text-orange-300">tombé</strong>, contrat abandonné ou
            relancé : la dotation est perdue, il faut la racheter.
          </li>
          <li>
            Riveteuse lourde et Chef d'équipe : équipement standard illimité. Arme imposée par un
            contrat (Chalumeau Purgeur en Purge) : prêtée gratuitement.
          </li>
          <li>Sans dotation, le Ferrailleur part à la Riveteuse. Le jeu hors ligne reste libre.</li>
        </ul>
      </section>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {KIT_CATALOG.map((kit, idx) => {
          const meta = LOADOUT_CATALOG[kit.loadoutId];
          const stock = kitCount(kitStock, kit.loadoutId);
          const unlocked = unlockedLoadouts.includes(kit.loadoutId);
          const room = KIT_LIMITS.maxStockPerKit - stock;
          const isConfirming = pending?.kit.loadoutId === kit.loadoutId;
          const reason = !unlocked
            ? 'Rôle verrouillé : débloquez-le par vos victoires ou dans l’onglet Rôles.'
            : room <= 0
              ? `Arsenal plein (${KIT_LIMITS.maxStockPerKit} max).`
              : (blockedReason ?? `En stock : ${stock}/${KIT_LIMITS.maxStockPerKit}.`);

          return (
            <article
              key={kit.loadoutId}
              ref={(el) => {
                if (el) cardRefs.current.set(kit.loadoutId, el);
                else cardRefs.current.delete(kit.loadoutId);
              }}
              style={{ '--stagger-index': idx } as CSSProperties}
              className={`sh-stagger-item sh-menu-card min-h-[176px] p-3 rounded-xl border flex flex-col justify-between gap-2 ${
                isConfirming
                  ? 'bg-emerald-950/35 border-emerald-400 sh-juice-confirming'
                  : 'bg-slate-900/85 border-[var(--border-default)]'
              }`}
            >
              {justBought?.id === kit.loadoutId && (
                <span key={justBought.n} aria-hidden="true" className="sh-juice-stamp">
                  +{justBought.qty} EN STOCK
                </span>
              )}
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    aria-hidden="true"
                    className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-slate-950 flex items-center justify-center shrink-0"
                  >
                    <RoleWeaponIcon loadout={kit.loadoutId} className="w-5 h-5 text-amber-300" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                      {kit.name}
                    </h3>
                    <div className="text-[11px] font-semibold text-[var(--amber-300)] truncate">
                      {meta.roleLabel}
                    </div>
                  </div>
                </div>
                <span
                  key={`${kit.loadoutId}:${stock}`}
                  aria-label={`${stock} en stock`}
                  className={`${justBought?.id === kit.loadoutId ? 'sh-juice-bump ' : ''}min-w-[64px] px-2 py-0.5 rounded-md border text-[11px] font-bold text-center shrink-0 sh-tabular ${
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

              <p className="text-[11px] text-[var(--text-muted)] leading-snug min-h-[1.1rem]">
                {reason}
              </p>

              <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
                <span className="font-orbitron text-xs sm:text-sm font-black text-[var(--amber-300)] sh-tabular">
                  {formatCurrencyAmount(kit.price)} / unité
                </span>
                {isConfirming && pending ? (
                  <div className="flex items-center gap-1.5">
                    <ActionButton variant="neutre" size="sm" onClick={() => setPending(null)}>
                      Annuler
                    </ActionButton>
                    <ActionButton
                      variant="valider"
                      size="sm"
                      onClick={() => void confirm()}
                      disabled={economyBusy}
                      aria-busy={economyBusy}
                    >
                      {economyBusy
                        ? 'Validation…'
                        : `✓ Confirmer ${pending.quantity} × · ${pending.quantity * kit.price} ¤`}
                    </ActionButton>
                  </div>
                ) : (
                  <div className="flex items-center gap-1.5">
                    {QUANTITIES.map((q) => {
                      const total = q * kit.price;
                      const ok =
                        canTransact && unlocked && q <= room && economy.balance >= total;
                      return (
                        <ActionButton
                          key={q}
                          variant={ok ? 'valider' : 'neutre'}
                          size="sm"
                          ariaDisabled={!ok}
                          onClick={(e) => {
                            if (ok) {
                              playSounds(['PING']);
                              setPending({ kit, quantity: q });
                              return;
                            }
                            nope(e.currentTarget);
                            haptic(20);
                            onFeedback(
                              !canTransact || !unlocked || q > room
                                ? reason
                                : `Solde insuffisant : il manque ${total - economy.balance} ¤.`,
                              'warn',
                            );
                          }}
                        >
                          +{q} · {total} ¤
                        </ActionButton>
                      );
                    })}
                  </div>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
