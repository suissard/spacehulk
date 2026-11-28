import { useGame } from '../hooks/useGame';
import { usePwa } from '../pwa/usePwa';
import { getCatRetrievalFocus, getObjectiveSummary } from '../utils/uxHelpers';

export function Hud() {
  const {
    state,
    audioEnabled,
    dispatch,
    toggleAudio,
    openMissions,
    openPaint,
    openRules,
    openSettings,
    openLog,
    paused,
    togglePause,
    aiSpeed,
    cycleAiSpeed,
    skippingAi,
    skipAiTurn,
    abandonMission,
  } = useGame();
  const { isOnline, needRefresh } = usePwa();

  const inPlay = state.started && (state.phase === 'MARINES' || state.phase === 'STEALERS');

  const objText = getObjectiveSummary(state);
  const catDelivering = getCatRetrievalFocus(state).kind === 'DELIVER_CAT';

  const mins = Math.floor(state.timeLeft / 60);
  const secs = state.timeLeft % 60;
  const timerLabel = state.timerEnabled
    ? `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
    : '∞';
  const timerUrgent =
    state.timerEnabled && state.timeLeft <= 15 && state.phase === 'MARINES';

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

          {!isOnline && (
            <span
              role="status"
              aria-label="Hors ligne — votre partie continue de fonctionner normalement"
              title="Hors ligne — votre partie continue de fonctionner normalement"
              className="px-2 py-0.5 rounded-full border border-amber-400/70 bg-amber-950/85 text-[11px] font-semibold text-amber-200 shrink-0"
            >
              Hors ligne
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] shrink-0">
                {state.mission.code}
              </span>
              <span className="hidden xl:inline text-xs text-[var(--text-muted)] truncate">
                — {state.mission.title}
              </span>
            </div>
            <div
              className={`text-xs sm:text-sm font-semibold leading-tight truncate ${
                catDelivering ? 'text-cyan-300' : 'text-[var(--text-primary)]'
              }`}
            >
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
                data-tooltip={
                  paused
                    ? 'Reprendre la partie et réactiver le chrono / tour Xenos [P]'
                    : 'Mettre la partie en pause (suspend le chrono et le tour Xenos) [P]'
                }
                className="hud-icon-btn"
              >
                <span aria-hidden="true">{paused ? '▶️' : '⏸️'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={cycleAiSpeed}
              aria-label={`Vitesse du tour Genestealer : ×${aiSpeed}`}
              data-tooltip={`Accélérer ou ralentir les animations du tour Genestealer (actuellement ×${aiSpeed})`}
              className="hud-icon-btn font-orbitron text-[11px] font-bold"
            >
              ×{aiSpeed}
            </button>

            {state.phase === 'STEALERS' && !skippingAi && (
              <button
                type="button"
                onClick={skipAiTurn}
                aria-label="Accélérer la fin du tour Genestealer"
                data-tooltip="Passer rapidement les animations restantes du tour Genestealer"
                className="hud-icon-btn"
              >
                <span aria-hidden="true">⏩</span>
              </button>
            )}

            <button
              type="button"
              onClick={() =>
                dispatch({ type: 'SET_REACTIONS_ENABLED', enabled: !state.reactionsEnabled })
              }
              aria-label={
                state.reactionsEnabled
                  ? 'Désactiver les fenêtres de réaction du tour Xenos'
                  : 'Activer les fenêtres de réaction du tour Xenos'
              }
              aria-pressed={state.reactionsEnabled}
              data-tooltip="Activer ou couper les pauses de réaction (PC et Alertes croisées) pendant le tour Genestealer"
              className={`hud-icon-btn ${state.reactionsEnabled ? '' : 'opacity-50'}`}
            >
              <span aria-hidden="true">⚡</span>
            </button>

            <button
              type="button"
              onClick={() => dispatch({ type: 'TOGGLE_ENEMY_RANGE' })}
              aria-label={
                state.showEnemyRange
                  ? 'Masquer les portées ennemies Xenos'
                  : 'Afficher les portées ennemies Xenos'
              }
              aria-pressed={state.showEnemyRange}
              data-tooltip="Afficher ou masquer les cases atteignables par les Blips et Genestealers [V]"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">📡</span>
            </button>

            <button
              type="button"
              onClick={openLog}
              aria-label="Ouvrir le journal Auspex"
              data-tooltip="Ouvrir le journal complet des actions et lancers de dés"
              className="hud-icon-btn lg:hidden"
            >
              <span aria-hidden="true">📜</span>
            </button>

            <button
              type="button"
              onClick={() => openPaint(null)}
              aria-label="Ouvrir l'Éditeur d'escouade (rôles, armes et peinture)"
              data-tooltip="Éditeur d'escouade : composer les rôles/armes (ou aléatoire), noms et couleurs d'armure"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">⚔️</span>
            </button>

            <button
              type="button"
              onClick={openMissions}
              aria-label="Choisir une mission"
              data-tooltip="Choisir une autre mission classique ou procédurale"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">🗺️</span>
            </button>

            <button
              type="button"
              onClick={toggleAudio}
              aria-label={audioEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'}
              aria-pressed={audioEnabled}
              data-tooltip={
                audioEnabled
                  ? "Couper les bruitages et la musique d'ambiance"
                  : "Activer les bruitages et la musique d'ambiance"
              }
              className="hud-icon-btn"
            >
              <span aria-hidden="true">{audioEnabled ? '🔊' : '🔇'}</span>
            </button>

            {inPlay && (
              <button
                type="button"
                onClick={abandonMission}
                aria-label="Abandonner la mission"
                data-tooltip="Abandonner la mission en cours (compte comme une défaite)"
                className="hud-icon-btn"
              >
                <span aria-hidden="true">🏳️</span>
              </button>
            )}

            <button
              type="button"
              onClick={openRules}
              aria-label="Ouvrir le Codex des règles"
              data-tooltip="Consulter le Codex des règles et la liste des raccourcis clavier"
              className="hud-icon-btn"
            >
              <span aria-hidden="true">📖</span>
            </button>

            <button
              type="button"
              onClick={openSettings}
              aria-label={
                needRefresh
                  ? "Ouvrir les paramètres de l'application (mise à jour disponible)"
                  : "Ouvrir les paramètres de l'application"
              }
              data-tooltip={
                needRefresh
                  ? "Paramètres de l'application — une mise à jour est disponible"
                  : "Paramètres de l'application (version, installation, cache et rechargement serveur)"
              }
              className="hud-icon-btn relative"
            >
              <span aria-hidden="true">⚙️</span>
              {needRefresh && (
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--amber-400)] ring-2 ring-[var(--surface-elevated)]"
                />
              )}
            </button>
          </nav>
        </div>
      </div>
    </header>
  );
}
