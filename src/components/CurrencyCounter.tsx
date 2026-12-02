import { useEffect, useRef, useState } from 'react';
import { useCountUp } from '../hooks/useCountUp';
import { CURRENCY_NAME } from '../game/shop';
import { formatCurrencyAmount } from '../utils/layoutStability';
import { retrigger } from '../utils/juice';

export interface CurrencyCounterProps {
  balance: number;
}

/**
 * Compteur de Crédits de Salvage de l'en-tête : le chiffre roule vers le nouveau solde,
 * pulse en ambre (gain) ou en cuivre (dépense) et affiche un delta flottant.
 * Sert aussi de cible aux pièces volantes (`data-juice="currency"`).
 */
export function CurrencyCounter({ balance }: CurrencyCounterProps) {
  const shown = useCountUp(balance, 700);
  const prev = useRef(balance);
  const ref = useRef<HTMLDivElement>(null);
  const [delta, setDelta] = useState<{ id: number; value: number } | null>(null);

  useEffect(() => {
    const diff = balance - prev.current;
    prev.current = balance;
    if (diff === 0) return;
    setDelta((d) => ({ id: (d?.id ?? 0) + 1, value: diff }));
    retrigger(ref.current, diff > 0 ? 'sh-currency--gain' : 'sh-currency--spend');
    const t = window.setTimeout(() => setDelta(null), 1400);
    return () => window.clearTimeout(t);
  }, [balance]);

  return (
    <div
      ref={ref}
      data-juice="currency"
      title={`${CURRENCY_NAME} : ${balance}`}
      aria-label={`${balance} ${CURRENCY_NAME}`}
      className="sh-currency relative min-h-[44px] min-w-[80px] px-2.5 rounded-lg bg-slate-900/90 border border-amber-500/65 flex items-center justify-center gap-1 font-orbitron text-xs sm:text-sm font-bold text-[var(--amber-300)] sh-tabular"
    >
      <span>{formatCurrencyAmount(shown)}</span>
      {delta && (
        <span
          key={delta.id}
          aria-hidden="true"
          className={`sh-currency-delta ${delta.value > 0 ? 'text-emerald-300' : 'text-red-300'}`}
        >
          {delta.value > 0 ? '+' : '−'}
          {Math.abs(delta.value)}
        </span>
      )}
    </div>
  );
}
