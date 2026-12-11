import { useEffect, useRef, useState } from 'react';
import { getSelectedSalvager } from '../game/board';
import { buildD100TargetPreview } from '../game/d100';
import { getLootCounters } from '../game/loot';
import { getMeleeTargetForSalvager, getVisibleSporedForSalvager } from '../game/pathfinding';
import { useGameDispatch, useGameState, useUiOverlay, useUiPreferences } from '../hooks/useGame';
import { usePwa } from '../pwa/usePwa';
import { getHudLayoutConfig, resolveHudLayoutMode } from '../utils/hudLayout';
import { formatTabularCounter } from '../utils/layoutStability';
import {
  getBoxRetrievalFocus,
  getObjectiveIcon,
  getObjectiveSummary,
} from '../utils/uxHelpers';
import { ActionButton } from './ActionButton';
import { D100TargetPreview } from './D100TargetPreview';
import { NoiseGauge } from './NoiseGauge';
import { TurnTimerBadge } from './TurnTimerBadge';

const MENU_ITEM_CLS =
  'min-h-[44px] w-full px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 text-left text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-elevated)] transition cursor-pointer';

export function Hud() {
  const { state } = useGameState();
  const { dispatch, abandonMission } = useGameDispatch();
  const { audioEnabled, toggleAudio, aiSpeed, cycleAiSpeed } = useUiPreferences();
  const {
    goHome,
    openWorkshop,
    openMissions,
    openPaint,
    openRules,
    openSettings,
    openLog,
    paused,
    togglePause,
  } = useUiOverlay();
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

  const inPlay = state.started && (state.phase === 'SALVAGERS' || state.phase === 'SPORED');
  const hasEnemiesInMission =
    state.mission.initialBlips.length > 0 ||
    state.entryPoints.length > 0 ||
    state.blips.length > 0 ||
    state.spored.length > 0;

  const objText = getObjectiveSummary(state);
  const boxDelivering = getBoxRetrievalFocus(state).kind === 'DELIVER_BOX';
  const extractionPhase = Boolean(state.objectiveComplete) && !state.mission.isTutorial;
  const impossiblePhase = Boolean(state.objectiveImpossible) && !state.mission.isTutorial;
  const lootCounters = getLootCounters(state);

  const phaseMeta =
    state.phase === 'SPORED'
      ? {
          label: 'PHASE SPORULÉE',
          shortLabel: 'VERDURE',
          cls: 'bg-lime-950/90 border-lime-400 text-lime-100',
        }
      : state.phase === 'GAMEOVER'
        ? state.gameOver?.victory
          ? {
              label: 'CONTRAT REMPLI',
              shortLabel: 'GAGNÉ',
              cls: 'bg-amber-950/90 border-amber-400 text-amber-100',
            }
          : state.gameOver?.outcome === 'FAILED_EXTRACTED'
            ? {
                label: 'REPLI SURVIE',
                shortLabel: 'REPLI',
                cls: 'bg-orange-950/95 border-amber-400 text-amber-100',
              }
            : {
                label: 'ÉCHEC',
                shortLabel: 'ÉCHEC',
                cls: 'bg-orange-950/95 border-orange-400 text-orange-100',
              }
        : {
            label: 'VOTRE TOUR',
            shortLabel: 'ÉQUIPE',
            cls: 'bg-cyan-950/90 border-cyan-500/80 text-cyan-100',
          };

  const phaseText =
    layout.phaseLabelStyle === 'full' ? phaseMeta.label : phaseMeta.shortLabel;

  const runAndCloseMenu = (action: () => void) => {
    setMoreOpen(false);
    action();
  };

  let d100Preview = null;
  if (inPlay) {
    const sel = getSelectedSalvager(state);
    if (sel) {
      const meleeTarget = getMeleeTargetForSalvager(state, sel);
      if (meleeTarget) {
        d100Preview = buildD100TargetPreview(sel, meleeTarget, 'MELEE');
      } else {
        const rangedTarget = getVisibleSporedForSalvager(state, sel)[0] ?? null;
        if (rangedTarget) {
          d100Preview = buildD100TargetPreview(sel, rangedTarget, 'RANGED', { board: state });
        }
      }
    }
  }

  return (
    <header
      data-hud-mode={layoutMode}
      className="relative shrink-0 bg-[var(--surface-panel)] border-b border-[var(--border-default)] z-20 safe-top safe-x py-1.5"
    >
      {!isOnline && (
        <span
          role="status"
          aria-label="Hors ligne — votre partie continue de fonctionner normalement"
          title="Hors ligne — votre partie continue de fonctionner normalement"
          className="pointer-events-none absolute top-0.5 right-1 px-1.5 py-0.5 rounded-full border border-amber-400/70 bg-amber-950/90 text-[11px] font-semibold text-amber-200 z-30 leading-none"
        >
          Hors ligne
        </span>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5">
        {/* Identité mission + phase active */}
        <div
          className={
            layout.forceTwoRows
              ? 'flex items-center gap-2 min-w-0 w-full'
              : 'flex items-center gap-2 min-w-[260px] flex-1'
          }
        >
          <ActionButton
            variant="neutre"
            size="icon"
            onClick={goHome}
            aria-label="Revenir à l'écran d'accueil"
            data-tooltip="Revenir à l'écran d'accueil (la partie reste sauvegardée)"
          >
            <span aria-hidden="true">🏠</span>
          </ActionButton>

          <span
            title={phaseMeta.label}
            aria-label={phaseMeta.label}
            className={`px-2 py-1 rounded-md border font-orbitron text-[11px] font-bold tracking-wide shrink-0 whitespace-nowrap text-center ${
              layout.phaseLabelStyle === 'full' ? 'min-w-[106px]' : 'min-w-[82px]'
            } ${phaseMeta.cls}`}
          >
            {phaseText}
          </span>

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
              title={
                impossiblePhase
                  ? `${state.mission.shortObj} — ${objText} (sauvez les Ferrailleurs)`
                  : extractionPhase
                    ? `${state.mission.shortObj} — ${objText}`
                    : objText
              }
              className={`text-xs sm:text-sm font-semibold leading-tight truncate flex items-center gap-1.5 ${
                impossiblePhase
                  ? 'text-orange-300'
                  : boxDelivering
                    ? 'text-cyan-300'
                    : extractionPhase
                      ? 'text-emerald-300'
                      : 'text-[var(--text-primary)]'
              }`}
            >
              {impossiblePhase && (
                <span className="px-1.5 py-0.5 rounded bg-orange-950/90 border border-orange-400/80 text-[10px] font-orbitron font-bold text-orange-200 uppercase shrink-0">
                  ⚠️ Repli survie
                </span>
              )}
              {!impossiblePhase && extractionPhase && (
                <span className="text-[var(--text-muted)] shrink-0">
                  {getObjectiveIcon(state.mission.winType)} {state.mission.shortObj} ·
                </span>
              )}
              <span className="truncate">{objText}</span>
            </div>
          </div>
        </div>

        {/* Compteurs critiques (chiffres tabulaires + largeurs fixes) + actions utilitaires >= 44px */}
        <div
          className={
            layout.forceTwoRows
              ? 'flex flex-wrap items-center justify-between gap-1.5 w-full'
              : 'flex items-center justify-end gap-1.5 shrink-0 ml-auto'
          }
        >
          <div
            className="flex items-center gap-1.5 shrink-0"
            aria-label={`Tour ${state.turn}, ${state.cp} points de commandement`}
          >
            <div className="min-h-[40px] px-2 py-1 rounded-md bg-slate-800 border border-[var(--border-default)] text-center min-w-[54px] whitespace-nowrap flex flex-col justify-center">
              <div className="text-[11px] font-semibold text-[var(--text-muted)] uppercase leading-none">
                Tour
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--text-primary)] leading-tight sh-tabular">
                {state.mission.maxTurns
                  ? formatTabularCounter(state.turn, state.mission.maxTurns)
                  : formatTabularCounter(state.turn)}
              </div>
            </div>

            <div className="min-h-[40px] px-2 py-1 rounded-md bg-amber-950/75 border border-amber-500/70 text-center min-w-[48px] whitespace-nowrap flex flex-col justify-center">
              <div className="text-[11px] font-semibold text-[var(--amber-200)] uppercase leading-none">
                PC
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--amber-300)] leading-tight sh-tabular">
                {formatTabularCounter(state.cp)}
              </div>
            </div>

            {state.started && (
              <NoiseGauge noise={state.noise} creaturePool={state.creaturePool} />
            )}

            {state.started && lootCounters.total > 0 && (
              <div
                className="min-h-[40px] px-2 py-1 rounded-md bg-emerald-950/75 border border-emerald-500/60 text-center min-w-[54px] whitespace-nowrap flex flex-col justify-center"
                title={`Butin récupéré par les survivants : ${lootCounters.carriedAlive}/${lootCounters.total} (${lootCounters.carriedValue} ¤ potentiels)`}
                aria-label={`Butin récupéré : ${lootCounters.carriedAlive} sur ${lootCounters.total}`}
              >
                <div className="text-[11px] font-semibold text-emerald-200 uppercase leading-none">
                  Butin
                </div>
                <div className="font-orbitron text-xs font-bold text-emerald-300 leading-tight sh-tabular">
                  ◆ {formatTabularCounter(lootCounters.carriedAlive, lootCounters.total)}
                </div>
              </div>
            )}

            <TurnTimerBadge />
          </div>

          <nav aria-label="Outils de mission" className="flex items-center gap-1 shrink-0">
            {inPlay && (
              <ActionButton
                variant="neutre"
                size="icon"
                onClick={togglePause}
                aria-label={paused ? 'Reprendre la partie' : 'Mettre la partie en pause'}
                aria-pressed={paused}
                active={paused}
                data-tooltip={
                  paused
                    ? 'Reprendre le contrat et réactiver le chrono / phase Sporulée [P]'
                    : 'Mettre le contrat en pause (suspend le chrono et la phase Sporulée) [P]'
                }
              >
                <span aria-hidden="true">{paused ? '▶️' : '⏸️'}</span>
              </ActionButton>
            )}

            {state.started && hasEnemiesInMission && layout.showInlineAiSpeed && (
              <ActionButton
                variant="neutre"
                size="icon"
                onClick={cycleAiSpeed}
                aria-label={`Vitesse de la phase Sporulée : ×${aiSpeed}`}
                data-tooltip={`Accélérer ou ralentir les animations de la phase Sporulée (actuellement ×${aiSpeed})`}
                className="font-orbitron text-[11px] sh-tabular"
              >
                ×{aiSpeed}
              </ActionButton>
            )}

            {state.started && layout.showLogButton && (
              <ActionButton
                variant="neutre"
                size="icon"
                onClick={openLog}
                aria-label="Ouvrir le journal Télémétrie"
                data-tooltip="Ouvrir le journal complet des actions et lancers de dés"
              >
                <span aria-hidden="true">📜</span>
              </ActionButton>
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
                          ? 'Désactiver les fenêtres de réaction pendant la phase Sporulée'
                          : 'Activer les fenêtres de réaction pendant la phase Sporulée'
                      }
                      aria-pressed={state.reactionsEnabled}
                      data-tooltip="Activer ou couper les pauses de réaction (PC et Alertes croisées) pendant la phase Sporulée"
                      className={`hud-icon-btn ${state.reactionsEnabled ? '' : 'opacity-50'}`}
                    >
                      <span aria-hidden="true">⚡</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => dispatch({ type: 'TOGGLE_ENEMY_RANGE' })}
                      aria-label={
                        state.showEnemyRange
                          ? 'Masquer les portées des Sporulés'
                          : 'Afficher les portées des Sporulés'
                      }
                      aria-pressed={state.showEnemyRange}
                      data-tooltip="Afficher ou masquer les cases atteignables par les Échos et Sporulés [V]"
                      className="hud-icon-btn"
                    >
                      <span aria-hidden="true">📡</span>
                    </button>
                  </>
                )}

                <span aria-hidden="true" className="w-px h-6 bg-[var(--border-subtle)] mx-0.5" />

                <ActionButton
                  variant="neutre"
                  size="icon"
                  onClick={openWorkshop}
                  aria-label="Ouvrir l'Atelier des livrées"
                  data-tooltip="Atelier : finitions d'outils et livrées de consortium (apparence uniquement)"
                >
                  <span aria-hidden="true">🎨</span>
                </ActionButton>

                <ActionButton
                  variant="neutre"
                  size="icon"
                  onClick={() => openPaint(null)}
                  aria-label="Ouvrir l'Escouade (recrues, armement et ravitaillement)"
                  data-tooltip="Escouade : composer les rôles/armes, acheter armures et dotations, noms et livrées"
                >
                  <span aria-hidden="true">⚒️</span>
                </ActionButton>

                <ActionButton
                  variant="neutre"
                  size="icon"
                  onClick={openMissions}
                  aria-label="Choisir un contrat"
                  data-tooltip="Choisir un autre contrat secteur ou aléatoire"
                >
                  <span aria-hidden="true">🗺️</span>
                </ActionButton>

                <span aria-hidden="true" className="w-px h-6 bg-[var(--border-subtle)] mx-0.5" />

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

                <ActionButton
                  variant="neutre"
                  size="icon"
                  onClick={openRules}
                  aria-label="Ouvrir le manuel tactique"
                  data-tooltip="Consulter le manuel des règles et la liste des raccourcis clavier"
                >
                  <span aria-hidden="true">📖</span>
                </ActionButton>

                <ActionButton
                  variant="neutre"
                  size="icon"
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
                  className="relative"
                >
                  <span aria-hidden="true">⚙️</span>
                  {needRefresh && (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[var(--amber-400)] ring-2 ring-[var(--surface-elevated)]"
                    />
                  )}
                </ActionButton>

                {inPlay && (
                  <>
                    <span aria-hidden="true" className="w-px h-6 bg-[var(--border-subtle)] mx-0.5" />
                    <ActionButton
                      variant="combat"
                      size="icon"
                      onClick={abandonMission}
                      aria-label="Abandonner le contrat"
                      data-tooltip="Abandonner le contrat en cours (compte comme un échec)"
                    >
                      <span aria-hidden="true">🏳️</span>
                    </ActionButton>
                  </>
                )}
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
                  data-tooltip="Autres outils de contrat (réactions, portées, équipe, contrats, son, manuel, paramètres)"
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
                        aria-label={`Vitesse de la phase Sporulée : ×${aiSpeed}`}
                        className={MENU_ITEM_CLS}
                      >
                        <span className="flex items-center gap-2">
                          <span aria-hidden="true" className="w-5 text-center font-orbitron text-[11px]">
                            ×{aiSpeed}
                          </span>
                          <span>Vitesse Sporulés</span>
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
                        <span>Réactions phase Sporulée</span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          state.reactionsEnabled ? 'text-[var(--lidar-400)]' : 'text-[var(--text-muted)]'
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
                        <span>Portées Sporulés</span>
                      </span>
                      <span
                        className={`text-[11px] ${
                          state.showEnemyRange ? 'text-[var(--spore-300)]' : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {state.showEnemyRange ? 'Affiché' : 'Masqué'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(openWorkshop)}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">🎨</span>
                        <span>Atelier des livrées</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => runAndCloseMenu(() => openPaint(null))}
                      className={MENU_ITEM_CLS}
                    >
                      <span className="flex items-center gap-2">
                        <span aria-hidden="true" className="w-5 text-center">⚒️</span>
                        <span>Escouade</span>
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
                        <span>Choisir un contrat</span>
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
                          audioEnabled ? 'text-[var(--lidar-400)]' : 'text-[var(--text-muted)]'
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
                        <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-amber-950 border border-amber-400 text-amber-200">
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

      {d100Preview && <D100TargetPreview info={d100Preview} floating />}
    </header>
  );
}
