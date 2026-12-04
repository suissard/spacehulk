import { useMemo, useState, type CSSProperties, type FormEvent } from 'react';
import { ActionButton } from '../components/ActionButton';
import { RoleWeaponIcon } from '../components/RoleWeaponIcon';
import { computeDifficultyProfile } from '../game/generator';
import { CLASSIC_MISSIONS, getProceduralMission } from '../game/missions';
import { estimateNextMissionReward } from '../game/shop';
import { LOADOUT_CATALOG, resolveSquadTemplates } from '../game/squad';
import { TUTORIAL_MISSIONS } from '../game/tutorial';
import type { MissionDef, WinType } from '../game/types';
import { ROLE_UNLOCK_SCHEDULE, getNextRoleUnlock, isLoadoutUnlocked } from '../game/unlocks';
import { getIndividualLoadoutBonus } from '../game/individuals';
import { useGame } from '../hooks/useGame';
import { formatTextWithSalvagerNames } from '../paint/storage';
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

const PAGE_SIZE = 20;
const MAX_MISSION_NUMBER = 999_999;

function getObjectiveIcon(winType: WinType): string {
  switch (winType) {
    case 'PURGE_ROOM':
      return '🔥';
    case 'KILL_COUNT':
      return '💀';
    case 'BOX_RETRIEVAL':
      return '📦';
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

export interface MissionsPageProps {
  inModal?: boolean;
}

export function MissionsPage({ inModal = false }: MissionsPageProps) {
  const {
    state,
    progression,
    purchasedLoadouts,
    unlockedLoadouts,
    individualsState,
    paintConfig,
    squadLoadouts,
    openOnboarding,
    openPaint,
    dispatch,
    startSelectedMission,
    timerEnabled,
    setTimerEnabled,
    timerSeconds,
    setTimerSeconds,
    missionsTab,
    setMissionsTab,
    missionsProcNumber,
    setMissionsProcNumber,
    missionsClassicIdx,
    setMissionsClassicIdx,
    missionsTutorialIdx,
    setMissionsTutorialIdx,
  } = useGame();

  const nextUncompleted = useMemo(() => getNextUncompletedMission(progression), [progression]);
  const [seedInput, setSeedInput] = useState(() => String(missionsProcNumber));
  const [pageStart, setPageStart] = useState(() =>
    Math.floor((missionsProcNumber - 1) / PAGE_SIZE) * PAGE_SIZE + 1,
  );

  const dropdownOptions = useMemo(
    () => buildProceduralMissionDropdownOptions(progression, missionsProcNumber),
    [progression, missionsProcNumber],
  );

  const selectedTutorialMission = TUTORIAL_MISSIONS[missionsTutorialIdx] ?? TUTORIAL_MISSIONS[0];
  const selectedProceduralMission = useMemo(
    () => getProceduralMission(missionsProcNumber),
    [missionsProcNumber],
  );
  const selectedClassicMission = CLASSIC_MISSIONS[missionsClassicIdx] ?? CLASSIC_MISSIONS[0];
  const cur: MissionDef =
    missionsTab === 'tutorial'
      ? selectedTutorialMission
      : missionsTab === 'procedural'
        ? selectedProceduralMission
        : selectedClassicMission;
  const curProfile = useMemo(
    () => (missionsTab === 'procedural' ? computeDifficultyProfile(missionsProcNumber) : null),
    [missionsTab, missionsProcNumber],
  );

  const curSquad = useMemo(
    () => resolveSquadTemplates(cur, squadLoadouts, unlockedLoadouts),
    [cur, squadLoadouts, unlockedLoadouts],
  );

  const curRecord: MissionCompletionRecord | undefined =
    missionsTab === 'tutorial'
      ? progression.completed[getTutorialProgressKey(selectedTutorialMission.id)]
      : missionsTab === 'procedural'
        ? progression.completed[getProceduralProgressKey(missionsProcNumber)]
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
    setMissionsTab('tutorial');
    setMissionsTutorialIdx(idx);
    const mission = TUTORIAL_MISSIONS[idx] ?? TUTORIAL_MISSIONS[0];
    previewIfNotStarted(0, mission);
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

  const handleSelectClassic = (idx: number) => {
    setMissionsTab('classic');
    setMissionsClassicIdx(idx);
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
    if (missionsTab === 'tutorial') {
      startSelectedMission(0, false, selectedTutorialMission, timerSeconds);
    } else if (missionsTab === 'procedural') {
      startSelectedMission(
        missionsProcNumber - 1,
        timerEnabled,
        selectedProceduralMission,
        timerSeconds,
      );
    } else {
      startSelectedMission(missionsClassicIdx, timerEnabled, undefined, timerSeconds);
    }
  };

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
          {nextUnlock && (
            <span className="text-[var(--text-secondary)]">
              · Prochain :{' '}
              <strong className="text-[var(--text-primary)]">
                {LOADOUT_CATALOG[nextUnlock.loadoutId].icon}{' '}
                {LOADOUT_CATALOG[nextUnlock.loadoutId].roleLabel}
              </strong>
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <ActionButton
            variant="neutre"
            size="sm"
            onClick={() => openPaint('missions', cur)}
            className="font-orbitron"
          >
            ⚒️ Équipe
          </ActionButton>
          <ActionButton variant="neutre" size="sm" onClick={openOnboarding}>
            🎓 Briefing
          </ActionButton>
        </div>
      </div>

      {/* Onglets Formation / Aléatoires / Secteurs */}
      <div
        role="tablist"
        aria-label="Type de contrat"
        className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-950/90 border border-[var(--border-default)]"
      >
        <button
          type="button"
          role="tab"
          aria-selected={missionsTab === 'tutorial'}
          onClick={() => {
            setMissionsTab('tutorial');
            previewIfNotStarted(0, selectedTutorialMission);
          }}
          className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
            missionsTab === 'tutorial'
              ? 'bg-cyan-900/90 text-white border border-cyan-400/80 shadow'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          🎓 BRIEFING (I–IV)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={missionsTab === 'procedural'}
          onClick={() => {
            setMissionsTab('procedural');
            previewIfNotStarted(missionsProcNumber - 1, selectedProceduralMission);
          }}
          className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
            missionsTab === 'procedural'
              ? 'bg-amber-900/85 text-white border border-amber-400/80 shadow'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          ∞ ALÉATOIRES
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={missionsTab === 'classic'}
          onClick={() => {
            setMissionsTab('classic');
            previewIfNotStarted(missionsClassicIdx);
          }}
          className={`min-h-[44px] px-2 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold transition cursor-pointer ${
            missionsTab === 'classic'
              ? 'bg-amber-900/85 text-white border border-amber-400/80 shadow'
              : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
          }`}
        >
          ⚒ SECTEURS
        </button>
      </div>

      {missionsTab === 'tutorial' ? (
        <div
          className="grid grid-cols-1 sm:grid-cols-2 gap-2"
          role="radiogroup"
          aria-label="Modules de formation"
        >
          {TUTORIAL_MISSIONS.map((mis, idx) => {
            const active = idx === missionsTutorialIdx;
            const done = Boolean(progression.completed[getTutorialProgressKey(mis.id)]);
            return (
              <button
                key={mis.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectTutorial(idx)}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card h-[72px] p-2.5 rounded-lg border text-left cursor-pointer flex flex-col justify-between ${
                  active
                    ? 'bg-cyan-950/85 border-cyan-400 shadow'
                    : done
                      ? 'bg-cyan-950/35 border-cyan-600/60 hover:border-cyan-400'
                      : 'bg-slate-800/85 border-[var(--border-default)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={`font-orbitron text-[11px] font-bold sh-tabular ${
                      active ? 'text-cyan-300' : 'text-[var(--amber-300)]'
                    }`}
                  >
                    {mis.code} · {mis.salvagers.length} Ferrailleur{mis.salvagers.length > 1 ? 's' : ''}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded bg-cyan-900/90 text-[11px] font-bold text-cyan-200 shrink-0 ${
                      done ? 'visible' : 'invisible'
                    }`}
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
      ) : missionsTab === 'procedural' ? (
        <div className="space-y-2.5">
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
                value={String(missionsProcNumber)}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(parsed)) {
                    handleSelectProcedural(parsed);
                  }
                }}
                className="min-h-[44px] max-w-[240px] flex-1 rounded-lg bg-slate-950 border border-[var(--border-strong)] px-2.5 text-xs font-semibold text-[var(--text-primary)] cursor-pointer"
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

            <div className="flex items-center gap-1 ml-auto">
              {[1, 5, 20, 50].map((quickNum) => (
                <button
                  key={quickNum}
                  type="button"
                  onClick={() => handleSelectProcedural(quickNum)}
                  className={`min-h-[44px] min-w-[44px] px-2 rounded-lg border text-xs font-orbitron font-bold cursor-pointer transition ${
                    missionsProcNumber === quickNum
                      ? 'bg-amber-950/80 border-amber-400 text-amber-200'
                      : 'bg-slate-800/80 border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  #{quickNum}
                </button>
              ))}
            </div>
          </form>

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

          <div
            role="radiogroup"
            aria-label="Grille des missions procédurales"
            className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[210px] overflow-y-auto pr-1"
          >
            {gridNumbers.map((num) => {
              const active = num === missionsProcNumber;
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
                      ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                      : done
                        ? 'bg-cyan-950/45 border-cyan-600/70 hover:border-cyan-400'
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
      ) : (
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Contrats de secteur">
          {CLASSIC_MISSIONS.map((mis, idx) => {
            const active = idx === missionsClassicIdx;
            const done = Boolean(progression.completed[getClassicProgressKey(mis.id)]);
            return (
              <button
                key={mis.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectClassic(idx)}
                style={{ '--stagger-index': idx } as CSSProperties}
                className={`sh-stagger-item sh-menu-card h-[64px] p-2.5 rounded-lg border text-left cursor-pointer flex flex-col justify-between ${
                  active
                    ? 'bg-amber-950/85 border-[var(--amber-400)] shadow-[var(--shadow-glow-amber)]'
                    : done
                      ? 'bg-cyan-950/40 border-cyan-600/70 hover:border-cyan-400'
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
                    className={`px-1.5 py-0.5 rounded bg-cyan-900/90 text-[11px] font-bold text-cyan-200 shrink-0 ${
                      done ? 'visible' : 'invisible'
                    }`}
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

      {/* Fiche briefing détaillée (hauteur réservée anti-saut) */}
      <div className="min-h-[196px] p-3 rounded-lg bg-slate-950/90 border border-[var(--border-default)] flex flex-col justify-between gap-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-orbitron text-xs font-bold text-[var(--amber-300)]">
                {cur.code}
              </span>
              {cur.isTutorial && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-cyan-950 border border-cyan-600/70 text-cyan-200 font-semibold">
                  Formation guidée pas-à-pas
                </span>
              )}
              {curProfile && (
                <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 border border-[var(--border-default)] text-[var(--text-secondary)] font-semibold sh-tabular">
                  Palier {curProfile.tier} · {curProfile.tierLabel} · Budget{' '}
                  {curProfile.difficultyBudget}/100
                </span>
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
              Carte {cur.map[0]?.length}×{cur.map.length} · {cur.doors.length} sas
              · {cur.initialBlips.length} écho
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
                ÉQUIPE :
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
                Dotation fixe de briefing
              </span>
            ) : (
              <button
                type="button"
                onClick={() => openPaint('missions', cur)}
                className="text-xs font-orbitron font-bold text-[var(--amber-300)] hover:text-[var(--amber-200)] underline cursor-pointer"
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
                <span className="text-[var(--text-muted)] font-semibold">
                  Contrat non rempli
                </span>
                <span className="text-[var(--amber-300)] font-bold">
                  Prime 1er salvage : +{formatCurrencyAmount(estReward)}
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
              ⏱ Durée du tour Ferrailleur
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              {timerEnabled
                ? `Fin automatique du tour après ${formatTimerPreset(timerSeconds)}`
                : 'Sans limite de temps (par défaut)'}
            </div>
          </label>
          <select
            id="turn-timer-select"
            aria-label="Durée du tour Ferrailleur"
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
            className="min-h-[44px] rounded-md bg-slate-900 border border-[var(--border-strong)] text-xs font-semibold text-[var(--text-primary)] px-2.5 cursor-pointer"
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
        data-tooltip="Déployer sur le contrat sélectionné"
        onClick={handleDeploy}
        className="font-orbitron tracking-wider"
      >
        {cur.isTutorial
          ? `🎓 LANCER LA FORMATION (${cur.code})`
          : `⚒️ DÉPLOYER L'ÉQUIPE (${cur.code})`}
      </ActionButton>
    </div>
  );
}
