import { useEffect, useRef, type CSSProperties } from 'react';
import { LOADOUT_CATALOG } from '../game/squad';
import { getNextTutorialMission } from '../game/tutorial';
import { getNextRoleUnlock } from '../game/unlocks';
import { useGame, usePreferences } from '../hooks/useGame';
import { useCountUp } from '../hooks/useCountUp';
import { haptic, sparkBurst } from '../utils/juice';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';

export function EndDialog() {
  const {
    state,
    progression,
    purchasedLoadouts,
    lastVictoryReward,
    victoryRewardNote,
    newlyUnlockedLoadouts,
    showEndModal,
    dismissEndModal,
    replayMission,
    startNextTutorialMission,
    startNextProceduralMission,
    openMissionsFromEnd,
    goHome,
  } = useGame();
  const { playSounds } = usePreferences();
  const gameOver = state.gameOver;
  const victory = gameOver?.victory ?? false;
  const aliveCount = state.marines.filter((u) => u.alive).length;
  const squadTotal = state.marines.length || 5;
  const isTutorial = Boolean(state.mission.isTutorial);
  const nextTutorial = isTutorial ? getNextTutorialMission(state.mission.id) : null;
  const nextMissionNum =
    state.mission.isProcedural && typeof state.mission.missionNumber === 'number'
      ? state.mission.missionNumber + 1
      : null;
  const nextRoleUnlock = getNextRoleUnlock(progression, purchasedLoadouts);
  const open = Boolean(showEndModal && gameOver);
  const rewardTotal = victory && lastVictoryReward ? lastVictoryReward.total : 0;
  const rewardShown = useCountUp(open ? rewardTotal : 0, 1100, 0);
  const trophyRef = useRef<HTMLDivElement>(null);
  const celebratedRef = useRef(false);

  // Célébration unique à l'ouverture du bilan : fanfare + gerbe dorée, ou vibration de défaite.
  useEffect(() => {
    if (!open) {
      celebratedRef.current = false;
      return;
    }
    if (celebratedRef.current) return;
    celebratedRef.current = true;
    if (victory) {
      playSounds(['REWARD']);
      haptic([20, 60, 20, 60, 50]);
      const t = window.setTimeout(
        () =>
          sparkBurst(trophyRef.current, {
            count: 26,
            glyphs: ['✦', '⚜', '★', '✧'],
            spread: 170,
            duration: 1000,
          }),
        380,
      );
      return () => window.clearTimeout(t);
    }
    haptic([80, 40, 120]);
    return undefined;
  }, [open, victory, playSounds]);

  return (
    <ModalDialog
      open={Boolean(showEndModal && gameOver)}
      onClose={dismissEndModal}
      titleId="end-dialog-title"
      descriptionId="end-dialog-desc"
      maxWidthClass="max-w-sm"
      borderClass={
        victory ? 'border-2 border-[var(--amber-400)]' : 'border-2 border-[var(--blood-500)]'
      }
    >
      {gameOver && (
        <div
          className={`relative p-5 text-center space-y-3.5 overflow-y-auto overflow-x-hidden ${
            victory ? '' : 'sh-juice-defeat'
          }`}
        >
          {victory && <div aria-hidden="true" className="sh-juice-rays" />}
          <div ref={trophyRef} className="relative text-4xl" aria-hidden="true">
            <span className={victory ? 'sh-juice-trophy' : ''}>
              {victory ? (isTutorial ? '🎓' : '🏆') : '☠️'}
            </span>
          </div>
          <div className="space-y-1.5">
            <h2
              id="end-dialog-title"
              className={`relative font-orbitron text-lg font-black tracking-wide ${
                victory ? 'text-[var(--amber-300)] sh-juice-title' : 'text-[var(--blood-400)]'
              }`}
            >
              {victory
                ? isTutorial
                  ? `${state.mission.code} VALIDÉ`
                  : 'VICTOIRE IMPÉRIALE'
                : 'MISSION ÉCHOUÉE'}
            </h2>
            <p
              id="end-dialog-desc"
              className="text-sm text-[var(--text-secondary)] leading-relaxed"
            >
              {gameOver.message}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div style={{ '--rise-index': 0 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Tours</div>
              <div className="font-orbitron text-base font-bold text-[var(--text-primary)] sh-tabular">
                {formatTabularCounter(state.turn)}
              </div>
            </div>
            <div style={{ '--rise-index': 1 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Xenos</div>
              <div className="font-orbitron text-base font-bold text-[var(--xenos-300)] sh-tabular">
                {formatTabularCounter(state.kills)}
              </div>
            </div>
            <div style={{ '--rise-index': 2 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Marines</div>
              <div className="font-orbitron text-base font-bold text-[var(--auspex-400)] sh-tabular">
                {formatTabularCounter(aliveCount, squadTotal)}
              </div>
            </div>
          </div>

          {victory && lastVictoryReward && (
            <div className="sh-juice-reward p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/70 text-xs flex items-center justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="font-orbitron font-bold text-emerald-200">
                  Sceaux de Pureté gagnés
                </div>
                <div className="text-[11px] text-emerald-100/85 truncate sh-tabular">
                  Base {lastVictoryReward.base}
                  {lastVictoryReward.intactBonus > 0
                    ? ` · Escouade intacte +${lastVictoryReward.intactBonus}`
                    : ''}
                  {lastVictoryReward.killsBonus > 0
                    ? ` · Xenos +${lastVictoryReward.killsBonus}`
                    : ''}
                </div>
              </div>
              <span
                aria-label={`+${lastVictoryReward.total}`}
                className="font-orbitron text-base font-black text-[var(--amber-300)] shrink-0 sh-tabular"
              >
                +{formatCurrencyAmount(rewardShown)}
              </span>
            </div>
          )}

          {victory && !lastVictoryReward && victoryRewardNote && (
            <div
              role="status"
              className="p-2.5 rounded-xl bg-slate-900/90 border border-amber-500/60 text-xs text-amber-100 text-left"
            >
              ⚜ {victoryRewardNote}
            </div>
          )}

          {/* Célébration de déblocage d'un nouveau rôle Terminator */}
          {victory && newlyUnlockedLoadouts.length > 0 && (
            <div className="sh-juice-unlock p-3 rounded-xl bg-amber-950/80 border border-amber-400 text-left space-y-1.5">
              <div className="font-orbitron text-xs font-black text-amber-300 uppercase tracking-wider">
                🔓 Nouveau
                {newlyUnlockedLoadouts.length > 1 ? 'x rôles débloqués' : ' rôle débloqué'} !
              </div>
              {newlyUnlockedLoadouts.map((id) => {
                const meta = LOADOUT_CATALOG[id];
                return (
                  <div key={id} className="space-y-0.5">
                    <div className="text-xs font-bold text-white">
                      {meta.icon} {meta.roleLabel} — {meta.weaponLabel}
                    </div>
                    <div className="text-[11px] text-amber-100/90 leading-snug">
                      {meta.mechanicSummary}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {victory && newlyUnlockedLoadouts.length === 0 && nextRoleUnlock && !isTutorial && (
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] sh-tabular">
              🔓 Prochain rôle :{' '}
              <strong className="text-[var(--amber-300)]">
                {LOADOUT_CATALOG[nextRoleUnlock.loadoutId].icon}{' '}
                {LOADOUT_CATALOG[nextRoleUnlock.loadoutId].roleLabel}
              </strong>{' '}
              ({nextRoleUnlock.levelsCompleted}/{nextRoleUnlock.targetLevels} niv.)
            </div>
          )}

          {victory && isTutorial && (
            <ActionButton
              variant="valider"
              size="lg"
              fullWidth
              data-tooltip={
                nextTutorial
                  ? `Passer au chapitre suivant : ${nextTutorial.code} — ${nextTutorial.title}`
                  : 'Le tutoriel est terminé ! Lancer la première mission procédurale'
              }
              onClick={startNextTutorialMission}
              className="font-orbitron tracking-wide"
            >
              {nextTutorial
                ? `🎓 ${nextTutorial.code} : ${nextTutorial.title} →`
                : '⚔️ LANCER MISSION #1 →'}
            </ActionButton>
          )}

          {victory && !isTutorial && nextMissionNum !== null && (
            <ActionButton
              variant="valider"
              size="lg"
              fullWidth
              data-tooltip={`Déployer immédiatement l'escouade dans la mission procédurale #${nextMissionNum}`}
              onClick={startNextProceduralMission}
              className="font-orbitron tracking-wide"
            >
              MISSION #{nextMissionNum} →
            </ActionButton>
          )}

          <div className="grid grid-cols-2 gap-2">
            <ActionButton
              variant="combat"
              size="md"
              data-tooltip="Recommencer la même mission depuis le début"
              onClick={replayMission}
              className="font-orbitron"
            >
              REJOUER
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="md"
              data-tooltip="Ouvrir la liste des tutoriels, missions classiques et procédurales"
              onClick={openMissionsFromEnd}
              className="font-orbitron"
            >
              MISSIONS
            </ActionButton>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <ActionButton
              variant="neutre"
              size="sm"
              data-tooltip="Revenir à l'écran d'accueil"
              onClick={() => {
                dismissEndModal();
                goHome();
              }}
              className="font-orbitron"
            >
              🏠 ACCUEIL
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="sm"
              data-tooltip="Masquer ce bilan pour examiner les positions finales sur la carte"
              onClick={dismissEndModal}
            >
              Inspecter
            </ActionButton>
          </div>
        </div>
      )}
    </ModalDialog>
  );
}
