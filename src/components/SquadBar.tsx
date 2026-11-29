import { getSelectedMarine } from '../game/board';
import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { formatMarineWeapon, getMarineStatusInfo, type MarineStatusTone } from '../utils/uxHelpers';

const STATUS_BADGE_CLASSES: Record<MarineStatusTone, string> = {
  ready: 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)]',
  spent: 'bg-slate-900 border-[var(--border-subtle)] text-[var(--text-muted)]',
  jammed: 'bg-amber-950 border-amber-400 text-amber-200',
  overwatch: 'bg-sky-950 border-sky-400 text-sky-200',
  guard: 'bg-indigo-950 border-indigo-400 text-indigo-200',
  cat: 'bg-cyan-950 border-cyan-400 text-cyan-200',
};

export function SquadBar() {
  const { state, paintConfig, dispatch } = useGame();
  const sel = getSelectedMarine(state);
  const statusInfo = getMarineStatusInfo(sel);
  const activePaint = getTerminatorConfig(paintConfig, sel?.code ?? 'L');

  const apCount = sel ? sel.ap : 4;
  const pipSlots = Math.max(4, apCount);

  return (
    <section
      aria-label="Escouade Blood Angels"
      className="px-2.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] space-y-2"
    >
      {/* Fiche du Terminator actif */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-md border-2 font-orbitron text-xs font-bold text-white flex items-center justify-center shrink-0"
            style={{
              backgroundColor: activePaint.palette.tronc,
              borderColor: activePaint.palette.bordureEpauliereGauche,
            }}
          >
            {sel?.code ?? 'L'}
          </span>
          <div className="min-w-0">
            <div className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-tight truncate">
              {sel?.name ?? activePaint.name}
            </div>
            <div className="text-xs font-semibold text-[var(--amber-300)] leading-tight truncate">
              {sel ? formatMarineWeapon(sel) : 'Fulgurant'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className={`text-[11px] px-2 py-0.5 rounded border font-bold tracking-wide ${STATUS_BADGE_CLASSES[statusInfo.tone]}`}
          >
            {statusInfo.shortIcon ? `${statusInfo.shortIcon} ` : ''}
            {statusInfo.label}
          </span>

          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-950/90 border border-emerald-500/70"
            aria-label={`${apCount} points d'action restants`}
          >
            <span className="hidden sm:inline-flex items-center gap-0.5" aria-hidden="true">
              {Array.from({ length: Math.min(6, pipSlots) }).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-3 rounded-xs ${
                    i < apCount ? 'bg-emerald-400' : 'bg-slate-700'
                  }`}
                />
              ))}
            </span>
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--auspex-300)] leading-none">
              {apCount} PA
            </span>
          </div>
        </div>
      </div>

      {/* Sélecteur rapide des Terminators déployés (1 à 5, cibles >= 44px) */}
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, state.marines.length || 5)}, minmax(0, 1fr))`,
        }}
        role="group"
        aria-label="Sélectionner un Terminator"
      >
        {state.marines.map((u, idx) => {
          const active = sel?.id === u.id;
          const uStatus = getMarineStatusInfo(u);
          const ariaLabel = !u.alive
            ? `${u.name}, hors de combat`
            : `${u.name}, ${u.ap} PA${uStatus.label !== 'PRÊT' ? `, ${uStatus.label}` : ''}${
                active ? ', sélectionné' : ''
              }`;

          const tooltip = !u.alive
            ? `${u.name} est hors de combat`
            : `Sélectionner ${u.name} (${formatMarineWeapon(u)}, ${u.ap} PA restants) [${idx + 1}]`;

          return (
            <button
              key={u.id}
              type="button"
              disabled={!u.alive}
              aria-pressed={active}
              aria-label={ariaLabel}
              data-tooltip={tooltip}
              onClick={() => dispatch({ type: 'SELECT_MARINE', marineId: u.id })}
              className="squad-chip px-1.5 py-1 flex flex-col items-center justify-center gap-0.5"
            >
              <div className="w-full flex items-center justify-between text-xs font-orbitron font-bold leading-none">
                <span className={!u.alive ? 'line-through' : ''}>{u.code}</span>
                <span
                  className={
                    !u.alive
                      ? 'text-[var(--text-muted)]'
                      : u.ap > 0
                        ? 'text-[var(--auspex-400)]'
                        : 'text-[var(--text-muted)]'
                  }
                >
                  {u.alive ? u.ap : '☠'}
                </span>
              </div>
              <div className="w-full flex items-center justify-between text-[11px] leading-none">
                <span className="hidden lg:inline text-[var(--text-muted)]">{idx + 1}</span>
                <span
                  className={
                    u.jammed
                      ? 'text-amber-300 font-bold'
                      : u.overwatch
                        ? 'text-sky-300'
                        : u.guard
                          ? 'text-indigo-300'
                          : u.hasCat
                            ? 'text-cyan-300'
                            : 'text-[var(--text-muted)]'
                  }
                >
                  {u.alive ? uStatus.shortIcon || (u.ap > 0 ? '●' : '○') : '—'}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
