import { useEffect, useRef, useState } from 'react';
import { useGame } from '../hooks/useGame';
import { usePwa } from '../pwa/usePwa';
import { getHudLayoutConfig, resolveHudLayoutMode } from '../utils/hudLayout';
import { getCatRetrievalFocus, getObjectiveSummary } from '../utils/uxHelpers';

const MENU_ITEM_CLS =
  'min-h-[44px] w-full px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition cursor-pointer';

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

  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const [moreOpen, setMoreOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const layoutMode = resolveHudLayoutMode(viewportWidth);
  const layout = getHudLayoutConfig(layoutMode);

  useEffect(() => {
    if (layout.showInlineSecondaryTools && moreOpen) {
      setMoreOpen(false);
    }
  }, [layout.showInlineSecondaryTools, moreOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [moreOpen]);

  const inPlay = state.started && (state.phase === 'MARINES' || state.phase === 'STEALERS');
  const hasEnemiesInMission =
    state.mission.initialBlips.length > 0 ||
    state.entryPoints.length > 0 ||
    state.blips.length > 0 ||
    state.stealers.length > 0;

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

  const phaseText =
    layout.phaseLabelStyle === 'full' ? phaseMeta.label : phaseMeta.shortLabel;

  const runAndCloseMenu = (action: () => void) => {
    setMoreOpen(false);
    action();
  };

  return (
    <header
      data-hud-mode={layoutMode}
      className="shrink-0 bg-[var(--surface-panel)] border-b border-[var(--border-default)] z-20 safe-top safe-x py-1.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* Identité mission + phase active */}
        <div
          className={
            layout.forceTwoRows
              ? 'flex items-center gap-2 min-w-0 w-full'
              : 'flex items-center gap-2 min-w-[260px] flex-1'
          }
        >
          <span
            title={phaseMeta.label}
            aria-label={phaseMeta.label}
            className={`px-2 py-1 rounded-md border font-orbitron text-[11px] font-bold tracking-wide shrink-0 whitespace-nowrap ${phaseMeta.cls}`}
          >
            {phaseText}
          </span>

          {!isOnline && (
            <span
              role="status"
              aria-label="Hors ligne — votre partie continue de fonctionner normalement"
              title="Hors ligne — votre partie continue de fonctionner normalement"
              className="px-2 py-0.5 rounded-full border border-amber-400/70 bg-amber-950/85 text-[11px] font-semibold text-amber-200 shrink-0 whitespace-nowrap"
            >
              Hors ligne
            </span>
          )}

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)] shrink-0 whitespace-nowrap">
                {state.mission.code}
              </span>
              {layout.showMissionTitle && (
                <span
                  title={state.mission.title}
                  className="hidden xl:inline text-xs text-[var(--text-muted)] truncate"
                >
                  — {state.mission.title}
                </span>
              )}
            </div>
            <div
              title={objText}
              className={`text-xs sm:text-sm font-semibold leading-tight truncate ${
                catDelivering ? 'text-cyan-300' : 'text-[var(--text-primary)]'
              }`}
            >
              {objText}
            </div>
          </div>
        </div>

        {/* Compteurs critiques (lisibles à 1 m) + actions utilitaires >= 44px */}
        <div
          className={
            layout.forceTwoRows
              ? 'flex flex-wrap items-center justify-between gap-1.5 w-full'
              : 'flex items-center justify-end gap-1.5 shrink-0 ml-auto'
          }
        >
          <div
            className="flex items-center gap-1.5 shrink-0"
            aria-label={`Tour ${state.turn}, ${state.cp} points de commandement, sablier ${timerLabel}`}
          >
            <div className="px-2 py-1 rounded-md bg-slate-800 border border-[var(--border-default)] text-center min-w-[46px] whitespace-nowrap">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase leading-none">
                Tour
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--text-primary)] leading-tight">
                {state.mission.maxTurns ? `${state.turn}/${state.mission.maxTurns}` : state.turn}
              </div>
            </div>

            <div className="px-2 py-1 rounded-md bg-amber-950/75 border border-amber-500/70 text-center min-w-[46px] whitespace-nowrap">
              <div className="text-[11px] font-semibold text-[var(--amber-200)] uppercase leading-none">
                PC
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--amber-300)] leading-tight">
                {state.cp}
              </div>
            </div>

            {state.timerEnabled && (
              <div
                className={`px-2 py-1 rounded-md border text-center min-w-[54px] whitespace-nowrap ${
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
            )}
          </div>

          <nav aria-label="Outils de mission" className="flex items-center gap-1 shrink-0">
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

            {state.started && hasEnemiesInMission && layout.showInlineAiSpeed && (
              <button
                type="button"
                onClick={cycleAiSpeed}
                aria-label={`Vitesse du tour Genestealer : ×${aiSpeed}`}
                data-tooltip={`Accélérer ou ralentir les animations du tour Genestealer (actuellement ×${aiSpeed})`}
                className="hud-icon-btn font-orbitron text-[11px] font-bold"
              >
                ×{aiSpeed}
              </button>
            )}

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

            {state.started && layout.showLogButton && (
              <button
                type="button"
                onClick={openLog}
                aria-label="Ouvrir le journal Auspex"
                data-tooltip="Ouvrir le journal complet des actions et lancers de dés"
                className="hud-icon-btn"
              >
                <span aria-hidden="true">📜</span>
              </button>
            )}

            {layout.showInlineSecondaryTools ? (
              <>
                {state.started && hasEnemiesInMission && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        dispatch({
                          type: 'SET_REACTIONS_ENABLED',
                          enabled: !state.reactionsEnabled,
                        })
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
                  </>
                )}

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
                  aria-label={
                    audioEnabled ? 'Couper les effets sonores' : 'Activer les effets sonores'
                  }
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
              </>
            ) : (
              <div ref={moreMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMoreOpen((open) => !open)}
                  aria-expanded={moreOpen}
                  aria-haspopup="menu"
                  aria-controls="hud-more-menu"
                  aria-label={
                    needRefresh
                      ? "Plus d'outils de mission (mise à jour disponible)"
                      : "Plus d'outils de mission"
                  }
                  data-tooltip="Autres outils de mission (réactions, portées, escouade, missions, son, règles, paramètres)"
                  className="hud-icon-btn relative font-bold"
                >
                  <span aria-hidden="true">⋯</span>
                  {needRefresh && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--amber-400)] ring-2 ring-[var(--surface-elevated)]"
                    />
                  )}
                </button>

                {moreOpen && (
                  <div
                    id="hud-more-menu"
                    role="menu"
                    aria-label="Outils secondaires de mission"
                    className="absolute right-0 top-full mt-1.5 z-40 w-64 max-w-[calc(100vw-1rem)] rounded-lg border border-[var(--border-strong)] bg-[var(--surface-panel)] shadow-[var(--shadow-panel)] p-1.5 flex flex-col gap-0.5"
                  >
                    {!layout.showInlineAiSpeed && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={cycleAiSpeed}
                        aria-label={`Vitesse du tour Genestealer : ×${aiSpeed}`}
                        className={MENU_ITEM_CLS}
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className="w-5 text-center font-orbitron text-[11px]">
                            ×{aiSpeed}
                          </span>
                          <span>Vitesse Xenos</span>
                        </span>
                        <span className="text-[11px] text-[var(--amber-300)] font-orbitron">
                          ×{aiSpeed}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={state.reactionsEnabled}
                      onClick={() =>
                        dispatch({
                          type: 'SET_REACTIONS_ENABLED',
                          enabled: !state.reactionsEnabled,
                        })
                      }
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">⚡</span>
                        <span>Réactions tour Xenos</span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          state.reactionsEnabled ? 'text-[var(--auspex-400)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {state.reactionsEnabled ? 'Actif' : 'Coupé'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={state.showEnemyRange}
                      onClick={() => dispatch({ type: 'TOGGLE_ENEMY_RANGE' })}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">📡</span>
                        <span>Portées ennemies</span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          state.showEnemyRange ? 'text-[var(--xenos-300)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {state.showEnemyRange ? 'Affiché' : 'Masqué'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(() => openPaint(null))}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">⚔️</span>
                        <span>Éditeur d&apos;escouade</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(openMissions)}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">🗺️</span>
                        <span>Choisir une mission</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitemcheckbox"
                      aria-checked={audioEnabled}
                      onClick={toggleAudio}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">
                          {audioEnabled ? '🔊' : '🔇'}
                        </span>
                        <span>Effets sonores</span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          audioEnabled ? 'text-[var(--auspex-400)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {audioEnabled ? 'Actif' : 'Coupé'}
                      </span>
                    </button>

                    {inPlay && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => runAndCloseMenu(abandonMission)}
                        className={MENU_ITEM_CLS}
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className="w-5 text-center">🏳️</span>
                          <span>Abandonner la mission</span>
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(openRules)}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">📖</span>
                        <span>Codex des règles</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(openSettings)}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">⚙️</span>
                        <span>Paramètres</span>
                      </span>
                      {needRefresh && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200">
                          MAJ
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
