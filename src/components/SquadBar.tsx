import { getSelectedSalvager } from '../game/board';
import { getVisibleStatusBadges } from '../game/d100';
import { getSalvagerLootCount } from '../game/loot';
import { useGameDispatch, useGameState, usePlayerProfile, useUiOverlay } from '../hooks/useGame';
import { getSalvagerConfig } from '../paint/storage';
import { getSalvagerLoadoutId } from '../paint/salvagerSvg';
import { formatTabularCounter, getFixedApPipCount } from '../utils/layoutStability';
import {
  ROLE_WEAPON_ACCENT,
  formatSalvagerWeapon,
  getSalvagerStatusInfo,
  type SalvagerStatusTone,
} from '../utils/uxHelpers';
import { RoleWeaponIcon } from './RoleWeaponIcon';

const STATUS_BADGE_CLASSES: Record<SalvagerStatusTone, string> = {
  ready: 'bg-slate-800 border-[var(--border-default)] text-[var(--text-secondary)]',
  spent: 'bg-slate-900 border-[var(--border-subtle)] text-[var(--text-muted)]',
  jammed: 'bg-amber-950 border-amber-400 text-amber-200',
  overwatch: 'bg-sky-950 border-sky-400 text-sky-200',
  guard: 'bg-cyan-950 border-cyan-500 text-cyan-200',
  box: 'bg-cyan-950 border-cyan-400 text-cyan-200',
};

export function SquadBar() {
  const { state } = useGameState();
  const { paintConfig } = usePlayerProfile();
  const { dispatch } = useGameDispatch();
  const { pingSalvagerLocator, openUnitDetail } = useUiOverlay();
  const sel = getSelectedSalvager(state);
  const statusInfo = getSalvagerStatusInfo(sel);
  const activePaint = getSalvagerConfig(paintConfig, sel?.code ?? 'L');
  const selLoadout = sel ? getSalvagerLoadoutId(sel) : 'FOREMAN_CUTTER';
  const selD100Badges = sel ? getVisibleStatusBadges(sel.d100) : [];
  const selLootCount = getSalvagerLootCount(sel);

  const apCount = sel ? sel.ap : 4;
  const apPips = getFixedApPipCount(apCount, 4);
  const activeName = sel?.name ?? activePaint.name;
  const activeWeapon = sel ? formatSalvagerWeapon(sel) : 'Riveteuse Lourde';

  return (
    <section
      aria-label="Équipe de Ferrailleurs"
      className="px-2.5 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-panel)] space-y-2"
    >
      {/* Fiche du Ferrailleur actif avec hauteur et largeurs réservées */}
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
              <span className="text-[11px] font-orbitron font-bold px-1 rounded bg-slate-800 border border-[var(--border-subtle)] text-[var(--text-muted)] shrink-0">
                {sel?.code ?? 'L'}
              </span>
              {sel?.d100 && (
                <span
                  aria-label={`${Math.ceil(sel.d100.hp)} PV sur ${Math.ceil(sel.d100.maxHp)}`}
                  className="text-[11px] font-orbitron font-bold px-1.5 py-0.5 rounded bg-slate-900 border border-[var(--border-subtle)] text-emerald-300 shrink-0 sh-tabular"
                >
                  {Math.ceil(sel.d100.hp)}/{Math.ceil(sel.d100.maxHp)} PV
                </span>
              )}
              {selLootCount > 0 && (
                <span
                  title={`${selLootCount} objet(s) de butin porté(s)`}
                  className="text-[11px] font-orbitron font-bold px-1.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-500/70 text-emerald-200 shrink-0 sh-tabular"
                >
                  ◆ {selLootCount}
                </span>
              )}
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
          {sel && sel.alive && !state.gameOver && (
            <button
              type="button"
              onClick={() => openUnitDetail(sel.id)}
              aria-label={`Ouvrir la fiche détaillée de ${sel.name}`}
              data-tooltip={`Inspecter ${sel.name} (PV, blindage, armes, butin)`}
              className="hud-icon-btn text-xs font-orbitron font-bold"
            >
              <span aria-hidden="true">ⓘ</span>
            </button>
          )}
          <span
            title={statusInfo.label}
            className={`min-w-[82px] max-w-[88px] text-center truncate text-[11px] px-1.5 py-0.5 rounded border font-bold tracking-wide ${STATUS_BADGE_CLASSES[statusInfo.tone]}`}
          >
            {statusInfo.shortIcon ? `${statusInfo.shortIcon} ` : ''}
            {statusInfo.label}
          </span>

          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-md bg-cyan-950/90 border border-cyan-500/70 min-h-[30px]"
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
                        : 'bg-cyan-400'
                      : 'bg-slate-700'
                  }`}
                />
              ))}
            </span>
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--lidar-300)] leading-none sh-tabular min-w-[4.5ch] text-right">
              {formatTabularCounter(apCount)} PA
            </span>
          </div>
        </div>
      </div>

      {selD100Badges.length > 0 && (
        <div
          data-d100-statuses="true"
          className="flex flex-wrap items-center gap-1 pt-0.5 text-[11px]"
        >
          {selD100Badges.map((b) => (
            <span
              key={b.key}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900/90 border border-[var(--border-subtle)] text-[var(--text-primary)] whitespace-nowrap"
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: b.color }}
              />
              <span>
                {b.label}
                {b.remainingTurns !== null ? ` (${b.remainingTurns}t)` : ''}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Sélecteur rapide des Ferrailleurs déployés à hauteur fixe */}
      <div
        className="grid gap-1.5"
        style={{
          gridTemplateColumns: `repeat(${Math.max(1, state.salvagers.length || 5)}, minmax(0, 1fr))`,
        }}
        role="group"
        aria-label="Sélectionner un Ferrailleur (touches 1 à 5, N / Maj+N)"
      >
        {state.salvagers.map((u, idx) => {
          const active = sel?.id === u.id;
          const uStatus = getSalvagerStatusInfo(u);
          const uLoadout = getSalvagerLoadoutId(u);
          const weaponAccent = ROLE_WEAPON_ACCENT[uLoadout];
          const uD100Badges = u.alive ? getVisibleStatusBadges(u.d100) : [];
          const d100LabelSuffix =
            uD100Badges.length > 0 ? `, ${uD100Badges.map((b) => b.label).join(', ')}` : '';

          const ariaLabel = !u.alive
            ? `${u.name}, hors de combat`
            : `${u.name}, ${u.ap} PA${uStatus.label !== 'PRÊT' ? `, ${uStatus.label}` : ''}${d100LabelSuffix}${
                active ? ', sélectionné' : ''
              }, raccourci ${idx + 1}`;

          const tooltip = !u.alive
            ? `${u.name} est hors de combat`
            : `Sélectionner et localiser ${u.name} (${formatSalvagerWeapon(u)}, ${u.ap} PA) [${idx + 1} · N / Maj+N]`;

          return (
            <button
              key={u.id}
              type="button"
              data-salvager-chip={u.id}
              disabled={!u.alive}
              aria-pressed={active}
              aria-label={ariaLabel}
              data-tooltip={tooltip}
              onClick={() => {
                pingSalvagerLocator(u.id);
                if (!active) {
                  dispatch({ type: 'SELECT_SALVAGER', salvagerId: u.id });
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
                        ? 'text-[var(--lidar-400)]'
                        : 'text-[var(--text-muted)]'
                  }`}
                >
                  {u.alive ? formatTabularCounter(u.ap) : '✕'}
                </span>
              </div>

              <div className="w-full flex items-center justify-between leading-none pt-0.5">
                <span className={u.alive ? weaponAccent : 'text-[var(--text-muted)] opacity-45'}>
                  <RoleWeaponIcon loadout={uLoadout} className="w-4 h-4 sm:w-[18px] sm:h-[18px]" />
                </span>
                <span className="inline-flex items-center gap-0.5">
                  {u.alive && getSalvagerLootCount(u) > 0 && (
                    <span
                      aria-hidden="true"
                      className="text-[11px] font-bold text-emerald-300"
                      title={`${getSalvagerLootCount(u)} butin(s)`}
                    >
                      ◆
                    </span>
                  )}
                  {uD100Badges.length > 0 && (
                    <span
                      aria-hidden="true"
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: uD100Badges[0].color }}
                    />
                  )}
                  <span
                    className={`w-4 h-4 inline-flex items-center justify-center text-[11px] ${
                      u.jammed
                        ? 'text-amber-300 font-bold'
                        : u.overwatch
                          ? 'text-sky-300'
                          : u.guard
                            ? 'text-cyan-300'
                            : u.hasBlackBox
                              ? 'text-cyan-300'
                              : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {u.alive ? uStatus.shortIcon || (u.ap > 0 ? '●' : '○') : '—'}
                  </span>
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
