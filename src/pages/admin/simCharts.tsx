/**
 * Graphiques du banc de simulation (HTML/SVG, sans dépendance).
 *
 * Couleurs : palette catégorielle validée sur le fond des panneaux (#16191d) pour les
 * variantes ; couleurs d'état réservées aux issues (victoire / défaite / interrompue),
 * toujours accompagnées d'un libellé.
 */
import type { ReactNode } from 'react';
import { useChartTip, type ChartTip } from './chartTip';
import type { RateWithCi } from '../../game/sim/aggregate';
import { pct } from './adminFormat';
import { OUTCOME_COLORS } from './simChartColors';

const ACCENT = 'var(--amber-400)';
const TRACK = 'rgba(148, 163, 184, 0.12)';

// ---------------------------------------------------------------------------
// Infobulle
// ---------------------------------------------------------------------------

/** Infobulle positionnée dans le conteneur du graphique. */
export function TipLayer({ tip, width }: { tip: ChartTip | null; width: number }) {
  if (!tip) return null;
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 max-w-[260px] rounded-lg border border-[var(--border-default)] bg-[var(--surface-elevated)] px-2 py-1.5 text-[11px] leading-snug text-[var(--text-primary)] shadow-lg sh-tabular"
      style={{
        left: tip.x + 12,
        top: tip.y + 12,
        transform: tip.x > width * 0.6 ? 'translateX(-110%)' : undefined,
      }}
    >
      {tip.content}
    </div>
  );
}

function useTip() {
  const { ref, tip, show, hide } = useChartTip();
  const layer = <TipLayer tip={tip} width={ref.current?.clientWidth ?? 0} />;
  return { ref, show, hide, layer };
}

function Swatch({ color }: { color: string }) {
  return (
    <span
      aria-hidden
      className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm"
      style={{ background: color }}
    />
  );
}

export function Legend({ items }: { items: readonly { label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--text-secondary)]">
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          <Swatch color={it.color} />
          {it.label}
        </li>
      ))}
    </ul>
  );
}

function ChartFrame({
  title,
  subtitle,
  legend,
  children,
}: {
  title: string;
  subtitle?: string;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="space-y-2 min-w-0">
      <figcaption>
        <div className="text-xs font-semibold text-[var(--text-primary)]">{title}</div>
        {subtitle && <div className="text-[11px] text-[var(--text-muted)]">{subtitle}</div>}
      </figcaption>
      {legend}
      {children}
    </figure>
  );
}

// ---------------------------------------------------------------------------
// Barre d'issues (100 % empilée)
// ---------------------------------------------------------------------------

export function OutcomeBar({
  victory,
  failedExtracted = 0,
  defeat,
  aborted,
}: {
  victory: number;
  failedExtracted?: number;
  defeat: number;
  aborted: number;
}) {
  const { ref, show, hide, layer } = useTip();
  const total = victory + failedExtracted + defeat + aborted || 1;
  const parts = [
    { key: 'victory', label: 'Victoires', value: victory, color: OUTCOME_COLORS.victory },
    {
      key: 'failedExtracted',
      label: 'Échecs extraits',
      value: failedExtracted,
      color: OUTCOME_COLORS.failedExtracted,
    },
    { key: 'defeat', label: 'Défaites', value: defeat, color: OUTCOME_COLORS.defeat },
    { key: 'aborted', label: 'Interrompues', value: aborted, color: OUTCOME_COLORS.aborted },
  ].filter((p) => p.value > 0);
  return (
    <div ref={ref} className="relative space-y-1.5">
      <div className="flex h-4 gap-[2px] overflow-hidden rounded" role="img" aria-label="Issues">
        {parts.map((p) => (
          <div
            key={p.key}
            className="h-full first:rounded-l last:rounded-r"
            style={{ width: `${(p.value / total) * 100}%`, background: p.color }}
            onMouseMove={(e) => show(e, `${p.label} : ${p.value} (${pct(p.value / total, 1)})`)}
            onMouseLeave={hide}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 text-[11px] text-[var(--text-secondary)] sh-tabular">
        {parts.map((p) => (
          <li key={p.key} className="inline-flex items-center gap-1.5">
            <Swatch color={p.color} />
            {p.label} <span className="text-[var(--text-primary)]">{p.value}</span>
            <span className="text-[var(--text-muted)]">({pct(p.value / total)})</span>
          </li>
        ))}
      </ul>
      {layer}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Taux avec intervalle de confiance (barres horizontales + moustaches)
// ---------------------------------------------------------------------------

export interface RateRow {
  key: string;
  label: string;
  rate: RateWithCi;
  color?: string;
  /** Ligne secondaire de l'infobulle. */
  detail?: string;
}

export function RateChart({
  title,
  subtitle,
  rows,
  legend,
  emptyLabel = 'Aucune donnée.',
}: {
  title: string;
  subtitle?: string;
  rows: readonly RateRow[];
  legend?: ReactNode;
  emptyLabel?: string;
}) {
  const { ref, show, hide, layer } = useTip();
  return (
    <ChartFrame title={title} subtitle={subtitle} legend={legend}>
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">{emptyLabel}</p>
      ) : (
        <div ref={ref} className="relative">
          <div className="space-y-1">
            {rows.map((r) => (
              <div
                key={r.key}
                className="grid grid-cols-[minmax(0,6.5rem)_1fr_4rem] sm:grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-2 rounded px-1 hover:bg-white/[0.03]"
                onMouseMove={(e) =>
                  show(
                    e,
                    <>
                      <div className="font-semibold">{r.label}</div>
                      <div>
                        {pct(r.rate.rate, 1)} · IC 95 % {pct(r.rate.low)}–{pct(r.rate.high)}
                      </div>
                      <div className="text-[var(--text-muted)]">
                        {r.rate.successes}/{r.rate.n}
                        {r.detail ? ` · ${r.detail}` : ''}
                      </div>
                    </>,
                  )
                }
                onMouseLeave={hide}
              >
                <span className="truncate text-[11px] text-[var(--text-secondary)]" title={r.label}>
                  {r.label}
                </span>
                <div className="relative h-3.5 rounded-sm" style={{ background: TRACK }}>
                  {[25, 50, 75].map((g) => (
                    <span
                      key={g}
                      aria-hidden
                      className="absolute top-0 h-full w-px bg-white/10"
                      style={{ left: `${g}%` }}
                    />
                  ))}
                  <div
                    className="absolute left-0 top-0 h-full rounded-r"
                    style={{
                      width: `${r.rate.rate * 100}%`,
                      background: r.color ?? ACCENT,
                      opacity: 0.9,
                    }}
                  />
                  {r.rate.n > 0 && (
                    <span
                      aria-hidden
                      className="absolute top-1/2 h-[2px] -translate-y-1/2 bg-[var(--text-primary)]/80"
                      style={{
                        left: `${r.rate.low * 100}%`,
                        width: `${Math.max(0.5, (r.rate.high - r.rate.low) * 100)}%`,
                      }}
                    >
                      <span className="absolute -left-px -top-[3px] h-2 w-[2px] bg-[var(--text-primary)]/80" />
                      <span className="absolute -right-px -top-[3px] h-2 w-[2px] bg-[var(--text-primary)]/80" />
                    </span>
                  )}
                </div>
                <span className="text-right text-[11px] text-[var(--text-primary)] sh-tabular">
                  {pct(r.rate.rate)}
                  <span className="text-[var(--text-muted)]"> · {r.rate.n}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-[minmax(0,6.5rem)_1fr_4rem] sm:grid-cols-[minmax(0,9rem)_1fr_4.5rem] gap-2 px-1 pt-1 text-[10px] text-[var(--text-muted)] sh-tabular">
            <span />
            <div className="flex justify-between">
              <span>0 %</span>
              <span>50 %</span>
              <span>100 %</span>
            </div>
            <span className="text-right">taux · n</span>
          </div>
          {layer}
        </div>
      )}
    </ChartFrame>
  );
}

// ---------------------------------------------------------------------------
// Barres horizontales simples
// ---------------------------------------------------------------------------

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Texte affiché à droite de la barre. */
  display: string;
  color?: string;
  tooltip?: ReactNode;
}

export function HBarChart({
  title,
  subtitle,
  rows,
  max,
  legend,
  emptyLabel = 'Aucune donnée.',
}: {
  title: string;
  subtitle?: string;
  rows: readonly BarRow[];
  /** Échelle (défaut : plus grande valeur). */
  max?: number;
  legend?: ReactNode;
  emptyLabel?: string;
}) {
  const { ref, show, hide, layer } = useTip();
  const top = max ?? Math.max(0, ...rows.map((r) => r.value));
  return (
    <ChartFrame title={title} subtitle={subtitle} legend={legend}>
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">{emptyLabel}</p>
      ) : (
        <div ref={ref} className="relative space-y-1">
          {rows.map((r) => (
            <div
              key={r.key}
              className="grid grid-cols-[minmax(0,6.5rem)_1fr_4rem] sm:grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-2 rounded px-1 hover:bg-white/[0.03]"
              onMouseMove={(e) =>
                show(
                  e,
                  r.tooltip ?? (
                    <>
                      <div className="font-semibold">{r.label}</div>
                      <div>{r.display}</div>
                    </>
                  ),
                )
              }
              onMouseLeave={hide}
            >
              <span className="truncate text-[11px] text-[var(--text-secondary)]" title={r.label}>
                {r.label}
              </span>
              <div className="h-3.5 rounded-sm" style={{ background: TRACK }}>
                <div
                  className="h-full rounded-r"
                  style={{
                    width: `${top > 0 ? Math.max(0, (r.value / top) * 100) : 0}%`,
                    background: r.color ?? ACCENT,
                    opacity: 0.9,
                  }}
                />
              </div>
              <span className="text-right text-[11px] text-[var(--text-primary)] sh-tabular">
                {r.display}
              </span>
            </div>
          ))}
          {layer}
        </div>
      )}
    </ChartFrame>
  );
}

// ---------------------------------------------------------------------------
// Barres horizontales empilées (deux segments : partie / reste)
// ---------------------------------------------------------------------------

export interface SplitRow {
  key: string;
  label: string;
  part: number;
  total: number;
  display: string;
  tooltip?: ReactNode;
}

export function SplitBarChart({
  title,
  subtitle,
  rows,
  partLabel,
  restLabel,
  partColor = ACCENT,
  restColor = '#475569',
}: {
  title: string;
  subtitle?: string;
  rows: readonly SplitRow[];
  partLabel: string;
  restLabel: string;
  partColor?: string;
  restColor?: string;
}) {
  const { ref, show, hide, layer } = useTip();
  const top = Math.max(0, ...rows.map((r) => r.total));
  return (
    <ChartFrame
      title={title}
      subtitle={subtitle}
      legend={
        <Legend
          items={[
            { label: partLabel, color: partColor },
            { label: restLabel, color: restColor },
          ]}
        />
      }
    >
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">Aucune donnée.</p>
      ) : (
        <div ref={ref} className="relative space-y-1">
          {rows.map((r) => {
            const rest = Math.max(0, r.total - r.part);
            return (
              <div
                key={r.key}
                className="grid grid-cols-[minmax(0,6.5rem)_1fr_4rem] sm:grid-cols-[minmax(0,9rem)_1fr_4.5rem] items-center gap-2 rounded px-1 hover:bg-white/[0.03]"
                onMouseMove={(e) =>
                  show(
                    e,
                    r.tooltip ?? (
                      <>
                        <div className="font-semibold">{r.label}</div>
                        <div>
                          {partLabel} : {r.part} · {restLabel} : {rest}
                        </div>
                      </>
                    ),
                  )
                }
                onMouseLeave={hide}
              >
                <span className="truncate text-[11px] text-[var(--text-secondary)]" title={r.label}>
                  {r.label}
                </span>
                <div className="flex h-3.5 gap-[2px]">
                  {r.part > 0 && (
                    <div
                      className="h-full rounded-l-sm"
                      style={{ width: `${(r.part / top) * 100}%`, background: partColor }}
                    />
                  )}
                  {rest > 0 && (
                    <div
                      className="h-full rounded-r"
                      style={{ width: `${(rest / top) * 100}%`, background: restColor }}
                    />
                  )}
                </div>
                <span className="text-right text-[11px] text-[var(--text-primary)] sh-tabular">
                  {r.display}
                </span>
              </div>
            );
          })}
          {layer}
        </div>
      )}
    </ChartFrame>
  );
}

// ---------------------------------------------------------------------------
// Histogramme des durées, empilé par issue
// ---------------------------------------------------------------------------

export function TurnsHistogram({
  victory,
  defeat,
}: {
  victory: readonly number[];
  defeat: readonly number[];
}) {
  const { ref, show, hide, layer } = useTip();
  const len = Math.max(victory.length, defeat.length);
  // Ignore les tours de tête sans aucune partie (une partie dure au moins quelques tours).
  let first = 0;
  while (first < len - 1 && !(victory[first] || defeat[first])) first++;
  const turns = Array.from({ length: len - first }, (_, i) => i + first);
  const totals = turns.map((t) => (victory[t] ?? 0) + (defeat[t] ?? 0));
  const max = Math.max(1, ...totals);
  const H = 120;
  const tickEvery = turns.length > 24 ? 5 : turns.length > 12 ? 2 : 1;
  return (
    <ChartFrame
      title="Durée des parties"
      subtitle="Nombre de parties terminées par tour de fin"
      legend={
        <Legend
          items={[
            { label: 'Victoires', color: OUTCOME_COLORS.victory },
            { label: 'Défaites', color: OUTCOME_COLORS.defeat },
          ]}
        />
      }
    >
      <div ref={ref} className="relative">
        <div className="flex gap-1">
          <div
            className="flex flex-col justify-between text-right text-[10px] text-[var(--text-muted)] sh-tabular"
            style={{ height: H }}
          >
            <span>{max}</span>
            <span>{Math.round(max / 2)}</span>
            <span>0</span>
          </div>
          <div className="relative flex-1">
            <div
              aria-hidden
              className="absolute inset-x-0 border-t border-dashed border-white/10"
              style={{ top: H / 2 }}
            />
            <div
              className="flex items-end gap-[2px] border-b border-[var(--border-default)]"
              style={{ height: H }}
            >
              {turns.map((t, i) => {
                const v = victory[t] ?? 0;
                const d = defeat[t] ?? 0;
                return (
                  <div
                    key={t}
                    className="flex h-full flex-1 flex-col justify-end hover:bg-white/[0.04]"
                    onMouseMove={(e) =>
                      show(
                        e,
                        <>
                          <div className="font-semibold">Fin au tour {t}</div>
                          <div>
                            {v} victoire(s) · {d} défaite(s)
                          </div>
                        </>,
                      )
                    }
                    onMouseLeave={hide}
                  >
                    {d > 0 && (
                      <div
                        className="rounded-t-[3px]"
                        style={{ height: (d / max) * H, background: OUTCOME_COLORS.defeat }}
                      />
                    )}
                    {v > 0 && (
                      <div
                        className={d > 0 ? 'mt-[2px]' : 'rounded-t-[3px]'}
                        style={{ height: (v / max) * H, background: OUTCOME_COLORS.victory }}
                      />
                    )}
                    <span className="sr-only">{`${totals[i]} parties au tour ${t}`}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex gap-[2px] pt-0.5 text-[10px] text-[var(--text-muted)] sh-tabular">
              {turns.map((t) => (
                <span key={t} className="flex-1 text-center">
                  {(t - first) % tickEvery === 0 ? t : ''}
                </span>
              ))}
            </div>
          </div>
        </div>
        {layer}
      </div>
    </ChartFrame>
  );
}

/** Tableau repliable sous un graphique (vue accessible, valeurs exactes). */
export function TableToggle({ children }: { children: ReactNode }) {
  return (
    <details className="group">
      <summary className="flex min-h-[44px] cursor-pointer select-none items-center text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)]">
        Voir le tableau
      </summary>
      <div className="pt-2">{children}</div>
    </details>
  );
}
