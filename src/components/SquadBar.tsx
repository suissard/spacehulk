import { getSelectedMarine } from '../game/board';
import { useGame } from '../hooks/useGame';
import { getTerminatorConfig } from '../paint/storage';
import { getMarineLoadoutId } from '../paint/terminatorSvg';
import { formatTabularCounter, getFixedApPipCount } from '../utils/layoutStability';
import {
  ROLE_WEAPON_ACCENT,
  formatMarineWeapon,
  getMarineStatusInfo,
  type MarineStatusTone,
} from '../utils/uxHelpers';
import { RoleWeaponIcon } from './RoleWeaponIcon';

const STATUS_BADGE_CLASSES: Record<MarineStatusTone, string> = {
  ready: 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)]',
  spent: 'bg-slate-900 border-[var(--border-subtle)] text-[var(--text-muted)]',
  jammed: 'bg-amber-950 border-amber-400 text-amber-200',
  overwatch: 'bg-sky-950 border-sky-400 text-sky-200',
  guard: 'bg-indigo-950 border-indigo-400 text-indigo-200',
  cat: 'bg-cyan-950 border-cyan-400 text-cyan-200',
};

export function SquadBar() {
  const { state, paintConfig, dispatch, pingMarineLocator } = useGame();
  const sel = getSelectedMarine(state);
  const statusInfo = getMarineStatusInfo(sel);
  const activePaint = getTerminatorConfig(paintConfig, sel?.code ?? 'L');
  const selLoadout = sel ? getMarineLoadoutId(sel) : 'SERGEANT_SWORD';

  const apCount = sel ? sel.ap : 4;
  const apPips = getFixedApPipCount(apCount, 4);
  const activeName = sel?.name ?? activePaint.name;
  const activeWeapon = sel ? formatMarineWeapon(sel) : 'Fulgurant';

  return (
    <section
      aria-label="Escouade Blood Angels"
      className="px-2.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] space-y-2"
    >
      {/* Fiche du Terminator actif avec hauteur et largeurs réservées */}
      <div className="min-h-[44px] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            className="w-8 h-8 rounded-md border-2 font-orbitron text-xs font-bold text-white flex items-center justify-center shrink-0 relative"
            style={{
              backgroundColor: activePaint.palette.tronc,
              borderColor: activePaint.palette.bordureEpauliereGauche,
            }}
          >
            <RoleWeaponIcon loadout={selLoadout} className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                title={activeName}
                className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] leading-tight truncate"
              >
                {activeName}
              </span>
              <span className="text-[10px] font-orbitron font-bold px-1 rounded bg-slate-800 border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                {sel?.code ?? 'L'}
              </span>
            </div>
            <div
              title={activeWeapon}
              className="text-xs font-semibold text-[var(--amber-300)] leading-tight truncate"
            >
              {activeWeapon}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            title={statusInfo.label}
            className={`min-w-[88px] max-w-[88px] text-center truncate text-[11px] px-1.5 py-0.5 rounded border font-bold tracking-wide ${STATUS_BADGE_CLASSES[statusInfo.tone]}`}
          >
            {statusInfo.shortIcon ? `${statusInfo.shortIcon} ` : ''}
            {statusInfo.label}
          </span>

          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-emerald-950/90 border border-emerald-500/70 min-h-[30px]"
            aria-label={`${apCount} points d'action restants`}
          >
            <span className="hidden sm:inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
              {Array.from({ length: apPips.total }).map((_, i) => (
                <span
                  key={i}
                  className={`w-1.5 h-3 rounded-xs ${
                    i < apPips.filled
                      ? apPips.overflow > 0
                        ? 'bg-amber-400'
                        : 'bg-emerald-400'
                      : 'bg-slate-700'
                  }`}
                />
              ))}
            </span>
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--auspex-300)] leading-none sh-tabular min-w-[4.5ch] text-right">
              {formatTabularCounter(apCount)} PA
            </span>
          </div>
        </div>
      </div>

      {/* Sélecteur rapide des Terminators déployés à hauteur fixe */}
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, state.marines.length || 5)}, minmax(0, 1fr))`,
        }}
        role="group"
        aria-label="Sélectionner un Terminator (touches 1 à 5, N / Maj+N)"
      >
        {state.marines.map((u, idx) => {
          const active = sel?.id === u.id;
          const uStatus = getMarineStatusInfo(u);
          const uLoadout = getMarineLoadoutId(u);
          const weaponAccent = ROLE_WEAPON_ACCENT[uLoadout];

          const ariaLabel = !u.alive
            ? `${u.name}, hors de combat`
            : `${u.name}, ${u.ap} PA${uStatus.label !== 'PRÊT' ? `, ${uStatus.label}` : ''}${
                active ? ', sélectionné' : ''
              }, raccourci ${idx + 1}`;

          const tooltip = !u.alive
            ? `${u.name} est hors de combat`
            : `Sélectionner et localiser ${u.name} (${formatMarineWeapon(u)}, ${u.ap} PA) [${idx + 1} · N / Maj+N]`;

          return (
            <button
              key={u.id}
              type="button"
              data-marine-chip={u.id}
              disabled={!u.alive}
              aria-pressed={active}
              aria-label={ariaLabel}
              data-tooltip={tooltip}
              onClick={() => {
                pingMarineLocator(u.id);
                if (!active) {
                  dispatch({ type: 'SELECT_MARINE', marineId: u.id });
                }
              }}
              className="squad-chip px-1.5 py-1 flex flex-col items-center justify-between gap-0.5 h-[54px]"
            >
              <div className="w-full flex items-center justify-between text-[11px] font-orbitron font-bold leading-none">
                <span className={!u.alive ? 'line-through' : ''}>{u.code}</span>
                <span
                  className={`sh-tabular min-w-[1.5ch] text-right ${
                    !u.alive
                      ? 'text-[var(--text-muted)]'
                      : u.ap > 0
                        ? 'text-[var(--auspex-400)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {u.alive ? formatTabularCounter(u.ap) : '☠'}
                </span>
              </div>

              <div className="w-full flex items-center justify-between leading-none pt-0.5">
                <span className={u.alive ? weaponAccent : 'text-[var(--text-muted)] opacity-45'}>
                  <RoleWeaponIcon loadout={uLoadout} className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </span>
                <span
                  className={`w-4 h-4 inline-flex items-center justify-center text-[11px] ${
                    u.jammed
                      ? 'text-amber-300 font-bold'
                      : u.overwatch
                        ? 'text-sky-300'
                        : u.guard
                          ? 'text-indigo-300'
                          : u.hasCat
                            ? 'text-cyan-300'
                            : 'text-[var(--text-muted)]'
                  }`}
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
