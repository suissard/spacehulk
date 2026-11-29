import { LOADOUT_CATALOG } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE, isLoadoutUnlocked } from '../game/unlocks';
import { useGame } from '../hooks/useGame';
import { formatTabularCounter } from '../utils/layoutStability';
import { getTutorialProgressKey } from '../utils/progression';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';

export function OnboardingDialog() {
  const {
    state,
    progression,
    purchasedLoadouts,
    showOnboarding,
    completeOnboarding,
    openPaint,
    startTutorialMission,
  } = useGame();

  const handleClose = () => {
    completeOnboarding(false);
  };

  const nextUnfinishedTutorial =
    TUTORIAL_MISSIONS.find(
      (m) => !progression.completed[getTutorialProgressKey(m.id)],
    ) ?? TUTORIAL_MISSIONS[0];
  const completedTutos = TUTORIAL_MISSIONS.filter((m) =>
    Boolean(progression.completed[getTutorialProgressKey(m.id)]),
  ).length;
  const unlockedCount = ROLE_UNLOCK_SCHEDULE.filter((r) =>
    isLoadoutUnlocked(r.loadoutId, progression, purchasedLoadouts),
  ).length;

  return (
    <ModalDialog
      open={showOnboarding}
      onClose={handleClose}
      titleId="onboarding-dialog-title"
      descriptionId="onboarding-dialog-desc"
      borderClass="border-[var(--amber-500)]"
    >
      <div className="p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-orbitron text-[11px] font-bold text-[var(--amber-300)] tracking-wider uppercase truncate">
            Camp d&apos;Entraînement &amp; Progression
          </p>
          <h1
            id="onboarding-dialog-title"
            className="font-orbitron text-base sm:text-lg font-black text-[var(--text-primary)] truncate"
          >
            CAMP D&apos;ENTRAÎNEMENT
          </h1>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => openPaint('onboarding')}
            aria-label="Ouvrir l'Éditeur d'escouade"
            data-tooltip="Consulter les rôles débloqués, personnaliser les noms et les couleurs de vos Terminators"
            className="font-orbitron px-2.5"
          >
            <span aria-hidden="true" className="text-base leading-none">
              ⚔️
            </span>
            <span className="hidden sm:inline">Escouade</span>
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="icon"
            onClick={handleClose}
            aria-label="Fermer le camp d'entraînement"
            data-tooltip="Fermer cette fenêtre"
          >
            ✕
          </ActionButton>
        </div>
      </div>

      <div className="p-4 overflow-y-auto space-y-3.5">
        <p id="onboarding-dialog-desc" className="text-sm text-[var(--text-secondary)] leading-relaxed">
          Commandez vos <strong>Terminators Blood Angels</strong> au tour par tour face aux{' '}
          <strong className="text-[var(--xenos-300)]">Genestealers</strong>. Apprenez les options
          tactiques pas à pas via les <strong>4 chapitres du Tutoriel</strong>, puis débloquez de
          nouveaux <strong>rôles spécialisés</strong> au fil des missions remportées !
        </p>

        {/* Les 4 chapitres jouables du Tutoriel */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-orbitron font-bold text-emerald-300 uppercase tracking-wide">
              🎓 Tutoriel progressif en 4 parties
            </span>
            <span className="text-[11px] font-semibold text-[var(--text-muted)] sh-tabular">
              {formatTabularCounter(completedTutos, TUTORIAL_MISSIONS.length)} complété
              {completedTutos > 1 ? 's' : ''}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {TUTORIAL_MISSIONS.map((tuto) => {
              const done = Boolean(progression.completed[getTutorialProgressKey(tuto.id)]);
              return (
                <button
                  key={tuto.id}
                  type="button"
                  onClick={() => startTutorialMission(tuto.tutorialStep ?? 1)}
                  data-tooltip={`Lancer ${tuto.code} — ${tuto.desc}`}
                  className={`h-[76px] p-2.5 rounded-lg border text-left transition cursor-pointer flex items-start gap-2 ${
                    done
                      ? 'bg-emerald-950/50 border-emerald-500/70 hover:border-emerald-400'
                      : 'bg-slate-950/90 border-[var(--border-default)] hover:border-amber-400/80'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full font-orbitron text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border sh-tabular ${
                      done
                        ? 'bg-emerald-800 border-emerald-400 text-emerald-100'
                        : 'bg-slate-800 border-amber-400/70 text-amber-200'
                    }`}
                  >
                    {done ? '✓' : tuto.tutorialStep}
                  </span>
                  <div className="min-w-0">
                    <div className="font-orbitron text-xs font-bold text-[var(--text-primary)] truncate">
                      {tuto.code} · {tuto.title}
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-snug line-clamp-2">
                      {tuto.tutorialStep === 1 && 'PA, portes blindées, pivots & PC'}
                      {tuto.tutorialStep === 2 && 'Blips radar, Tir Soutenu & Mêlée'}
                      {tuto.tutorialStep === 3 && "État d'Alerte, enrayage & Réactions"}
                      {tuto.tutorialStep === 4 && 'Brèche & Lance-Flammes (débloque 🔥)'}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Aperçu du déblocage progressif des rôles */}
        <div className="p-2.5 rounded-lg bg-slate-950/90 border border-[var(--border-default)] space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wide sh-tabular">
              🔓 Rôles de Terminator ({formatTabularCounter(unlockedCount, ROLE_UNLOCK_SCHEDULE.length)})
            </span>
            <span className="text-[11px] text-[var(--text-muted)]">
              Victoires ou Boutique
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {ROLE_UNLOCK_SCHEDULE.map((rule) => {
              const unlocked = isLoadoutUnlocked(rule.loadoutId, progression, purchasedLoadouts);
              const meta = LOADOUT_CATALOG[rule.loadoutId];
              return (
                <span
                  key={rule.loadoutId}
                  title={`${meta.roleLabel} (${meta.weaponLabel}) — ${unlocked ? 'Débloqué' : rule.shortRequirement}`}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    unlocked
                      ? 'bg-slate-900 border-emerald-500/60 text-emerald-200'
                      : 'bg-slate-900/60 border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {unlocked ? meta.icon : '🔒'} {meta.shortLabel}
                  {!unlocked ? ` (${rule.shortRequirement})` : ''}
                </span>
              );
            })}
          </div>
        </div>

        {state.started ? (
          <ActionButton
            variant="neutre"
            size="lg"
            fullWidth
            onClick={handleClose}
            className="font-orbitron tracking-wider"
          >
            REPRENDRE LA PARTIE EN COURS
          </ActionButton>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <ActionButton
              variant="valider"
              size="lg"
              data-tooltip={`Lancer ${nextUnfinishedTutorial.code} : ${nextUnfinishedTutorial.title}`}
              onClick={() => startTutorialMission(nextUnfinishedTutorial.tutorialStep ?? 1)}
              className="font-orbitron tracking-wider"
            >
              🎓 LANCER {nextUnfinishedTutorial.code}
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="lg"
              data-tooltip="Passer librement aux missions procédurales ou classiques"
              onClick={() => completeOnboarding(true)}
              className="font-orbitron tracking-wider"
            >
              🗺️ CHOISIR UNE MISSION
            </ActionButton>
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
