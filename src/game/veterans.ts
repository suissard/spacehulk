import type { GameState, Salvager } from './types';

export const VETERAN_STORAGE_KEY = 'terranullius_veterans_v1';
export const VETERAN_SCHEMA_VERSION = 1 as const;

/**
 * Plafond explicite de progression vétéran :
 * - 4 paliers (niveau 0 à 4), +2 points d100 par palier en Tir et Mêlée ⇒ +8 max.
 * - Sur la base d100 (57 Tir / 68 Mêlée standard, 62 / 78 Chef), un vétéran plafonné
 *   avec affinité positive (+5) atteint 70 Tir / 83 Mêlée (91 Chef), restant dans
 *   l'échelle [5, 95] sans neutraliser le couvert, la portée ni le risque d'échec.
 */
export const MAX_VETERAN_LEVEL = 4;
export const SKILL_BONUS_PER_LEVEL = 2;
export const MAX_RECRUIT_SKILL_BONUS = MAX_VETERAN_LEVEL * SKILL_BONUS_PER_LEVEL;

/** Données cumulées nécessaires pour atteindre chaque niveau de base (0..4). */
export const VETERAN_LEVEL_THRESHOLDS: readonly number[] = [0, 40, 120, 240, 400];

/** Plafonds des données de combat rapportées par contrat (anti-ferme infinie). */
export const MAX_COMBAT_DATA_PER_SALVAGER = 40;
export const MAX_COMBAT_DATA_PER_MISSION = 200;
export const MAX_TURNS_SURVIVED_BONUS = 8;

export interface VeteranProgressionState {
  version: typeof VETERAN_SCHEMA_VERSION;
  /** Données de combat cumulées sur le profil (monotone croissant). */
  totalData: number;
  /** Niveau de base atteint (0..MAX_VETERAN_LEVEL), dérivé de `totalData`. */
  baseLevel: number;
  /** Nombre de contrats réussis ayant produit des données de combat. */
  missionsRecorded: number;
}

export interface SalvagerCombatDataEntry {
  salvagerId: string;
  code: string;
  name: string;
  alive: boolean;
  damageDealt: number;
  kills: number;
  turnsSurvived: number;
  dataEarned: number;
}

export interface MissionCombatDataReport {
  totalDataEarned: number;
  previousLevel: number;
  nextLevel: number;
  entries: SalvagerCombatDataEntry[];
}

export function clampVeteranLevel(level: unknown): number {
  if (typeof level !== 'number' || !Number.isFinite(level)) return 0;
  return Math.max(0, Math.min(MAX_VETERAN_LEVEL, Math.floor(level)));
}

export function clampSkillBonus(bonus: unknown): number {
  if (typeof bonus !== 'number' || !Number.isFinite(bonus)) return 0;
  return Math.max(0, Math.min(MAX_RECRUIT_SKILL_BONUS, Math.floor(bonus)));
}

export function computeVeteranLevel(totalData: number): number {
  const clean = typeof totalData === 'number' && Number.isFinite(totalData) ? Math.max(0, Math.floor(totalData)) : 0;
  let level = 0;
  for (let i = 1; i < VETERAN_LEVEL_THRESHOLDS.length; i += 1) {
    if (clean >= VETERAN_LEVEL_THRESHOLDS[i]) {
      level = i;
    }
  }
  return Math.min(MAX_VETERAN_LEVEL, level);
}

export function getNextVeteranThreshold(baseLevel: number): number | null {
  const clamped = clampVeteranLevel(baseLevel);
  if (clamped >= MAX_VETERAN_LEVEL) return null;
  return VETERAN_LEVEL_THRESHOLDS[clamped + 1] ?? null;
}

export function getVeteranRecruitSkillBonus(baseLevel: number): {
  rangedSkillBonus: number;
  meleeSkillBonus: number;
} {
  const bonus = clampSkillBonus(clampVeteranLevel(baseLevel) * SKILL_BONUS_PER_LEVEL);
  return { rangedSkillBonus: bonus, meleeSkillBonus: bonus };
}

export function describeVeteranBonus(baseLevel: number): string {
  const { rangedSkillBonus, meleeSkillBonus } = getVeteranRecruitSkillBonus(baseLevel);
  if (rangedSkillBonus === 0 && meleeSkillBonus === 0) {
    return '+0 Tir · +0 Mêlée sur les nouvelles recrues (niveau initial)';
  }
  return `+${rangedSkillBonus} Tir · +${meleeSkillBonus} Mêlée sur les nouvelles recrues`;
}

export function createEmptyVeteranState(): VeteranProgressionState {
  return {
    version: VETERAN_SCHEMA_VERSION,
    totalData: 0,
    baseLevel: 0,
    missionsRecorded: 0,
  };
}

/**
 * Formule explicite des données de combat d'un Ferrailleur à la fin d'un contrat réussi :
 * - Mort (`!alive`) : 0 donnée.
 * - Survivant : `min(40, floor(damageDealt / 10) + 4 * kills + min(8, turnsSurvived))`.
 */
export function computeSalvagerCombatData(
  salvager: Pick<Salvager, 'alive' | 'combatStats'>,
  missionTurn: number,
): number {
  if (!salvager.alive) return 0;
  const damageDealt = Math.max(0, Math.floor(salvager.combatStats?.damageDealt ?? 0));
  const kills = Math.max(0, Math.floor(salvager.combatStats?.kills ?? 0));
  const turnsRaw = Math.max(
    salvager.combatStats?.turnsSurvived ?? 1,
    Math.floor(missionTurn || 1),
  );
  const turnsSurvived = Math.max(1, turnsRaw);
  const raw =
    Math.floor(damageDealt / 10) +
    kills * 4 +
    Math.min(MAX_TURNS_SURVIVED_BONUS, turnsSurvived);
  return Math.max(0, Math.min(MAX_COMBAT_DATA_PER_SALVAGER, raw));
}

/**
 * Calcule les données de combat rapportées à l'issue d'un contrat :
 * - 0 en cas de défaite/abandon ou sur un module de formation (`isTutorial`) ;
 * - uniquement les Ferrailleurs survivants contribuent, dans la limite de `MAX_COMBAT_DATA_PER_MISSION`.
 */
export function computeMissionCombatData(
  state: Pick<GameState, 'salvagers' | 'turn' | 'mission' | 'gameOver'>,
): { totalData: number; entries: SalvagerCombatDataEntry[] } {
  if (!state.gameOver?.victory || state.mission.isTutorial) {
    return {
      totalData: 0,
      entries: state.salvagers.map((u) => ({
        salvagerId: u.id,
        code: u.code,
        name: u.name,
        alive: u.alive,
        damageDealt: Math.max(0, Math.floor(u.combatStats?.damageDealt ?? 0)),
        kills: Math.max(0, Math.floor(u.combatStats?.kills ?? 0)),
        turnsSurvived: Math.max(1, Math.floor(u.combatStats?.turnsSurvived ?? state.turn)),
        dataEarned: 0,
      })),
    };
  }

  let totalData = 0;
  const entries: SalvagerCombatDataEntry[] = [];
  for (const u of state.salvagers) {
    const damageDealt = Math.max(0, Math.floor(u.combatStats?.damageDealt ?? 0));
    const kills = Math.max(0, Math.floor(u.combatStats?.kills ?? 0));
    const turnsSurvived = Math.max(
      1,
      Math.max(u.combatStats?.turnsSurvived ?? 1, Math.floor(state.turn || 1)),
    );
    const rawEarned = computeSalvagerCombatData(u, state.turn);
    const allowed = Math.min(rawEarned, Math.max(0, MAX_COMBAT_DATA_PER_MISSION - totalData));
    totalData += allowed;
    entries.push({
      salvagerId: u.id,
      code: u.code,
      name: u.name,
      alive: u.alive,
      damageDealt,
      kills,
      turnsSurvived,
      dataEarned: allowed,
    });
  }
  return { totalData, entries };
}

export function recordCombatData(
  prev: VeteranProgressionState,
  earnedData: number,
  recordMission = true,
): {
  next: VeteranProgressionState;
  addedData: number;
  previousLevel: number;
  nextLevel: number;
} {
  const cleanEarned =
    typeof earnedData === 'number' && Number.isFinite(earnedData)
      ? Math.max(0, Math.min(MAX_COMBAT_DATA_PER_MISSION, Math.floor(earnedData)))
      : 0;
  const prevTotal = Math.max(0, Math.floor(prev.totalData));
  const previousLevel = computeVeteranLevel(prevTotal);
  const nextTotal = prevTotal + cleanEarned;
  const nextLevel = computeVeteranLevel(nextTotal);
  const next: VeteranProgressionState = {
    version: VETERAN_SCHEMA_VERSION,
    totalData: nextTotal,
    baseLevel: nextLevel,
    missionsRecorded:
      Math.max(0, Math.floor(prev.missionsRecorded)) + (recordMission && cleanEarned > 0 ? 1 : 0),
  };
  return {
    next,
    addedData: cleanEarned,
    previousLevel,
    nextLevel,
  };
}

export function parseVeteranState(raw: unknown): VeteranProgressionState {
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return createEmptyVeteranState();
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return createEmptyVeteranState();
  }
  const o = parsed as Record<string, unknown>;
  const totalData =
    typeof o.totalData === 'number' && Number.isFinite(o.totalData) && o.totalData >= 0
      ? Math.floor(o.totalData)
      : 0;
  const missionsRecorded =
    typeof o.missionsRecorded === 'number' && Number.isFinite(o.missionsRecorded) && o.missionsRecorded >= 0
      ? Math.floor(o.missionsRecorded)
      : 0;
  return {
    version: VETERAN_SCHEMA_VERSION,
    totalData,
    baseLevel: computeVeteranLevel(totalData),
    missionsRecorded,
  };
}

/** Fusion monotone sans perte entre deux états vétérans (multi-appareils / reprise hors ligne). */
export function mergeVeteranStates(
  a: VeteranProgressionState,
  b: VeteranProgressionState,
): VeteranProgressionState {
  const totalData = Math.max(Math.max(0, Math.floor(a.totalData)), Math.max(0, Math.floor(b.totalData)));
  const missionsRecorded = Math.max(
    Math.max(0, Math.floor(a.missionsRecorded)),
    Math.max(0, Math.floor(b.missionsRecorded)),
  );
  return {
    version: VETERAN_SCHEMA_VERSION,
    totalData,
    baseLevel: computeVeteranLevel(totalData),
    missionsRecorded,
  };
}
