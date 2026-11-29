import { LOADOUT_CATALOG } from '../game/squad';
import { getNextTutorialMission } from '../game/tutorial';
import { getNextRoleUnlock } from '../game/unlocks';
import { useGame } from '../hooks/useGame';
import { ModalDialog } from './ModalDialog';

export function EndDialog() {
  const {
    state,
    progression,
    newlyUnlockedLoadouts,
    showEndModal,
    dismissEndModal,
    replayMission,
    startNextTutorialMission,
    startNextProceduralMission,
    openMissionsFromEnd,
  } = useGame();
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
  const nextRoleUnlock = getNextRoleUnlock(progression);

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
        <div className="p-5 text-center space-y-3.5 overflow-y-auto">
          <div className="text-4xl" aria-hidden="true">
            {victory ? (isTutorial ? '🎓' : '🏆') : '☠️'}
          </div>
          <div className="space-y-1.5">
            <h2
              id="end-dialog-title"
              className={`font-orbitron text-lg font-black tracking-wide ${
                victory ? 'text-[var(--amber-300)]' : 'text-[var(--blood-400)]'
              }`}
            >
              {victory
                ? isTutorial
                  ? `${state.mission.code} VALIDÉ`
                  : 'VICTOIRE IMPÉRIALE'
                : 'MISSION ÉCHOUÉE'}
            </h2>
            <p id="end-dialog-desc" className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {gameOver.message}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Tours</div>
              <div className="font-orbitron text-base font-bold text-[var(--text-primary)]">
                {state.turn}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Xenos</div>
              <div className="font-orbitron text-base font-bold text-[var(--xenos-300)]">
                {state.kills}
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Marines</div>
              <div className="font-orbitron text-base font-bold text-[var(--auspex-400)]">
                {aliveCount}/{squadTotal}
              </div>
            </div>
          </div>

          {/* Célébration de déblocage d'un nouveau rôle Terminator */}
          {victory && newlyUnlockedLoadouts.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-950/80 border border-amber-400 text-left space-y-1.5">
              <div className="font-orbitron text-xs font-black text-amber-300 uppercase tracking-wider">
                🔓 Nouveau{newlyUnlockedLoadouts.length > 1 ? 'x rôles débloqués' : ' rôle débloqué'} !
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
            <div className="px-2.5 py-1.5 rounded-lg bg-slate-950/90 border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
              🔓 Prochain rôle :{' '}
              <strong className="text-[var(--amber-300)]">
                {LOADOUT_CATALOG[nextRoleUnlock.loadoutId].icon}{' '}
                {LOADOUT_CATALOG[nextRoleUnlock.loadoutId].roleLabel}
              </strong>{' '}
              ({nextRoleUnlock.levelsCompleted}/{nextRoleUnlock.targetLevels} niv.)
            </div>
          )}

          {victory && isTutorial && (
            <button
              type="button"
              data-tooltip={
                nextTutorial
                  ? `Passer au chapitre suivant : ${nextTutorial.code} — ${nextTutorial.title}`
                  : 'Le tutoriel est terminé ! Lancer la première mission procédurale'
              }
              onClick={startNextTutorialMission}
              className="w-full min-h-[46px] py-2.5 rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-700 hover:from-emerald-500 hover:to-emerald-600 border border-emerald-300/80 font-orbitron text-xs font-bold text-white tracking-wide cursor-pointer"
            >
              {nextTutorial
                ? `🎓 ${nextTutorial.code} : ${nextTutorial.title} →`
                : '⚔️ LANCER MISSION #1 →'}
            </button>
          )}

          {victory && !isTutorial && nextMissionNum !== null && (
            <button
              type="button"
              data-tooltip={`Déployer immédiatement l'escouade dans la mission procédurale #${nextMissionNum}`}
              onClick={startNextProceduralMission}
              className="w-full min-h-[46px] py-2.5 rounded-lg bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-500 hover:to-amber-600 border border-amber-300/80 font-orbitron text-xs font-bold text-slate-950 tracking-wide cursor-pointer"
            >
              MISSION #{nextMissionNum} →
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              data-tooltip="Recommencer la même mission depuis le début"
              onClick={replayMission}
              className="min-h-[46px] py-2.5 rounded-lg bg-red-700 hover:bg-red-600 border border-red-500/80 font-orbitron text-xs font-bold text-white cursor-pointer"
            >
              REJOUER
            </button>
            <button
              type="button"
              data-tooltip="Ouvrir la liste des tutoriels, missions classiques et procédurales"
              onClick={openMissionsFromEnd}
              className="min-h-[46px] py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] font-orbitron text-xs font-bold text-white cursor-pointer"
            >
              MISSIONS
            </button>
          </div>

          <button
            type="button"
            data-tooltip="Masquer ce bilan pour examiner les positions finales sur la carte"
            onClick={dismissEndModal}
            className="w-full min-h-[44px] py-2 rounded-lg text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-slate-800/60 transition cursor-pointer"
          >
            Inspecter le plateau final
          </button>
        </div>
      )}
    </ModalDialog>
  );
}
