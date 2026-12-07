import { useState } from 'react';
import { ArmorArmory } from '../ArmorArmory';
import { CurrencyCounter } from '../CurrencyCounter';
import { KitArmory } from '../KitArmory';
import { ARMOR_KIT_CATALOG, armorCount } from '../../economy/armors';
import { KIT_CATALOG, kitCount } from '../../economy/kits';
import { useEconomy } from '../../hooks/useGame';

export type SupplyTab = 'dotations' | 'armures';

/** Ancre de défilement utilisée par les boutons « Acheter » de l'Escouade. */
export const SQUAD_SUPPLY_SECTION_ID = 'escouade-ravitaillement';

export interface SquadSupplySectionProps {
  tab: SupplyTab;
  onTabChange: (tab: SupplyTab) => void;
}

const TABS: readonly { id: SupplyTab; label: string; icon: string }[] = [
  { id: 'dotations', label: 'Dotations', icon: '🔫' },
  { id: 'armures', label: 'Armures', icon: '🛡️' },
];

/**
 * Ravitaillement : achat des armures et dotations consommables directement dans
 * l'Escouade, là où on les assigne. Le brouillon d'équipe en cours n'est pas perdu.
 */
export function SquadSupplySection({ tab, onTabChange }: SquadSupplySectionProps) {
  const { economy, kitStock, armorStock } = useEconomy();
  const [feedback, setFeedback] = useState<{
    text: string;
    tone: 'neutral' | 'success' | 'warn';
  } | null>(null);

  const totalKits = KIT_CATALOG.reduce((sum, k) => sum + kitCount(kitStock, k.loadoutId), 0);
  const totalArmors = ARMOR_KIT_CATALOG.reduce(
    (sum, a) => sum + armorCount(armorStock, a.armorId),
    0,
  );
  const onFeedback = (text: string, tone: 'neutral' | 'success' | 'warn') =>
    setFeedback({ text, tone });

  return (
    <section
      id={SQUAD_SUPPLY_SECTION_ID}
      aria-label="Ravitaillement : armures et dotations"
      className="space-y-2.5 scroll-mt-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <h2 className="text-xs sm:text-sm font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider">
            4. Ravitaillement
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Dotations et armures consommées au déploiement. Achetez ici sans quitter l’escouade.
          </p>
        </div>
        <CurrencyCounter balance={economy.balance} />
      </div>

      <div
        role="tablist"
        aria-label="Catégories de ravitaillement"
        className="grid grid-cols-2 gap-1.5"
      >
        {TABS.map((t) => {
          const active = t.id === tab;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                onTabChange(t.id);
                setFeedback(null);
              }}
              className={`min-h-[44px] px-3 rounded-lg border font-orbitron text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                active
                  ? 'bg-amber-950/85 border-amber-400 text-white shadow'
                  : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
              }`}
            >
              <span aria-hidden="true">{t.icon}</span>
              <span>{t.label}</span>
              <span className="text-[11px] opacity-85 sh-tabular">
                (×{t.id === 'dotations' ? totalKits : totalArmors})
              </span>
            </button>
          );
        })}
      </div>

      <div
        role="status"
        aria-live="polite"
        className={`min-h-[42px] px-3 py-2 rounded-lg border text-xs font-semibold flex items-center ${
          feedback?.tone === 'success'
            ? 'bg-cyan-950/85 border-cyan-500/70 text-cyan-100'
            : feedback?.tone === 'warn'
              ? 'bg-amber-950/85 border-amber-400/70 text-amber-100'
              : 'bg-slate-900/90 border-[var(--border-subtle)] text-[var(--text-secondary)]'
        }`}
      >
        <span className="leading-snug break-words">
          {feedback?.text ??
            (tab === 'armures'
              ? 'Touchez un châssis pour voir ses caractéristiques complètes et l’acheter.'
              : 'Touchez une arme pour voir ses statistiques complètes et acheter des dotations.')}
        </span>
      </div>

      {tab === 'armures' ? (
        <ArmorArmory onFeedback={onFeedback} />
      ) : (
        <KitArmory onFeedback={onFeedback} />
      )}
    </section>
  );
}
