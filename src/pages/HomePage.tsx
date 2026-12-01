import { useMemo, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ActionButton } from '../components/ActionButton';
import { computeDifficultyProfile } from '../game/generator';
import { getProceduralMission } from '../game/missions';
import {
  CURRENCY_NAME,
  estimateNextMissionReward,
  selectBuyableCount,
} from '../game/shop';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE } from '../game/unlocks';
import { useGame } from '../hooks/useGame';
import { ROUTES } from '../router/routes';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import {
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getNextUncompletedMission,
} from '../utils/progression';

export function HomePage() {
  const {
    state,
    progression,
    shopProgression,
    economy,
    economyMode,
    unlockedLoadouts,
    timerEnabled,
    timerSeconds,
    startSelectedMission,
    resumeGame,
  } = useGame();

  const nextMissionNum = useMemo(() => getNextUncompletedMission(progression), [progression]);
  const nextMission = useMemo(() => getProceduralMission(nextMissionNum), [nextMissionNum]);
  const nextProfile = useMemo(() => computeDifficultyProfile(nextMissionNum), [nextMissionNum]);
  const estimatedReward = useMemo(
    () => estimateNextMissionReward(nextMission, progression),
    [nextMission, progression],
  );

  const completedTutorials = getCompletedTutorialsCount(progression);
  const completedLevels = getCompletedLevelsCount(progression);
  const hasActiveGame = state.started && state.phase !== 'GAMEOVER';

  const buyableCount = useMemo(
    () => selectBuyableCount(economy, shopProgression, economyMode),
    [economy, shopProgression, economyMode],
  );

  const sectionCards = [
    {
      to: ROUTES.camp,
      icon: '🎓',
      title: 'Camp',
      subtitle: `Entraînement ${formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length)}`,
      tooltip: 'Apprendre les règles pas à pas en 4 chapitres',
      badge: 0,
    },
    {
      to: ROUTES.missions,
      icon: '🗺️',
      title: 'Missions',
      subtitle: 'Secteurs & Campagne',
      tooltip: 'Choisir une mission procédurale, classique ou tutoriel',
      badge: 0,
    },
    {
      to: ROUTES.shop,
      icon: '🛒',
      title: 'Boutique',
      subtitle: 'Rôles, armes & skins',
      tooltip: "Débloquer des rôles, finitions d'armes et chapitres avec vos Sceaux",
      badge: buyableCount,
    },
    {
      to: ROUTES.squad,
      icon: '⚔️',
      title: 'Escouade',
      subtitle: `Rôles ${formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length)} & Peinture`,
      tooltip: 'Composer votre escouade, renommer et peindre les armures',
      badge: 0,
    },
    {
      to: ROUTES.settings,
      icon: '⚙️',
      title: 'Paramètres',
      subtitle: 'Affichage, audio & PWA',
      tooltip: 'Mode épuré, audio et gestion hors ligne',
      badge: 0,
    },
    {
      to: ROUTES.codex,
      icon: '📖',
      title: 'Codex',
      subtitle: 'Règles & châssis',
      tooltip: 'Consulter les règles strictes, châssis et raccourcis clavier',
      badge: 0,
    },
  ] as const;

  return (
    <div className="sh-page-enter mx-auto w-full max-w-3xl space-y-3.5">
      {/* Reprise de partie en cours (si existante) */}
      {hasActiveGame && (
        <section
          aria-label="Partie en cours"
          className="sh-menu-card min-h-[60px] px-3.5 py-2.5 rounded-xl bg-slate-900/90 border border-emerald-500/70 flex items-center justify-between gap-2.5 shadow-lg"
        >
          <div className="min-w-0">
            <div className="font-orbitron text-xs font-bold text-emerald-300 truncate">
              Partie en cours · {state.mission.code}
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

      {/* Bandeau héro « Prochaine mission » */}
      <section
        aria-labelledby="home-next-mission-title"
        className="rounded-2xl border border-[var(--blood-700)] bg-gradient-to-br from-red-950/90 via-slate-900/95 to-slate-950 p-3.5 sm:p-5 shadow-2xl space-y-3"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="px-2 py-0.5 rounded bg-amber-950/90 border border-amber-500/70 font-orbitron text-[11px] font-bold text-amber-200 uppercase">
                Prochaine mission
              </span>
              <span className="px-2 py-0.5 rounded bg-slate-900/90 border border-[var(--border-default)] text-[11px] font-semibold text-[var(--text-secondary)] sh-tabular">
                Palier {nextProfile.tier} · {nextProfile.tierLabel}
              </span>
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

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="min-h-[46px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] uppercase">Objectif</span>
            <span
              title={nextMission.shortObj}
              className="font-semibold text-[var(--text-primary)] truncate"
            >
              {nextMission.shortObj}
            </span>
          </div>
          <div className="min-h-[46px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
            <span className="text-[11px] text-[var(--text-muted)] uppercase">Difficulté</span>
            <span className="font-semibold text-[var(--text-primary)] truncate sh-tabular">
              Budget {nextProfile.difficultyBudget}/100 · {nextMission.map[0]?.length}×
              {nextMission.map.length}
            </span>
          </div>
        </div>

        <ActionButton
          variant="valider"
          size="lg"
          fullWidth
          onClick={() =>
            startSelectedMission(nextMissionNum - 1, timerEnabled, nextMission, timerSeconds)
          }
          data-tooltip={`Déployer immédiatement sur ${nextMission.code}`}
          className="font-orbitron tracking-wider text-sm sm:text-base"
        >
          ▶ JOUER ({nextMission.code})
        </ActionButton>
      </section>

      {/* Progression chiffrée (4 cellules fixes à chiffres tabulaires) */}
      <section
        aria-label="Progression de campagne"
        className="grid grid-cols-2 sm:grid-cols-4 gap-2"
      >
        {[
          {
            label: 'Tutoriel',
            value: formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length),
            cls: 'text-[var(--auspex-300)]',
          },
          {
            label: 'Rôles débloqués',
            value: formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length),
            cls: 'text-[var(--amber-300)]',
          },
          {
            label: 'Missions réussies',
            value: formatTabularCounter(completedLevels),
            cls: 'text-[var(--text-primary)]',
          },
          {
            label: CURRENCY_NAME,
            value: formatCurrencyAmount(economy.balance),
            cls: 'text-[var(--amber-300)]',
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

      {/* Accès aux sections principales (liens réels de routage avec stagger & hover) */}
      <nav aria-label="Sections principales" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {sectionCards.map((card, idx) => (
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
              <span
                aria-hidden="true"
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-orbitron font-bold sh-tabular shrink-0 ${
                  card.badge > 0
                    ? 'bg-emerald-900 border border-emerald-400 text-emerald-100 visible'
                    : 'invisible'
                }`}
              >
                {card.badge}
              </span>
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full sh-tabular">
              {card.subtitle}
            </span>
          </Link>
        ))}
      </nav>
    </div>
  );
}
