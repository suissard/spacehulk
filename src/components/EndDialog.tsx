import { useEffect, useRef, type CSSProperties } from 'react';
import { ResourceGainList } from './ResourceStockStrip';
import { getSystemUnlocksAtContract } from '../domain/navUnlocks';
import { formatCampaignCardLabel, SQUAD_SLOTS } from '../game/missions';
import { LOADOUT_CATALOG } from '../game/squad';
import { getNextTutorialMission } from '../game/tutorial';
import { getNextRoleUnlock } from '../game/unlocks';
import { getCompletedLevelsCount } from '../utils/progression';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  useUiOverlay,
  useUiPreferences,
} from '../hooks/useGame';
import { useCountUp } from '../hooks/useCountUp';
import { haptic, sparkBurst } from '../utils/juice';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';

export function EndDialog() {
  const { state, showEndModal } = useGameState();
  const { replayMission, startNextTutorialMission, startNextProceduralMission } = useGameDispatch();
  const { progression, lastCombatDataReport, lastResourceGains } = usePlayerProfile();
  const { playSounds } = useUiPreferences();
  const {
    purchasedLoadouts,
    lastVictoryReward,
    lastLootReward,
    victoryRewardNote,
    newlyUnlockedLoadouts,
  } = useEconomy();
  const { dismissEndModal, openMissionsFromEnd, openPaint, goHome } = useUiOverlay();
  const gameOver = state.gameOver;
  const victory = gameOver?.victory ?? false;
  const failedExtracted = !victory && gameOver?.outcome === 'FAILED_EXTRACTED';
  const completedLevelsCount = getCompletedLevelsCount(progression);
  const unlockedSystems =
    victory && !state.mission.isTutorial && lastVictoryReward
      ? getSystemUnlocksAtContract(completedLevelsCount)
      : [];
  const aliveCount = state.salvagers.filter((u) => u.alive).length;
  const squadTotal = state.salvagers.length || SQUAD_SLOTS.length;
  const isTutorial = Boolean(state.mission.isTutorial);
  const nextTutorial = isTutorial ? getNextTutorialMission(state.mission.id) : null;
  const nextMissionNum =
    state.mission.isProcedural
      ? typeof state.mission.campaignCardNumber === 'number'
        ? state.mission.campaignCardNumber + 1
        : typeof state.mission.missionNumber === 'number'
          ? state.mission.missionNumber + 1
          : null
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
            glyphs: ['✦', '¤', '★', '✧'],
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
        victory ? 'border-2 border-[var(--amber-400)]' : 'border-2 border-[var(--rust-500)]'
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
              {victory ? (isTutorial ? '🎓' : '🏆') : failedExtracted ? '🛡️' : '☠️'}
            </span>
          </div>
          <div className="space-y-1.5">
            <h2
              id="end-dialog-title"
              className={`relative font-orbitron text-lg font-black tracking-wide ${
                victory ? 'text-[var(--amber-300)] sh-juice-title' : 'text-[var(--rust-400)]'
              }`}
            >
              {victory
                ? isTutorial
                  ? `${state.mission.code} VALIDÉ`
                  : 'CONTRAT REMPLI'
                : 'CONTRAT ÉCHOUÉ'}
            </h2>
            <p
              id="end-dialog-desc"
              className="text-sm text-[var(--text-secondary)] leading-relaxed"
            >
              {gameOver.message}
            </p>
            {failedExtracted && (
              <div className="p-2 rounded-xl bg-amber-950/60 border border-amber-500/60 text-xs text-amber-100">
                Repli d&apos;urgence : {aliveCount}/{squadTotal} Ferrailleur{aliveCount > 1 ? 's' : ''}{' '}
                sauvé{aliveCount > 1 ? 's' : ''} · aucune prime de contrat versée.
              </div>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div style={{ '--rise-index': 0 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Tours</div>
              <div className="font-orbitron text-base font-bold text-[var(--text-primary)] sh-tabular">
                {formatTabularCounter(state.turn)}
              </div>
            </div>
            <div style={{ '--rise-index': 1 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Sporulés</div>
              <div className="font-orbitron text-base font-bold text-[var(--spore-300)] sh-tabular">
                {formatTabularCounter(state.kills)}
              </div>
            </div>
            <div style={{ '--rise-index': 2 } as CSSProperties} className="sh-juice-rise p-2.5 rounded-lg bg-slate-950 border border-[var(--border-subtle)]">
              <div className="text-[11px] uppercase text-[var(--text-muted)]">Ferrailleurs</div>
              <div className="font-orbitron text-base font-bold text-[var(--lidar-400)] sh-tabular">
                {formatTabularCounter(aliveCount, squadTotal)}
              </div>
            </div>
          </div>

          {victory && lastVictoryReward && (
            <div className="sh-juice-reward p-2.5 rounded-xl bg-cyan-950/60 border border-cyan-500/70 text-xs flex items-center justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="font-orbitron font-bold text-cyan-200">
                  Crédits de Salvage versés
                </div>
                <div className="text-[11px] text-cyan-100/85 truncate sh-tabular">
                  Base {lastVictoryReward.base}
                  {lastVictoryReward.intactBonus > 0
                    ? ` · Équipe intacte +${lastVictoryReward.intactBonus}`
                    : ''}
                  {lastVictoryReward.killsBonus > 0
                    ? ` · Sporulés +${lastVictoryReward.killsBonus}`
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

          {victory && lastLootReward && lastLootReward.total > 0 && (
            <div className="p-2.5 rounded-xl bg-emerald-950/60 border border-emerald-500/70 text-xs flex items-center justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="font-orbitron font-bold text-emerald-200">
                  ◆ Butin extrait ({lastLootReward.items.length} objet
                  {lastLootReward.items.length > 1 ? 's' : ''})
                </div>
                <div className="text-[11px] text-emerald-100/85 truncate">
                  Rapporté par les survivants et inscrit au registre
                </div>
              </div>
              <span className="font-orbitron text-base font-black text-emerald-300 shrink-0 sh-tabular">
                +{formatCurrencyAmount(lastLootReward.total)}
              </span>
            </div>
          )}

          {victory && lastCombatDataReport && lastCombatDataReport.totalDataEarned > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-900/90 border border-cyan-500/60 text-xs flex items-center justify-between gap-2">
              <div className="text-left min-w-0">
                <div className="font-orbitron font-bold text-cyan-200">
                  📡 Données de combat collectées
                </div>
                <div className="text-[11px] text-cyan-100/85 truncate sh-tabular">
                  {lastCombatDataReport.nextLevel > lastCombatDataReport.previousLevel
                    ? `Niveau de base recrues : ${lastCombatDataReport.previousLevel} → ${lastCombatDataReport.nextLevel} !`
                    : `Rapportées par ${lastCombatDataReport.entries.filter((e) => e.alive && e.dataEarned > 0).length} survivant(s)`}
                </div>
              </div>
              <span className="font-orbitron text-base font-black text-cyan-300 shrink-0 sh-tabular">
                +{lastCombatDataReport.totalDataEarned}
              </span>
            </div>
          )}

          {victory && lastResourceGains.length > 0 && (
            <div className="p-2.5 rounded-xl bg-slate-900/90 border border-purple-500/50 text-xs text-left space-y-1.5">
              <div className="font-orbitron font-bold text-purple-200">🧪 Ressources ajoutées au stock</div>
              <ResourceGainList gains={lastResourceGains} />
            </div>
          )}

          {victory && !lastVictoryReward && victoryRewardNote && (
            <div
              role="status"
              className="p-2.5 rounded-xl bg-slate-900/90 border border-amber-500/60 text-xs text-amber-100 text-left"
            >
              ¤ {victoryRewardNote}
            </div>
          )}

          {/* Célébration de déblocage d'un nouveau rôle Ferrailleur */}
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

          {/* Célébration de déblocage d'un nouveau système d'escouade (C#4, C#5, C#6) */}
          {unlockedSystems.length > 0 && (
            <div className="sh-juice-unlock p-3 rounded-xl bg-cyan-950/80 border border-cyan-400 text-left space-y-2">
              <div className="font-orbitron text-xs font-black text-cyan-200 uppercase tracking-wider">
                🔓 Nouveau système débloqué !
              </div>
              {unlockedSystems.map((sys) => (
                <div key={sys.id} className="space-y-0.5">
                  <div className="text-xs font-bold text-white">
                    {sys.icon} {sys.title}
                  </div>
                  <div className="text-[11px] text-cyan-100/90 leading-snug">
                    {sys.description}
                  </div>
                </div>
              ))}
              <ActionButton
                variant="deplacement"
                size="sm"
                fullWidth
                onClick={() => {
                  dismissEndModal();
                  openPaint(null);
                }}
                className="font-orbitron"
              >
                ⚒️ Découvrir dans l&apos;Escouade →
              </ActionButton>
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
                  ? `Passer au module suivant : ${nextTutorial.code} — ${nextTutorial.title}`
                  : 'La formation est terminée ! Lancer le premier contrat aléatoire'
              }
              onClick={startNextTutorialMission}
              className="font-orbitron tracking-wide"
            >
              {nextTutorial
                ? `🎓 ${nextTutorial.code} : ${nextTutorial.title} →`
                : '⚒️ LANCER CARTE 1 →'}
            </ActionButton>
          )}

          {victory && !isTutorial && nextMissionNum !== null && (
            <ActionButton
              variant="valider"
              size="lg"
              fullWidth
              data-tooltip={`Déployer immédiatement l'équipe sur ${formatCampaignCardLabel(nextMissionNum)}`}
              onClick={startNextProceduralMission}
              className="font-orbitron tracking-wide"
            >
              {formatCampaignCardLabel(nextMissionNum)} →
            </ActionButton>
          )}

          <div className="grid grid-cols-2 gap-2">
            <ActionButton
              variant="combat"
              size="md"
              data-tooltip="Recommencer ce contrat depuis le début"
              onClick={replayMission}
              className="font-orbitron"
            >
              REJOUER
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="md"
              data-tooltip="Ouvrir la liste des formations, contrats et archives"
              onClick={openMissionsFromEnd}
              className="font-orbitron"
            >
              CONTRATS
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
