import type { CSSProperties } from 'react';
import { ActionButton } from '../components/ActionButton';
import { LOADOUT_CATALOG } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import { ROLE_UNLOCK_SCHEDULE, isLoadoutUnlocked } from '../game/unlocks';
import {
  useEconomy,
  useGameDispatch,
  useGameState,
  usePlayerProfile,
  useUiOverlay,
} from '../hooks/useGame';
import { useNavUnlocks } from '../hooks/useNavUnlocks';
import { formatTabularCounter } from '../utils/layoutStability';
import { getTutorialProgressKey } from '../utils/progression';

export interface CampPageProps {
  inModal?: boolean;
}

export function CampPage({ inModal = false }: CampPageProps) {
  const { state } = useGameState();
  const { progression, individualsState } = usePlayerProfile();
  const { purchasedLoadouts } = useEconomy();
  const { completeOnboarding, openPaint } = useUiOverlay();
  const { startTutorialMission } = useGameDispatch();
  const navUnlocks = useNavUnlocks();

  const nextUnfinishedTutorial =
    TUTORIAL_MISSIONS.find((m) => !progression.completed[getTutorialProgressKey(m.id)]) ??
    TUTORIAL_MISSIONS[0];
  const completedTutos = TUTORIAL_MISSIONS.filter((m) =>
    Boolean(progression.completed[getTutorialProgressKey(m.id)]),
  ).length;
  const allTutorialsCompleted = completedTutos >= TUTORIAL_MISSIONS.length;
  const unlockedCount = ROLE_UNLOCK_SCHEDULE.filter((r) =>
    isLoadoutUnlocked(r.loadoutId, progression, purchasedLoadouts),
  ).length;

  return (
    <div
      className={
        inModal
          ? 'p-4 overflow-y-auto space-y-3.5 flex-1 min-h-0'
          : 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-panel)] p-4 sm:p-5 space-y-4 shadow-xl'
      }
    >
      <p id="camp-page-desc" className="text-sm text-[var(--text-secondary)] leading-relaxed">
        Commandez votre <strong>équipe de Ferrailleurs</strong> au tour par tour face aux{' '}
        <strong className="text-[var(--spore-300)]">Sporulés</strong> infectés par la Verdure.
        Apprenez les manœuvres pas à pas via les <strong>5 modules de formation</strong>, puis
        recrutez des <strong>individus</strong> aux affinités d&apos;armes uniques et débloquez de
        nouveaux <strong>équipements</strong> au fil des contrats remplis !
      </p>

      {/* Les 4 modules jouables du Formation */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-orbitron font-bold text-cyan-300 uppercase tracking-wide">
            🎓 Formation tactique en 5 modules
          </span>
          <span className="text-[11px] font-semibold text-[var(--text-muted)] sh-tabular">
            {formatTabularCounter(completedTutos, TUTORIAL_MISSIONS.length)} complété
            {completedTutos > 1 ? 's' : ''}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {TUTORIAL_MISSIONS.map((tuto, idx) => {
            const done = Boolean(progression.completed[getTutorialProgressKey(tuto.id)]);
            return (
              <button
                key={tuto.id}
                type="button"
                onClick={() => startTutorialMission(tuto.tutorialStep ?? 1)}
                data-tooltip={`Lancer ${tuto.code} — ${tuto.desc}`}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card min-h-[76px] p-2.5 rounded-lg border text-left cursor-pointer flex items-start gap-2 ${
                  done
                    ? 'bg-cyan-950/50 border-cyan-500/70 hover:border-cyan-400'
                    : 'bg-slate-950/90 border-[var(--border-default)] hover:border-amber-400/80'
                }`}
              >
                <span
                  className={`w-6 h-6 rounded-full font-orbitron text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border sh-tabular ${
                    done
                      ? 'bg-cyan-800 border-cyan-400 text-cyan-100'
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
                    {tuto.tutorialStep === 1 && 'PA, sas pressurisés, pivots & PC'}
                    {tuto.tutorialStep === 2 && 'Échos spores, Tir Soutenu & CàC'}
                    {tuto.tutorialStep === 3 && "État d'Alerte, enrayage & Réactions"}
                    {tuto.tutorialStep === 4 && 'Brèche & Chalumeau Purgeur (débloque 🔥)'}
                    {tuto.tutorialStep === 5 && 'Bruit, Vivier, Soudure de sas & Butin'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Aperçu de l'équipe et du déblocage progressif des équipements */}
      <div className="p-3 rounded-xl bg-slate-950/90 border border-[var(--border-default)] space-y-2">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-orbitron font-bold text-[var(--amber-300)] uppercase tracking-wide sh-tabular">
            🔓 Équipements &amp; Individus ({formatTabularCounter(unlockedCount, ROLE_UNLOCK_SCHEDULE.length)})
          </span>
          {navUnlocks.squad && (
            <button
              type="button"
              onClick={() => openPaint('onboarding')}
              className="min-h-[44px] px-2.5 inline-flex items-center rounded-lg font-orbitron text-xs font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
            >
              ⚒️ Escouade
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {ROLE_UNLOCK_SCHEDULE.map((rule) => {
            const unlocked = isLoadoutUnlocked(rule.loadoutId, progression, purchasedLoadouts);
            const meta = LOADOUT_CATALOG[rule.loadoutId];
            return (
              <span
                key={rule.loadoutId}
                title={`${meta.roleLabel} (${meta.weaponLabel}) — ${unlocked ? 'Débloqué' : rule.shortRequirement}`}
                className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                  unlocked
                    ? 'bg-slate-900 border-cyan-500/60 text-cyan-200'
                    : 'bg-slate-900/60 border-[var(--border-subtle)] text-[var(--text-muted)]'
                }`}
              >
                {unlocked ? meta.icon : '🔒'} {meta.shortLabel}
                {!unlocked ? ` (${rule.shortRequirement})` : ''}
              </span>
            );
          })}
        </div>
        <div className="pt-1 border-t border-slate-800/80 flex flex-wrap gap-1.5 text-[11px] text-[var(--text-secondary)]">
          {Object.entries(individualsState.assignedByCode).map(([code, ind]) => (
            <span
              key={code}
              className="px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-slate-200"
              title={ind.trait}
            >
              {code} · {ind.name}
            </span>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
        {allTutorialsCompleted && !(state.started && inModal) ? (
          <>
            <ActionButton
              variant="valider"
              size="lg"
              data-tooltip="Formation terminée ! Passer aux contrats"
              onClick={() => completeOnboarding(true)}
              className="font-orbitron tracking-wider"
            >
              🗺️ CHOISIR UN CONTRAT
            </ActionButton>
            <ActionButton
              variant="neutre"
              size="lg"
              data-tooltip={`Rejouer ${nextUnfinishedTutorial.code} : ${nextUnfinishedTutorial.title}`}
              onClick={() => startTutorialMission(nextUnfinishedTutorial.tutorialStep ?? 1)}
              className="font-orbitron tracking-wider"
            >
              🎓 REJOUER {nextUnfinishedTutorial.code}
            </ActionButton>
          </>
        ) : (
          <>
            <ActionButton
              variant="valider"
              size="lg"
              data-tooltip={`Lancer ${nextUnfinishedTutorial.code} : ${nextUnfinishedTutorial.title}`}
              onClick={() => startTutorialMission(nextUnfinishedTutorial.tutorialStep ?? 1)}
              className="font-orbitron tracking-wider"
            >
              🎓 LANCER {nextUnfinishedTutorial.code}
            </ActionButton>
            {state.started && inModal ? (
              <ActionButton
                variant="neutre"
                size="lg"
                onClick={() => completeOnboarding(false)}
                className="font-orbitron tracking-wider"
              >
                REPRENDRE LA PARTIE
              </ActionButton>
            ) : (
              <ActionButton
                variant="neutre"
                size="lg"
                data-tooltip="Passer librement aux contrats aléatoires ou archives sectorielles"
                onClick={() => completeOnboarding(true)}
                className="font-orbitron tracking-wider"
              >
                🗺️ CHOISIR UN CONTRAT
              </ActionButton>
            )}
          </>
        )}
      </div>
    </div>
  );
}
