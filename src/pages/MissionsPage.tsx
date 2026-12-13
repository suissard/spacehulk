import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import {
  getMissionTypeShortLabel,
  getSpikeVisual,
  getTierVisual,
} from '../components/CampaignDifficulty';
import { ROUTES } from '../domain/routes';
import {
  DEFAULT_CAMPAIGN_LENGTH,
  generateCampaignSequence,
  getCampaignNominalLength,
  resolveCampaignCardMission,
  type CampaignCard,
} from '../game/campaign';
import { computeDifficultyProfile, type ProceduralWinType } from '../game/generator';
import { loadPlayedCatalogSeeds, savePlayedCatalogSeeds } from '../game/missionSelector';
import { getProceduralMission } from '../game/missions';
import { getDifficultyTierLabel, type SeedCatalog } from '../game/seedCatalog';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import type { MissionDef } from '../game/types';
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
  getNextUncompletedMission,
  getProceduralProgressKey,
} from '../utils/progression';
import { loadSeedCatalogCached } from '../utils/seedCatalogClient';
import { getObjectiveIcon } from '../utils/uxHelpers';
import {
  DEFAULT_MISSION_FILTERS,
  MISSION_TYPE_OPTIONS,
  filterCampaignCards,
  hasActiveMissionFilters,
  isSeedAlreadyPlayed,
  resolveContractsKeyboardAction,
  type MissionFilters,
  type PlayedSeedFilter,
} from './missionsUx';

const PAGE_SIZE = 20;
const MAX_MISSION_NUMBER = 999_999;

function clampMissionNumber(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(MAX_MISSION_NUMBER, Math.floor(value)));
}

function clampCampaignIndex(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(MAX_MISSION_NUMBER - 1, Math.floor(value)));
}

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
  const { unlockedLoadouts } = useEconomy();
  const {
    openOnboarding,
    openPaint,
    setMissionsTab,
    missionsProcNumber,
    setMissionsProcNumber,
  } = useUiOverlay();
  const { dispatch, startSelectedMission } = useGameDispatch();

  const nextUncompleted = useMemo(() => getNextUncompletedMission(progression), [progression]);
  const [seedInput, setSeedInput] = useState(() => String(missionsProcNumber));
  const [pageStart, setPageStart] = useState(
    () => Math.floor((missionsProcNumber - 1) / PAGE_SIZE) * PAGE_SIZE + 1,
  );
  const [filters, setFilters] = useState<MissionFilters>(DEFAULT_MISSION_FILTERS);
  const [playedCatalogSeeds, setPlayedCatalogSeeds] = useState<number[]>(() =>
    loadPlayedCatalogSeeds(getBrowserStorage()),
  );

  const playedSeedsSet = useMemo(() => new Set(playedCatalogSeeds), [playedCatalogSeeds]);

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

  const [campaignPageStartIdx, setCampaignPageStartIdx] = useState(() =>
    campaignIndex !== null ? Math.floor(campaignIndex / PAGE_SIZE) * PAGE_SIZE : 0,
  );
  const [selectedCampaignIdx, setSelectedCampaignIdx] = useState<number>(() => campaignIndex ?? 0);
  const [campaignJumpInput, setCampaignJumpInput] = useState(() =>
    String((campaignIndex ?? 0) + 1),
  );

  const filtersActive = hasActiveMissionFilters(filters);

  const sequenceLength = useMemo(() => {
    const nominalLength = getCampaignNominalLength(campaignCurveConfig, difficultyLadder);
    const needed = Math.max(
      DEFAULT_CAMPAIGN_LENGTH,
      nominalLength,
      campaignPageStartIdx + PAGE_SIZE * 2,
      selectedCampaignIdx + PAGE_SIZE,
      (campaignIndex ?? 0) + PAGE_SIZE,
    );
    return Math.ceil(needed / 40) * 40;
  }, [
    campaignCurveConfig,
    difficultyLadder,
    campaignPageStartIdx,
    selectedCampaignIdx,
    campaignIndex,
  ]);

  const campaignResult = useMemo(() => {
    if (!useSeedCatalog || !catalogLoaded) return null;
    return generateCampaignSequence(catalogPayload, sequenceLength, {
      curve: campaignCurveConfig,
      ladder: difficultyLadder,
    });
  }, [
    useSeedCatalog,
    catalogLoaded,
    catalogPayload,
    sequenceLength,
    campaignCurveConfig,
    difficultyLadder,
  ]);

  const campaignActive = Boolean(
    useSeedCatalog &&
      campaignResult &&
      campaignResult.source === 'catalog' &&
      campaignResult.cards.length > 0,
  );

  const firstUncompletedCampaignIdx = useMemo(() => {
    if (!campaignResult || campaignResult.cards.length === 0) return 0;
    const found = campaignResult.cards.findIndex(
      (card) => !progression.completed[getProceduralProgressKey(card.seed)],
    );
    return found >= 0 ? found : campaignResult.cards.length - 1;
  }, [campaignResult, progression.completed]);

  const syncedInitialCampaignRef = useRef(false);
  useEffect(() => {
    if (!campaignActive || !campaignResult || syncedInitialCampaignRef.current) return;
    syncedInitialCampaignRef.current = true;
    const targetIdx =
      campaignIndex !== null
        ? Math.min(campaignIndex, campaignResult.cards.length - 1)
        : firstUncompletedCampaignIdx;
    setSelectedCampaignIdx(targetIdx);
    setCampaignPageStartIdx(Math.floor(targetIdx / PAGE_SIZE) * PAGE_SIZE);
    setCampaignJumpInput(String(targetIdx + 1));
    const card = campaignResult.cards[targetIdx];
    if (card) {
      setMissionsProcNumber(card.seed);
      setSeedInput(String(card.seed));
    }
  }, [
    campaignActive,
    campaignResult,
    campaignIndex,
    firstUncompletedCampaignIdx,
    setMissionsProcNumber,
  ]);

  const filteredCampaignCards = useMemo(() => {
    if (!campaignActive || !campaignResult) return [];
    return filterCampaignCards(campaignResult.cards, filters, progression, playedSeedsSet);
  }, [campaignActive, campaignResult, filters, progression, playedSeedsSet]);

  const campaignPageCards = useMemo(() => {
    if (!campaignActive) return [];
    return filteredCampaignCards.slice(campaignPageStartIdx, campaignPageStartIdx + PAGE_SIZE);
  }, [campaignActive, filteredCampaignCards, campaignPageStartIdx]);

  const selectedCampaignCard: CampaignCard | null = useMemo(() => {
    if (!campaignActive || !campaignResult) return null;
    if (filtersActive) {
      return (
        campaignPageCards.find((c) => c.index === selectedCampaignIdx) ??
        campaignPageCards[0] ??
        null
      );
    }
    const idx = Math.max(0, Math.min(campaignResult.cards.length - 1, selectedCampaignIdx));
    return campaignResult.cards[idx] ?? null;
  }, [campaignActive, campaignResult, filtersActive, campaignPageCards, selectedCampaignIdx]);

  const curMission: MissionDef = useMemo(
    () =>
      selectedCampaignCard
        ? resolveCampaignCardMission(selectedCampaignCard)
        : getProceduralMission(missionsProcNumber, { cardNumber: missionsProcNumber }),
    [selectedCampaignCard, missionsProcNumber],
  );

  const levelsCompletedCount = getCompletedLevelsCount(progression);
  const tutorialsCompletedCount = getCompletedTutorialsCount(progression);

  const fallbackPageNumbers = useMemo(() => {
    const raw = Array.from({ length: PAGE_SIZE }, (_, i) => pageStart + i);
    if (!filtersActive) return raw;
    return raw.filter((num) => {
      const mis = getProceduralMission(num);
      const profile = computeDifficultyProfile(num);
      if (filters.tier !== 'all' && profile.tier !== filters.tier) return false;
      if (filters.type !== 'all' && mis.winType !== filters.type) return false;
      if (filters.played !== 'all') {
        const played = isSeedAlreadyPlayed(num, progression, playedSeedsSet);
        if (filters.played === 'played' && !played) return false;
        if (filters.played === 'unplayed' && played) return false;
      }
      return true;
    });
  }, [pageStart, filtersActive, filters, progression, playedSeedsSet]);

  const cardRefs = useRef<Map<number, HTMLElement>>(new Map());
  const registerCardRef = useCallback(
    (key: number) => (el: HTMLElement | null) => {
      if (el) cardRefs.current.set(key, el);
      else cardRefs.current.delete(key);
    },
    [],
  );

  const previewIfNotStarted = useCallback(
    (missionIndex: number, mission?: MissionDef) => {
      if (!state.started) {
        dispatch({
          type: 'PREVIEW_MISSION',
          missionIndex,
          mission,
          unlockedLoadouts,
        });
      }
    },
    [dispatch, state.started, unlockedLoadouts],
  );

  const rememberPlayedSeed = useCallback((seed: number) => {
    setPlayedCatalogSeeds((prev) => {
      if (prev.includes(seed)) return prev;
      const next = [...prev, seed];
      savePlayedCatalogSeeds(next, getBrowserStorage());
      return next;
    });
  }, []);

  const handleSelectProcedural = useCallback(
    (num: number) => {
      const clamped = clampMissionNumber(num);
      setMissionsTab('procedural');
      setMissionsProcNumber(clamped);
      setSeedInput(String(clamped));
      setPageStart(Math.floor((clamped - 1) / PAGE_SIZE) * PAGE_SIZE + 1);
      previewIfNotStarted(clamped - 1, getProceduralMission(clamped, { cardNumber: clamped }));
    },
    [previewIfNotStarted, setMissionsProcNumber, setMissionsTab],
  );

  const handleSelectCampaignCard = useCallback(
    (idx: number) => {
      if (!campaignResult) return;
      const clampedIdx = clampCampaignIndex(idx);
      const card = campaignResult.cards[clampedIdx];
      setMissionsTab('procedural');
      setSelectedCampaignIdx(clampedIdx);
      setCampaignIndex(clampedIdx);
      setCampaignJumpInput(String(clampedIdx + 1));
      if (!filtersActive) {
        setCampaignPageStartIdx(Math.floor(clampedIdx / PAGE_SIZE) * PAGE_SIZE);
      }
      if (card) {
        setMissionsProcNumber(card.seed);
        setSeedInput(String(card.seed));
        previewIfNotStarted(card.seed - 1, resolveCampaignCardMission(card));
      }
    },
    [
      campaignResult,
      filtersActive,
      previewIfNotStarted,
      setCampaignIndex,
      setMissionsProcNumber,
      setMissionsTab,
    ],
  );

  const handleDeployCampaignCard = useCallback(
    (card: CampaignCard) => {
      setMissionsTab('procedural');
      setSelectedCampaignIdx(card.index);
      setCampaignIndex(card.index);
      setMissionsProcNumber(card.seed);
      rememberPlayedSeed(card.seed);
      const mission = resolveCampaignCardMission(card);
      startSelectedMission(card.seed - 1, timerEnabled, mission, timerSeconds);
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

  const handleDeployProcedural = useCallback(
    (seed: number) => {
      const clamped = clampMissionNumber(seed);
      setMissionsTab('procedural');
      setMissionsProcNumber(clamped);
      rememberPlayedSeed(clamped);
      const mission = getProceduralMission(clamped, { cardNumber: clamped });
      startSelectedMission(clamped - 1, timerEnabled, mission, timerSeconds);
    },
    [rememberPlayedSeed, setMissionsProcNumber, setMissionsTab, startSelectedMission, timerEnabled, timerSeconds],
  );

  const handleSeedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(seedInput, 10);
    if (!Number.isNaN(parsed)) {
      handleSelectProcedural(parsed);
    }
  };

  const handleCampaignJumpSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(campaignJumpInput, 10);
    if (!Number.isNaN(parsed) && parsed >= 1) {
      setFilters(DEFAULT_MISSION_FILTERS);
      handleSelectCampaignCard(parsed - 1);
    }
  };

  const updateFilter = <K extends keyof MissionFilters>(key: K, value: MissionFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setCampaignPageStartIdx(0);
  };

  const resetFilters = () => {
    setFilters(DEFAULT_MISSION_FILTERS);
    if (campaignActive) {
      setCampaignPageStartIdx(Math.floor(selectedCampaignIdx / PAGE_SIZE) * PAGE_SIZE);
    }
  };

  const hasPrevPage = campaignActive ? campaignPageStartIdx > 0 : pageStart > 1;
  const hasNextPage = campaignActive
    ? filtersActive
      ? campaignPageStartIdx + PAGE_SIZE < filteredCampaignCards.length
      : campaignPageStartIdx + PAGE_SIZE < MAX_MISSION_NUMBER
    : pageStart + PAGE_SIZE <= MAX_MISSION_NUMBER;

  const goToPrevPage = useCallback(() => {
    if (campaignActive) {
      setCampaignPageStartIdx((p) => {
        const next = Math.max(0, p - PAGE_SIZE);
        const firstCard = filteredCampaignCards[next];
        if (firstCard) setSelectedCampaignIdx(firstCard.index);
        return next;
      });
    } else {
      setPageStart((p) => {
        const next = Math.max(1, p - PAGE_SIZE);
        setMissionsProcNumber(next);
        return next;
      });
    }
  }, [campaignActive, filteredCampaignCards, setMissionsProcNumber]);

  const goToNextPage = useCallback(() => {
    if (campaignActive) {
      setCampaignPageStartIdx((p) => {
        const maxStart = filtersActive
          ? Math.max(0, Math.floor((filteredCampaignCards.length - 1) / PAGE_SIZE) * PAGE_SIZE)
          : MAX_MISSION_NUMBER - PAGE_SIZE;
        const next = Math.min(maxStart, p + PAGE_SIZE);
        const firstCard = filteredCampaignCards[next];
        if (firstCard) setSelectedCampaignIdx(firstCard.index);
        return next;
      });
    } else {
      setPageStart((p) => {
        const next = Math.min(MAX_MISSION_NUMBER - PAGE_SIZE + 1, p + PAGE_SIZE);
        setMissionsProcNumber(next);
        return next;
      });
    }
  }, [campaignActive, filtersActive, filteredCampaignCards, setMissionsProcNumber]);

  const handleContainerKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const tag = target?.tagName ?? '';
    const isFormField = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
    const isInteractiveControl = tag === 'BUTTON' || tag === 'A';

    const activeIndexInPage = campaignActive
      ? campaignPageCards.findIndex((c) => c.index === selectedCampaignCard?.index)
      : fallbackPageNumbers.findIndex((n) => n === missionsProcNumber);
    const pageCount = campaignActive ? campaignPageCards.length : fallbackPageNumbers.length;

    const action = resolveContractsKeyboardAction({
      key: e.key,
      isFormField,
      isInteractiveControl,
      activeIndexInPage,
      pageCount,
      hasPrevPage,
      hasNextPage,
    });
    if (!action) return;
    e.preventDefault();

    if (action.type === 'prev_page') {
      goToPrevPage();
      return;
    }
    if (action.type === 'next_page') {
      goToNextPage();
      return;
    }
    if (action.type === 'select_in_page') {
      if (campaignActive) {
        const card = campaignPageCards[action.index];
        if (card) {
          handleSelectCampaignCard(card.index);
          cardRefs.current.get(card.index)?.focus();
        }
      } else {
        const num = fallbackPageNumbers[action.index];
        if (num !== undefined) {
          handleSelectProcedural(num);
          cardRefs.current.get(num)?.focus();
        }
      }
      return;
    }
    if (action.type === 'deploy_selected') {
      if (campaignActive && selectedCampaignCard) {
        handleDeployCampaignCard(selectedCampaignCard);
      } else {
        handleDeployProcedural(missionsProcNumber);
      }
    }
  };

  const resumeCard =
    campaignActive && campaignResult
      ? (campaignResult.cards[firstUncompletedCampaignIdx] ?? campaignResult.cards[0])
      : null;

  const headerCurve = selectedCampaignCard?.curve ?? resumeCard?.curve ?? null;
  const headerBaseTierLabel = headerCurve
    ? getDifficultyTierLabel(headerCurve.baseTier, difficultyLadder)
    : getDifficultyTierLabel(1, difficultyLadder);
  const resumeTierVisual = resumeCard ? getTierVisual(resumeCard.tier, difficultyLadder) : null;
  const resumeSpikeVisual = resumeCard ? getSpikeVisual(resumeCard.spikeKind) : null;
  const nextProceduralMission = useMemo(
    () => getProceduralMission(nextUncompleted),
    [nextUncompleted],
  );

  const settingsPath = inModal ? ROUTES.gameSettings : ROUTES.settings;
  const timelinePath = inModal ? ROUTES.gameTimeline : ROUTES.timeline;

  const paginationSummary = campaignActive
    ? filtersActive
      ? `${filteredCampaignCards.length} contrat${filteredCampaignCards.length > 1 ? 's' : ''}`
      : `Cartes #${campaignPageStartIdx + 1} – #${campaignPageStartIdx + PAGE_SIZE}`
    : `Contrats #${pageStart} – #${pageStart + PAGE_SIZE - 1}`;

  return (
    <div
      data-contracts-workspace="true"
      onKeyDown={handleContainerKeyDown}
      className={
        inModal
          ? 'p-3 sm:p-4 overflow-y-auto space-y-2.5 flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--rust-700)]/80 bg-[var(--surface-panel)] p-3 sm:p-4 space-y-2.5 shadow-xl'
      }
    >
      {/* En-tête compact sur une seule ligne : progression + compteurs + liens discrets */}
      <section
        aria-label="Progression de la campagne"
        data-campaign-header="compact"
        className="px-3 py-1.5 rounded-lg bg-slate-950/90 border border-[var(--rust-700)]/75 flex items-center justify-between gap-2 flex-wrap text-xs"
      >
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          {campaignActive && headerCurve && (
            <span className="font-orbitron font-bold text-[var(--amber-200)] sh-tabular">
              {headerCurve.blockEndCard !== null
                ? `Cartes ${headerCurve.blockStartCard}-${headerCurve.blockEndCard} · ${headerBaseTierLabel}`
                : `Cartes ${headerCurve.blockStartCard}+ · ${headerBaseTierLabel}`}
              {' · '}
              <span className="text-cyan-200 font-semibold">
                {headerCurve.nextRiseInMaps !== null
                  ? `prochaine hausse dans ${headerCurve.nextRiseInMaps} carte${headerCurve.nextRiseInMaps > 1 ? 's' : ''}`
                  : 'Palier maximal atteint'}
              </span>
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/70 text-[11px] font-bold text-cyan-200 sh-tabular">
            ✓ {formatTabularCounter(levelsCompletedCount)} sect.
          </span>
          <span className="font-orbitron font-bold text-[var(--amber-300)] sh-tabular text-[11px]">
            🔓 {unlockedLoadouts.length}/{ROLE_UNLOCK_SCHEDULE.length} équipements
          </span>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {tutorialsCompletedCount < TUTORIAL_MISSIONS.length && (
            <button
              type="button"
              onClick={openOnboarding}
              className="min-h-[44px] px-2 inline-flex items-center gap-1 rounded-lg bg-cyan-950/60 border border-cyan-600/60 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-900/70 cursor-pointer sh-tabular"
            >
              🎓 Formation {formatTabularCounter(tutorialsCompletedCount, TUTORIAL_MISSIONS.length)}
            </button>
          )}
          <Link
            to={timelinePath}
            className="min-h-[44px] px-1 inline-flex items-center gap-1 text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
          >
            📅 Chronologie des déblocages →
          </Link>
          <Link
            to={settingsPath}
            className="min-h-[44px] px-1 inline-flex items-center text-[11px] font-semibold text-[var(--text-muted)] hover:text-cyan-200 underline-offset-2 hover:underline"
          >
            Courbe →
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
      </section>

      {/* Carte « Reprendre » compacte : une ligne, un bouton de déploiement 1 clic */}
      {campaignActive && resumeCard && resumeTierVisual ? (
        <section
          aria-label="Reprendre la campagne"
          data-resume-bar="compact"
          className="px-3 py-1.5 rounded-lg bg-amber-950/35 border border-amber-500/70 flex items-center justify-between gap-2 flex-wrap text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="font-orbitron font-bold text-amber-300 sh-tabular">
              ★ Reprendre · Carte #{resumeCard.cardNumber}
            </span>
            <span className="text-[var(--text-secondary)] font-semibold">
              {getObjectiveIcon(resumeCard.missionType)}{' '}
              {getMissionTypeShortLabel(resumeCard.missionType)}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold leading-none ${resumeTierVisual.badgeClass}`}
            >
              {resumeTierVisual.label}
            </span>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] sh-tabular">
              D {resumeCard.dangerScore.toFixed(1)}
            </span>
            {resumeSpikeVisual && resumeSpikeVisual.kind !== 'none' && (
              <span
                className={`px-1.5 py-0.5 rounded border text-[10px] font-orbitron font-bold leading-none ${resumeSpikeVisual.badgeClass}`}
              >
                {resumeSpikeVisual.shortLabel}
              </span>
            )}
          </div>
          <ActionButton
            variant="valider"
            size="sm"
            onClick={() => handleDeployCampaignCard(resumeCard)}
            className="font-orbitron shrink-0"
          >
            ▶ Déployer #{resumeCard.cardNumber}
          </ActionButton>
        </section>
      ) : (
        <section
          aria-label="Prochain contrat"
          data-resume-bar="compact"
          className="px-3 py-1.5 rounded-lg bg-amber-950/35 border border-amber-500/70 flex items-center justify-between gap-2 flex-wrap text-xs"
        >
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="font-orbitron font-bold text-amber-300 sh-tabular">
              ★ Reprendre · Contrat #{nextUncompleted}
            </span>
            <span className="text-[var(--text-secondary)] font-semibold">
              {getObjectiveIcon(nextProceduralMission.winType)} {nextProceduralMission.shortObj}
            </span>
          </div>
          <ActionButton
            variant="valider"
            size="sm"
            onClick={() => handleDeployProcedural(nextUncompleted)}
            className="font-orbitron shrink-0"
          >
            ▶ Déployer #{nextUncompleted}
          </ActionButton>
        </section>
      )}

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

      {/* Barre de filtres et pagination collante */}
      <div
        role="region"
        aria-label="Filtres et pagination des contrats"
        data-sticky-filters="true"
        className="sticky top-0 z-10 px-2.5 py-1.5 rounded-lg bg-slate-950/95 backdrop-blur-md border border-[var(--border-default)] shadow-md flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="missions-filter-tier"
              className="text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Palier
            </label>
            <select
              id="missions-filter-tier"
              value={filters.tier === 'all' ? 'all' : String(filters.tier)}
              onChange={(e) =>
                updateFilter('tier', e.target.value === 'all' ? 'all' : Number(e.target.value))
              }
              className="min-h-[44px] px-2 rounded-lg bg-slate-900 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              <option value="all">Tous</option>
              {difficultyLadder.map((step, idx) => (
                <option key={step.key} value={String(idx + 1)}>
                  {step.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="missions-filter-type"
              className="text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Type
            </label>
            <select
              id="missions-filter-type"
              value={filters.type}
              onChange={(e) =>
                updateFilter('type', e.target.value as ProceduralWinType | 'all')
              }
              className="min-h-[44px] px-2 rounded-lg bg-slate-900 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              <option value="all">Tous</option>
              {MISSION_TYPE_OPTIONS.map((winType) => (
                <option key={winType} value={winType}>
                  {getMissionTypeShortLabel(winType)}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5">
            <label
              htmlFor="missions-filter-played"
              className="text-[11px] font-semibold text-[var(--text-secondary)]"
            >
              Statut
            </label>
            <select
              id="missions-filter-played"
              value={filters.played}
              onChange={(e) => updateFilter('played', e.target.value as PlayedSeedFilter)}
              className="min-h-[44px] px-2 rounded-lg bg-slate-900 border border-[var(--border-default)] text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
            >
              <option value="all">Toutes les seeds</option>
              <option value="unplayed">Non jouées</option>
              <option value="played">Déjà jouées</option>
            </select>
          </div>

          {filtersActive && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-[11px] font-semibold text-amber-200 cursor-pointer"
            >
              ✕ Effacer
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <form
            onSubmit={campaignActive ? handleCampaignJumpSubmit : handleSeedSubmit}
            className="flex items-center gap-1"
            aria-label={
              campaignActive
                ? 'Accès direct par numéro de carte'
                : 'Accès direct par numéro de contrat'
            }
          >
            <label
              htmlFor={campaignActive ? 'campaign-card-input' : 'mission-seed-input'}
              className="text-[11px] font-semibold text-[var(--text-muted)]"
            >
              N°
            </label>
            <input
              id={campaignActive ? 'campaign-card-input' : 'mission-seed-input'}
              type="number"
              min={1}
              max={MAX_MISSION_NUMBER}
              inputMode="numeric"
              value={campaignActive ? campaignJumpInput : seedInput}
              onChange={(e) => {
                if (campaignActive) {
                  setCampaignJumpInput(e.target.value);
                } else {
                  setSeedInput(e.target.value);
                }
              }}
              className="w-16 min-h-[44px] px-2 rounded-lg bg-slate-900 border border-[var(--border-strong)] font-orbitron text-xs font-bold text-[var(--text-primary)] sh-tabular"
            />
            <button
              type="submit"
              className="min-h-[44px] px-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-[11px] font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
            >
              Aller
            </button>
          </form>

          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Page précédente"
              onClick={goToPrevPage}
              disabled={!hasPrevPage}
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              ←
            </button>
            <span className="font-orbitron text-[11px] font-bold text-[var(--text-secondary)] sh-tabular px-1 whitespace-nowrap">
              {paginationSummary}
            </span>
            <button
              type="button"
              aria-label="Page suivante"
              onClick={goToNextPage}
              disabled={!hasNextPage}
              className="min-h-[44px] px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              →
            </button>
          </div>
        </div>
      </div>

      {/* Grille responsive de contrats (3 col. desktop large, 2 tablette, 1 mobile, sans hauteur fixe arbitraire) */}
      {campaignActive && campaignResult ? (
        campaignPageCards.length === 0 ? (
          <div
            role="status"
            className="p-4 rounded-xl bg-slate-950/80 border border-[var(--border-default)] text-center space-y-2 text-xs text-[var(--text-secondary)]"
          >
            <p>Aucun contrat ne correspond aux filtres sélectionnés.</p>
            <ActionButton variant="neutre" size="sm" onClick={resetFilters}>
              Réinitialiser les filtres
            </ActionButton>
          </div>
        ) : (
          <div
            role="region"
            aria-label="Contrats de la campagne"
            data-contracts-grid="campaign"
            className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5"
          >
            {campaignPageCards.map((card) => {
              const active = selectedCampaignCard?.index === card.index;
              const isResume = card.index === firstUncompletedCampaignIdx;
              const done = Boolean(progression.completed[getProceduralProgressKey(card.seed)]);
              const played = isSeedAlreadyPlayed(card.seed, progression, playedSeedsSet);
              const tierVisual = getTierVisual(card.tier, difficultyLadder);
              const spikeVisual = getSpikeVisual(card.spikeKind);
              const typeShort = getMissionTypeShortLabel(card.missionType);
              const dangerText = card.dangerScore.toFixed(1);

              const cardAriaLabel = [
                `Carte ${card.cardNumber}`,
                typeShort,
                `palier ${tierVisual.label}`,
                `dangerosité ${dangerText}`,
                spikeVisual.srText || null,
                isResume ? 'prochaine recommandée' : null,
                done ? 'remplie' : played ? 'déjà jouée' : null,
              ]
                .filter((x): x is string => Boolean(x))
                .join(', ');

              return (
                <article
                  key={card.index}
                  ref={registerCardRef(card.index)}
                  tabIndex={active ? 0 : -1}
                  aria-label={cardAriaLabel}
                  data-campaign-card={card.cardNumber}
                  data-spike-kind={card.spikeKind}
                  data-selected={active ? 'true' : undefined}
                  onClick={() => handleSelectCampaignCard(card.index)}
                  className={`p-2.5 rounded-xl border transition flex flex-col justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] ${
                    active
                      ? 'bg-amber-950/70 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : done
                        ? 'bg-cyan-950/40 border-cyan-600/70 hover:border-cyan-400'
                        : spikeVisual.kind !== 'none'
                          ? spikeVisual.cardClass
                          : isResume
                            ? 'bg-amber-950/30 border-amber-500/70 hover:border-amber-400'
                            : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className={`font-orbitron text-xs font-bold sh-tabular ${
                        active || isResume ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {isResume ? '★ ' : ''}CARTE #{card.cardNumber}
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
                      {done && (
                        <span
                          className="text-xs font-black text-cyan-300"
                          title="Contrat rempli"
                          aria-label="Contrat rempli"
                        >
                          ✓
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1">
                      <span aria-hidden="true">{getObjectiveIcon(card.missionType)}</span>
                      <span>{typeShort}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold leading-none ${tierVisual.badgeClass}`}
                      >
                        {tierVisual.label}
                      </span>
                      <span className="text-[11px] font-bold text-[var(--text-secondary)] sh-tabular">
                        D {dangerText}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-deploy-card={card.cardNumber}
                    aria-label={`Déployer Carte #${card.cardNumber} (${typeShort}, ${tierVisual.label}, D ${dangerText})`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeployCampaignCard(card);
                    }}
                    className="sh-btn sh-btn--valider sh-btn--sm w-full font-orbitron tracking-wide"
                  >
                    ▶ Déployer
                  </button>
                </article>
              );
            })}
          </div>
        )
      ) : fallbackPageNumbers.length === 0 ? (
        <div
          role="status"
          className="p-4 rounded-xl bg-slate-950/80 border border-[var(--border-default)] text-center space-y-2 text-xs text-[var(--text-secondary)]"
        >
          <p>Aucun contrat de cette page ne correspond aux filtres sélectionnés.</p>
          <ActionButton variant="neutre" size="sm" onClick={resetFilters}>
            Réinitialiser les filtres
          </ActionButton>
        </div>
      ) : (
        <div
          role="region"
          aria-label="Grille des contrats procéduraux"
          data-contracts-grid="procedural"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5"
        >
          {fallbackPageNumbers.map((num) => {
            const active = num === missionsProcNumber;
            const isNext = num === nextUncompleted;
            const done = Boolean(progression.completed[getProceduralProgressKey(num)]);
            const mis = getProceduralMission(num);
            const profile = computeDifficultyProfile(num);
            const tierVisual = getTierVisual(profile.tier, difficultyLadder);

            return (
              <article
                key={num}
                ref={registerCardRef(num)}
                tabIndex={active ? 0 : -1}
                aria-label={`Contrat ${num}, ${mis.shortObj}, palier ${tierVisual.label}${isNext ? ', suivant recommandé' : ''}${done ? ', rempli' : ''}`}
                data-procedural-card={num}
                data-selected={active ? 'true' : undefined}
                onClick={() => handleSelectProcedural(num)}
                className={`p-2.5 rounded-xl border transition flex flex-col justify-between gap-2 focus-visible:outline-2 focus-visible:outline-[var(--border-focus)] ${
                  active
                    ? 'bg-amber-950/70 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : done
                      ? 'bg-cyan-950/40 border-cyan-600/70 hover:border-cyan-400'
                      : isNext
                        ? 'bg-amber-950/30 border-amber-500/70 hover:border-amber-400'
                        : 'bg-slate-900/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className={`font-orbitron text-xs font-bold sh-tabular ${
                      active || isNext ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                    }`}
                  >
                    {isNext ? '★ ' : ''}CONTRAT #{num}
                  </span>
                  {done && (
                    <span className="text-xs font-black text-cyan-300" aria-label="Contrat rempli">
                      ✓
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-[var(--text-primary)] inline-flex items-center gap-1">
                    <span aria-hidden="true">{getObjectiveIcon(mis.winType)}</span>
                    <span>{mis.shortObj}</span>
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[11px] font-semibold leading-none ${tierVisual.badgeClass}`}
                    >
                      {tierVisual.label}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--text-muted)] sh-tabular">
                      {mis.map[0]?.length}×{mis.map.length}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  data-deploy-card={num}
                  aria-label={`Déployer Contrat #${num} (${mis.shortObj})`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeployProcedural(num);
                  }}
                  className="sh-btn sh-btn--valider sh-btn--sm w-full font-orbitron tracking-wide"
                >
                  ▶ Déployer
                </button>
              </article>
            );
          })}
        </div>
      )}

      {/* Rappel discret clavier & durée du tour (1 ligne en pied) */}
      <footer className="pt-1 flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-muted)]">
        <span>Clavier : ← / → page · ↑ / ↓ carte · Entrée déployer</span>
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
