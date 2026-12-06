import { useRef, useState } from 'react';
import { ActionButton } from './ActionButton';
import { BOOSTERS, boosterWeights } from '../economy/rules';
import { CURRENCY_SYMBOL, getShopItemById } from '../game/shop';
import { useEconomy, useUiPreferences } from '../hooks/useGame';
import { acquire, haptic, nope, sparkBurst } from '../utils/juice';
import { formatCurrencyAmount } from '../utils/layoutStability';
import type { BoosterResult } from '../net/economyApi';

export interface BoosterPanelProps {
  canTransact: boolean;
  blockedReason: string | null;
}

function dropRate(
  boosterId: string,
  itemId: string,
  validatedKeys: readonly string[],
  ownedIds: readonly string[],
): string {
  const booster = BOOSTERS.find((b) => b.id === boosterId);
  if (!booster) return '';
  const weights = boosterWeights(booster, validatedKeys, ownedIds);
  const total = weights.reduce((s, w) => s + w.weight, 0);
  const w = weights.find((x) => x.itemId === itemId)?.weight ?? 0;
  return total > 0 ? `${Math.round((w / total) * 100)} %` : '';
}

/** Conteneurs scellés : tirage aléatoire réalisé exclusivement par le serveur. */
export function BoosterPanel({ canTransact, blockedReason }: BoosterPanelProps) {
  const { economy, economyBusy, shopProgression, openBooster } = useEconomy();
  const { playSounds } = useUiPreferences();
  const [last, setLast] = useState<BoosterResult | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [reveal, setReveal] = useState(0);
  const cardRefs = useRef(new Map<string, HTMLElement>());

  const open = async (boosterId: string) => {
    const card = cardRefs.current.get(boosterId);
    setOpening(boosterId);
    playSounds(['PING']);
    haptic([8, 30, 8, 30, 8]);
    // Le conteneur tremble au moins 700 ms : le suspense fait partie du plaisir.
    const [res] = await Promise.all([
      openBooster(boosterId),
      new Promise((r) => window.setTimeout(r, 700)),
    ]);
    setOpening(null);
    if (res.ok && res.data) {
      setLast(res.data);
      setReveal((n) => n + 1);
      playSounds([res.data.duplicate ? 'PURCHASE' : 'REWARD']);
      haptic(res.data.duplicate ? 15 : [20, 50, 40]);
      acquire(card);
      sparkBurst(card, {
        count: res.data.duplicate ? 10 : 24,
        glyphs: res.data.duplicate ? ['♻', '¤'] : ['✦', '✧', '¤', '★'],
        spread: res.data.duplicate ? 90 : 150,
      });
    } else {
      playSounds(['JAM']);
      nope(card);
    }
  };
  const validatedKeys = Object.keys(shopProgression.completed);

  return (
    <div className="mb-3 space-y-2">
      {BOOSTERS.map((booster) => {
        const affordable = economy.balance >= booster.price;
        const won = last?.boosterId === booster.id ? getShopItemById(last.itemId) : null;
        return (
          <article
            key={booster.id}
            ref={(el) => {
              if (el) cardRefs.current.set(booster.id, el);
              else cardRefs.current.delete(booster.id);
            }}
            className="relative p-3 rounded-xl border border-amber-500/70 bg-gradient-to-br from-amber-950/60 to-slate-900/90 space-y-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className={`w-9 h-9 rounded-lg border border-amber-400/70 bg-slate-950 flex items-center justify-center text-lg shrink-0 ${
                    opening === booster.id ? 'sh-juice-rattle' : ''
                  }`}
                >
                  {booster.icon}
                </span>
                <div className="min-w-0">
                  <h3 className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                    {booster.name}
                  </h3>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                    {booster.description}
                  </p>
                </div>
              </div>
              <ActionButton
                variant="valider"
                size="sm"
                className="shrink-0"
                disabled={!canTransact || !affordable || economyBusy || opening !== null}
                aria-busy={economyBusy}
                data-tooltip={
                  !canTransact
                    ? (blockedReason ?? undefined)
                    : !affordable
                      ? 'Solde insuffisant'
                      : undefined
                }
                onClick={() => void open(booster.id)}
              >
                {opening === booster.id || economyBusy ? 'Ouverture…' : `Ouvrir · ${booster.price} ${CURRENCY_SYMBOL}`}
              </ActionButton>
            </div>

            <div role="status" aria-live="polite" className="min-h-[1.25rem] text-xs">
              {won && last ? (
                <span
                  key={reveal}
                  className={`sh-juice-reveal ${last.duplicate ? 'text-amber-200' : 'text-emerald-200'}`}
                >
                  {last.duplicate ? '♻️ Doublon : ' : '✨ Obtenu : '}
                  <strong>{won.name}</strong>
                  <span className="text-[var(--text-muted)]">
                    {' '}
                    ({dropRate(booster.id, won.id, validatedKeys, economy.purchasedIds)} de chances)
                  </span>
                  {last.duplicate && last.refund > 0
                    ? ` — converti en ${formatCurrencyAmount(last.refund)}.`
                    : ' — ajouté à votre arsenal.'}
                </span>
              ) : (
                <span className="text-[var(--text-muted)]">
                  {canTransact
                    ? 'Tirage effectué par le serveur ; taux affichés après chaque ouverture.'
                    : blockedReason}
                </span>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
