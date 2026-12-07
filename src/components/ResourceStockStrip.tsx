import { LOOT_CATALOG } from '../game/lootCatalog';
import {
  RARITY_DEFS,
  RARITY_ORDER,
  totalsByRarity,
  type ResourceGain,
  type ResourceState,
} from '../game/resources';

/** Quatre cellules fixes (Basique → Légendaire) : stock total de ressources par rareté. */
export function ResourceStockStrip({ state }: { state: ResourceState }) {
  const totals = totalsByRarity(state);
  return (
    <section aria-label="Ressources par rareté" className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
          Ressources récupérées
        </h2>
        <span className="text-[11px] text-[var(--text-muted)]">Usage à venir</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {RARITY_ORDER.map((r) => {
          const def = RARITY_DEFS[r];
          return (
            <div
              key={r}
              title={`${def.label} : ${totals[r]}`}
              className={`min-h-[52px] px-2 py-1.5 rounded-lg bg-[var(--surface-panel)] border ${def.borderClass} flex flex-col justify-between min-w-0`}
            >
              <span className={`text-[11px] font-bold truncate ${def.textClass}`}>{def.label}</span>
              <span className="font-orbitron text-sm font-black sh-tabular text-[var(--text-primary)]">
                {totals[r]}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** Liste compacte des ressources gagnées (bilan de fin de contrat). */
export function ResourceGainList({ gains }: { gains: readonly ResourceGain[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {gains.map((g) => {
        const def = RARITY_DEFS[g.rarity];
        return (
          <li
            key={`${g.kind}:${g.rarity}`}
            className={`px-2 py-0.5 rounded-lg bg-slate-950 border ${def.borderClass} text-[11px]`}
          >
            <span className={`font-bold ${def.textClass}`}>{def.label}</span>{' '}
            <span className="text-[var(--text-secondary)]">{LOOT_CATALOG[g.kind].name}</span>{' '}
            <span className="sh-tabular font-bold text-[var(--text-primary)]">×{g.quantity}</span>
          </li>
        );
      })}
    </ul>
  );
}
