import { ArchivesTabs } from '../components/ArchivesTabs';
import { LOOT_CATALOG, LOOT_KINDS } from '../game/lootCatalog';
import { formatSeedLabel, getProceduralMission } from '../game/missions';
import { RARITY_DEFS, RARITY_ORDER, totalsByRarity } from '../game/resources';
import { CURRENCY_NAME } from '../game/shop';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE } from '../game/unlocks';
import { MAX_VETERAN_LEVEL, describeVeteranBonus, getNextVeteranThreshold } from '../game/veterans';
import { useEconomy, usePlayerProfile } from '../hooks/useGame';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import {
  formatCompletionDate,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  listContractRecords,
} from '../utils/progression';

export interface CareerPageProps {
  inModal?: boolean;
}

const RECORDS_SHOWN = 12;

/** Onglet Carrière des Archives : tout ce qui mesure la progression du joueur, au même endroit. */
export function CareerPage({ inModal = false }: CareerPageProps) {
  const { progression, veteranState, resourceState } = usePlayerProfile();
  const { economy, unlockedLoadouts } = useEconomy();

  const records = listContractRecords(progression);
  const nextThreshold = getNextVeteranThreshold(veteranState.baseLevel);
  const veteranPct = nextThreshold
    ? Math.min(100, Math.round((veteranState.totalData / nextThreshold) * 100))
    : 100;
  const rarityTotals = totalsByRarity(resourceState);

  const summary = [
    {
      label: 'Contrats remplis',
      value: formatTabularCounter(getCompletedLevelsCount(progression)),
    },
    {
      label: 'Formation',
      value: formatTabularCounter(
        getCompletedTutorialsCount(progression),
        TUTORIAL_MISSIONS.length,
      ),
    },
    {
      label: 'Équipements',
      value: formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length),
    },
    { label: `${CURRENCY_NAME} cumulés`, value: formatCurrencyAmount(economy.totalEarned) },
  ];

  return (
    <div
      className={
        inModal
          ? 'p-3 sm:p-4 overflow-y-auto space-y-4 flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-3.5 sm:p-5 space-y-4 shadow-xl'
      }
    >
      <ArchivesTabs inModal={inModal} />

      <section aria-label="Synthèse de carrière" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {summary.map((s) => (
          <div
            key={s.label}
            className="min-h-[64px] p-2.5 rounded-xl bg-slate-950/80 border border-[var(--border-default)] flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              {s.label}
            </span>
            <span className="font-orbitron text-base font-black sh-tabular text-[var(--text-primary)]">
              {s.value}
            </span>
          </div>
        ))}
      </section>

      <section
        aria-labelledby="career-veterans"
        className="p-3 rounded-xl bg-slate-950/80 border border-cyan-700/50 space-y-2"
      >
        <div className="flex items-baseline justify-between gap-2 flex-wrap">
          <h2
            id="career-veterans"
            className="font-orbitron text-xs font-bold uppercase tracking-wider text-cyan-300"
          >
            📡 Vétérans — niveau de base {veteranState.baseLevel}/{MAX_VETERAN_LEVEL}
          </h2>
          <span className="text-[11px] text-[var(--text-muted)] sh-tabular">
            {veteranState.totalData} données
            {nextThreshold
              ? ` / ${nextThreshold} pour le niveau ${veteranState.baseLevel + 1}`
              : ' · niveau maximal'}
          </span>
        </div>
        <div className="h-2 rounded-full bg-slate-900 overflow-hidden border border-slate-800">
          <div className="h-full bg-cyan-400" style={{ width: `${veteranPct}%` }} />
        </div>
        <p className="text-xs text-[var(--text-secondary)]">
          {describeVeteranBonus(veteranState.baseLevel)}.
        </p>
      </section>

      <section
        aria-labelledby="career-resources"
        className="p-3 rounded-xl bg-slate-950/80 border border-purple-700/50 space-y-2"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2
            id="career-resources"
            className="font-orbitron text-xs font-bold uppercase tracking-wider text-purple-300"
          >
            🧪 Ressources récupérées
          </h2>
          <span className="text-[11px] text-[var(--text-muted)]">Usage à venir</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs sh-tabular">
            <thead>
              <tr className="text-[var(--text-muted)]">
                <th scope="col" className="text-left font-semibold py-1">
                  Ressource
                </th>
                {RARITY_ORDER.map((r) => (
                  <th
                    key={r}
                    scope="col"
                    className={`text-right font-bold py-1 px-1 ${RARITY_DEFS[r].textClass}`}
                  >
                    {RARITY_DEFS[r].label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {LOOT_KINDS.map((kind) => (
                <tr key={kind} className="border-t border-[var(--border-subtle)]">
                  <th
                    scope="row"
                    className="text-left font-semibold text-[var(--text-secondary)] py-1"
                  >
                    {LOOT_CATALOG[kind].name}
                  </th>
                  {RARITY_ORDER.map((r) => (
                    <td key={r} className="text-right px-1 text-[var(--text-primary)]">
                      {resourceState.stock[kind][r]}
                    </td>
                  ))}
                </tr>
              ))}
              <tr className="border-t border-[var(--border-default)] font-bold">
                <th scope="row" className="text-left text-[var(--text-muted)] py-1">
                  Total
                </th>
                {RARITY_ORDER.map((r) => (
                  <td key={r} className={`text-right px-1 ${RARITY_DEFS[r].textClass}`}>
                    {rarityTotals[r]}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="career-records" className="space-y-2">
        <h2
          id="career-records"
          className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-300)]"
        >
          🏆 Records des contrats ({records.length})
        </h2>
        {records.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">Aucun contrat rempli pour l’instant.</p>
        ) : (
          <ul className="space-y-1.5">
            {records.slice(0, RECORDS_SHOWN).map(({ missionNumber, record }) => {
              const mission = getProceduralMission(missionNumber);
              return (
                <li
                  key={missionNumber}
                  className="p-2 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-orbitron font-bold text-[var(--text-primary)] break-words">
                      {mission.title}{' '}
                      <span className="text-[11px] font-normal text-[var(--text-muted)]">
                        ({formatSeedLabel(missionNumber)})
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] sh-tabular">
                      {record.completions}× · {formatCompletionDate(record.lastCompletedAt)}
                    </div>
                  </div>
                  <div className="text-right text-[11px] text-cyan-200 sh-tabular shrink-0">
                    {record.bestTurns} tours · {record.bestKills} Sporulés
                    <br />
                    {record.bestSalvagersAlive} survivant{record.bestSalvagersAlive > 1 ? 's' : ''}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {records.length > RECORDS_SHOWN && (
          <p className="text-[11px] text-[var(--text-muted)]">
            {records.length - RECORDS_SHOWN} contrats plus anciens non affichés.
          </p>
        )}
      </section>
    </div>
  );
}
