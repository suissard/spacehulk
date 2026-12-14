import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import {
  getMissionTypeShortLabel,
  getSpikeVisual,
  getTierVisual,
} from '../components/CampaignDifficulty';
import { UnlockTimelineRail } from '../components/UnlockTimelineRail';
import { groupTimelineMilestones } from '../components/unlockTimelineRailLayout';
import { ROUTES } from '../domain/routes';
import { buildUnlockTimeline, formatContractsLabel } from '../economy/unlockTimeline';
import { ARMOR_ORDER } from '../game/armors';
import {
  buildCampaignSequenceForContext,
  resolveCurrentCampaignIndex,
} from '../game/campaign';
import { loadPlayedCatalogSeeds, savePlayedCatalogSeeds } from '../game/missionSelector';
import { getProceduralMission } from '../game/missions';
import { getDifficultyTierLabel, type SeedCatalog } from '../game/seedCatalog';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE } from '../game/unlocks';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  useUiOverlay,
  useUiPreferences,
} from '../hooks/useGame';
import { formatTabularCounter } from '../utils/layoutStability';
import { formatTimerPreset } from '../utils/preferences';
import {
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getTutorialProgressKey,
} from '../utils/progression';
import { loadSeedCatalogCached } from '../utils/seedCatalogClient';
import { getObjectiveIcon } from '../utils/uxHelpers';
import {
  TIMELINE_PAST_RADIUS,
  buildMissionTimelineWindow,
  computeCenteredTimelineScrollLeft,
  isTimelineNodePlayable,
  resolveTimelineKeyboardAction,
  type PlayableTimelineNode,
} from './missionsTimeline';

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export interface MissionsPageProps {
  inModal?: boolean;
  /** Optionnel : injecte un catalogue déjà chargé (utile pour les tests SSR/unitaires). */
  initialCatalog?: SeedCatalog | unknown | null;
}

export function MissionsPage({ inModal = false, initialCatalog }: MissionsPageProps) {
  const { state } = useGameState();
  const { progression } = usePlayerProfile();
  const {
    timerEnabled,
    timerSeconds,
    useSeedCatalog,
    campaignCurveConfig,
    difficultyLadder,
    campaignIndex,
    setCampaignIndex,
  } = useUiPreferences();
  const { economy, shopProgression, unlockedLoadouts, unlockedArmors } = useEconomy();
  const { openOnboarding, openPaint, setMissionsTab, setMissionsProcNumber } = useUiOverlay();
  const { dispatch, startSelectedMission, startTutorialMission } = useGameDispatch();

  const [, setPlayedCatalogSeeds] = useState<number[]>(() =>
    loadPlayedCatalogSeeds(getBrowserStorage()),
  );

  const [catalogPayload, setCatalogPayload] = useState<unknown | null>(() =>
    initialCatalog === undefined ? null : initialCatalog,
  );
  const [catalogLoaded, setCatalogLoaded] = useState(() => initialCatalog !== undefined);

  useEffect(() => {
    if (initialCatalog !== undefined || !useSeedCatalog) return;
    let cancelled = false;
    void loadSeedCatalogCached().then((data) => {
      if (cancelled) return;
      setCatalogPayload(data);
      setCatalogLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, [initialCatalog, useSeedCatalog]);

  const { sequence: campaignResult, length: sequenceLength } = useMemo(
    () =>
      buildCampaignSequenceForContext({
        catalog: catalogLoaded ? catalogPayload : null,
        useSeedCatalog,
        curve: campaignCurveConfig,
        ladder: difficultyLadder,
        campaignIndex,
      }),
    [
      useSeedCatalog,
      catalogLoaded,
      catalogPayload,
      campaignIndex,
      campaignCurveConfig,
      difficultyLadder,
    ],
  );

  const campaignActive = Boolean(
    useSeedCatalog &&
      catalogLoaded &&
      campaignResult.source === 'catalog' &&
      campaignResult.cards.length > 0,
  );

  const campaignCards = campaignActive ? campaignResult.cards : null;

  const currentIndex = useMemo(
    () =>
      resolveCurrentCampaignIndex(
        campaignCards,
        progression,
        campaignIndex,
        sequenceLength,
      ),
    [campaignCards, progression, campaignIndex, sequenceLength],
  );

  const [viewCenterIndex, setViewCenterIndex] = useState<number>(() => currentIndex);
  const [focusedIndex, setFocusedIndex] = useState<number>(() => currentIndex);

  useEffect(() => {
    setViewCenterIndex(currentIndex);
    setFocusedIndex(currentIndex);
  }, [currentIndex]);

  const timeline = useMemo(
    () =>
      buildMissionTimelineWindow({
        campaignCards,
        totalCards: sequenceLength,
        currentIndex,
        viewCenterIndex,
        progression,
        difficultyLadder,
      }),
    [campaignCards, sequenceLength, currentIndex, viewCenterIndex, progression, difficultyLadder],
  );

  const currentNode = useMemo<PlayableTimelineNode | null>(() => {
    const inWindow = timeline.nodes.find((n) => n.index === currentIndex);
    if (inWindow && isTimelineNodePlayable(inWindow)) return inWindow;
    const atCurrent = buildMissionTimelineWindow({
      campaignCards,
      totalCards: sequenceLength,
      currentIndex,
      viewCenterIndex: currentIndex,
      progression,
      difficultyLadder,
    });
    const found = atCurrent.nodes.find((n) => n.index === currentIndex);
    return found && isTimelineNodePlayable(found) ? found : null;
  }, [
    timeline.nodes,
    currentIndex,
    campaignCards,
    sequenceLength,
    progression,
    difficultyLadder,
  ]);

  const curMission = useMemo(
    () =>
      currentNode
        ? getProceduralMission(currentNode.seed, { cardNumber: currentNode.cardNumber })
        : getProceduralMission(1, { cardNumber: 1 }),
    [currentNode],
  );

  const levelsCompletedCount = getCompletedLevelsCount(shopProgression);
  const tutorialsCompletedCount = getCompletedTutorialsCount(progression);
  const showTrainingInvite = tutorialsCompletedCount < TUTORIAL_MISSIONS.length;
  const nextTutorial = useMemo(
    () =>
      TUTORIAL_MISSIONS.find((m) => !progression.completed[getTutorialProgressKey(m.id)]) ??
      TUTORIAL_MISSIONS[0],
    [progression.completed],
  );

  // Chronologie des récompenses à débloquer (source unique : shopProgression, armes + armures)
  const rewardTimelineItems = useMemo(
    () =>
      buildUnlockTimeline({
        completedContracts: levelsCompletedCount,
        unlockedLoadouts: new Set(unlockedLoadouts),
        purchasedShopIds: new Set(economy.purchasedIds),
      }),
    [levelsCompletedCount, unlockedLoadouts, economy.purchasedIds],
  );

  const rewardMilestones = useMemo(() => {
    const grouped = groupTimelineMilestones(rewardTimelineItems);
    const acquired = grouped.filter((m) => m.requiredContracts <= levelsCompletedCount);
    const upcoming = grouped.filter((m) => m.requiredContracts > levelsCompletedCount);
    return [...acquired.slice(-2), ...upcoming.slice(0, 5)];
  }, [rewardTimelineItems, levelsCompletedCount]);

  const rewardArmors = useMemo(
    () => rewardTimelineItems.filter((item) => item.category === 'armor'),
    [rewardTimelineItems],
  );

  const timelineTrackRef = useRef<HTMLDivElement | null>(null);
  const lastTrackWidthRef = useRef<number>(-1);
  const cardRefs = useRef<Map<number, HTMLElement>>(new Map());
  const registerCardRef = useCallback(
    (index: number) => (el: HTMLElement | null) => {
      if (el) cardRefs.current.set(index, el);
      else cardRefs.current.delete(index);
    },
    [],
  );

  const centerTrackOnIndex = useCallback((targetIdx: number) => {
    const track = timelineTrackRef.current;
    const cardEl = cardRefs.current.get(targetIdx);
    if (!track || !cardEl) return;
    const trackRect = track.getBoundingClientRect();
    const cardRect = cardEl.getBoundingClientRect();
    const hasLayout = cardRect.width > 0 && track.clientWidth > 0;
    const cardLeft = hasLayout
      ? track.scrollLeft + (cardRect.left - trackRect.left)
      : cardEl.offsetLeft;
    const cardWidth = hasLayout ? cardRect.width : cardEl.offsetWidth;
    const nextScrollLeft = computeCenteredTimelineScrollLeft({
      cardLeft,
      cardWidth,
      viewportWidth: track.clientWidth,
      scrollWidth: track.scrollWidth,
    });
    if (track.scrollLeft !== nextScrollLeft) {
      track.scrollLeft = nextScrollLeft;
    }
  }, []);

  useEffect(() => {
    const targetIdx = timeline.viewCenterIndex;
    centerTrackOnIndex(targetIdx);
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => centerTrackOnIndex(targetIdx));
    return () => window.cancelAnimationFrame(rafId);
  }, [
    centerTrackOnIndex,
    timeline.viewCenterIndex,
    timeline.currentIndex,
    timeline.nodes.length,
    campaignCards?.length,
  ]);

  useEffect(() => {
    const track = timelineTrackRef.current;
    if (!track || typeof ResizeObserver === 'undefined') return;
    lastTrackWidthRef.current = track.clientWidth;
    const observer = new ResizeObserver(() => {
      const nextWidth = track.clientWidth;
      if (nextWidth > 0 && nextWidth !== lastTrackWidthRef.current) {
        lastTrackWidthRef.current = nextWidth;
        centerTrackOnIndex(timeline.viewCenterIndex);
      }
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [centerTrackOnIndex, timeline.viewCenterIndex]);

  const rememberPlayedSeed = useCallback((seed: number) => {
    setPlayedCatalogSeeds((prev) => {
      if (prev.includes(seed)) return prev;
      const next = [...prev, seed];
      savePlayedCatalogSeeds(next, getBrowserStorage());
      return next;
    });
  }, []);

  const previewNodeIfNotStarted = useCallback(
    (node: PlayableTimelineNode) => {
      if (!state.started) {
        dispatch({
          type: 'PREVIEW_MISSION',
          missionIndex: node.seed - 1,
          mission: getProceduralMission(node.seed, { cardNumber: node.cardNumber }),
          unlockedLoadouts,
        });
      }
    },
    [dispatch, state.started, unlockedLoadouts],
  );

  const handleDeployNode = useCallback(
    (node: PlayableTimelineNode) => {
      setMissionsTab('procedural');
      setMissionsProcNumber(node.seed);
      if (node.state === 'current') {
        setCampaignIndex(node.index);
      }
      rememberPlayedSeed(node.seed);
      const mission = getProceduralMission(node.seed, { cardNumber: node.cardNumber });
      startSelectedMission(node.seed - 1, timerEnabled, mission, timerSeconds);
    },
    [
      rememberPlayedSeed,
      setCampaignIndex,
      setMissionsProcNumber,
      setMissionsTab,
      startSelectedMission,
      timerEnabled,
      timerSeconds,
    ],
  );

  const handleTimelineKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const isFormField = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    const isInteractiveControl = tag === 'BUTTON' || tag === 'A';

    const action = resolveTimelineKeyboardAction({
      key: e.key,
      isFormField,
      isInteractiveControl,
      focusedIndex,
      currentIndex,
      visibleNodes: timeline.nodes,
    });
    if (!action) return;
    e.preventDefault();

    if (action.type === 'focus_index') {
      if (action.shiftWindowCenter !== undefined) {
        setViewCenterIndex(action.shiftWindowCenter);
      }
      setFocusedIndex(action.index);
      const targetNode = timeline.nodes.find((n) => n.index === action.index);
      if (targetNode && isTimelineNodePlayable(targetNode)) {
        previewNodeIfNotStarted(targetNode);
      }
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          cardRefs.current.get(action.index)?.focus();
        });
      }
      return;
    }

    if (action.type === 'deploy_index') {
      const targetNode = timeline.nodes.find((n) => n.index === action.index);
      if (targetNode && isTimelineNodePlayable(targetNode)) {
        handleDeployNode(targetNode);
      }
    }
  };

  const currentCatalogCard = campaignCards?.[currentIndex] ?? null;
  const headerCurve = currentCatalogCard?.curve ?? null;
  const headerBaseTierLabel = headerCurve
    ? getDifficultyTierLabel(headerCurve.baseTier, difficultyLadder)
    : currentNode?.tierLabel ?? getDifficultyTierLabel(1, difficultyLadder);

  const settingsPath = inModal ? ROUTES.gameSettings : ROUTES.settings;
  const timelinePath = inModal ? ROUTES.gameTimeline : ROUTES.timeline;
  const campPath = inModal ? ROUTES.gameCamp : ROUTES.camp;

  return (
    <div
      data-contracts-workspace="true"
      className={
        inModal
          ? 'p-3 sm:p-4 overflow-y-auto space-y-3 flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--rust-700)]/80 bg-[var(--surface-panel)] p-3 sm:p-4 space-y-3 shadow-xl'
      }
    >
      {/* Invitation Formation (non bloquante) — présente tant que les 5 manœuvres ne sont pas terminées */}
      {showTrainingInvite && (
        <section
          aria-label="Invitation à la formation"
          data-training-invite="true"
          className="px-3 py-2.5 rounded-xl bg-cyan-950/55 border border-cyan-500/65 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-orbitron font-bold text-cyan-200">
                🎓 Formation tactique
              </span>
              <span className="px-2 py-0.5 rounded-full bg-slate-950/80 border border-cyan-500/50 text-[11px] font-bold text-cyan-100 sh-tabular">
                {formatTabularCounter(tutorialsCompletedCount, TUTORIAL_MISSIONS.length)} manœuvres
              </span>
            </div>
            <p className="text-[var(--text-secondary)] leading-snug">
              Prochain module : <strong className="text-white">{nextTutorial.code}</strong> —{' '}
              {nextTutorial.title} (facultatif, recommandé pour débuter).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            <ActionButton
              variant="deplacement"
              size="sm"
              onClick={() => startTutorialMission(nextTutorial.tutorialStep ?? 1)}
              className="font-orbitron"
            >
              {tutorialsCompletedCount === 0
                ? '▶ Commencer la formation'
                : `▶ Continuer (${nextTutorial.code})`}
            </ActionButton>
            {inModal ? (
              <button
                type="button"
                onClick={openOnboarding}
                className="min-h-[44px] px-2 text-[11px] font-semibold text-cyan-200 hover:underline cursor-pointer"
              >
                Les 5 modules →
              </button>
            ) : (
              <Link
                to={campPath}
                className="min-h-[44px] px-2 inline-flex items-center text-[11px] font-semibold text-cyan-200 hover:underline"
              >
                Les 5 modules →
              </Link>
            )}
          </div>
        </section>
      )}

      {/* 1. En haut : Chronologie des récompenses à débloquer */}
      <section
        aria-label="Chronologie des récompenses à débloquer"
        data-rewards-timeline="true"
        className="px-3 py-2 rounded-xl bg-slate-950/85 border border-[var(--border-default)] space-y-1.5"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wider text-[11px]">
              Récompenses &amp; déblocages
            </span>
            <span className="px-2 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/70 text-[11px] font-bold text-cyan-200 sh-tabular">
              ✓ {formatTabularCounter(levelsCompletedCount)} contrats
            </span>
            <span className="font-orbitron font-bold text-[var(--amber-200)] sh-tabular text-[11px]">
              🔓 {unlockedLoadouts.length}/{ROLE_UNLOCK_SCHEDULE.length} équipements
            </span>
            <span className="font-orbitron font-bold text-indigo-200 sh-tabular text-[11px]">
              🛡️ {unlockedArmors.length}/{ARMOR_ORDER.length} armures
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              to={timelinePath}
              className="min-h-[44px] px-1 inline-flex items-center text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
            >
              Tout voir →
            </Link>
            <ActionButton
              variant="neutre"
              size="sm"
              onClick={() => openPaint('missions', curMission)}
              className="font-orbitron"
            >
              ⚒️ Escouade
            </ActionButton>
          </div>
        </div>

        <UnlockTimelineRail
          milestones={rewardMilestones}
          completedContracts={levelsCompletedCount}
          ariaLabel="Chronologie des récompenses à débloquer"
        />

        <div
          data-rewards-armors="true"
          aria-label="Armures dans la chronologie des récompenses"
          className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-subtle)] text-[11px]"
        >
          <span className="font-semibold text-[var(--text-muted)] uppercase tracking-wide">
            Armures :
          </span>
          {rewardArmors.map((armor) => {
            const acquired = armor.status === 'acquired';
            return (
              <span
                key={armor.id}
                data-timeline-armor={armor.armorId}
                data-timeline-armor-status={armor.status}
                className={`px-1.5 py-0.5 rounded border font-semibold sh-tabular ${
                  acquired
                    ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-200'
                    : 'bg-slate-900/80 border-slate-700 text-slate-300'
                }`}
              >
                {acquired ? '✓' : '🔒'} {armor.shortName} ·{' '}
                {formatContractsLabel(armor.requiredContracts)}
              </span>
            );
          })}
        </div>
      </section>

      {!campaignActive &&
        useSeedCatalog &&
        catalogLoaded &&
        campaignResult?.source === 'fallback' && (
          <div
            role="status"
            className="px-3 py-1.5 rounded-lg bg-amber-950/45 border border-amber-500/60 text-xs text-amber-100"
          >
            Repli sur le générateur standard (
            {campaignResult.validation.stale ? 'catalogue périmé' : 'catalogue absent'}).
          </div>
        )}

      {/* 2. Au centre : Chronologie des missions centrée sur la carte en cours */}
      <section
        aria-label="Chronologie des missions"
        data-mission-timeline="true"
        onKeyDown={handleTimelineKeyDown}
        className="p-3 rounded-xl bg-slate-950/80 border border-[var(--rust-700)]/75 space-y-3"
      >
        <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <h2 className="font-orbitron font-bold text-[var(--amber-200)] sh-tabular">
              {campaignActive && headerCurve
                ? headerCurve.blockEndCard !== null
                  ? `Cartes ${headerCurve.blockStartCard}-${headerCurve.blockEndCard} · ${headerBaseTierLabel}`
                  : `Cartes ${headerCurve.blockStartCard}+ · ${headerBaseTierLabel}`
                : `Campagne · ${currentNode?.label ?? 'Carte 1'}`}
            </h2>
            {campaignActive && headerCurve && (
              <span className="text-[11px] font-semibold text-cyan-200 sh-tabular">
                {headerCurve.nextRiseInMaps !== null
                  ? `hausse dans ${headerCurve.nextRiseInMaps} carte${headerCurve.nextRiseInMaps > 1 ? 's' : ''}`
                  : 'Palier maximal atteint'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            <button
              type="button"
              aria-label="Remonter dans l'historique"
              disabled={!timeline.hasOlderHistory}
              onClick={() =>
                setViewCenterIndex((prev) => Math.max(0, prev - TIMELINE_PAST_RADIUS))
              }
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-[var(--border-default)] text-[11px] font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              ← Historique
            </button>
            {timeline.hasNewerHistory && (
              <button
                type="button"
                aria-label={`Revenir à la carte en cours (${currentNode?.label ?? 'Carte 1'})`}
                onClick={() => {
                  setViewCenterIndex(currentIndex);
                  setFocusedIndex(currentIndex);
                }}
                className="min-h-[44px] px-2.5 rounded-lg bg-amber-950/80 hover:bg-amber-900/80 border border-amber-400/80 text-[11px] font-orbitron font-bold text-amber-200 cursor-pointer"
              >
                ★ {currentNode?.label ?? 'Carte 1'}
              </button>
            )}
            <button
              type="button"
              aria-label="Avancer vers la carte en cours"
              disabled={!timeline.hasNewerHistory}
              onClick={() =>
                setViewCenterIndex((prev) => Math.min(currentIndex, prev + TIMELINE_PAST_RADIUS))
              }
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-40 border border-[var(--border-default)] text-[11px] font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              Avancer →
            </button>
          </div>
        </div>

        {/* Action principale 1 clic pour la carte en cours */}
        {currentNode && (
          <div
            data-current-mission-hero="true"
            className="p-3 rounded-xl bg-gradient-to-r from-amber-950/65 via-stone-900/95 to-slate-950 border-2 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded bg-amber-900/90 border border-amber-300 font-orbitron text-xs font-black text-white sh-tabular">
                  ★ {currentNode.label} · En cours
                </span>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold leading-none ${getTierVisual(currentNode.tier, difficultyLadder).badgeClass}`}
                >
                  {currentNode.tierLabel}
                </span>
                <span className="text-xs font-bold text-[var(--text-secondary)] sh-tabular">
                  D {currentNode.dangerScore.toFixed(1)}
                </span>
                {currentNode.spikeKind !== 'none' && (
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-orbitron font-bold leading-none ${getSpikeVisual(currentNode.spikeKind).badgeClass}`}
                  >
                    {getSpikeVisual(currentNode.spikeKind).shortLabel}
                    <span className="sr-only">
                      {' '}
                      — {getSpikeVisual(currentNode.spikeKind).srText}
                    </span>
                  </span>
                )}
              </div>
              <div className="text-xs sm:text-sm font-semibold text-[var(--text-primary)] flex items-center gap-1.5 flex-wrap">
                <span aria-hidden="true">{getObjectiveIcon(currentNode.missionType)}</span>
                <span>{getMissionTypeShortLabel(currentNode.missionType)}</span>
                <span className="text-[var(--text-muted)]">·</span>
                <span className="text-[var(--text-secondary)]">{currentNode.title}</span>
              </div>
            </div>

            <ActionButton
              variant="valider"
              size="lg"
              data-primary-play="true"
              data-deploy-card={currentNode.cardNumber}
              onClick={() => handleDeployNode(currentNode)}
              className="font-orbitron tracking-wider shrink-0"
            >
              ▶ Jouer {currentNode.label}
            </ActionButton>
          </div>
        )}

        {/* Frise horizontale glissante des missions (historique → en cours → horizon difficulté → verrouillées) */}
        <div
          ref={timelineTrackRef}
          role="list"
          aria-label="Frise chronologique des missions"
          data-timeline-track="true"
          className="relative flex items-stretch gap-2 overflow-x-auto pb-1.5 snap-x snap-mandatory max-sm:px-[calc(50%-92px)] sm:px-1"
        >
          {timeline.nodes.map((node) => {
            const isFocused = focusedIndex === node.index;

            if (node.state === 'locked') {
              return (
                <article
                  key={node.index}
                  role="listitem"
                  ref={registerCardRef(node.index)}
                  tabIndex={isFocused ? 0 : -1}
                  aria-label={`${node.label}, verrouillée`}
                  aria-disabled="true"
                  data-timeline-card={node.cardNumber}
                  data-timeline-state="locked"
                  onFocus={() => setFocusedIndex(node.index)}
                  className="snap-center first:ml-auto last:mr-auto shrink-0 w-[144px] sm:w-[156px] p-2.5 rounded-xl border border-dashed border-slate-700/80 bg-slate-950/60 opacity-50 flex flex-col items-center justify-between gap-2 text-center select-none focus-visible:outline-2 focus-visible:outline-[var(--border-focus)]"
                >
                  <span className="font-orbitron text-xs font-bold text-[var(--text-muted)] sh-tabular">
                    {node.label}
                  </span>
                  <div className="flex flex-col items-center gap-1 py-2">
                    <span aria-hidden="true" className="text-xl leading-none">
                      🔒
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                      Verrouillée
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500">Hors portée</span>
                </article>
              );
            }

            if (node.state === 'upcoming') {
              const tierVisual = getTierVisual(node.tier, difficultyLadder);
              const spikeVisual = getSpikeVisual(node.spikeKind);
              const dangerText = node.dangerScore.toFixed(1);
              return (
                <article
                  key={node.index}
                  role="listitem"
                  ref={registerCardRef(node.index)}
                  tabIndex={isFocused ? 0 : -1}
                  aria-label={`${node.label}, à venir, palier ${node.tierLabel}, dangerosité ${dangerText}${spikeVisual.srText ? `, ${spikeVisual.srText}` : ''}`}
                  aria-disabled="true"
                  data-timeline-card={node.cardNumber}
                  data-timeline-state="upcoming"
                  data-spike-kind={node.spikeKind}
                  onFocus={() => setFocusedIndex(node.index)}
                  className={`snap-center first:ml-auto last:mr-auto shrink-0 w-[156px] sm:w-[168px] p-2.5 rounded-xl border flex flex-col justify-between gap-2 opacity-85 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] ${
                    spikeVisual.kind !== 'none'
                      ? spikeVisual.cardClass
                      : 'bg-slate-900/75 border-[var(--border-default)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-orbitron text-xs font-bold text-[var(--text-secondary)] sh-tabular">
                      {node.label}
                    </span>
                    {spikeVisual.kind !== 'none' && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-orbitron font-bold leading-none ${spikeVisual.badgeClass}`}
                      >
                        {spikeVisual.shortLabel}
                        <span className="sr-only"> — {spikeVisual.srText}</span>
                      </span>
                    )}
                  </div>

                  <div className="py-1 space-y-1.5">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold leading-none ${tierVisual.badgeClass}`}
                    >
                      {node.tierLabel}
                    </span>
                    <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] sh-tabular">
                      D {dangerText}
                    </div>
                  </div>

                  <span className="text-[11px] font-semibold text-[var(--text-muted)]">
                    À venir · Signal masqué
                  </span>
                </article>
              );
            }

            // Carte jouable : 'past' (historique rejouable) ou 'current' (en cours)
            const isCurrent = node.state === 'current';
            const tierVisual = getTierVisual(node.tier, difficultyLadder);
            const spikeVisual = getSpikeVisual(node.spikeKind);
            const typeShort = getMissionTypeShortLabel(node.missionType);
            const dangerText = node.dangerScore.toFixed(1);

            return (
              <article
                key={node.index}
                role="listitem"
                ref={registerCardRef(node.index)}
                tabIndex={isFocused ? 0 : -1}
                aria-current={isCurrent ? 'step' : undefined}
                aria-label={`${node.label}, ${isCurrent ? 'en cours' : 'historique'}, ${typeShort}, palier ${node.tierLabel}, dangerosité ${dangerText}${node.completed ? ', remplie' : ''}`}
                data-timeline-card={node.cardNumber}
                data-timeline-state={node.state}
                data-spike-kind={node.spikeKind}
                onFocus={() => {
                  setFocusedIndex(node.index);
                  previewNodeIfNotStarted(node);
                }}
                onClick={() => {
                  setFocusedIndex(node.index);
                  previewNodeIfNotStarted(node);
                }}
                className={`snap-center first:ml-auto last:mr-auto shrink-0 w-[184px] sm:w-[200px] p-2.5 rounded-xl border transition flex flex-col justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] ${
                  isCurrent
                    ? 'bg-amber-950/75 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : node.completed
                      ? 'bg-cyan-950/35 border-cyan-600/70 hover:border-cyan-400'
                      : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-orbitron text-xs font-bold sh-tabular ${
                      isCurrent ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {isCurrent ? '★ ' : ''}
                    {node.label}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    {spikeVisual.kind !== 'none' && (
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[10px] font-orbitron font-bold leading-none ${spikeVisual.badgeClass}`}
                      >
                        {spikeVisual.shortLabel}
                        <span className="sr-only"> — {spikeVisual.srText}</span>
                      </span>
                    )}
                    {node.completed && (
                      <span
                        className="text-xs font-black text-cyan-300"
                        title="Mission remplie"
                        aria-label="Mission remplie"
                      >
                        ✓
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1 truncate">
                    <span aria-hidden="true">{getObjectiveIcon(node.missionType)}</span>
                    <span className="truncate">{typeShort}</span>
                  </div>
                  <div className="flex items-center justify-between gap-1.5 text-[11px]">
                    <span
                      className={`px-1.5 py-0.5 rounded border font-semibold leading-none ${tierVisual.badgeClass}`}
                    >
                      {node.tierLabel}
                    </span>
                    <span className="font-bold text-[var(--text-secondary)] sh-tabular">
                      D {dangerText}
                    </span>
                  </div>
                  {node.bestTurns !== undefined && (
                    <div className="text-[10px] text-cyan-200/90 sh-tabular">
                      Record : {node.bestTurns} t · {node.bestKills ?? 0} élim.
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  data-deploy-node={node.cardNumber}
                  aria-label={`${isCurrent ? 'Jouer' : 'Rejouer'} ${node.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeployNode(node);
                  }}
                  className={`sh-btn sh-btn--sm w-full font-orbitron tracking-wide ${
                    isCurrent ? 'sh-btn--valider' : 'sh-btn--neutre'
                  }`}
                >
                  {isCurrent ? '▶ Jouer' : '↺ Rejouer'}
                </button>
              </article>
            );
          })}
        </div>
      </section>

      {/* Rappel discret clavier & durée du tour */}
      <footer className="pt-0.5 flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-muted)]">
        <span>Clavier : ← / → chronologie · Début / Fin · Entrée jouer</span>
        <span className="inline-flex items-center gap-2">
          <span>
            ⏱ Tour :{' '}
            <strong className="text-[var(--text-secondary)]">
              {timerEnabled ? formatTimerPreset(timerSeconds) : 'illimitée'}
            </strong>
          </span>
          <Link
            to={settingsPath}
            className="font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
          >
            Paramètres →
          </Link>
        </span>
      </footer>
    </div>
  );
}
