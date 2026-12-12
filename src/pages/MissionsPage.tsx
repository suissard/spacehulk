import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import {
  getMissionTypeShortLabel,
  getSpikeVisual,
  getTierVisual,
} from '../components/CampaignDifficulty';
import { RoleWeaponIcon } from '../components/RoleWeaponIcon';
import { ROUTES } from '../domain/routes';
import {
  DEFAULT_CAMPAIGN_LENGTH,
  generateCampaignSequence,
  getCampaignNominalLength,
  type CampaignCard,
} from '../game/campaign';
import { computeDifficultyProfile } from '../game/generator';
import { getProceduralMission } from '../game/missions';
import { getDifficultyTierLabel, type SeedCatalog } from '../game/seedCatalog';
import { estimateNextMissionReward } from '../game/shop';
import { LOADOUT_CATALOG, resolveSquadTemplates } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import type { MissionDef } from '../game/types';
import { ROLE_UNLOCK_SCHEDULE, isLoadoutUnlocked } from '../game/unlocks';
import { getIndividualLoadoutBonus } from '../game/individuals';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  useUiOverlay,
  useUiPreferences,
} from '../hooks/useGame';
import { formatTextWithSalvagerNames } from '../paint/storage';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { formatTimerPreset } from '../utils/preferences';
import { loadSeedCatalogCached } from '../utils/seedCatalogClient';
import {
  formatCompletionDate,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getNextUncompletedMission,
  getProceduralProgressKey,
  type MissionCompletionRecord,
} from '../utils/progression';
import { getObjectiveIcon, ROLE_WEAPON_ACCENT } from '../utils/uxHelpers';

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

export interface MissionsPageProps {
  inModal?: boolean;
  /** Optionnel : injecte un catalogue déjà chargé (utile pour les tests SSR/unitaires). */
  initialCatalog?: SeedCatalog | unknown | null;
}

export function MissionsPage({ inModal = false, initialCatalog }: MissionsPageProps) {
  const { state } = useGameState();
  const { progression, individualsState, paintConfig, squadLoadouts } = usePlayerProfile();
  const {
    timerEnabled,
    timerSeconds,
    useSeedCatalog,
    campaignCurveConfig,
    difficultyLadder,
    campaignIndex,
    setCampaignIndex,
  } = useUiPreferences();
  const { purchasedLoadouts, unlockedLoadouts } = useEconomy();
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

  const selectedCampaignCard: CampaignCard | null = useMemo(() => {
    if (!campaignActive || !campaignResult) return null;
    const idx = Math.max(0, Math.min(campaignResult.cards.length - 1, selectedCampaignIdx));
    return campaignResult.cards[idx] ?? null;
  }, [campaignActive, campaignResult, selectedCampaignIdx]);

  const activeSeed = selectedCampaignCard ? selectedCampaignCard.seed : missionsProcNumber;

  const selectedProceduralMission = useMemo(
    () => getProceduralMission(activeSeed),
    [activeSeed],
  );
  const cur: MissionDef = selectedProceduralMission;
  const curProfile = useMemo(() => computeDifficultyProfile(activeSeed), [activeSeed]);

  const curSquad = useMemo(
    () => resolveSquadTemplates(cur, squadLoadouts, unlockedLoadouts),
    [cur, squadLoadouts, unlockedLoadouts],
  );

  const curRecord: MissionCompletionRecord | undefined =
    progression.completed[getProceduralProgressKey(activeSeed)];

  const levelsCompletedCount = getCompletedLevelsCount(progression);
  const tutorialsCompletedCount = getCompletedTutorialsCount(progression);
  const estReward = useMemo(() => estimateNextMissionReward(cur, progression), [cur, progression]);

  const gridNumbers = useMemo(
    () => Array.from({ length: PAGE_SIZE }, (_, i) => pageStart + i),
    [pageStart],
  );

  const campaignPageCards = useMemo(() => {
    if (!campaignActive || !campaignResult) return [];
    return campaignResult.cards.slice(campaignPageStartIdx, campaignPageStartIdx + PAGE_SIZE);
  }, [campaignActive, campaignResult, campaignPageStartIdx]);

  const previewIfNotStarted = (missionIndex: number, mission?: MissionDef) => {
    if (!state.started) {
      dispatch({
        type: 'PREVIEW_MISSION',
        missionIndex,
        mission,
        unlockedLoadouts,
      });
    }
  };

  const handleSelectProcedural = (num: number) => {
    const clamped = clampMissionNumber(num);
    setMissionsTab('procedural');
    setMissionsProcNumber(clamped);
    setSeedInput(String(clamped));
    setPageStart(Math.floor((clamped - 1) / PAGE_SIZE) * PAGE_SIZE + 1);
    const mission = getProceduralMission(clamped);
    previewIfNotStarted(clamped - 1, mission);
  };

  const handleSelectCampaignCard = (idx: number) => {
    if (!campaignResult) return;
    const clampedIdx = clampCampaignIndex(idx);
    const card = campaignResult.cards[clampedIdx];
    setMissionsTab('procedural');
    setSelectedCampaignIdx(clampedIdx);
    setCampaignIndex(clampedIdx);
    setCampaignJumpInput(String(clampedIdx + 1));
    setCampaignPageStartIdx(Math.floor(clampedIdx / PAGE_SIZE) * PAGE_SIZE);
    if (card) {
      setMissionsProcNumber(card.seed);
      setSeedInput(String(card.seed));
      const mission = getProceduralMission(card.seed);
      previewIfNotStarted(card.seed - 1, mission);
    }
  };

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
      handleSelectCampaignCard(parsed - 1);
    }
  };

  const handleDeploy = () => {
    if (campaignActive && selectedCampaignCard) {
      setCampaignIndex(selectedCampaignCard.index);
    }
    startSelectedMission(activeSeed - 1, timerEnabled, selectedProceduralMission, timerSeconds);
  };

  const resumeCard =
    campaignActive && campaignResult
      ? campaignResult.cards[firstUncompletedCampaignIdx] ?? campaignResult.cards[0]
      : null;

  const headerCurve = selectedCampaignCard?.curve ?? resumeCard?.curve ?? null;
  const headerBaseTierLabel = headerCurve
    ? getDifficultyTierLabel(headerCurve.baseTier, difficultyLadder)
    : getDifficultyTierLabel(1, difficultyLadder);
  const selectedTierVisual = selectedCampaignCard
    ? getTierVisual(selectedCampaignCard.tier, difficultyLadder)
    : null;
  const selectedSpikeVisual = selectedCampaignCard
    ? getSpikeVisual(selectedCampaignCard.spikeKind)
    : null;

  return (
    <div
      className={
        inModal
          ? 'p-3 sm:p-4 overflow-y-auto space-y-3 flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--rust-700)]/80 bg-[var(--surface-panel)] p-3.5 sm:p-5 space-y-3.5 shadow-xl'
      }
    >
      {/* Compteurs & accès rapides */}
      <div className="px-3 py-2 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex items-center justify-between gap-2 flex-wrap text-xs">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="px-2 py-0.5 rounded-full bg-cyan-950/90 border border-cyan-500/70 text-[11px] font-bold text-cyan-200 sh-tabular">
            ✓ {formatTabularCounter(levelsCompletedCount)} sect.
          </span>
          <span className="px-2 py-0.5 rounded-full bg-sky-950/90 border border-sky-500/70 text-[11px] font-bold text-sky-200 sh-tabular">
            🎓 {formatTabularCounter(tutorialsCompletedCount, TUTORIAL_MISSIONS.length)} form.
          </span>
          <span className="font-orbitron font-bold text-[var(--amber-300)] sh-tabular">
            🔓 {unlockedLoadouts.length}/{ROLE_UNLOCK_SCHEDULE.length} équipements
          </span>
          <Link
            to={inModal ? ROUTES.gameTimeline : ROUTES.timeline}
            className="min-h-[44px] px-1 inline-flex items-center gap-1 font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
          >
            📅 Chronologie des déblocages →
          </Link>
        </div>
        <div className="flex items-center gap-1.5">
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => openPaint('missions', cur)}
            className="font-orbitron"
          >
            ⚒️ Escouade
          </ActionButton>
          <ActionButton variant="neutre" size="sm" onClick={openOnboarding}>
            🎓 Formation
          </ActionButton>
        </div>
      </div>

      {/* La Formation a sa propre page : ici, seulement un rappel tant qu'elle n'est pas finie. */}
      {tutorialsCompletedCount < TUTORIAL_MISSIONS.length && (
        <div className="px-3 py-2 rounded-lg bg-cyan-950/50 border border-cyan-600/60 flex items-center justify-between gap-2 text-xs">
          <span className="text-cyan-100 sh-tabular">
            🎓 Formation {formatTabularCounter(tutorialsCompletedCount, TUTORIAL_MISSIONS.length)} :
            apprenez les manœuvres avant les contrats.
          </span>
          <ActionButton variant="neutre" size="sm" onClick={openOnboarding} className="shrink-0">
            Continuer la formation →
          </ActionButton>
        </div>
      )}

      {campaignActive && campaignResult ? (
        <div className="space-y-2.5">
          {/* En-tête de campagne */}
          {headerCurve && (
            <section
              aria-label="Progression de la campagne"
              className="p-3 rounded-lg bg-slate-950/90 border border-[var(--rust-700)]/75 space-y-2 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-orbitron font-bold text-[var(--amber-200)] sh-tabular">
                    {headerCurve.blockEndCard !== null
                      ? `Cartes ${headerCurve.blockStartCard}-${headerCurve.blockEndCard} · ${headerBaseTierLabel}`
                      : `Cartes ${headerCurve.blockStartCard}+ · ${headerBaseTierLabel}`}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-[var(--border-default)] text-[11px] font-semibold text-cyan-200 sh-tabular">
                    {headerCurve.nextRiseInMaps !== null
                      ? `prochaine hausse dans ${headerCurve.nextRiseInMaps} carte${headerCurve.nextRiseInMaps > 1 ? 's' : ''}`
                      : 'Palier maximal atteint'}
                  </span>
                </div>
                <Link
                  to={inModal ? ROUTES.gameSettings : ROUTES.settings}
                  className="text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
                >
                  Régler la courbe →
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)] sh-tabular">
                <span>
                  Hausses : +{1} / {campaignCurveConfig.tierStepMaps} cartes
                  {campaignCurveConfig.spikeEveryMaps > 0 && campaignCurveConfig.spikeTierDelta > 0
                    ? ` · Pic mineur +${campaignCurveConfig.spikeTierDelta} / ${campaignCurveConfig.spikeEveryMaps}`
                    : ''}
                  {campaignCurveConfig.bigSpikeEveryMaps > 0 &&
                  campaignCurveConfig.bigSpikeTierDelta > 0
                    ? ` · Pic majeur +${campaignCurveConfig.bigSpikeTierDelta} / ${campaignCurveConfig.bigSpikeEveryMaps}`
                    : ''}
                  {` · ${campaignCurveConfig.spikeCumulative ? 'Cumul actif' : 'Sans cumul'}`}
                </span>
                <span className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <span className="inline-block w-2 h-2 rounded-sm bg-amber-400" aria-hidden="true" />
                    Pic mineur
                  </span>
                  <span className="inline-flex items-center gap-1 text-orange-300">
                    <span className="inline-block w-2 h-2 rounded-sm bg-orange-400" aria-hidden="true" />
                    Pic majeur
                  </span>
                </span>
              </div>
            </section>
          )}

          {/* Reprise rapide & accès direct par numéro de carte */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/85 border border-[var(--border-default)]">
            {resumeCard && (
              <button
                type="button"
                onClick={() => handleSelectCampaignCard(resumeCard.index)}
                className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                  selectedCampaignCard?.index === resumeCard.index
                    ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-amber-500/60 text-amber-300'
                }`}
              >
                ★ Reprendre : Carte #{resumeCard.cardNumber}
              </button>
            )}

            <form
              onSubmit={handleCampaignJumpSubmit}
              className="flex items-center gap-2"
              aria-label="Accès direct par numéro de carte"
            >
              <label
                htmlFor="campaign-card-input"
                className="text-xs font-semibold text-[var(--text-secondary)] shrink-0"
              >
                Carte n°
              </label>
              <input
                id="campaign-card-input"
                type="number"
                min={1}
                max={MAX_MISSION_NUMBER}
                inputMode="numeric"
                value={campaignJumpInput}
                onChange={(e) => {
                  setCampaignJumpInput(e.target.value);
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1) {
                    const idx = clampCampaignIndex(parsed - 1);
                    setSelectedCampaignIdx(idx);
                    setCampaignIndex(idx);
                    setCampaignPageStartIdx(Math.floor(idx / PAGE_SIZE) * PAGE_SIZE);
                  }
                }}
                className="w-24 min-h-[44px] px-2.5 rounded-lg bg-slate-950 border border-[var(--border-strong)] font-orbitron text-sm font-bold text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
              >
                Aller
              </button>
            </form>
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setCampaignPageStartIdx((p) => Math.max(0, p - PAGE_SIZE))}
              disabled={campaignPageStartIdx <= 0}
              className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              ← Préc.
            </button>
            <span className="font-orbitron text-xs font-bold text-[var(--text-secondary)] sh-tabular">
              Cartes #{campaignPageStartIdx + 1} – #{campaignPageStartIdx + PAGE_SIZE}
            </span>
            <button
              type="button"
              onClick={() =>
                setCampaignPageStartIdx((p) =>
                  Math.min(MAX_MISSION_NUMBER - PAGE_SIZE, p + PAGE_SIZE),
                )
              }
              className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
            >
              Suiv. →
            </button>
          </div>

          {/* Grille de campagne */}
          <div
            role="radiogroup"
            aria-label="Contrats de la campagne"
            className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-2"
          >
            {campaignPageCards.map((card) => {
              const active = selectedCampaignCard?.index === card.index;
              const isResume = card.index === firstUncompletedCampaignIdx;
              const done = Boolean(progression.completed[getProceduralProgressKey(card.seed)]);
              const tierVisual = getTierVisual(card.tier, difficultyLadder);
              const spikeVisual = getSpikeVisual(card.spikeKind);
              const typeShort = getMissionTypeShortLabel(card.missionType);
              const dangerText = card.dangerScore.toFixed(1);

              const ariaParts = [
                `Carte ${card.cardNumber}`,
                typeShort,
                `palier ${tierVisual.label}`,
                `dangerosité ${dangerText}`,
                spikeVisual.srText || null,
                isResume ? 'prochaine recommandée' : null,
                done ? 'remplie' : null,
              ].filter((x): x is string => Boolean(x));

              return (
                <button
                  key={card.index}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={ariaParts.join(', ')}
                  data-campaign-card={card.cardNumber}
                  data-spike-kind={card.spikeKind}
                  onClick={() => handleSelectCampaignCard(card.index)}
                  className={`relative min-h-[78px] px-2.5 py-2 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between gap-1 ${
                    active
                      ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : done
                        ? 'bg-cyan-950/45 border-cyan-600/70 hover:border-cyan-400'
                        : spikeVisual.kind !== 'none'
                          ? spikeVisual.cardClass
                          : isResume
                            ? 'bg-amber-950/30 border-amber-500/70 hover:border-amber-400'
                            : spikeVisual.cardClass
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-orbitron text-xs font-bold sh-tabular ${
                        active || isResume ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {isResume ? '★ ' : ''}#{card.cardNumber}
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {spikeVisual.kind !== 'none' && (
                        <span
                          className={`px-1 py-0.5 rounded border text-[10px] font-orbitron font-bold leading-none ${spikeVisual.badgeClass}`}
                        >
                          {spikeVisual.shortLabel}
                          <span className="sr-only"> — {spikeVisual.srText}</span>
                        </span>
                      )}
                      <span className="text-xs" aria-hidden="true">
                        {getObjectiveIcon(card.missionType)}
                      </span>
                    </span>
                  </div>

                  <div className="text-[11px] font-medium text-[var(--text-secondary)] truncate w-full">
                    {typeShort}
                  </div>

                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold leading-none ${tierVisual.badgeClass}`}
                    >
                      {tierVisual.label}
                    </span>
                    <span className="flex items-center gap-1 text-[11px] font-semibold text-[var(--text-muted)] sh-tabular">
                      <span>D {dangerText}</span>
                      {done && (
                        <span className="text-xs font-black text-cyan-400" aria-hidden="true">
                          ✓
                        </span>
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {useSeedCatalog && catalogLoaded && campaignResult?.source === 'fallback' && (
            <div
              role="status"
              className="px-3 py-2 rounded-lg bg-amber-950/45 border border-amber-500/60 text-xs text-amber-100"
            >
              Repli sur le générateur standard (
              {campaignResult.validation.stale ? 'catalogue périmé' : 'catalogue absent'}).
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/85 border border-[var(--border-default)]">
            <button
              type="button"
              onClick={() => handleSelectProcedural(nextUncompleted)}
              className={`min-h-[44px] px-2.5 py-1 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                missionsProcNumber === nextUncompleted
                  ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                  : 'bg-slate-800 hover:bg-slate-700 border-amber-500/60 text-amber-300'
              }`}
            >
              ★ Prochain contrat : #{nextUncompleted}
            </button>

            <form
              onSubmit={handleSeedSubmit}
              className="flex items-center gap-2"
              aria-label="Accès direct par numéro de contrat"
            >
              <label
                htmlFor="mission-seed-input"
                className="text-xs font-semibold text-[var(--text-secondary)] shrink-0"
              >
                Contrat n°
              </label>
              <input
                id="mission-seed-input"
                type="number"
                min={1}
                max={MAX_MISSION_NUMBER}
                inputMode="numeric"
                value={seedInput}
                onChange={(e) => {
                  setSeedInput(e.target.value);
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed) && parsed >= 1) {
                    const clamped = clampMissionNumber(parsed);
                    setMissionsProcNumber(clamped);
                    setPageStart(Math.floor((clamped - 1) / PAGE_SIZE) * PAGE_SIZE + 1);
                    previewIfNotStarted(clamped - 1, getProceduralMission(clamped));
                  }
                }}
                className="w-24 min-h-[44px] px-2.5 rounded-lg bg-slate-950 border border-[var(--border-strong)] font-orbitron text-sm font-bold text-[var(--text-primary)]"
              />
              <button
                type="submit"
                className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
              >
                Aller
              </button>
            </form>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPageStart((p) => Math.max(1, p - PAGE_SIZE))}
              disabled={pageStart <= 1}
              className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
            >
              ← Préc.
            </button>
            <span className="font-orbitron text-xs font-bold text-[var(--text-secondary)] sh-tabular">
              Contrats #{pageStart} – #{pageStart + PAGE_SIZE - 1}
            </span>
            <button
              type="button"
              onClick={() =>
                setPageStart((p) => Math.min(MAX_MISSION_NUMBER - PAGE_SIZE + 1, p + PAGE_SIZE))
              }
              className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
            >
              Suiv. →
            </button>
          </div>

          <div
            role="radiogroup"
            aria-label="Grille des contrats procéduraux"
            className="grid grid-cols-4 sm:grid-cols-5 gap-1.5"
          >
            {gridNumbers.map((num) => {
              const active = num === missionsProcNumber;
              const isNext = num === nextUncompleted;
              const done = Boolean(progression.completed[getProceduralProgressKey(num)]);
              const mis = getProceduralMission(num);
              return (
                <button
                  key={num}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  aria-label={`Contrat ${num}, ${mis.shortObj}${isNext ? ', suivant recommandé' : ''}${done ? ', rempli' : ''}`}
                  onClick={() => handleSelectProcedural(num)}
                  className={`relative min-h-[54px] px-2 py-1.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                    active
                      ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : done
                        ? 'bg-cyan-950/45 border-cyan-600/70 hover:border-cyan-400'
                        : isNext
                          ? 'bg-amber-950/35 border-amber-500/70 hover:border-amber-400'
                          : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 w-full">
                    <span
                      className={`font-orbitron text-xs font-bold sh-tabular ${
                        active || isNext ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {isNext ? '★ ' : ''}#{num}
                    </span>
                    <span className="text-xs" aria-hidden="true">
                      {getObjectiveIcon(mis.winType)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between w-full">
                    <span className="text-[11px] text-[var(--text-muted)] sh-tabular">
                      {mis.map[0]?.length}×{mis.map.length}
                    </span>
                    <span
                      className={`text-xs font-black text-cyan-400 ${
                        done ? 'visible' : 'invisible'
                      }`}
                    >
                      ✓
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Fiche contrat détaillée (hauteur réservée anti-saut) */}
      <div className="min-h-[196px] p-3 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex flex-col justify-between gap-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)]">
                {selectedCampaignCard
                  ? `CARTE #${selectedCampaignCard.cardNumber} · ${cur.code}`
                  : cur.code}
              </span>
              {cur.isTutorial && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950 border border-cyan-600/70 text-cyan-200 font-semibold">
                  Formation guidée pas-à-pas
                </span>
              )}
              {selectedCampaignCard && selectedTierVisual ? (
                <>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded border font-semibold sh-tabular ${selectedTierVisual.badgeClass}`}
                  >
                    Palier {selectedCampaignCard.tier} · {selectedTierVisual.label} · Danger{' '}
                    {selectedCampaignCard.dangerScore.toFixed(1)}
                  </span>
                  {selectedSpikeVisual && selectedSpikeVisual.kind !== 'none' && (
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded border font-orbitron font-bold ${selectedSpikeVisual.badgeClass}`}
                    >
                      {selectedSpikeVisual.shortLabel} · {selectedSpikeVisual.fullLabel}
                    </span>
                  )}
                </>
              ) : (
                curProfile && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)] font-semibold sh-tabular">
                    Palier {curProfile.tier} · {curProfile.tierLabel} · Budget{' '}
                    {curProfile.difficultyBudget}/100
                  </span>
                )
              )}
            </div>
            <span className="text-xs px-2 py-0.5 rounded bg-amber-950 border border-amber-700 text-amber-100 font-semibold">
              {getObjectiveIcon(cur.winType)} {cur.shortObj}
            </span>
          </div>

          <div className="flex items-baseline justify-between gap-2 flex-wrap">
            <h2 className="font-orbitron text-sm font-bold text-[var(--text-primary)]">
              {cur.title}
            </h2>
            <span className="text-xs text-[var(--text-muted)] sh-tabular">
              Carte {cur.map[0]?.length}×{cur.map.length} · {cur.doors.length} sas ·{' '}
              {cur.initialBlips.length} écho
              {cur.initialBlips.length > 1 ? 's' : ''}
              {cur.maxTurns ? ` · max ${cur.maxTurns} tours` : ''}
            </span>
          </div>

          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {formatTextWithSalvagerNames(cur.desc, paintConfig)}
          </p>
        </div>

        <div className="space-y-2">
          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 flex-wrap text-[11px]">
              <span className="font-orbitron font-bold text-[var(--text-muted)] mr-0.5">
                ESCOUADE :
              </span>
              {curSquad.map((tpl) => {
                const meta = tpl.loadout ? LOADOUT_CATALOG[tpl.loadout] : null;
                const loaned =
                  !cur.isTutorial &&
                  tpl.loadout !== undefined &&
                  !isLoadoutUnlocked(tpl.loadout, progression, purchasedLoadouts);
                const ind = individualsState.assignedByCode[tpl.code];
                const bonus = tpl.loadout ? getIndividualLoadoutBonus(ind, tpl.loadout) : null;
                const bonusText =
                  bonus && bonus.rangedHitMod !== 0
                    ? ` (${bonus.rangedHitMod > 0 ? '+1' : '-1'} Tir)`
                    : bonus && bonus.meleeMod !== 0
                      ? ` (${bonus.meleeMod > 0 ? '+1' : '-1'} Mêlée)`
                      : '';
                return (
                  <span
                    key={tpl.code}
                    className={`px-1.5 py-0.5 rounded border font-semibold inline-flex items-center gap-1 ${
                      loaned
                        ? 'bg-orange-950/70 border-orange-500/70 text-orange-200'
                        : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)]'
                    }`}
                    title={`${ind ? ind.name : tpl.name} — ${tpl.weapon}${bonusText}${loaned ? ' (prêté pour cette mission)' : ''}`}
                  >
                    {tpl.loadout && (
                      <span className={ROLE_WEAPON_ACCENT[tpl.loadout]}>
                        <RoleWeaponIcon loadout={tpl.loadout} className="w-3.5 h-3.5" />
                      </span>
                    )}
                    <span>
                      {meta
                        ? `${ind ? ind.callsign : tpl.code}: ${meta.shortLabel}${bonusText}${loaned ? ' (Prêt)' : ''}`
                        : `${tpl.code}`}
                    </span>
                  </span>
                );
              })}
            </div>
            {cur.isTutorial ? (
              <span className="text-[11px] text-cyan-300/90 font-semibold">
                Dotation fixe de formation
              </span>
            ) : (
              <button
                type="button"
                onClick={() => openPaint('missions', cur)}
                className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg text-xs font-orbitron font-bold text-[var(--amber-300)] hover:text-[var(--amber-200)] underline cursor-pointer"
              >
                Modifier
              </button>
            )}
          </div>

          <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap text-xs sh-tabular min-h-[24px]">
            {curRecord ? (
              <>
                <span className="text-cyan-300 font-semibold">
                  ✓ Rempli ({curRecord.completions}×) — Record : {curRecord.bestTurns} tour
                  {curRecord.bestTurns > 1 ? 's' : ''} · {curRecord.bestKills} Sporulés ·{' '}
                  {curRecord.bestSalvagersAlive}/{curSquad.length} Ferrailleur
                  {curSquad.length > 1 ? 's' : ''}
                </span>
                <span className="text-[11px] text-[var(--amber-300)] font-semibold">
                  Prime +{formatCurrencyAmount(estReward)}
                  {formatCompletionDate(curRecord.lastCompletedAt)
                    ? ` · ${formatCompletionDate(curRecord.lastCompletedAt)}`
                    : ''}
                </span>
              </>
            ) : (
              <>
                <span className="text-[var(--text-muted)] font-semibold">Contrat non rempli</span>
                <span className="text-[var(--amber-300)] font-bold">
                  Prime 1er salvage : +{formatCurrencyAmount(estReward)}
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
        <span>
          ⏱ Durée du tour :{' '}
          <strong className="text-[var(--text-secondary)]">
            {timerEnabled ? formatTimerPreset(timerSeconds) : 'illimitée'}
          </strong>
        </span>
        <Link
          to={inModal ? ROUTES.gameSettings : ROUTES.settings}
          className="min-h-[44px] inline-flex items-center font-semibold text-cyan-300 hover:text-cyan-200 underline-offset-2 hover:underline"
        >
          Modifier dans Paramètres →
        </Link>
      </div>

      <ActionButton
        variant="valider"
        size="lg"
        fullWidth
        data-tooltip="Déployer sur le contrat sélectionné"
        onClick={handleDeploy}
        className="font-orbitron tracking-wider"
      >
        {cur.isTutorial
          ? `🎓 LANCER LA FORMATION (${cur.code})`
          : selectedCampaignCard
            ? `⚒️ DÉPLOYER L'ÉQUIPE (CARTE #${selectedCampaignCard.cardNumber})`
            : `⚒️ DÉPLOYER L'ÉQUIPE (${cur.code})`}
      </ActionButton>
    </div>
  );
}
