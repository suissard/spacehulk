import { useMemo } from 'react';
import { computeDifficultyProfile } from '../game/generator';
import { getProceduralMission } from '../game/missions';
import {
  CURRENCY_NAME,
  SHOP_CATALOG,
  estimateNextMissionReward,
  getShopItemState,
} from '../game/shop';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE } from '../game/unlocks';
import { useGame } from '../hooks/useGame';
import { usePwa } from '../pwa/usePwa';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import {
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getNextUncompletedMission,
} from '../utils/progression';
import { ActionButton } from './ActionButton';

export function HomeScreen() {
  const {
    state,
    progression,
    economy,
    unlockedLoadouts,
    timerEnabled,
    timerSeconds,
    startSelectedMission,
    resumeGame,
    openOnboarding,
    openMissions,
    openShop,
    openPaint,
    openSettings,
    openRules,
    notify,
  } = useGame();
  const {
    isStandalone,
    isOnline,
    needRefresh,
    isUpdating,
    installAvailability,
    applyUpdate,
    promptInstall,
  } = usePwa();

  const nextMissionNum = useMemo(
    () => getNextUncompletedMission(progression),
    [progression],
  );
  const nextMission = useMemo(
    () => getProceduralMission(nextMissionNum),
    [nextMissionNum],
  );
  const nextProfile = useMemo(
    () => computeDifficultyProfile(nextMissionNum),
    [nextMissionNum],
  );
  const estimatedReward = useMemo(
    () => estimateNextMissionReward(nextMission, progression),
    [nextMission, progression],
  );

  const completedTutorials = getCompletedTutorialsCount(progression);
  const completedLevels = getCompletedLevelsCount(progression);
  const hasActiveGame = state.started && state.phase !== 'GAMEOVER';

  const buyableCount = useMemo(
    () =>
      SHOP_CATALOG.filter(
        (item) => getShopItemState(item, economy, progression).canBuy,
      ).length,
    [economy, progression],
  );

  const handleInstall = async () => {
    const outcome = await promptInstall();
    if (outcome === 'accepted') {
      notify('📲 Application installée — prête à jouer hors ligne.', 'success');
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden bg-[radial-gradient(circle_at_top,#2a0910_0%,#0b1120_48%,#05080f_100%)] safe-top safe-bottom safe-x">
      <div className="mx-auto w-full max-w-3xl px-3 py-3 sm:px-5 sm:py-5 space-y-3.5">
        {/* En-tête mobile-first : identité + monnaie + accès rapide règles/paramètres */}
        <header className="flex items-center justify-between gap-2 min-h-[48px]">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              aria-hidden="true"
              className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-700 to-red-950 border border-amber-400/70 flex items-center justify-center font-orbitron text-sm font-black text-amber-200 shadow-lg shrink-0"
            >
              SH
            </div>
            <div className="min-w-0">
              <h1 className="font-orbitron text-base sm:text-xl font-black tracking-wider text-[var(--text-primary)] truncate">
                SPACE HULK
              </h1>
              <p className="text-xs text-[var(--amber-300)] font-semibold truncate">
                Édition Tactique Stricte
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div
              title={`${CURRENCY_NAME} : ${economy.balance}`}
              aria-label={`${economy.balance} ${CURRENCY_NAME}`}
              className="min-h-[44px] min-w-[84px] px-2.5 rounded-lg bg-slate-900/90 border border-amber-500/65 flex items-center justify-center gap-1.5 font-orbitron text-xs sm:text-sm font-bold text-[var(--amber-300)] sh-tabular"
            >
              <span>{formatCurrencyAmount(economy.balance)}</span>
            </div>
            <ActionButton
              variant="neutre"
              size="icon"
              onClick={openRules}
              aria-label="Ouvrir le Codex des règles"
              data-tooltip="Consulter le Codex des règles et raccourcis"
            >
              <span aria-hidden="true">📖</span>
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="icon"
              onClick={openSettings}
              aria-label="Ouvrir les paramètres"
              data-tooltip="Paramètres d'affichage, audio et PWA"
            >
              <span aria-hidden="true">⚙️</span>
            </ActionButton>
          </div>
        </header>

        {/* Reprise de partie en cours (si existante) */}
        {hasActiveGame && (
          <section
            aria-label="Partie en cours"
            className="min-h-[60px] px-3 py-2 rounded-xl bg-slate-900/90 border border-emerald-500/70 flex items-center justify-between gap-2.5 shadow-lg"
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
          className="rounded-2xl border border-[var(--blood-700)] bg-gradient-to-br from-red-950/90 via-slate-900/95 to-slate-950 p-3.5 sm:p-4 shadow-2xl space-y-3"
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
              <h2
                id="home-next-mission-title"
                title={`${nextMission.code} — ${nextMission.title}`}
                className="font-orbitron text-base sm:text-lg font-black text-[var(--text-primary)] truncate"
              >
                {nextMission.code} — {nextMission.title}
              </h2>
            </div>

            <div className="shrink-0 text-right">
              <div className="text-[11px] text-[var(--text-muted)] uppercase font-semibold">
                Prime
              </div>
              <div className="font-orbitron text-sm font-bold text-[var(--amber-300)] sh-tabular">
                +{formatCurrencyAmount(estimatedReward)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
              <span className="text-[11px] text-[var(--text-muted)] uppercase">Objectif</span>
              <span
                title={nextMission.shortObj}
                className="font-semibold text-[var(--text-primary)] truncate"
              >
                {nextMission.shortObj}
              </span>
            </div>
            <div className="min-h-[44px] px-2.5 py-1.5 rounded-lg bg-slate-950/80 border border-[var(--border-subtle)] flex flex-col justify-center min-w-0">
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
              startSelectedMission(
                nextMissionNum - 1,
                timerEnabled,
                nextMission,
                timerSeconds,
              )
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
          <div className="min-h-[68px] p-2.5 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Tutoriel
            </span>
            <span className="font-orbitron text-base font-black text-[var(--auspex-300)] sh-tabular">
              {formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length)}
            </span>
          </div>

          <div className="min-h-[68px] p-2.5 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Rôles débloqués
            </span>
            <span className="font-orbitron text-base font-black text-[var(--amber-300)] sh-tabular">
              {formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length)}
            </span>
          </div>

          <div className="min-h-[68px] p-2.5 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
              Missions réussies
            </span>
            <span className="font-orbitron text-base font-black text-[var(--text-primary)] sh-tabular">
              {formatTabularCounter(completedLevels)}
            </span>
          </div>

          <div className="min-h-[68px] p-2.5 rounded-xl bg-[var(--surface-panel)] border border-[var(--border-default)] flex flex-col justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)] truncate">
              {CURRENCY_NAME}
            </span>
            <span className="font-orbitron text-base font-black text-[var(--amber-300)] sh-tabular">
              {formatCurrencyAmount(economy.balance)}
            </span>
          </div>
        </section>

        {/* Accès aux sections principales */}
        <nav aria-label="Sections principales" className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          <ActionButton
            variant="neutre"
            onClick={openOnboarding}
            data-tooltip="Apprendre les règles pas à pas en 4 chapitres"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate w-full">
              🎓 Camp
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full sh-tabular">
              Entraînement {formatTabularCounter(completedTutorials, TUTORIAL_MISSIONS.length)}
            </span>
          </ActionButton>

          <ActionButton
            variant="neutre"
            onClick={openMissions}
            data-tooltip="Choisir une mission procédurale, classique ou tutoriel"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate w-full">
              🗺️ Missions
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full">
              Secteurs &amp; Campagne
            </span>
          </ActionButton>

          <ActionButton
            variant="neutre"
            onClick={openShop}
            data-tooltip="Débloquer des rôles, finitions d'armes et chapitres avec vos Sceaux"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="flex items-center justify-between gap-1 w-full">
              <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                🛒 Boutique
              </span>
              <span
                aria-hidden="true"
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-orbitron font-bold sh-tabular shrink-0 ${
                  buyableCount > 0
                    ? 'bg-emerald-900 border border-emerald-400 text-emerald-100 visible'
                    : 'invisible'
                }`}
              >
                {buyableCount}
              </span>
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full">
              Rôles, armes &amp; skins
            </span>
          </ActionButton>

          <ActionButton
            variant="neutre"
            onClick={() => openPaint(null)}
            data-tooltip="Composer votre escouade, renommer et peindre les armures"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate w-full">
              ⚔️ Escouade
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full sh-tabular">
              Rôles {formatTabularCounter(unlockedLoadouts.length, ROLE_UNLOCK_SCHEDULE.length)} &amp;
              Peinture
            </span>
          </ActionButton>

          <ActionButton
            variant="neutre"
            onClick={openSettings}
            data-tooltip="Mode épuré, audio et gestion hors ligne"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate w-full">
              ⚙️ Paramètres
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full">
              Affichage &amp; PWA
            </span>
          </ActionButton>

          <ActionButton
            variant="neutre"
            onClick={openRules}
            data-tooltip="Consulter les règles strictes et raccourcis clavier"
            className="min-h-[76px] flex-col items-start justify-between text-left p-3"
          >
            <span className="font-orbitron text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate w-full">
              📖 Codex
            </span>
            <span className="text-[11px] text-[var(--text-secondary)] truncate w-full">
              Règles &amp; raccourcis
            </span>
          </ActionButton>
        </nav>

        {/* État installation PWA discret si non installée */}
        {!isStandalone && (
          <footer
            aria-label="Statut d'installation de l'application"
            className="min-h-[48px] px-3 py-2 rounded-xl bg-slate-900/75 border border-[var(--border-subtle)] flex items-center justify-between gap-2 text-xs text-[var(--text-secondary)]"
          >
            <span className="truncate">
              {needRefresh
                ? 'Mise à jour disponible pour Space Hulk.'
                : installAvailability === 'prompt-ready'
                  ? 'Installer Space Hulk pour jouer en plein écran hors ligne.'
                  : installAvailability === 'ios-manual'
                    ? 'iOS : Partager → « Sur l’écran d’accueil » pour installer.'
                    : `Mode navigateur · ${isOnline ? 'En ligne' : 'Hors ligne prêt'}`}
            </span>

            {needRefresh ? (
              <ActionButton
                variant="defense"
                size="sm"
                onClick={() => void applyUpdate()}
                disabled={isUpdating}
                className="shrink-0"
              >
                {isUpdating ? 'MAJ…' : 'Mettre à jour'}
              </ActionButton>
            ) : installAvailability === 'prompt-ready' ? (
              <ActionButton
                variant="valider"
                size="sm"
                onClick={() => void handleInstall()}
                className="shrink-0"
              >
                Installer
              </ActionButton>
            ) : null}
          </footer>
        )}
      </div>
    </div>
  );
}
