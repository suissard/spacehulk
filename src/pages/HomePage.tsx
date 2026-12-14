import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import { getSpikeVisual, getTierVisual } from '../components/CampaignDifficulty';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { ResourceStockStrip } from '../components/ResourceStockStrip';
import { UnlockTimelineRail } from '../components/UnlockTimelineRail';
import { groupTimelineMilestones } from '../components/unlockTimelineRailLayout';
import { buildUnlockTimeline } from '../economy/unlockTimeline';
import { ARMOR_ORDER } from '../game/armors';
import {
  buildCampaignSequenceForContext,
  formatCampaignCardLabel,
  resolveCampaignCardMission,
  resolveCurrentCampaignIndex,
} from '../game/campaign';
import { computeDifficultyProfile } from '../game/generator';
import { getProceduralMission } from '../game/missions';
import type { SeedCatalog } from '../game/seedCatalog';
import { estimateNextMissionReward } from '../game/shop';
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
import { NAV_UNLOCK_HINTS } from '../domain/navUnlocks';
import { ROUTES } from '../domain/routes';
import { useNavUnlocks } from '../hooks/useNavUnlocks';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import {
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
} from '../utils/progression';
import { loadSeedCatalogCached } from '../utils/seedCatalogClient';

export interface HomePageProps {
  /** Optionnel : injecte un catalogue déjà chargé (utile pour les tests SSR/unitaires). */
  initialCatalog?: SeedCatalog | unknown | null;
}

export function HomePage({ initialCatalog }: HomePageProps) {
  const { state } = useGameState();
  const { progression, resourceState } = usePlayerProfile();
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
  const { startSelectedMission, startTutorialMission } = useGameDispatch();
  const { resumeGame } = useUiOverlay();
  const [confirmOverwriteOpen, setConfirmOverwriteOpen] = useState(false);
  const [catalogPayload, setCatalogPayload] = useState<unknown | null>(() =>
    initialCatalog === undefined ? null : initialCatalog,
  );
  const [catalogLoaded, setCatalogLoaded] = useState(() => initialCatalog !== undefined);

  useEffect(() => {
    if (initialCatalog !== undefined || !useSeedCatalog) return;
    let cancelled = false;
    void loadSeedCatalogCached().then((data) => {
      if (!cancelled) {
        setCatalogPayload(data);
        setCatalogLoaded(true);
      }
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
      catalogLoaded,
      catalogPayload,
      useSeedCatalog,
      campaignCurveConfig,
      difficultyLadder,
      campaignIndex,
    ],
  );

  const campaignCards =
    useSeedCatalog &&
    catalogLoaded &&
    campaignResult.source === 'catalog' &&
    campaignResult.cards.length > 0
      ? campaignResult.cards
      : null;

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

  const campaignCard = campaignCards ? (campaignCards[currentIndex] ?? campaignCards[0] ?? null) : null;
  const nextCardNumber = campaignCard ? campaignCard.cardNumber : currentIndex + 1;
  const nextMissionNum = campaignCard ? campaignCard.seed : nextCardNumber;
  const nextMission = useMemo(
    () =>
      campaignCard
        ? resolveCampaignCardMission(campaignCard)
        : getProceduralMission(nextCardNumber, { cardNumber: nextCardNumber }),
    [campaignCard, nextCardNumber],
  );
  const nextProfile = useMemo(() => computeDifficultyProfile(nextMissionNum), [nextMissionNum]);
  const estimatedReward = useMemo(
    () => estimateNextMissionReward(nextMission, progression),
    [nextMission, progression],
  );
  const launchNextMission = () => {
    setCampaignIndex(campaignCard ? campaignCard.index : currentIndex);
    startSelectedMission(nextMissionNum - 1, timerEnabled, nextMission, timerSeconds);
  };

  const completedTutorials = getCompletedTutorialsCount(progression);
  const completedLevels = getCompletedLevelsCount(shopProgression);
  const hasActiveGame = state.started && state.phase !== 'GAMEOVER';

  const timelineMilestones = useMemo(() => {
    const items = buildUnlockTimeline({
      completedContracts: completedLevels,
      unlockedLoadouts: new Set(unlockedLoadouts),
      purchasedShopIds: new Set(economy.purchasedIds),
    });
    const grouped = groupTimelineMilestones(items);
    // Fenêtre glissante : tous les paliers atteints + les 4 prochains jalons à venir
    let upcomingShown = 0;
    return grouped.filter((m) => {
      if (m.requiredContracts <= completedLevels) return true;
      upcomingShown += 1;
      return upcomingShown <= 4;
    });
  }, [completedLevels, unlockedLoadouts, economy.purchasedIds]);

  const navUnlocks = useNavUnlocks();
  const sectionCards: readonly {
    to: string;
    icon: string;
    title: string;
    subtitle: string;
    tooltip: string;
    badge: number;
    /** Raison du verrouillage (dévoilement progressif), sinon `null`. */
    lockedHint: string | null;
  }[] = [
    ...(completedTutorials < TUTORIAL_MISSIONS.length
      ? [
          {
            to: ROUTES.camp,
            icon: '🎓',
            title: 'Formation',
            subtitle: `Formation ${formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length)}`,
            tooltip: 'Apprendre les manœuvres pas à pas en 5 modules',
            badge: 0,
            lockedHint: null,
          },
        ]
      : []),
    {
      to: ROUTES.missions,
      icon: '🗺️',
      title: 'Contrats',
      subtitle: 'Chronologie & récompenses',
      tooltip: 'Parcourir la chronologie de campagne ou rejouer une carte terminée',
      badge: 0,
      lockedHint: null,
    },
    {
      to: ROUTES.squad,
      icon: '⚒️',
      title: 'Escouade',
      subtitle: `Équipements ${formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length)} · Armures ${formatTabularCounter(unlockedArmors.length, ARMOR_ORDER.length)}`,
      tooltip: 'Équiper chaque Ferrailleur (Arme / Armure), recruter et gérer les modèles',
      badge: 0,
      lockedHint: navUnlocks.squad ? null : NAV_UNLOCK_HINTS.squad,
    },
    {
      to: ROUTES.archives,
      icon: '📚',
      title: 'Archives',
      subtitle: 'Carrière, manuel & encyclopédie',
      tooltip: 'Records, vétérans, ressources, règles, encyclopédie et chronologie',
      badge: 0,
      lockedHint: null,
    },
  ];

  return (
    <div className="sh-page-enter mx-auto w-full max-w-3xl space-y-3.5">
      {/* Reprise de partie en cours (si existante) */}
      {hasActiveGame && (
        <section
          aria-label="Partie en cours"
          className="sh-menu-card min-h-[60px] px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/70 flex items-center justify-between gap-2.5 shadow-lg"
        >
          <div className="min-w-0">
            <div className="font-orbitron text-xs font-bold text-cyan-300 truncate">
              Contrat en cours · {state.mission.code}
            </div>
            <div className="text-xs text-[var(--text-secondary)] truncate sh-tabular">
              {state.mission.title} · Tour {state.turn}
            </div>
          </div>
          <ActionButton
            variant="valider"
            size="sm"
            onClick={resumeGame}
            className="shrink-0 font-orbitron"
          >
            Reprendre →
          </ActionButton>
        </section>
      )}

      {/* Bandeau héro « Prochain contrat » */}
      <section
        aria-labelledby="home-next-mission-title"
        className="rounded-2xl border border-[var(--rust-700)] bg-gradient-to-br from-amber-950/60 via-stone-900/95 to-slate-950 p-3.5 sm:p-5 shadow-2xl space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 font-orbitron text-[11px] font-bold text-amber-200 uppercase">
                Prochain contrat · {campaignCard ? campaignCard.label : formatCampaignCardLabel(nextCardNumber)}
              </span>
              {campaignCard ? (
                <>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold sh-tabular ${getTierVisual(campaignCard.tier, difficultyLadder).badgeClass}`}
                  >
                    Palier {campaignCard.tier} ·{' '}
                    {getTierVisual(campaignCard.tier, difficultyLadder).label} · D{' '}
                    {campaignCard.dangerScore.toFixed(1)}
                  </span>
                  {campaignCard.spikeKind !== 'none' && (
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-orbitron font-bold ${getSpikeVisual(campaignCard.spikeKind).badgeClass}`}
                    >
                      {getSpikeVisual(campaignCard.spikeKind).shortLabel}
                      <span className="sr-only">
                        {' '}
                        — {getSpikeVisual(campaignCard.spikeKind).srText}
                      </span>
                    </span>
                  )}
                </>
              ) : (
                <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-secondary)] sh-tabular">
                  Palier {nextProfile.tier} · {nextProfile.tierLabel}
                </span>
              )}
            </div>
            <h1
              id="home-next-mission-title"
              title={`${nextMission.code} — ${nextMission.title}`}
              className="font-orbitron text-base sm:text-xl font-black text-[var(--text-primary)] leading-tight break-words"
            >
              {nextMission.code} — {nextMission.title}
            </h1>
          </div>

          <div className="shrink-0 text-right">
            <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">
              Prime
            </div>
            <div className="font-orbitron text-sm sm:text-base font-bold text-[var(--amber-300)] sh-tabular">
              +{formatCurrencyAmount(estimatedReward)}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div className="min-h-[46px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] uppercase">Objectif</span>
            <span className="font-semibold text-[var(--text-primary)] leading-snug">
              {nextMission.shortObj}
            </span>
          </div>
          <div className="min-h-[46px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] uppercase">Secteur</span>
            <span className="font-semibold text-[var(--text-primary)] leading-snug sh-tabular">
              {nextProfile.tierLabel} · Carte {nextMission.map[0]?.length}×
              {nextMission.map.length}
            </span>
          </div>
        </div>

        {completedTutorials === 0 && !hasActiveGame ? (
          <div className="space-y-2">
            <ActionButton
              variant="valider"
              size="lg"
              fullWidth
              onClick={() => startTutorialMission(1)}
              data-tooltip="Apprendre les bases tactiques en 5 courts modules guidés"
              className="font-orbitron tracking-wider text-sm sm:text-base"
            >
              🎓 COMMENCER LA FORMATION (FOR-1)
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="md"
              fullWidth
              onClick={launchNextMission}
              data-tooltip={`Passer la formation et déployer directement sur ${nextMission.code}`}
              className="font-orbitron text-xs"
            >
              ▶ Passer et JOUER ({nextMission.code})
            </ActionButton>
          </div>
        ) : (
          <ActionButton
            variant="valider"
            size="lg"
            fullWidth
            onClick={() => {
              if (hasActiveGame) {
                setConfirmOverwriteOpen(true);
              } else {
                launchNextMission();
              }
            }}
            data-tooltip={
              hasActiveGame
                ? `Lancer ${nextMission.code} (remplace la partie en cours après confirmation)`
                : `Déployer immédiatement sur ${nextMission.code}`
            }
            className="font-orbitron tracking-wider text-sm sm:text-base"
          >
            ▶ JOUER ({nextMission.code})
          </ActionButton>
        )}
      </section>

      {/* Progression chiffrée (3 cellules fixes à chiffres tabulaires, sans répéter le solde du header) */}
      <section
        aria-label="Progression de campagne"
        className="grid grid-cols-3 gap-2"
      >
        {[
          {
            label: 'Formation',
            value: formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length),
            cls: 'text-[var(--lidar-300)]',
          },
          {
            label: 'Équipements',
            value: formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length),
            cls: 'text-[var(--amber-300)]',
          },
          {
            label: 'Contrats remplis',
            value: formatTabularCounter(completedLevels),
            cls: 'text-[var(--text-primary)]',
          },
        ].map((stat, idx) => (
          <div
            key={stat.label}
            style={{ '--stagger-index': idx } as CSSProperties}
            className="sh-stagger-item min-h-[70px] p-2.5 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col justify-between"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] truncate">
              {stat.label}
            </span>
            <span className={`font-orbitron text-base font-black sh-tabular ${stat.cls}`}>
              {stat.value}
            </span>
          </div>
        ))}
      </section>

      {navUnlocks.homeResources && <ResourceStockStrip state={resourceState} />}

      {/* Frise compacte des déblocages (fenêtre glissante des prochains jalons) */}
      {navUnlocks.homeTimeline && (
        <section aria-label="Chronologie des déblocages" className="flex items-center gap-2 min-w-0">
          <div className="flex-1 min-w-0">
            <UnlockTimelineRail
              milestones={timelineMilestones}
              completedContracts={completedLevels}
            />
          </div>
          <Link
            to={ROUTES.timeline}
            className="shrink-0 min-h-[44px] inline-flex items-center px-1.5 text-[11px] font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] underline-offset-2 hover:underline"
          >
            Chronologie
          </Link>
        </section>
      )}

      {/* Accès aux sections principales (liens réels de routage avec stagger & hover) */}
      <nav aria-label="Sections principales" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {sectionCards.map((card, idx) =>
          card.lockedHint ? (
            <div
              key={card.to}
              style={{ '--stagger-index': idx } as CSSProperties}
              className="sh-stagger-item min-h-[78px] p-3 rounded-xl bg-slate-950/60 border border-dashed border-[var(--border-subtle)] flex flex-col items-start justify-between text-left opacity-70"
            >
              <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-muted)] truncate w-full">
                🔒 {card.title}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] leading-snug">
                Pour débloquer : {card.lockedHint}.
              </span>
            </div>
          ) : (
            <Link
              key={card.to}
              to={card.to}
              data-tooltip={card.tooltip}
              style={{ '--stagger-index': idx } as CSSProperties}
              className="sh-stagger-item sh-menu-card min-h-[78px] p-3 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col items-start justify-between text-left"
            >
              <span className="flex items-center justify-between gap-1 w-full">
                <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                  {card.icon} {card.title}
                </span>
                {card.badge > 0 && (
                  <span
                    aria-label={`${card.badge} article${card.badge > 1 ? 's' : ''} disponible${card.badge > 1 ? 's' : ''}`}
                    className="px-1.5 py-0.5 rounded-full text-[11px] font-orbitron font-bold sh-tabular shrink-0 bg-cyan-900 border border-cyan-400 text-cyan-100 leading-none"
                  >
                    {card.badge}
                  </span>
                )}
              </span>
              <span className="text-[11px] text-[var(--text-secondary)] truncate w-full sh-tabular">
                {card.subtitle}
              </span>
            </Link>
          ),
        )}
      </nav>

      <ConfirmDialog
        open={confirmOverwriteOpen}
        titleId="home-overwrite-confirm-title"
        title="Remplacer la partie en cours ?"
        message={`Le contrat ${state.mission.code} (Tour ${state.turn}) est encore en cours. Lancer ${nextMission.code} remplacera votre sauvegarde actuelle.`}
        confirmLabel={`Lancer ${nextMission.code}`}
        cancelLabel="Garder ma partie"
        confirmVariant="combat"
        onConfirm={() => {
          setConfirmOverwriteOpen(false);
          launchNextMission();
        }}
        onCancel={() => setConfirmOverwriteOpen(false)}
      />
    </div>
  );
}
