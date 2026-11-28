import { useGame } from '../hooks/useGame';
import { getObjectiveSummary } from '../utils/uxHelpers';

export function Hud() {
  const {
    state,
    audioEnabled,
    dispatch,
    toggleAudio,
    openMissions,
    openPaint,
    openRules,
    openLog,
    paused,
    togglePause,
    aiSpeed,
    cycleAiSpeed,
    skippingAi,
    skipAiTurn,
    abandonMission,
  } = useGame();

  const inPlay = state.started && (state.phase === 'MARINES' || state.phase === 'STEALERS');

  const objText = getObjectiveSummary(state);

  const mins = Math.floor(state.timeLeft / 60);
  const secs = state.timeLeft % 60;
  const timerLabel = state.timerEnabled
    ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : '∞';
  const timerUrgent = state.timerEnabled && state.timeLeft <= 30 && state.phase === 'MARINES';

  const phaseMeta =
    state.phase === 'STEALERS'
      ? {
          label: 'TOUR XENOS',
          shortLabel: 'XENOS',
          cls: 'bg-purple-950/90 border-purple-400 text-purple-100',
        }
      : state.phase === 'GAMEOVER'
        ? {
            label: state.gameOver?.victory ? 'VICTOIRE' : 'DÉFAITE',
            shortLabel: state.gameOver?.victory ? 'VICTOIRE' : 'DÉFAITE',
            cls: state.gameOver?.victory
              ? 'bg-amber-950/90 border-amber-400 text-amber-100'
              : 'bg-red-950/90 border-red-400 text-red-100',
          }
        : {
            label: 'VOTRE TOUR',
            shortLabel: 'MARINES',
            cls: 'bg-red-950/90 border-red-500/80 text-red-100',
          };

  return (
    <header className="shrink-0 bg-[var(--surface-panel)] border-b border-[var(--border-default)] z-20 safe-top safe-x py-1.5">
      <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* Identité mission + phase active */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span
            className={`px-2 py-1 rounded-md border font-orbitron text-[11px] font-bold tracking-wide shrink-0 ${phaseMeta.cls}`}
          >
            <span className="hidden md:inline">{phaseMeta.label}</span>
            <span className="md:hidden">{phaseMeta.shortLabel}</span>
          </span>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] shrink-0">
                {state.mission.code}
              </span>
              <span className="hidden xl:inline text-xs text-[var(--text-muted)] truncate">
                — {state.mission.title}
              </span>
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] leading-tight truncate">
              {objText}
            </div>
          </div>
        </div>

        {/* Compteurs critiques (lisibles à 1 m) + actions utilitaires >= 44px */}
        <div className="flex items-center justify-between sm:justify-end gap-1.5 w-full sm:w-auto shrink-0">
          <div
            className="flex items-center gap-1.5"
            aria-label={`Tour ${state.turn}, ${state.cp} points de commandement, sablier ${timerLabel}`}
          >
            <div className="px-2 py-1 rounded-md bg-slate-800 border border-[var(--border-default)] text-center min-w-[46px]">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase leading-none">
                Tour
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--text-primary)] leading-tight">
                {state.mission.maxTurns ? `${state.turn}/${state.mission.maxTurns}` : state.turn}
              </div>
            </div>

            <div className="px-2 py-1 rounded-md bg-amber-950/75 border border-amber-500/70 text-center min-w-[46px]">
              <div className="text-[11px] font-semibold text-[var(--amber-200)] uppercase leading-none">
                PC
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--amber-300)] leading-tight">
                {state.cp}
              </div>
            </div>

            <div
              className={`px-2 py-1 rounded-md border text-center min-w-[54px] ${
                timerUrgent
                  ? 'bg-red-950/85 border-red-400'
                  : 'bg-slate-800 border-[var(--border-default)]'
              }`}
            >
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase leading-none">
                Temps
              </div>
              <div
                className={`font-orbitron text-sm font-bold leading-tight ${
                  timerUrgent ? 'text-red-300 animate-pulse' : 'text-[var(--auspex-400)]'
                }`}
              >
                {timerLabel}
              </div>
            </div>
          </div>

          <nav aria-label="Outils de mission" className="flex items-center gap-1">
            {inPlay && (
              <button
                type="button"
                onClick={togglePause}
                aria-label={paused ? 'Reprendre la partie' : 'Mettre la partie en pause'}
                aria-pressed={paused}
                title={paused ? 'Reprendre (P)' : 'Pause (P)'}
                className="hud-icon-btn"
              >
                <span aria-hidden="true">{paused ? '▶️' : '⏸️'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={cycleAiSpeed}
              aria-label={`Vitesse du tour Genestealer : ×${aiSpeed}`}
              title={`Vitesse IA ×${aiSpeed}`}
              className="hud-icon-btn font-orbitron text-[11px] font-bold"
            >
              ×{aiSpeed}
            </button>

            {state.phase === 'STEALERS' && !skippingAi && (
              <button
                type="button"
                onClick={skipAiTurn}
                aria-label="Accélérer la fin du tour Genestealer"
                title="Passer l'animation du tour Xenos"
                className="hud-icon-btn"
              >
                <span aria-hidden="true">⏩</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => dispatch({ type: 'TOGGLE_ENEMY_RANGE' })}
              aria-label={
                state.showEnemyRange
                  ? 'Masquer les portées ennemies Xenos'
                  : 'Afficher les portées ennemies Xenos'
              }
              aria-pressed={state.showEnemyRange}
              title="Portées Xenos"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">📡</span>
            </button>

            <button
              type="button"
              onClick={openLog}
              aria-label="Ouvrir le journal Auspex"
              title="Journal Auspex"
              className="hud-icon-btn lg:hidden"
            >
              <span aria-hidden="true">📜</span>
            </button>

            <button
              type="button"
              onClick={() => openPaint(null)}
              aria-label="Ouvrir l'Atelier de peinture des Terminators"
              title="Atelier de peinture"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">🎨</span>
            </button>

            <button
              type="button"
              onClick={openMissions}
              aria-label="Choisir une mission"
              title="Missions"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">🗺️</span>
            </button>

            <button
              type="button"
              onClick={toggleAudio}
              aria-label={audioEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'}
              aria-pressed={audioEnabled}
              title={audioEnabled ? 'Audio activé' : 'Audio coupé'}
              className="hud-icon-btn"
            >
              <span aria-hidden="true">{audioEnabled ? '🔊' : '🔇'}</span>
            </button>

            {inPlay && (
              <button
                type="button"
                onClick={abandonMission}
                aria-label="Abandonner la mission"
                title="Abandonner la mission"
                className="hud-icon-btn"
              >
                <span aria-hidden="true">🏳️</span>
              </button>
            )}

            <button
              type="button"
              onClick={openRules}
              aria-label="Ouvrir le Codex des règles"
              title="Règles"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">📖</span>
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
