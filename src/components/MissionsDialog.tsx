import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { computeDifficultyProfile } from '../game/generator';
import { CLASSIC_MISSIONS, getProceduralMission } from '../game/missions';
import { estimateNextMissionReward } from '../game/shop';
import { LOADOUT_CATALOG, resolveSquadTemplates } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import type { MissionDef, WinType } from '../game/types';
import {
  ROLE_UNLOCK_SCHEDULE,
  getNextRoleUnlock,
  isLoadoutUnlocked,
} from '../game/unlocks';
import { useGame } from '../hooks/useGame';
import { formatTextWithTerminatorNames } from '../paint/storage';
import { formatCurrencyAmount, formatTabularCounter } from '../utils/layoutStability';
import { TIMER_PRESETS, formatTimerPreset } from '../utils/preferences';
import {
  buildProceduralMissionDropdownOptions,
  formatCompletionDate,
  getClassicProgressKey,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getNextUncompletedMission,
  getProceduralProgressKey,
  getTutorialProgressKey,
  type MissionCompletionRecord,
} from '../utils/progression';
import { ROLE_WEAPON_ACCENT } from '../utils/uxHelpers';
import { ActionButton } from './ActionButton';
import { ModalDialog } from './ModalDialog';
import { RoleWeaponIcon } from './RoleWeaponIcon';

type PickerTab = 'tutorial' | 'procedural' | 'classic';

const PAGE_SIZE = 20;
const MAX_MISSION_NUMBER = 999_999;

function getObjectiveIcon(winType: WinType): string {
  switch (winType) {
    case 'PURGE_ROOM':
      return '🔥';
    case 'KILL_COUNT':
      return '💀';
    case 'CAT_RETRIEVAL':
      return '🤖';
    case 'SURVIVE_TURNS':
      return '🛡';
    case 'REACH_EXIT':
      return '🚩';
  }
}

function clampMissionNumber(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(MAX_MISSION_NUMBER, Math.floor(value)));
}

export function MissionsDialog() {
  const {
    state,
    progression,
    purchasedLoadouts,
    unlockedLoadouts,
    paintConfig,
    squadLoadouts,
    showMissions,
    closeMissions,
    openOnboarding,
    openPaint,
    dispatch,
    startSelectedMission,
    timerEnabled,
    setTimerEnabled,
    timerSeconds,
    setTimerSeconds,
  } = useGame();

  const nextUncompleted = useMemo(
    () => getNextUncompletedMission(progression),
    [progression],
  );

  const [tab, setTab] = useState<PickerTab>(() => {
    if (state.started && state.mission.isTutorial) return 'tutorial';
    if (state.started && !state.mission.isProcedural) return 'classic';
    return 'procedural';
  });
  const [tutorialIdx, setTutorialIdx] = useState(() => {
    if (state.mission.isTutorial && state.mission.tutorialStep) {
      return Math.max(0, Math.min(TUTORIAL_MISSIONS.length - 1, state.mission.tutorialStep - 1));
    }
    const firstUnfinished = TUTORIAL_MISSIONS.findIndex(
      (m) => !progression.completed[getTutorialProgressKey(m.id)],
    );
    return firstUnfinished >= 0 ? firstUnfinished : 0;
  });
  const [classicIdx, setClassicIdx] = useState(() =>
    state.missionIndex >= 0 && state.missionIndex < CLASSIC_MISSIONS.length
      ? state.missionIndex
      : 0,
  );
  const [procNumber, setProcNumber] = useState(() =>
    state.started && state.mission.isProcedural && state.mission.missionNumber
      ? state.mission.missionNumber
      : nextUncompleted,
  );
  const [seedInput, setSeedInput] = useState(() => String(procNumber));
  const [pageStart, setPageStart] = useState(() =>
    Math.floor((procNumber - 1) / PAGE_SIZE) * PAGE_SIZE + 1,
  );

  const prevShowMissionsRef = useRef(showMissions);
  useEffect(() => {
    const justOpened = showMissions && !prevShowMissionsRef.current;
    prevShowMissionsRef.current = showMissions;
    if (justOpened && !state.started) {
      setProcNumber(nextUncompleted);
      setSeedInput(String(nextUncompleted));
      setPageStart(Math.floor((nextUncompleted - 1) / PAGE_SIZE) * PAGE_SIZE + 1);
    }
  }, [showMissions, nextUncompleted, state.started]);

  const dropdownOptions = useMemo(
    () => buildProceduralMissionDropdownOptions(progression, procNumber),
    [progression, procNumber],
  );

  const selectedTutorialMission = TUTORIAL_MISSIONS[tutorialIdx] ?? TUTORIAL_MISSIONS[0];
  const selectedProceduralMission = useMemo(
    () => getProceduralMission(procNumber),
    [procNumber],
  );
  const selectedClassicMission = CLASSIC_MISSIONS[classicIdx] ?? CLASSIC_MISSIONS[0];
  const cur: MissionDef =
    tab === 'tutorial'
      ? selectedTutorialMission
      : tab === 'procedural'
        ? selectedProceduralMission
        : selectedClassicMission;
  const curProfile = useMemo(
    () => (tab === 'procedural' ? computeDifficultyProfile(procNumber) : null),
    [tab, procNumber],
  );

  const curSquad = useMemo(
    () => resolveSquadTemplates(cur, squadLoadouts, unlockedLoadouts),
    [cur, squadLoadouts, unlockedLoadouts],
  );

  const curRecord: MissionCompletionRecord | undefined =
    tab === 'tutorial'
      ? progression.completed[getTutorialProgressKey(selectedTutorialMission.id)]
      : tab === 'procedural'
        ? progression.completed[getProceduralProgressKey(procNumber)]
        : progression.completed[getClassicProgressKey(selectedClassicMission.id)];

  const levelsCompletedCount = getCompletedLevelsCount(progression);
  const tutorialsCompletedCount = getCompletedTutorialsCount(progression);
  const nextUnlock = getNextRoleUnlock(progression, purchasedLoadouts);
  const estReward = useMemo(
    () => estimateNextMissionReward(cur, progression),
    [cur, progression],
  );

  const gridNumbers = useMemo(
    () => Array.from({ length: PAGE_SIZE }, (_, i) => pageStart + i),
    [pageStart],
  );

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

  const handleSelectTutorial = (idx: number) => {
    setTab('tutorial');
    setTutorialIdx(idx);
    const mission = TUTORIAL_MISSIONS[idx] ?? TUTORIAL_MISSIONS[0];
    previewIfNotStarted(0, mission);
  };

  const handleSelectProcedural = (num: number) => {
    const clamped = clampMissionNumber(num);
    setTab('procedural');
    setProcNumber(clamped);
    setSeedInput(String(clamped));
    setPageStart(Math.floor((clamped - 1) / PAGE_SIZE) * PAGE_SIZE + 1);
    const mission = getProceduralMission(clamped);
    previewIfNotStarted(clamped - 1, mission);
  };

  const handleSelectClassic = (idx: number) => {
    setTab('classic');
    setClassicIdx(idx);
    previewIfNotStarted(idx);
  };

  const handleSeedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(seedInput, 10);
    if (!Number.isNaN(parsed)) {
      handleSelectProcedural(parsed);
    }
  };

  const handleDeploy = () => {
    if (tab === 'tutorial') {
      startSelectedMission(0, false, selectedTutorialMission, timerSeconds);
    } else if (tab === 'procedural') {
      startSelectedMission(procNumber - 1, timerEnabled, selectedProceduralMission, timerSeconds);
    } else {
      startSelectedMission(classicIdx, timerEnabled, undefined, timerSeconds);
    }
  };

  return (
    <ModalDialog
      open={showMissions}
      onClose={state.started ? closeMissions : undefined}
      titleId="missions-dialog-title"
      maxWidthClass="max-w-xl"
      borderClass="border-[var(--blood-700)]"
    >
      <div className="p-3 sm:p-4 bg-gradient-to-r from-red-950 via-slate-900 to-slate-900 border-b border-red-900/60 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1
              id="missions-dialog-title"
              className="font-orbitron text-base sm:text-lg font-black text-[var(--text-primary)] tracking-wider"
            >
              MISSIONS
            </h1>
            <span className="px-2 py-0.5 rounded-full bg-emerald-950/90 border border-emerald-500/70 text-[11px] font-bold text-emerald-200 sh-tabular">
              ✓ {formatTabularCounter(levelsCompletedCount)} niv.
            </span>
            <span className="px-2 py-0.5 rounded-full bg-sky-950/90 border border-sky-500/70 text-[11px] font-bold text-sky-200 sh-tabular">
              🎓 {formatTabularCounter(tutorialsCompletedCount, TUTORIAL_MISSIONS.length)} tuto
            </span>
          </div>
          <p className="text-xs text-[var(--amber-300)] font-semibold truncate">
            Tutoriel progressif, Secteurs procéduraux &amp; Campagne Blood Angels
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => openPaint('missions', cur)}
            aria-label="Ouvrir l'Éditeur d'escouade"
            data-tooltip="Configurer les rôles débloqués, noms et couleurs de l'escouade"
            className="font-orbitron px-2.5"
          >
            <span aria-hidden="true" className="text-base leading-none">
              ⚔️
            </span>
            <span className="hidden sm:inline">Escouade</span>
          </ActionButton>
          <ActionButton
            variant="neutre"
            size="md"
            onClick={() => {
              closeMissions();
              openOnboarding();
            }}
            data-tooltip="Afficher l'écran du camp d'entraînement et des rôles"
          >
            🎓 Camp
          </ActionButton>
          {state.started && (
            <ActionButton
              variant="neutre"
              size="icon"
              onClick={closeMissions}
              aria-label="Fermer la sélection des missions"
              data-tooltip="Fermer cette fenêtre et revenir à la partie"
            >
              ✕
            </ActionButton>
          )}
        </div>
      </div>

      <div className="p-3 sm:p-4 overflow-y-auto space-y-3">
        {/* Bandeau de progression des rôles de Terminator */}
        <div className="px-3 py-2 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex items-center justify-between gap-2 flex-wrap text-xs">
          <div className="flex items-center gap-1.5">
            <span className="font-orbitron font-bold text-[var(--amber-300)]">
              🔓 Rôles : {unlockedLoadouts.length}/{ROLE_UNLOCK_SCHEDULE.length}
            </span>
            <span className="text-[var(--text-secondary)]">
              {nextUnlock ? (
                <>
                  · Prochain :{' '}
                  <strong className="text-[var(--text-primary)]">
                    {LOADOUT_CATALOG[nextUnlock.loadoutId].icon}{' '}
                    {LOADOUT_CATALOG[nextUnlock.loadoutId].roleLabel}
                  </strong>{' '}
                  (
                  {nextUnlock.altTutorialId
                    ? `Tuto IV ou ${nextUnlock.levelsCompleted}/${nextUnlock.targetLevels} niv.`
                    : `${nextUnlock.levelsCompleted}/${nextUnlock.targetLevels} niv.`}
                  )
                </>
              ) : (
                '· Tous les rôles Terminator sont débloqués !'
              )}
            </span>
          </div>
          <button
            type="button"
            onClick={() => openPaint('missions', cur)}
            className="font-orbitron text-[11px] font-bold text-amber-300 hover:text-amber-200 underline cursor-pointer"
          >
            Voir rôles
          </button>
        </div>

        {/* Onglets Tutoriel / Procédurales / Classiques */}
        <div
          role="tablist"
          aria-label="Mode de mission"
          className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/90 border border-[var(--border-default)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'tutorial'}
            onClick={() => {
              setTab('tutorial');
              previewIfNotStarted(0, selectedTutorialMission);
            }}
            className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
              tab === 'tutorial'
                ? 'bg-emerald-900/90 text-white border border-emerald-400/80 shadow'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            🎓 TUTORIEL (I–IV)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'procedural'}
            onClick={() => {
              setTab('procedural');
              previewIfNotStarted(procNumber - 1, selectedProceduralMission);
            }}
            className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
              tab === 'procedural'
                ? 'bg-red-900/90 text-white border border-amber-400/80 shadow'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            ∞ PROCÉDURALES
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'classic'}
            onClick={() => {
              setTab('classic');
              previewIfNotStarted(classicIdx);
            }}
            className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
              tab === 'classic'
                ? 'bg-red-900/90 text-white border border-amber-400/80 shadow'
                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
          >
            ⚔ CLASSIQUES
          </button>
        </div>

        {tab === 'tutorial' ? (
          <div
            className="grid grid-cols-1 sm:grid-cols-2 gap-2"
            role="radiogroup"
            aria-label="Chapitres du tutoriel"
          >
            {TUTORIAL_MISSIONS.map((mis, idx) => {
              const active = idx === tutorialIdx;
              const done = Boolean(progression.completed[getTutorialProgressKey(mis.id)]);
              return (
                <button
                  key={mis.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectTutorial(idx)}
                  className={`h-[72px] p-2.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                    active
                      ? 'bg-emerald-950/85 border-emerald-400 shadow'
                      : done
                        ? 'bg-emerald-950/35 border-emerald-600/60 hover:border-emerald-400'
                        : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-orbitron text-[11px] font-bold sh-tabular ${
                        active ? 'text-emerald-300' : 'text-[var(--amber-300)]'
                      }`}
                    >
                      {mis.code} · {mis.marines.length} Marine{mis.marines.length > 1 ? 's' : ''}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded bg-emerald-900/90 text-[11px] font-bold text-emerald-200 shrink-0 ${
                        done ? 'visible' : 'invisible'
                      }`}
                      title="Chapitre validé"
                    >
                      ✓ Validé
                    </span>
                  </div>
                  <div title={mis.title} className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {mis.title}
                  </div>
                </button>
              );
            })}
          </div>
        ) : tab === 'procedural' ? (
          <div className="space-y-2.5">
            {/* Prochaine mission non terminée + menu déroulant d'accès direct */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-slate-900/85 border border-[var(--border-default)]">
              <button
                type="button"
                onClick={() => handleSelectProcedural(nextUncompleted)}
                className={`min-h-[40px] px-2.5 py-1 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                  procNumber === nextUncompleted
                    ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-amber-500/60 text-amber-300'
                }`}
              >
                ★ Prochaine mission : #{nextUncompleted}
              </button>

              <div className="flex items-center gap-1.5 flex-1 min-w-[180px] justify-end">
                <label
                  htmlFor="mission-quick-select"
                  className="text-xs font-semibold text-[var(--text-muted)] shrink-0"
                >
                  Aller à :
                </label>
                <select
                  id="mission-quick-select"
                  aria-label="Choisir une mission procédurale dans la liste"
                  value={String(procNumber)}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    if (!Number.isNaN(parsed)) {
                      handleSelectProcedural(parsed);
                    }
                  }}
                  className="min-h-[40px] max-w-[240px] flex-1 rounded-lg bg-slate-950 border border-[var(--border-strong)] px-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  {dropdownOptions.map((opt) => (
                    <option key={opt.missionNumber} value={String(opt.missionNumber)}>
                      #{opt.missionNumber} —{' '}
                      {opt.completed
                        ? '✓ Réussie'
                        : opt.isNextUncompleted
                          ? '★ Prochaine mission'
                          : 'Non réussie'}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Saisie directe de numéro de mission + raccourcis de palier */}
            <form
              onSubmit={handleSeedSubmit}
              className="flex flex-wrap items-center gap-2"
              aria-label="Accès direct par numéro de mission"
            >
              <label
                htmlFor="mission-seed-input"
                className="text-xs font-semibold text-[var(--text-secondary)] shrink-0"
              >
                Mission n°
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
                    setProcNumber(clamped);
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

              <div className="flex items-center gap-1 ml-auto">
                {[1, 5, 20, 50].map((quickNum) => (
                  <button
                    key={quickNum}
                    type="button"
                    onClick={() => handleSelectProcedural(quickNum)}
                    className={`min-h-[44px] min-w-[44px] px-2 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                      procNumber === quickNum
                        ? 'bg-amber-950/80 border-amber-400 text-amber-200'
                        : 'bg-slate-800/80 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    #{quickNum}
                  </button>
                ))}
              </div>
            </form>

            {/* Pagination de la grille */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPageStart((p) => Math.max(1, p - PAGE_SIZE))}
                disabled={pageStart <= 1}
                className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer disabled:cursor-not-allowed"
              >
                ← Préc.
              </button>
              <span className="font-orbitron text-xs font-bold text-[var(--text-secondary)]">
                Secteurs #{pageStart} – #{pageStart + PAGE_SIZE - 1}
              </span>
              <button
                type="button"
                onClick={() =>
                  setPageStart((p) =>
                    Math.min(MAX_MISSION_NUMBER - PAGE_SIZE + 1, p + PAGE_SIZE),
                  )
                }
                className="min-h-[44px] px-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-[var(--border-default)] text-xs font-orbitron font-bold text-[var(--text-primary)] cursor-pointer"
              >
                Suiv. →
              </button>
            </div>

            {/* Grille défilable des missions */}
            <div
              role="radiogroup"
              aria-label="Grille des missions procédurales"
              className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[210px] overflow-y-auto pr-1"
            >
              {gridNumbers.map((num) => {
                const active = num === procNumber;
                const done = Boolean(progression.completed[getProceduralProgressKey(num)]);
                const mis = getProceduralMission(num);
                return (
                  <button
                    key={num}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    aria-label={`Mission ${num}, ${mis.shortObj}${done ? ', réussie' : ''}`}
                    onClick={() => handleSelectProcedural(num)}
                    className={`relative h-[54px] px-2 py-1.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                      active
                        ? 'bg-red-950/90 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                        : done
                          ? 'bg-emerald-950/45 border-emerald-600/70 hover:border-emerald-400'
                          : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 w-full">
                      <span
                        className={`font-orbitron text-xs font-bold sh-tabular ${
                          active ? 'text-[var(--amber-300)]' : 'text-[var(--text-primary)]'
                        }`}
                      >
                        #{num}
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
                        className={`text-xs font-black text-emerald-400 ${
                          done ? 'visible' : 'invisible'
                        }`}
                        title="Mission réussie"
                      >
                        ✓
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Missions classiques">
            {CLASSIC_MISSIONS.map((mis, idx) => {
              const active = idx === classicIdx;
              const done = Boolean(progression.completed[getClassicProgressKey(mis.id)]);
              return (
                <button
                  key={mis.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => handleSelectClassic(idx)}
                  className={`h-[64px] p-2.5 rounded-lg border text-left transition cursor-pointer flex flex-col justify-between ${
                    active
                      ? 'bg-red-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : done
                        ? 'bg-emerald-950/40 border-emerald-600/70 hover:border-emerald-400'
                        : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span
                      className={`font-orbitron text-[11px] font-bold ${
                        active ? 'text-[var(--amber-300)]' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      {mis.code}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded bg-emerald-900/90 text-[11px] font-bold text-emerald-200 shrink-0 ${
                        done ? 'visible' : 'invisible'
                      }`}
                      title="Mission réussie"
                    >
                      ✓
                    </span>
                  </div>
                  <div title={mis.title} className="text-sm font-bold text-[var(--text-primary)] truncate">
                    {mis.title}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Fiche briefing détaillée de la mission sélectionnée (hauteur réservée anti-saut) */}
        <div className="min-h-[196px] p-3 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex flex-col justify-between gap-2">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-orbitron text-xs font-bold text-[var(--amber-300)]">
                  {cur.code}
                </span>
                {cur.isTutorial && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-emerald-950 border border-emerald-600/70 text-emerald-200 font-semibold">
                    Entraînement guidé pas-à-pas
                  </span>
                )}
                {curProfile && (
                  <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)] font-semibold sh-tabular">
                    Palier {curProfile.tier} · {curProfile.tierLabel} · Budget{' '}
                    {curProfile.difficultyBudget}/100
                  </span>
                )}
              </div>
              <span className="text-xs px-2 py-0.5 rounded bg-red-950 border border-red-700 text-red-100 font-semibold">
                {getObjectiveIcon(cur.winType)} {cur.shortObj}
              </span>
            </div>

            <div className="flex items-baseline justify-between gap-2 flex-wrap">
              <h2 className="font-orbitron text-sm font-bold text-[var(--text-primary)]">
                {cur.title}
              </h2>
              <span className="text-xs text-[var(--text-muted)] sh-tabular">
                Carte {cur.map[0]?.length}×{cur.map.length} · {cur.doors.length} porte
                {cur.doors.length > 1 ? 's' : ''} · {cur.initialBlips.length} écho
                {cur.initialBlips.length > 1 ? 's' : ''}
                {cur.maxTurns ? ` · max ${cur.maxTurns} tours` : ''}
              </span>
            </div>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {formatTextWithTerminatorNames(cur.desc, paintConfig)}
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
                  return (
                    <span
                      key={tpl.code}
                      className={`px-1.5 py-0.5 rounded border font-semibold inline-flex items-center gap-1 ${
                        loaned
                          ? 'bg-orange-950/70 border-orange-500/70 text-orange-200'
                          : 'bg-slate-900 border-[var(--border-default)] text-[var(--text-secondary)]'
                      }`}
                      title={`${tpl.name} — ${tpl.weapon}${loaned ? ' (prêté pour cette mission)' : ''}`}
                    >
                      {tpl.loadout && (
                        <span className={ROLE_WEAPON_ACCENT[tpl.loadout]}>
                          <RoleWeaponIcon loadout={tpl.loadout} className="w-3.5 h-3.5" />
                        </span>
                      )}
                      <span>
                        {meta
                          ? `${tpl.code}: ${meta.shortLabel}${loaned ? ' (Prêt)' : ''}`
                          : `${tpl.code}`}
                      </span>
                    </span>
                  );
                })}
              </div>
              {cur.isTutorial ? (
                <span className="text-[11px] text-emerald-300/90 font-semibold">
                  Dotation fixe d&apos;instruction
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => openPaint('missions', cur)}
                  data-tooltip="Modifier la composition de l'escouade selon vos rôles débloqués ou peindre les armures"
                  className="text-xs font-orbitron font-bold text-[var(--amber-300)] hover:text-[var(--amber-200)] underline cursor-pointer"
                >
                  Modifier
                </button>
              )}
            </div>

            <div className="pt-1.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 flex-wrap text-xs sh-tabular min-h-[24px]">
              {curRecord ? (
                <>
                  <span className="text-emerald-300 font-semibold">
                    ✓ Réussie ({curRecord.completions}×) — Record : {curRecord.bestTurns} tour
                    {curRecord.bestTurns > 1 ? 's' : ''} · {curRecord.bestKills} Xenos ·{' '}
                    {curRecord.bestMarinesAlive}/{curSquad.length} Marine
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
                  <span className="text-[var(--text-muted)] font-semibold">
                    Mission non validée
                  </span>
                  <span className="text-[var(--amber-300)] font-bold">
                    Prime 1re victoire : +{formatCurrencyAmount(estReward)}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {!cur.isTutorial && (
          <div className="flex items-center justify-between gap-3 min-h-[52px] p-3 rounded-lg bg-slate-800/75 border border-[var(--border-default)]">
            <label htmlFor="turn-timer-select" className="flex-1">
              <div className="text-sm font-bold text-[var(--text-primary)]">
                ⏱ Durée du tour Marine
              </div>
              <div className="text-xs text-[var(--text-muted)]">
                {timerEnabled
                  ? `Fin automatique du tour après ${formatTimerPreset(timerSeconds)}`
                  : 'Sans limite de temps (par défaut)'}
              </div>
            </label>
            <select
              id="turn-timer-select"
              aria-label="Durée du tour Marine"
              value={timerEnabled ? String(timerSeconds) : 'unlimited'}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'unlimited') {
                  setTimerEnabled(false);
                } else {
                  setTimerEnabled(true);
                  setTimerSeconds(Number(val));
                }
              }}
              className="min-h-[40px] rounded-md bg-slate-900 border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] px-2.5 cursor-pointer"
            >
              <option value="unlimited">Illimité (∞)</option>
              {TIMER_PRESETS.map((sec) => (
                <option key={sec} value={String(sec)}>
                  {formatTimerPreset(sec)}
                </option>
              ))}
            </select>
          </div>
        )}

        <ActionButton
          variant="valider"
          size="lg"
          fullWidth
          data-tooltip="Lancer la mission sélectionnée"
          onClick={handleDeploy}
          className="font-orbitron tracking-wider"
        >
          {cur.isTutorial
            ? `🎓 LANCER L'ENTRAÎNEMENT (${cur.code})`
            : `⚔️ DÉPLOYER L'ESCOUADE (${cur.code})`}
        </ActionButton>
      </div>
    </ModalDialog>
  );
}
