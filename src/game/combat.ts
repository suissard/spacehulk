import {
  getDirBetween,
  getDoorGroupKeys,
  getDoorGroupPrimaryKey,
  getEdgeKey,
  getSectionTiles,
  inBounds,
  isDoorClosedBetween,
  isOccupied,
  isWalkableTile,
  sameSection,
  setDoorState,
} from './board';
import { hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { createRng, mixSeed } from './rng';
import { applyRangedAffinityHit } from './individuals';
import { getArmorDefenseDiceMod, getArmorMeleeBonus, resolveSalvagerArmor } from './armors';
import { RULES } from './rules';
import { resolveShotFx, shotDurationMs, toShotFxSpec, type ShotFxProfile } from './shotFx';
import {
  RANGED_WEAPONS,
  getRangedWeapon,
  getWeaponDef,
  hitsNeeded,
  isAreaWeapon,
  isDirectWeapon,
  isWeaponJamRoll,
  weaponRange,
} from './weapons';
import { evaluateEndConditions } from './victory';
import { enemyStatId, getDefaultEnemyProfile, getEnemyProfile, type EnemyProfile } from './enemyProfile';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  STATUS_DEFINITIONS,
  applyStatusEffects,
  buildSalvagerSnapshot,
  buildSporedSnapshot,
  computeCover,
  computeKnockbackImpactDamage,
  createInitialSalvagerD100State,
  createInitialSporedD100State,
  resolveAttack,
  resolveCemSurgePair,
  resolveMeleeWeaponForSalvager,
  resolveMeleeWeaponForSpored,
  resolveRangedPairForSalvager,
  rollD100,
  type CombatResult,
  type StatusEffectType,
} from './d100';
import type {
  Direction,
  EngineDeps,
  GameEvent,
  GameState,
  LogTone,
  Point,
  RangedWeapon,
  Salvager,
  ShotTracer,
  SoundId,
  Spored,
  VisualEffectSpec,
} from './types';

export function rollD6(rng: () => number = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

/** Lance `count` D6 dans l'ordre (l'ordre de consommation du PRNG fait partie de la règle). */
export function rollDice(count: number, rng: () => number = Math.random): number[] {
  return Array.from({ length: count }, () => rollD6(rng));
}

function toPercent(p: number): number {
  return Math.round(p * 100);
}

// ---------------------------------------------------------------------------
// Profils d'armes de tir
// ---------------------------------------------------------------------------

export interface RangedProfile {
  dice: number;
  hit: number;
}

export { getRangedWeapon };

/** Dés et seuil de touche d'une arme à tir direct (voir `RANGED_WEAPONS`). */
export function getRangedProfile(weapon: RangedWeapon, sustained: boolean): RangedProfile {
  const def = getWeaponDef(weapon) ?? RANGED_WEAPONS.HEAVY_RIVETER;
  return { dice: def.dice, hit: sustained ? def.sustainedHit : def.hit };
}

/** Seuil de touche du Rivetier Lourd (Tir Soutenu = même cible sans autre action). */
export function getRiveterHitThreshold(sustained: boolean): number {
  return getRangedProfile('HEAVY_RIVETER', sustained).hit;
}

/**
 * Chance (%) qu'un tir touche au moins `minHits` fois (touches requises par la cible,
 * ramenées à 1 pour une arme `ANTI_ALPHA`).
 */
export function getRangedHitChance(
  weapon: RangedWeapon,
  sustained: boolean,
  minHits = 1,
): number {
  const { dice, hit } = getRangedProfile(weapon, sustained);
  const needed = hitsNeeded(weapon, minHits);
  const p = (7 - hit) / 6;
  let total = 0;
  for (let k = needed; k <= dice; k++) total += binomial(dice, k) * p ** k * (1 - p) ** (dice - k);
  return toPercent(total);
}

function binomial(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** Chance (%) qu'un tir de Rivetier Lourd touche. */
export function getRiveterHitChance(sustained: boolean): number {
  return getRangedHitChance('HEAVY_RIVETER', sustained);
}

/** Un double (deux dés identiques) en État d'Alerte enraye le Rivetier Lourd. */
export function isJamRoll(rolls: readonly number[]): boolean {
  return new Set(rolls).size < rolls.length;
}

/** Triple (trois dés identiques) : explosion d'un Autocanon Rotatif déjà rechargé. */
export function isTripleRoll(rolls: readonly number[]): boolean {
  return rolls.length >= 3 && rolls.every((r) => r === rolls[0]);
}

/** Chance (%) qu'un tir d'Alerte touche sans s'enrayer (Rivetier Lourd par défaut). */
export function getOverwatchHitChance(weapon: RangedWeapon = 'HEAVY_RIVETER'): number {
  const { dice: n, hit: threshold } = getRangedProfile(weapon, false);
  let good = 0;
  for (let i = 0; i < 6 ** n; i++) {
    const rolls = Array.from({ length: n }, (_, d) => (Math.floor(i / 6 ** d) % 6) + 1);
    if (rolls.some((r) => r >= threshold) && !isWeaponJamRoll(weapon, rolls, true)) good++;
  }
  return toPercent(good / 6 ** n);
}

/** Chance (%) de calciner une unité dans la section d'une arme de zone. */
export function getTorchKillChance(weapon: RangedWeapon = 'TORCH_PURGER'): number {
  return toPercent((7 - (getWeaponDef(weapon)?.areaKill ?? RULES.dice.torchKill)) / 6);
}

/**
 * Cases embrasées par un tir de Chalumeau Purgeur visant (tx, ty) : toute la section de la case
 * (une section est bornée par les sas, la flamme ne les traverse donc pas).
 * Utilisée à la fois par le tir et par l'aperçu au survol.
 */
export function getTorchBlastTiles(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'sections'>,
  tx: number,
  ty: number,
): Point[] {
  if (!inBounds(state, tx, ty) || state.grid[ty][tx] === 0) return [];
  return getSectionTiles(state, tx, ty);
}

// ---------------------------------------------------------------------------
// Corps-à-corps
// ---------------------------------------------------------------------------

/** Données d'un Ferrailleur utiles au corps-à-corps. */
export type MeleeSalvager = Pick<Salvager, 'meleeBonus' | 'guard'> &
  Partial<Pick<Salvager, 'melee' | 'cem' | 'armor' | 'affinityMeleeMod'>>;

export interface MeleeContext {
  salvager: MeleeSalvager;
  /** Le Ferrailleur est l'attaquant (sinon il se défend contre le Sporulé). */
  salvagerAttacks: boolean;
  /** Le Ferrailleur fait face au Sporulé. */
  salvagerFront: boolean;
  /** Le Sporulé fait face au Ferrailleur. */
  sporedFront: boolean;
  /** Profil de mêlée de l'unité fongique (défaut : Sporulé ordinaire). */
  enemy?: EnemyMeleeProfile;
}

/** Part du profil ennemi utile au corps-à-corps. */
export type EnemyMeleeProfile = Pick<EnemyProfile, 'meleeDice' | 'meleeBonus' | 'meleeScoring'>;

function enemyMelee(ctx: Pick<MeleeContext, 'enemy'>): EnemyMeleeProfile {
  return ctx.enemy ?? getDefaultEnemyProfile();
}

export type MeleeResult = 'SALVAGER_WINS' | 'SPORED_WINS' | 'DRAW' | 'DEFENDER_TURNS';

export interface MeleeResolution {
  result: MeleeResult;
  salvagerRolls: number[];
  sporedRolls: number[];
  salvagerScore: number;
  sporedScore: number;
  parried: boolean;
  guardReroll: boolean;
  cemSpent: number;
}

/** Nombre de dés et bonus du Ferrailleur selon son outil et son orientation. */
export function getSalvagerMeleeProfile(
  salvager: MeleeSalvager,
  front: boolean,
): { dice: number; bonus: number } {
  if (!front) return { dice: 1, bonus: 0 };
  const w = salvager.melee;
  const weaponBonus = w === 'DUAL_SHEARS' || w === 'PNEUMATIC_RAM' ? 1 : 0;
  const armorBonus = getArmorMeleeBonus(salvager.armor);
  return {
    dice: w === 'DUAL_SHEARS' ? 2 : 1,
    bonus: (salvager.meleeBonus || 0) + (salvager.affinityMeleeMod || 0) + weaponBonus + armorBonus,
  };
}

/** Score fongique : meilleur dé (+ pire dé de face pour un choc violent), bonus de face. */
function scoreSpored(rolls: readonly number[], enemy: EnemyMeleeProfile, front: boolean): number {
  const best = Math.max(...rolls);
  if (!front) return best;
  const base = enemy.meleeScoring === 'BEST_PLUS_WORST_FRONT' ? best + Math.min(...rolls) : best;
  return base + enemy.meleeBonus;
}

function meleeOutcome(ctx: MeleeContext, m: number, s: number): MeleeResult {
  if (ctx.salvagerAttacks) {
    if (m > s) return 'SALVAGER_WINS';
    if (!ctx.sporedFront) return 'DEFENDER_TURNS';
    return s > m ? 'SPORED_WINS' : 'DRAW';
  }
  if (s > m) return 'SPORED_WINS';
  if (!ctx.salvagerFront) return 'DEFENDER_TURNS';
  return m > s ? 'SALVAGER_WINS' : 'DRAW';
}

/**
 * Résout un corps-à-corps à partir des dés fournis (jets opposés, meilleur dé conservé).
 *  1. Découpeur Plasma (de face) : force le Sporulé à relancer son meilleur dé ;
 *  2. Garde : relance du plus faible dé du Ferrailleur s'il allait tomber (résultat définitif) ;
 *  3. Pique CEM (de face) : charges CEM ajoutées au score, au plus juste, pour l'emporter.
 * `draw` fournit les dés de relance à la demande (l'ordre de consommation fait partie de la règle).
 */
export function computeMelee(
  ctx: MeleeContext,
  salvagerRolls: number[],
  sporedRolls: number[],
  draw: () => number,
): MeleeResolution {
  const { bonus } = getSalvagerMeleeProfile(ctx.salvager, ctx.salvagerFront);
  const enemy = enemyMelee(ctx);
  const mRolls = [...salvagerRolls];
  const sRolls = [...sporedRolls];
  let m = Math.max(...mRolls) + bonus;
  let s = scoreSpored(sRolls, enemy, ctx.sporedFront);

  let parried = false;
  if (ctx.salvager.melee === 'PLASMA_CUTTER' && ctx.salvagerFront && meleeOutcome(ctx, m, s) !== 'SALVAGER_WINS') {
    const idx = sRolls.indexOf(Math.max(...sRolls));
    sRolls[idx] = draw();
    s = scoreSpored(sRolls, enemy, ctx.sporedFront);
    parried = true;
  }

  let guardReroll = false;
  if (ctx.salvager.guard && meleeOutcome(ctx, m, s) === 'SPORED_WINS') {
    const idx = mRolls.indexOf(Math.min(...mRolls));
    mRolls[idx] = draw();
    m = Math.max(...mRolls) + bonus;
    guardReroll = true;
  }

  let cemSpent = 0;
  if (ctx.salvager.melee === 'CEM_PIKE' && ctx.salvagerFront && meleeOutcome(ctx, m, s) !== 'SALVAGER_WINS') {
    const need = s - m + 1;
    if (need <= Math.min(ctx.salvager.cem ?? 0, RULES.cemPikeAutoMax)) {
      m += need;
      cemSpent = need;
    }
  }

  return {
    result: meleeOutcome(ctx, m, s),
    salvagerRolls: mRolls,
    sporedRolls: sRolls,
    salvagerScore: m,
    sporedScore: s,
    parried,
    guardReroll,
    cemSpent,
  };
}

/** Nombre de dés lancés par le Sporulé (Bouclier de Coque / blindage Colosse : dés réduits de face). */
export function getSporedMeleeDice(
  ctx: Pick<MeleeContext, 'salvager' | 'salvagerAttacks' | 'salvagerFront' | 'enemy'>,
): number {
  const shield = ctx.salvager.melee === 'PNEUMATIC_RAM' && ctx.salvagerFront && !ctx.salvagerAttacks;
  const armorMod =
    ctx.salvagerFront && !ctx.salvagerAttacks ? getArmorDefenseDiceMod(ctx.salvager.armor) : 0;
  return Math.max(1, enemyMelee(ctx).meleeDice - (shield ? 1 : 0) + armorMod);
}

const meleeChanceMemo = new Map<string, { win: number; lose: number }>();

/**
 * Probabilité exacte (%) de chaque issue, par énumération complète des dés (relances comprises).
 */
export function getMeleeOdds(ctx: MeleeContext): { win: number; lose: number } {
  const key = JSON.stringify([
    ctx.salvager.meleeBonus,
    ctx.salvager.guard,
    ctx.salvager.melee ?? null,
    ctx.salvager.armor ?? null,
    Math.min(ctx.salvager.cem ?? 0, RULES.cemPikeAutoMax),
    ctx.salvagerAttacks,
    ctx.salvagerFront,
    ctx.sporedFront,
    enemyMelee(ctx).meleeDice,
    enemyMelee(ctx).meleeBonus,
    enemyMelee(ctx).meleeScoring,
  ]);
  const cached = meleeChanceMemo.get(key);
  if (cached) return cached;
  const mDice = getSalvagerMeleeProfile(ctx.salvager, ctx.salvagerFront).dice;
  const sDice = getSporedMeleeDice(ctx);
  // Dés de relance réellement possibles (parade, Garde) : énumération au plus juste.
  const extraDraws =
    (ctx.salvager.melee === 'PLASMA_CUTTER' && ctx.salvagerFront ? 1 : 0) + (ctx.salvager.guard ? 1 : 0);
  const n = mDice + sDice + extraDraws;
  const total = 6 ** n;
  let win = 0;
  let lose = 0;
  const dice = new Array<number>(n).fill(1);
  for (let i = 0; i < total; i++) {
    let v = i;
    for (let d = 0; d < n; d++) {
      dice[d] = (v % 6) + 1;
      v = Math.floor(v / 6);
    }
    let extra = mDice + sDice;
    const res = computeMelee(ctx, dice.slice(0, mDice), dice.slice(mDice, mDice + sDice), () => dice[extra++]);
    if (res.result === 'SALVAGER_WINS') win++;
    else if (res.result === 'SPORED_WINS') lose++;
  }
  const odds = { win: toPercent(win / total), lose: toPercent(lose / total) };
  meleeChanceMemo.set(key, odds);
  return odds;
}

/**
 * Chance (%) qu'un Ferrailleur remporte un assaut frontal contre un Sporulé qui lui fait face
 * (égalité = combat indécis). `forceGuard` : aperçu de la Position de Garde.
 */
export function getMeleeWinChance(salvager: MeleeSalvager, forceGuard = false): number {
  return getMeleeOdds({
    salvager: { ...salvager, guard: forceGuard || salvager.guard },
    salvagerAttacks: true,
    salvagerFront: true,
    sporedFront: true,
  }).win;
}

/** Chance (%) qu'un Ferrailleur survive à une attaque de face d'un Sporulé. */
export function getMeleeSurvivalChance(salvager: MeleeSalvager, forceGuard = false): number {
  return (
    100 -
    getMeleeOdds({
      salvager: { ...salvager, guard: forceGuard || salvager.guard },
      salvagerAttacks: false,
      salvagerFront: true,
      sporedFront: true,
    }).lose
  );
}

export function appendLog(state: GameState, msg: string, tone: LogTone = 'neutral'): GameState {
  const entry = { id: state.nextLogId, msg, tone };
  const logs = [entry, ...state.logs].slice(0, 50);
  return {
    ...state,
    logs,
    nextLogId: state.nextLogId + 1,
  };
}

/** Émet un effet visuel (horodaté ensuite par la couche UI). */
export function appendEffect(
  state: GameState,
  effect: VisualEffectSpec,
  durationMs: number,
): GameState {
  return {
    ...state,
    fx: [...state.fx, { kind: 'EFFECT', effect, durationMs }],
  };
}

export function appendFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
): GameState {
  return appendEffect(state, { type: 'TEXT', x, y, text, color }, 950);
}

/** Émet une secousse d'écran (fusionnée côté UI avec les secousses en cours). */
export function withShake(state: GameState, intensity = 4, durationMs = 220): GameState {
  return {
    ...state,
    fx: [...state.fx, { kind: 'SHAKE', intensity, durationMs }],
  };
}

/** Ajoute un événement de jeu structuré (statistiques), sans effet sur les règles. */
export function appendEvent(state: GameState, event: GameEvent): GameState {
  return { ...state, events: [...(state.events ?? []), event] };
}

/** Conservé ici pour compatibilité : la fin de partie vit dans `victory/`. */
export { triggerGameOver } from './victory';

export function killSalvager(
  state: GameState,
  salvagerId: string,
  reason: string,
): { state: GameState; sounds: SoundId[] } {
  const salvager = state.salvagers.find((u) => u.id === salvagerId);
  if (!salvager || !salvager.alive) return { state, sounds: [] };

  const sounds: SoundId[] = ['SCREECH'];
  const droppedBox = salvager.hasBlackBox;
  const salvagers = state.salvagers.map((u) =>
    u.id === salvagerId ? { ...u, alive: false, hasBlackBox: false } : u,
  );

  let next: GameState = {
    ...state,
    salvagers,
    blackBoxPos: droppedBox ? { x: salvager.x, y: salvager.y } : state.blackBoxPos,
  };

  next = appendLog(next, `☠️ ${salvager.name} est ${reason}`, 'death');
  next = appendEvent(next, { kind: 'SALVAGER_DOWN', salvagerId, reason });
  next = appendFloatingText(next, salvager.x, salvager.y, '☠️ HORS COMBAT', '#ef4444');

  if (droppedBox) {
    next = appendLog(
      next,
      `⚠️ La Boîte Noire B-09 est tombée au sol en (${salvager.x},${salvager.y}) !`,
      'objective',
    );
  }

  next = evaluateEndConditions(next, { type: 'SALVAGER_DEATH', salvager });
  if (next.phase === 'GAMEOVER') return { state: next, sounds };

  const aliveSalvagers = next.salvagers.filter((u) => u.alive);

  if (next.selectedSalvagerId === salvagerId) {
    next = {
      ...next,
      selectedSalvagerId: aliveSalvagers[0].id,
    };
  }

  return { state: next, sounds };
}

/**
 * Trace un projectile perdu depuis `(sx, sy)` selon l'angle `angle` jusqu'à la première cloison,
 * bord de carte ou sas fermé (ou `maxDist` en coursive ouverte).
 */
function traceBulletRay(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'>,
  sx: number,
  sy: number,
  angle: number,
  maxDist: number = RULES.riveterRange,
): { ex: number; ey: number; hitWall: boolean } {
  const stepSize = 0.08;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  let prevCellX = Math.floor(sx);
  let prevCellY = Math.floor(sy);
  let prevX = sx;
  let prevY = sy;

  for (let d = stepSize; d <= maxDist; d += stepSize) {
    const px = sx + dx * d;
    const py = sy + dy * d;
    const cx = Math.floor(px);
    const cy = Math.floor(py);

    if (cx !== prevCellX || cy !== prevCellY) {
      if (
        Math.abs(cx - prevCellX) + Math.abs(cy - prevCellY) === 1 &&
        isDoorClosedBetween(state, prevCellX, prevCellY, cx, cy)
      ) {
        return { ex: prevX, ey: prevY, hitWall: true };
      }
      if (
        Math.abs(cx - prevCellX) === 1 &&
        Math.abs(cy - prevCellY) === 1 &&
        (isDoorClosedBetween(state, prevCellX, prevCellY, cx, prevCellY) ||
          isDoorClosedBetween(state, prevCellX, prevCellY, prevCellX, cy))
      ) {
        return { ex: prevX, ey: prevY, hitWall: true };
      }
    }

    if (!inBounds(state, cx, cy) || state.grid[cy][cx] === 0) {
      return { ex: prevX, ey: prevY, hitWall: true };
    }

    prevCellX = cx;
    prevCellY = cy;
    prevX = px;
    prevY = py;
  }

  return { ex: sx + dx * maxDist, ey: sy + dy * maxDist, hitWall: false };
}

/**
 * Dérive un PRNG local purement cosmétique pour les traceurs visuels de rafale,
 * afin de ne jamais consommer le PRNG métier de la partie (replay déterministe).
 */
function createCosmeticBurstRng(
  state: Pick<GameState, 'nextLogId'>,
  salvager: Pick<Salvager, 'x' | 'y'>,
  target: Pick<Spored, 'x' | 'y'>,
  hit: boolean,
): () => number {
  const s1 = mixSeed(salvager.x * 97 + salvager.y * 389, target.x * 193 + target.y * 769);
  const s2 = mixSeed(s1, (state.nextLogId << 1) | (hit ? 1 : 0));
  const localRng = createRng(s2);
  return () => localRng.next();
}

/**
 * Construit la salve visuelle d'un tir selon le profil de l'arme : `count` projectiles,
 * dispersés d'au plus `spread` cases autour du point visé, partant tous les `cadenceMs`.
 * Si le tir échoue, les projectiles passent à côté du Sporulé jusqu'à la cloison.
 */
function buildShotBurst(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors' | 'nextLogId'>,
  salvager: Pick<Salvager, 'x' | 'y'>,
  target: Pick<Spored, 'x' | 'y'>,
  hit: boolean,
  profile: ShotFxProfile,
): ShotTracer[] {
  const fxRng = createCosmeticBurstRng(state, salvager, target, hit);
  const sx = salvager.x + 0.5;
  const sy = salvager.y + 0.5;
  const tx = target.x + 0.5;
  const ty = target.y + 0.5;
  const dx = tx - sx;
  const dy = ty - sy;
  const targetDist = Math.max(0.5, Math.hypot(dx, dy));
  const ux = dx / targetDist;
  const uy = dy / targetDist;
  // Vecteur perpendiculaire unitaire pour la dispersion latérale
  const px = -uy;
  const py = ux;

  const count = Math.max(1, Math.round(profile.count));
  const spread = Math.max(0, profile.spread);
  const total = shotDurationMs(profile);
  const burst: ShotTracer[] = [];

  for (let i = 0; i < count; i++) {
    const delay = (i * profile.cadenceMs) / total;
    // Répartition régulière sur [-spread, +spread] + bruit, pour une gerbe lisible.
    const fan = count > 1 ? (i / (count - 1)) * 2 - 1 : 0;
    const baseJitter = (fan * 0.55 + (fxRng() - 0.5) * 0.9) * spread;

    if (hit) {
      // Une touche reste groupée sur la silhouette de la cible.
      const lateral = Math.max(-0.18, Math.min(0.18, baseJitter * 0.55));
      const depth = (fxRng() - 0.5) * 0.18;
      burst.push({
        ex: tx + px * lateral + ux * depth,
        ey: ty + py * lateral + uy * depth,
        delay,
        hitWall: false,
        hitTarget: true,
      });
    } else {
      // Échec : décalage latéral au niveau de la cible pour passer par-dessus/à côté sans la toucher,
      // puis poursuite du trajet jusqu'à la première cloison ou sas fermé.
      const side = baseJitter === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(baseJitter);
      const lateral = side * Math.max(0.3, Math.min(Math.max(0.34, spread), Math.abs(baseJitter)));
      const passX = tx + px * lateral;
      const passY = ty + py * lateral;
      const angle = Math.atan2(passY - sy, passX - sx);
      const traced = traceBulletRay(state, sx, sy, angle, RULES.riveterRange);
      burst.push({
        ex: traced.ex,
        ey: traced.ey,
        delay,
        hitWall: traced.hitWall,
        hitTarget: false,
      });
    }
  }

  return burst;
}

/** Retire un Sporulé du plateau et incrémente le compteur d'éliminations. */
function removeSpored(state: GameState, sporedId: string): GameState {
  const st = state.spored.find((s) => s.id === sporedId);
  const next: GameState = {
    ...state,
    spored: state.spored.map((s) => (s.id === sporedId ? { ...s, alive: false } : s)),
    kills: state.kills + 1,
  };
  return st ? appendEvent(next, { kind: 'ENEMY_DOWN', enemy: enemyStatId(st) }) : next;
}

/** Détruit un Écho (sa valeur cachée compte dans les éliminations). */
function removeBlip(state: GameState, blipId: string): GameState {
  const blip = state.blips.find((b) => b.id === blipId);
  return {
    ...state,
    blips: state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b)),
    kills: state.kills + (blip?.count ?? 0),
  };
}

function sporedLabel(st: Pick<Spored, 'composition'>): string {
  return getEnemyProfile(st).indefinite;
}

/** Effet visuel d'un tir secondaire (arc en chaîne, perforation) entre deux cases. */
function appendSecondaryShot(
  state: GameState,
  profile: ShotFxProfile,
  from: Point,
  to: Point,
  hit: boolean,
): GameState {
  const fx = { ...profile, count: 1, cadenceMs: 0 };
  return appendEffect(
    state,
    {
      type: 'LASER',
      x1: from.x,
      y1: from.y,
      x2: to.x,
      y2: to.y,
      color: profile.color,
      hit,
      burst: [{ ex: to.x + 0.5, ey: to.y + 0.5, delay: 0, hitWall: !hit, hitTarget: hit }],
      fx: toShotFxSpec(fx),
    },
    shotDurationMs(fx),
  );
}

/** Sporulés vivants sur les 8 cases autour de (x, y), dans la même section, ordre stable. */
function adjacentSpored(state: GameState, x: number, y: number, excludeId: string): Spored[] {
  return state.spored
    .filter(
      (s) =>
        s.alive &&
        s.id !== excludeId &&
        Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) === 1 &&
        sameSection(state, x, y, s.x, s.y),
    )
    .sort((a, b) => a.y - b.y || a.x - b.x || a.id.localeCompare(b.id));
}

/** Premier Sporulé derrière la cible, sur l'axe tireur → cible, avant une cloison ou un sas. */
function findSporedBehind(state: GameState, salvager: Point, target: Point, maxDist: number): Spored | null {
  const sx = salvager.x + 0.5;
  const sy = salvager.y + 0.5;
  const angle = Math.atan2(target.y - salvager.y, target.x - salvager.x);
  const traced = traceBulletRay(state, sx, sy, angle, maxDist);
  const len = Math.hypot(traced.ex - sx, traced.ey - sy);
  const start = Math.hypot(target.x - salvager.x, target.y - salvager.y) + 0.5;
  for (let d = start; d <= len; d += 0.25) {
    const cx = Math.floor(sx + Math.cos(angle) * d);
    const cy = Math.floor(sy + Math.sin(angle) * d);
    if (cx === target.x && cy === target.y) continue;
    const st = state.spored.find((u) => u.alive && u.x === cx && u.y === cy);
    if (st) return st;
  }
  return null;
}

/** Case où la cible est repoussée (à l'opposé du tireur), ou null si bloquée. */
function getRepelTile(state: GameState, salvager: Point, target: Point): Point | null {
  const dx = Math.sign(target.x - salvager.x);
  const dy = Math.sign(target.y - salvager.y);
  const step = Math.abs(target.x - salvager.x) >= Math.abs(target.y - salvager.y) ? { x: dx, y: 0 } : { x: 0, y: dy };
  const nx = target.x + step.x;
  const ny = target.y + step.y;
  if (!isWalkableTile(state, nx, ny) || isOccupied(state, nx, ny)) return null;
  if (isDoorClosedBetween(state, target.x, target.y, nx, ny)) return null;
  return { x: nx, y: ny };
}

/**
 * Capacité spéciale résolue après la cible principale (voir `WeaponSpecial`).
 * Les dés supplémentaires sont lancés après ceux du tir principal, dans un ordre stable.
 */
function resolveWeaponSpecial(
  state: GameState,
  salvager: Salvager,
  target: Spored,
  killed: boolean,
  profile: ShotFxProfile,
  rng: () => number,
): { state: GameState; sounds: SoundId[]; kills: number } {
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  let next = state;
  const sounds: SoundId[] = [];
  let kills = 0;
  if (!def?.special) return { state, sounds, kills };

  switch (def.special) {
    case 'CHAIN': {
      if (!killed) break;
      const jump = adjacentSpored(next, target.x, target.y, target.id)[0];
      if (!jump) break;
      const roll = rollD6(rng);
      const success = roll >= (def.specialHit ?? 4) && hitsNeeded(weapon, getEnemyProfile(jump).hitsToKill) <= 1;
      next = appendSecondaryShot(next, profile, target, jump, success);
      if (success) {
        next = removeSpored(next, jump.id);
        next = appendEffect(next, { type: 'KILL_BURST', x: jump.x, y: jump.y, color: '#84cc16' }, 620);
        next = appendFloatingText(next, jump.x, jump.y, 'ARC !', profile.color);
        next = appendLog(next, `⚡ L'arc rebondit et foudroie ${sporedLabel(jump)} [${roll}] !`, 'kill');
        kills++;
      } else {
        next = appendLog(next, `• L'arc rebondit sur ${sporedLabel(jump)} sans l'abattre [${roll}].`, 'muted');
      }
      break;
    }
    case 'PIERCE': {
      const behind = findSporedBehind(next, salvager, target, weaponRange(weapon));
      if (!behind) break;
      const roll = rollD6(rng);
      const success = roll >= def.hit && hitsNeeded(weapon, getEnemyProfile(behind).hitsToKill) <= 1;
      next = appendSecondaryShot(next, profile, target, behind, success);
      if (success) {
        next = removeSpored(next, behind.id);
        next = appendEffect(next, { type: 'KILL_BURST', x: behind.x, y: behind.y, color: '#a3e635' }, 620);
        next = appendFloatingText(next, behind.x, behind.y, 'TRANSPERCÉ !', '#84cc16');
        next = appendLog(next, `🎯 Le projectile traverse et abat ${sporedLabel(behind)} [${roll}] !`, 'kill');
        kills++;
      } else {
        next = appendLog(next, `• Le projectile traverse mais manque ${sporedLabel(behind)} [${roll}].`, 'muted');
      }
      break;
    }
    case 'REPEL': {
      if (killed) break;
      const dest = getRepelTile(next, salvager, target);
      if (!dest) break;
      next = {
        ...next,
        spored: next.spored.map((s) => (s.id === target.id ? { ...s, x: dest.x, y: dest.y } : s)),
      };
      next = appendFloatingText(next, dest.x, dest.y, 'REPOUSSÉ', profile.color);
      next = appendLog(next, `• L'onde sonique repousse ${sporedLabel(target)} d'une case.`, 'muted');
      break;
    }
    case 'BLAST': {
      const threshold = def.specialHit ?? 4;
      next = appendEffect(next, { type: 'KILL_BURST', x: target.x, y: target.y, color: profile.color }, 620);
      for (const st of adjacentSpored(next, target.x, target.y, target.id)) {
        if (getEnemyProfile(st).immuneBlast) continue;
        if (rollD6(rng) >= threshold) {
          next = removeSpored(next, st.id);
          next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#fb923c' }, 620);
          kills++;
        }
      }
      const near = (x: number, y: number) =>
        Math.max(Math.abs(x - target.x), Math.abs(y - target.y)) === 1 && sameSection(next, target.x, target.y, x, y);
      for (const b of state.blips) {
        if (!b.alive || !near(b.x, b.y)) continue;
        if (rollD6(rng) >= threshold) {
          kills += b.count;
          next = removeBlip(next, b.id);
        }
      }
      for (const ally of state.salvagers) {
        if (!ally.alive || ally.id === salvager.id || !near(ally.x, ally.y)) continue;
        if (rollD6(rng) >= threshold && next.phase !== 'GAMEOVER') {
          const res = killSalvager(next, ally.id, 'pris dans le souffle des micro-missiles !');
          next = res.state;
          sounds.push(...res.sounds);
        }
      }
      sounds.push('EXPLOSION');
      if (kills > 0) next = appendLog(next, `💥 L'explosion emporte ${kills} Sporulé(s) de plus !`, 'kill');
      break;
    }
    case 'ANTI_ALPHA':
      break;
  }
  return { state: next, sounds, kills };
}

/**
 * Tir direct d'un Ferrailleur sur un Sporulé, selon les règles de son arme (`RANGED_WEAPONS`).
 * Les PA sont payés par l'appelant ; ce module ne gère que la résolution.
 *  - une touche par dé atteignant le seuil, autant de touches simultanées que le profil de la
 *    cible l'exige (Mycète-Mère, Souche : 2 ; une seule pour une arme `ANTI_ALPHA`) ;
 *  - Tir Soutenu : bonus si la cible est celle du tir précédent (aussi en Alerte) ;
 *  - enrayage selon `jam` (Rivetier : double en Alerte, Plasma : tout double) ;
 *  - Autocanon Rotatif rechargé : un triple fait exploser l'arme ;
 *  - capacité spéciale résolue ensuite (arc, perforation, recul, explosion).
 */
export function fireRiveterAt(
  state: GameState,
  salvagerId: string,
  targetId: string,
  isOverwatch: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  if (state.combatModel === 'd100') {
    return fireRiveterAtD100(state, salvagerId, targetId, isOverwatch, deps);
  }
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const target = state.spored.find((s) => s.id === targetId && s.alive);
  if (!salvager || !target) return { state, sounds: [] };
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  if (!def || !isDirectWeapon(weapon)) return { state, sounds: [] };
  const limitedAmmo = def.ammo !== null;

  const sustained = salvager.sustainedTarget === target.id;
  const { dice, hit: baseHit } = getRangedProfile(weapon, sustained);
  const hit = applyRangedAffinityHit(baseHit, salvager.affinityHitMod ?? 0);
  const rolls = rollDice(dice, rng);
  const shown = rolls.join(',');

  if (def.explodesOnReloadedTriple && salvager.reloaded && isTripleRoll(rolls)) {
    const spent: GameState = {
      ...state,
      salvagers: state.salvagers.map((u) =>
        u.id === salvagerId ? { ...u, ammo: Math.max(0, u.ammo - 1) } : u,
      ),
    };
    const logged = appendLog(
      spent,
      `💥 ${salvager.name} : [${shown}] TRIPLE — le ${def.name} surchauffe et explose !`,
      'danger',
    );
    return explodeAutocannon(logged, salvagerId, deps);
  }

  const hits = rolls.filter((r) => r >= hit).length;
  const targetProfile = getEnemyProfile(target);
  const needed = hitsNeeded(weapon, targetProfile.hitsToKill);
  const killed = hits >= needed;
  const jammed = isWeaponJamRoll(weapon, rolls, isOverwatch);

  const sounds: SoundId[] = [def.sound];
  let next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => {
      if (u.id !== salvagerId) return u;
      return {
        ...u,
        sustainedTarget: killed ? null : target.id,
        jammed: jammed ? true : u.jammed,
        ammo: limitedAmmo ? Math.max(0, u.ammo - 1) : u.ammo,
      };
    }),
  };

  const profile = resolveShotFx(salvager);
  const burst = buildShotBurst(state, salvager, target, killed, profile);
  next = appendEffect(
    next,
    {
      type: 'LASER',
      x1: salvager.x,
      y1: salvager.y,
      x2: target.x,
      y2: target.y,
      color: profile.color,
      hit: killed,
      burst,
      fx: toShotFxSpec(profile),
    },
    shotDurationMs(profile),
  );
  if (profile.shake > 0) next = withShake(next, profile.shake, Math.min(260, shotDurationMs(profile)));
  if (!killed && burst.some((b) => b.hitWall)) sounds.push('RICOCHET');

  const tag = isOverwatch ? ' (Alerte)' : sustained ? ' (Tir Soutenu)' : '';
  if (killed) {
    sounds.push('SCREECH');
    next = removeSpored(next, target.id);
    next = withShake(next, 5, 220);
    next = appendLog(next, `🎯 ${salvager.name}${tag} abat ${sporedLabel(target)} [${shown}] !`, 'kill');
    next = appendEffect(next, { type: 'KILL_BURST', x: target.x, y: target.y, color: '#a3e635' }, 620);
    next = appendFloatingText(next, target.x, target.y, 'ABATTU !', '#84cc16');
  } else if (hits > 0) {
    next = appendLog(
      next,
      `• ${salvager.name}${tag} touche ${targetProfile.definite} ${hits} fois [${shown}] — il faut ${needed} touches simultanées.`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, '1 TOUCHE', '#fbbf24');
  } else {
    next = appendLog(
      next,
      `• ${salvager.name}${tag} manque sa cible [${shown}] (${hit}+ requis).`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, 'MANQUÉ', '#94a3b8');
  }

  const special = resolveWeaponSpecial(next, salvager, target, killed, profile, rng);
  next = special.state;
  sounds.push(...special.sounds);
  next = appendEvent(next, {
    kind: 'SHOT',
    salvagerId,
    weapon: def.id,
    overwatch: isOverwatch,
    sustained,
    hits,
    kills: (killed ? 1 : 0) + special.kills,
    jammed,
  });

  if (jammed) {
    const overheat = def.jam === 'ANY_DOUBLE';
    sounds.push('JAM');
    next = withShake(next, 3, 180);
    next = appendLog(
      next,
      overheat
        ? `⚠️ ${salvager.name}${tag} : [${shown}] DOUBLE — SURCHAUFFE ! Purgez l'outil avant de tirer.`
        : `⚠️ ${salvager.name}${tag} : [${shown}] ${def.jam === 'OVERWATCH_TRIPLE' ? 'TRIPLE' : 'DOUBLE'} — ENRAYEMENT !`,
      'alert',
    );
    next = appendFloatingText(next, salvager.x, salvager.y, overheat ? 'SURCHAUFFE !' : 'ENRAYÉ !', '#f59e0b');
  }

  if (killed || special.kills > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds };
}

/**
 * Explosion de l'Autocanon Rotatif : le porteur est mis hors combat, puis chaque unité, Écho et sas
 * de sa section est détruit sur 4+ (un D6 par élément, dans l'ordre Ferrailleurs, Sporulés,
 * Échos, sas).
 */
export function explodeAutocannon(
  state: GameState,
  salvagerId: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [] };
  const sounds: SoundId[] = ['EXPLOSION'];
  let next = appendEvent(withShake(state, 9, 420), { kind: 'EXPLOSION', salvagerId });
  next = appendEffect(next, { type: 'TORCH_BURST', x1: salvager.x, y1: salvager.y, x2: salvager.x, y2: salvager.y }, 520);
  const inSection = (x: number, y: number) => sameSection(next, salvager.x, salvager.y, x, y);
  const threshold = RULES.dice.cannonExplosion;

  const victims = state.salvagers.filter((u) => u.alive && u.id !== salvagerId && inSection(u.x, u.y));
  const spored = state.spored.filter((s) => s.alive && inSection(s.x, s.y));
  const blips = state.blips.filter((b) => b.alive && inSection(b.x, b.y));
  // Un sas de 2 cases ne fait l'objet que d'un seul jet (sur sa clé principale).
  const doorKeys = [...new Set(Object.keys(state.doors).map((k) => getDoorGroupPrimaryKey(state.doors, k)))]
    .filter((k) => {
      if (state.doors[k].destroyed) return false;
      return getDoorGroupKeys(state.doors, k).some((gk) => {
        const d = state.doors[gk];
        return inSection(d.x1, d.y1) || inSection(d.x2, d.y2);
      });
    })
    .sort();

  const killed = killSalvager(next, salvagerId, 'fauché par l’explosion de son Autocanon Rotatif !');
  next = killed.state;
  sounds.push(...killed.sounds);

  for (const v of victims) {
    if (rollD6(rng) >= threshold && next.phase !== 'GAMEOVER') {
      const res = killSalvager(next, v.id, "emporté par l'explosion !");
      next = res.state;
      sounds.push(...res.sounds);
    }
  }
  for (const st of spored) {
    if (rollD6(rng) >= threshold) next = removeSpored(next, st.id);
  }
  for (const b of blips) {
    if (rollD6(rng) >= threshold) next = removeBlip(next, b.id);
  }
  let doors = next.doors;
  for (const k of doorKeys) {
    if (rollD6(rng) >= threshold) doors = setDoorState(doors, k, { open: true, destroyed: true });
  }
  next = { ...next, doors };
  next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds };
}

/**
 * Tir de Chalumeau Purgeur visant la case (tx, ty), en ligne de vue à 12 cases au plus :
 * toute la section s'embrase jusqu'à la fin du tour. Chaque unité ou Écho de la section
 * (Ferrailleurs compris) est détruit sur 2+ ; les hôtes insensibles au feu (Mycète-Mère) sont épargnés.
 */
export function fireTorchAt(
  state: GameState,
  salvagerId: string,
  tx: number,
  ty: number,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[]; toast: string | null } {
  if (state.combatModel === 'd100') {
    return fireTorchAtD100(state, salvagerId, tx, ty, deps);
  }
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [], toast: null };

  const check = checkTorchTarget(state, salvager, tx, ty);
  if (check) return { state, sounds: [], toast: check };

  const def = getWeaponDef(getRangedWeapon(salvager)) ?? RANGED_WEAPONS.TORCH_PURGER;
  const killOn = def.areaKill ?? RULES.dice.torchKill;
  const blastTiles = getTorchBlastTiles(state, tx, ty);
  const inBlast = (x: number, y: number) => blastTiles.some((t) => t.x === x && t.y === y);
  const sounds: SoundId[] = [def.sound];
  const fireTiles = { ...state.fireTiles };
  if (def.persistentFire !== false) for (const t of blastTiles) fireTiles[`${t.x},${t.y}`] = true;

  let next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => (u.id === salvagerId ? { ...u, ammo: u.ammo - 1 } : u)),
    targetMode: null,
    fireTiles,
  };

  let burned = 0;
  let spared = 0;
  for (const st of state.spored) {
    if (!st.alive || !inBlast(st.x, st.y)) continue;
    if (getEnemyProfile(st).immuneFire) {
      spared++;
      continue;
    }
    if (rollD6(rng) >= killOn) {
      next = removeSpored(next, st.id);
      next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#fb923c' }, 620);
      burned++;
    }
  }
  for (const b of state.blips) {
    if (!b.alive || !inBlast(b.x, b.y)) continue;
    if (rollD6(rng) >= killOn) {
      burned += b.count;
      next = removeBlip(next, b.id);
    }
  }
  for (const ally of state.salvagers) {
    if (!ally.alive || ally.id === salvagerId || !inBlast(ally.x, ally.y)) continue;
    if (rollD6(rng) >= killOn && next.phase !== 'GAMEOVER') {
      const res = killSalvager(
        next,
        ally.id,
        def.id === 'TORCH_PURGER'
          ? 'calciné par le jet thermique de son équipier !'
          : `consumé par le ${def.name} de son équipier !`,
      );
      next = res.state;
      sounds.push(...res.sounds);
    }
  }

  const friendlyKills = state.salvagers.filter(
    (u) => u.alive && !next.salvagers.find((n) => n.id === u.id)?.alive,
  ).length;
  next = appendEvent(next, { kind: 'AREA_SHOT', salvagerId, weapon: def.id, kills: burned, friendlyKills });
  next = withShake(next, 7, 360);
  const flameFx = resolveShotFx(salvager);
  next = appendEffect(
    next,
    { type: 'TORCH_BURST', x1: salvager.x, y1: salvager.y, x2: tx, y2: ty, fx: toShotFxSpec(flameFx) },
    shotDurationMs(flameFx),
  );
  next = appendLog(
    next,
    `🔥 ${salvager.name} sature la section (${blastTiles.length} cases) ! ${burned} Sporulé(s) incinéré(s).${
      spared ? ` ${spared} hôte(s) insensible(s) au feu traverse(nt) les flammes.` : ''
    }`,
    'fire',
  );
  next = appendFloatingText(next, tx, ty, '🔥 PURGE !', resolveShotFx(salvager).color);

  next = evaluateEndConditions(next, { type: 'TORCH', salvager, tiles: blastTiles });
  if (burned > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  if (next.phase === 'GAMEOVER' && next.gameOver?.victory && !sounds.includes('SCREECH')) {
    sounds.push('SCREECH');
  }
  return { state: next, sounds, toast: null };
}

/** Raison pour laquelle (tx, ty) n'est pas une cible valide du Chalumeau Purgeur, sinon null. */
export function checkTorchTarget(
  state: GameState,
  salvager: Salvager,
  tx: number,
  ty: number,
): string | null {
  const weapon = getRangedWeapon(salvager);
  if (!isAreaWeapon(weapon)) return "Ce Ferrailleur n'a pas d'arme de zone.";
  const range = weaponRange(weapon);
  if (!hasLineOfSight(state, salvager.x, salvager.y, salvager.dir, tx, ty, range)) {
    return `Cible hors ligne de vue ou trop lointaine (max ${range} cases).`;
  }
  if (sameSection(state, salvager.x, salvager.y, tx, ty)) {
    return `Impossible d’embraser la section où se trouve le ${getWeaponDef(weapon)?.name ?? 'tireur'}.`;
  }
  return null;
}

/**
 * Corps-à-corps entre un Ferrailleur et un Sporulé (jets opposés, voir `computeMelee`).
 * Attaquant > défenseur : défenseur éliminé. Défenseur de face > attaquant : attaquant éliminé.
 * Défenseur de flanc/dos qui tient (≥) : personne ne tombe, il pivote face à l'attaquant.
 */
export function resolveCloseAssault(
  state: GameState,
  salvagerId: string,
  sporedId: string,
  salvagerAttacked: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  if (state.combatModel === 'd100') {
    return resolveCloseAssaultD100(state, salvagerId, sporedId, salvagerAttacked, deps);
  }
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const spored = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!salvager || !spored) return { state, sounds: [] };

  const ctx: MeleeContext = {
    salvager,
    salvagerAttacks: salvagerAttacked,
    salvagerFront: isDirectlyInFront(state, salvager.x, salvager.y, salvager.dir, spored.x, spored.y),
    sporedFront: isDirectlyInFront(state, spored.x, spored.y, spored.dir, salvager.x, salvager.y),
    enemy: getEnemyProfile(spored),
  };

  const mDice = getSalvagerMeleeProfile(salvager, ctx.salvagerFront).dice;
  const mRolls = rollDice(mDice, rng);
  const sRolls = rollDice(getSporedMeleeDice(ctx), rng);
  const res = computeMelee(ctx, mRolls, sRolls, () => rollD6(rng));

  const sounds: SoundId[] = ['MELEE'];
  let next = withShake(state, 5, 240);
  next = appendEffect(
    next,
    { type: 'MELEE_SLASH', x: (salvager.x + spored.x) / 2, y: (salvager.y + spored.y) / 2 },
    360,
  );
  if (res.cemSpent > 0) {
    next = {
      ...next,
      salvagers: next.salvagers.map((u) =>
        u.id === salvager.id ? { ...u, cem: Math.max(0, (u.cem ?? 0) - res.cemSpent) } : u,
      ),
    };
  }

  const details = [
    res.parried ? 'parade' : '',
    res.guardReroll ? 'relance de Garde' : '',
    res.cemSpent ? `Pique CEM +${res.cemSpent}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const score = `${res.salvagerScore} vs ${res.sporedScore} [${res.sporedRolls.join(',')}]${
    details ? ` (${details})` : ''
  }`;
  const foeProfile = getEnemyProfile(spored);
  const foe = foeProfile.definite;

  next = appendEvent(next, {
    kind: 'MELEE',
    salvagerId: salvager.id,
    melee: salvager.melee ?? null,
    salvagerAttacked,
    result: res.result,
    mother: foeProfile.alpha,
    enemy: foeProfile.presetId ?? foeProfile.key,
  });
  switch (res.result) {
    case 'SALVAGER_WINS':
      sounds.push('SCREECH');
      next = removeSpored(next, spored.id);
      next = appendLog(next, `⚔️ CàC : ${salvager.name} neutralise ${foe} — ${score}.`, 'kill');
      next = appendEffect(next, { type: 'KILL_BURST', x: spored.x, y: spored.y, color: '#a3e635' }, 620);
      next = appendFloatingText(next, spored.x, spored.y, 'ABATTU !', '#84cc16');
      next = evaluateEndConditions(next, { type: 'KILL' });
      return { state: next, sounds };
    case 'SPORED_WINS': {
      const killed = killSalvager(next, salvager.id, `submergé au CàC — ${score} !`);
      return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
    }
    case 'DRAW':
      next = appendLog(next, `⚔️ CàC : égalité — ${score}, duel indécis.`, 'warning');
      next = appendFloatingText(next, salvager.x, salvager.y, 'ÉGALITÉ', '#f59e0b');
      return { state: next, sounds };
    case 'DEFENDER_TURNS': {
      if (salvagerAttacked) {
        const dir = getDirBetween(spored.x, spored.y, salvager.x, salvager.y);
        next = {
          ...next,
          spored: next.spored.map((s) => (s.id === spored.id ? { ...s, dir } : s)),
        };
        next = appendLog(next, `⚔️ CàC : ${foe} encaisse de flanc et se retourne — ${score}.`, 'warning');
      } else {
        const dir = getDirBetween(salvager.x, salvager.y, spored.x, spored.y);
        next = {
          ...next,
          salvagers: next.salvagers.map((u) => (u.id === salvager.id ? { ...u, dir } : u)),
        };
        next = appendLog(
          next,
          `⚔️ CàC : ${salvager.name} tient bon de flanc et pivote face à la menace — ${score}.`,
          'warning',
        );
      }
      next = appendFloatingText(next, salvager.x, salvager.y, 'TIENT BON', '#f59e0b');
      return { state: next, sounds };
    }
  }
}

/**
 * Attaque d'un sas fermé devant le Ferrailleur : forcé sur un 6 naturel,
 * automatiquement avec une Scie de Brèche.
 */
export function attackDoor(
  state: GameState,
  salvagerId: string,
  doorKey: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const door = state.doors[doorKey];
  if (!salvager || !door) return { state, sounds: [] };
  const breachSaw = salvager.melee === 'BREACH_SAW';
  const roll = breachSaw ? RULES.dice.doorAttack : rollD6(rng);
  const destroyed = roll >= RULES.dice.doorAttack;
  let next: GameState = destroyed
    ? { ...state, doors: setDoorState(state.doors, doorKey, { open: true, destroyed: true }) }
    : state;
  next = appendLog(
    next,
    destroyed
      ? `🪓 ${salvager.name} ${breachSaw ? 'découpe' : 'enfonce'} le sas blindé${breachSaw ? '' : ` [${roll}]`} !`
      : `• ${salvager.name} frappe le sas sans l'ouvrir [${roll}] (6 requis).`,
    destroyed ? 'door' : 'muted',
  );
  return { state: withShake(next, destroyed ? 4 : 2, 200), sounds: ['MELEE'] };
}

/**
 * Décharge CEM de l'Opérateur CEM (Énergie CEM payée par l'appelant) : cible unique
 * (Sporulé ou Écho, neutralisé sur 2+) ou section entière (chacun détruit sur 4+).
 * Les hôtes insensibles à la CEM (Mycète-Mère, isolation synaptique) y sont immunisés.
 */
export function resolveCemSurge(
  state: GameState,
  salvagerId: string,
  tx: number,
  ty: number,
  wholeSection: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  if (state.combatModel === 'd100') {
    return resolveCemSurgeD100(state, salvagerId, tx, ty, wholeSection, deps);
  }
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [] };
  const threshold = wholeSection ? RULES.dice.surgeSection : RULES.dice.surgeSingle;
  const inZone = (x: number, y: number) =>
    wholeSection ? sameSection(state, tx, ty, x, y) : x === tx && y === ty;

  let next = state;
  let destroyed = 0;
  let resisted = false;
  for (const st of state.spored) {
    if (!st.alive || !inZone(st.x, st.y)) continue;
    if (getEnemyProfile(st).immuneCem) {
      resisted = true;
      continue;
    }
    if (rollD6(rng) >= threshold) {
      next = removeSpored(next, st.id);
      destroyed++;
    }
  }
  for (const b of state.blips) {
    if (!b.alive || !inZone(b.x, b.y)) continue;
    if (rollD6(rng) >= threshold) {
      destroyed += b.count;
      next = removeBlip(next, b.id);
    }
  }
  next = appendEffect(next, { type: 'RADAR_PING', x: tx, y: ty, color: '#22d3ee' }, 700);
  next = withShake(next, 4, 260);
  next = appendLog(
    next,
    `⚡ ${salvager.name} déclenche une Décharge CEM${wholeSection ? ' sur la section' : ''} : ${destroyed} Sporulé(s) neutralisé(s).${
      resisted ? ' Un hôte insensible à la CEM résiste.' : ''
    }`,
    'tactic',
  );
  next = appendEvent(next, { kind: 'CEM_SURGE', salvagerId: salvager.id, kills: destroyed });
  if (destroyed > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds: destroyed > 0 ? ['CEM', 'SCREECH'] : ['CEM'] };
}

/** Toutes les clés de sas ayant une extrémité dans la section de (x, y). */
export function getSectionDoorKeys(state: GameState, x: number, y: number): string[] {
  return Object.values(state.doors)
    .filter((d) => sameSection(state, x, y, d.x1, d.y1) || sameSection(state, x, y, d.x2, d.y2))
    .map((d) => getEdgeKey(d.x1, d.y1, d.x2, d.y2));
}

/** Orientation de (x1, y1) vers (x2, y2), exposée pour le moteur. */
export function faceToward(x1: number, y1: number, x2: number, y2: number): Direction {
  return getDirBetween(x1, y1, x2, y2);
}

// ---------------------------------------------------------------------------
// Résolution de combat d100 (appelée exclusivement quand `combatModel === 'd100'`)
// ---------------------------------------------------------------------------

function applySporedD100Result(state: GameState, st: Spored, res: CombatResult): GameState {
  const prev = st.d100 ?? createInitialSporedD100State(st);
  const statusOutcome = applyStatusEffects(prev.statuses, res.appliedStatuses);
  const nextD100 = {
    ...prev,
    hp: res.finalDefenderHP,
    integrity: res.finalDefenderIntegrity,
    energy: res.finalDefenderEnergy,
    empDisabled: prev.empDisabled || res.appliedStatuses.includes('SERVO_LOCK'),
    statuses: statusOutcome.statuses,
  };
  return {
    ...state,
    spored: state.spored.map((s) => (s.id === st.id ? { ...s, d100: nextD100 } : s)),
  };
}

function applySalvagerD100Result(state: GameState, salvager: Salvager, res: CombatResult): GameState {
  const prev = salvager.d100 ?? createInitialSalvagerD100State(salvager);
  const statusOutcome = applyStatusEffects(prev.statuses, res.appliedStatuses);
  const nextD100 = {
    ...prev,
    hp: res.finalDefenderHP,
    integrity: res.finalDefenderIntegrity,
    energy: res.finalDefenderEnergy,
    empDisabled: prev.empDisabled || res.appliedStatuses.includes('SERVO_LOCK'),
    statuses: statusOutcome.statuses,
  };
  return {
    ...state,
    salvagers: state.salvagers.map((u) => (u.id === salvager.id ? { ...u, d100: nextD100 } : u)),
  };
}

function logAppliedStatuses(
  state: GameState,
  targetName: string,
  applied: readonly StatusEffectType[],
): GameState {
  const unique = [...new Set(applied.filter((t) => t !== 'KNOCKBACK'))];
  if (unique.length === 0) return state;
  const labels = unique.map((t) => {
    const def = STATUS_DEFINITIONS[t];
    return `${def.label} (${def.defaultDuration}t)`;
  });
  return appendLog(state, `• Statut sur ${targetName} : ${labels.join(', ')}.`, 'muted');
}

/** Achève un Sporulé à la suite d'un tick de statut périodique (brûlure, saignement). */
export function killSporedFromStatusTick(
  state: GameState,
  sporedId: string,
  cause: string,
): GameState {
  const st = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!st) return state;
  const profile = getEnemyProfile(st);
  let next = removeSpored(state, sporedId);
  next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#f97316' }, 620);
  next = appendFloatingText(next, st.x, st.y, 'ABATTU !', '#84cc16');
  next = appendLog(next, `☠️ ${profile.definite} ${cause}`, 'kill');
  return evaluateEndConditions(next, { type: 'KILL' });
}

function resolveKnockbackOnSporedD100(
  state: GameState,
  attackerPos: Point,
  sporedId: string,
  color: string,
): { state: GameState; repelled: boolean; killed: boolean } {
  const current = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!current) return { state, repelled: false, killed: false };
  const dest = getRepelTile(state, attackerPos, current);
  if (dest) {
    let next: GameState = {
      ...state,
      spored: state.spored.map((s) => (s.id === current.id ? { ...s, x: dest.x, y: dest.y } : s)),
    };
    next = appendFloatingText(next, dest.x, dest.y, 'RECUL', color);
    next = appendLog(next, `• Le choc repousse ${sporedLabel(current)} d'une case.`, 'muted');
    return { state: next, repelled: true, killed: false };
  }
  const armor = D100_ENEMY_ARMORS[getEnemyProfile(current).bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  const shock = computeKnockbackImpactDamage(armor);
  if (shock <= 0) return { state, repelled: false, killed: false };
  const prev = current.d100 ?? createInitialSporedD100State(current);
  const nextHp = Math.max(0, prev.hp - shock);
  if (nextHp <= 0) {
    let next = removeSpored(state, current.id);
    next = appendEffect(next, { type: 'KILL_BURST', x: current.x, y: current.y, color: '#a3e635' }, 620);
    next = appendLog(
      next,
      `💥 ${sporedLabel(current)} s'écrase contre l'obstacle (-${Math.round(shock)} PV) !`,
      'kill',
    );
    return { state: next, repelled: false, killed: true };
  }
  let next: GameState = {
    ...state,
    spored: state.spored.map((s) =>
      s.id === current.id ? { ...s, d100: { ...prev, hp: nextHp } } : s,
    ),
  };
  next = appendLog(
    next,
    `• ${sporedLabel(current)} heurte un obstacle (-${Math.round(shock)} PV).`,
    'muted',
  );
  return { state: next, repelled: false, killed: false };
}

function resolveKnockbackOnSalvagerD100(
  state: GameState,
  attackerPos: Point,
  salvagerId: string,
): { state: GameState; sounds: SoundId[] } {
  const current = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!current) return { state, sounds: [] };
  const dest = getRepelTile(state, attackerPos, current);
  if (dest) {
    let next: GameState = {
      ...state,
      salvagers: state.salvagers.map((u) => (u.id === current.id ? { ...u, x: dest.x, y: dest.y } : u)),
    };
    next = appendFloatingText(next, dest.x, dest.y, 'RECUL', '#94a3b8');
    next = appendLog(next, `• Le choc repousse ${current.name} d'une case.`, 'muted');
    return { state: next, sounds: [] };
  }
  const armor = D100_ARMORS[resolveSalvagerArmor(current)];
  const shock = computeKnockbackImpactDamage(armor);
  if (shock <= 0) return { state, sounds: [] };
  const prev = current.d100 ?? createInitialSalvagerD100State(current);
  const nextHp = Math.max(0, prev.hp - shock);
  if (nextHp <= 0) {
    return killSalvager(state, current.id, "écrasé par un choc cinétique contre une cloison !");
  }
  const next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) =>
      u.id === current.id ? { ...u, d100: { ...prev, hp: nextHp } } : u,
    ),
  };
  return {
    state: appendLog(next, `• ${current.name} heurte un obstacle (-${Math.round(shock)} PV).`, 'muted'),
    sounds: [],
  };
}

function isD100Jam(
  jamRule: 'OVERWATCH_DOUBLE' | 'OVERWATCH_TRIPLE' | 'ANY_DOUBLE' | null,
  criticalFailures: number,
  isOverwatch: boolean,
): boolean {
  if (!jamRule || criticalFailures <= 0) return false;
  if (jamRule === 'ANY_DOUBLE') return true;
  if (!isOverwatch) return false;
  return jamRule === 'OVERWATCH_TRIPLE' ? criticalFailures >= 2 : criticalFailures >= 1;
}

function explodeAutocannonD100(
  state: GameState,
  salvagerId: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [] };
  const sounds: SoundId[] = ['EXPLOSION'];
  let next = appendEvent(withShake(state, 9, 420), { kind: 'EXPLOSION', salvagerId });
  next = appendEffect(
    next,
    { type: 'TORCH_BURST', x1: salvager.x, y1: salvager.y, x2: salvager.x, y2: salvager.y },
    520,
  );
  const inSection = (x: number, y: number) => sameSection(next, salvager.x, salvager.y, x, y);
  const blastLauncher = { ...D100_LAUNCHERS.swarm_missiles, burstCount: 1 };
  const blastAmmo = D100_AMMUNITIONS.ammo_micro_missile;
  const blastAttacker = { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.HEAVY };

  const victims = state.salvagers.filter((u) => u.alive && u.id !== salvagerId && inSection(u.x, u.y));
  const spored = state.spored.filter((s) => s.alive && inSection(s.x, s.y));
  const blips = state.blips.filter((b) => b.alive && inSection(b.x, b.y));
  const doorKeys = [
    ...new Set(Object.keys(state.doors).map((k) => getDoorGroupPrimaryKey(state.doors, k))),
  ]
    .filter((k) => {
      if (state.doors[k].destroyed) return false;
      return getDoorGroupKeys(state.doors, k).some((gk) => {
        const d = state.doors[gk];
        return inSection(d.x1, d.y1) || inSection(d.x2, d.y2);
      });
    })
    .sort();

  const killed = killSalvager(next, salvagerId, 'fauché par l’explosion de son Autocanon Rotatif !');
  next = killed.state;
  sounds.push(...killed.sounds);

  for (const v of victims) {
    if (next.phase === 'GAMEOVER') break;
    const d = Math.max(Math.abs(v.x - salvager.x), Math.abs(v.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker: blastAttacker,
        defender: buildSalvagerSnapshot(v),
        launcher: blastLauncher,
        ammo: blastAmmo,
        distance: d,
        coverPenalty: computeCover(next, salvager, v, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      const r = killSalvager(next, v.id, "emporté par l'explosion !");
      next = r.state;
      sounds.push(...r.sounds);
    } else {
      next = applySalvagerD100Result(next, v, res);
    }
  }
  for (const st of spored) {
    const d = Math.max(Math.abs(st.x - salvager.x), Math.abs(st.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker: blastAttacker,
        defender: buildSporedSnapshot(st),
        launcher: blastLauncher,
        ammo: blastAmmo,
        distance: d,
        coverPenalty: computeCover(next, salvager, st, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) next = removeSpored(next, st.id);
    else next = applySporedD100Result(next, st, res);
  }
  for (const b of blips) {
    const d = Math.max(Math.abs(b.x - salvager.x), Math.abs(b.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker: blastAttacker,
        defender: buildSporedSnapshot({}),
        launcher: blastLauncher,
        ammo: blastAmmo,
        distance: d,
        coverPenalty: computeCover(next, salvager, b, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) next = removeBlip(next, b.id);
  }
  let doors = next.doors;
  for (const k of doorKeys) {
    if (rollD100(rng) <= 50) doors = setDoorState(doors, k, { open: true, destroyed: true });
  }
  next = { ...next, doors };
  next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds };
}

function resolveWeaponSpecialD100(
  state: GameState,
  salvager: Salvager,
  target: Spored,
  killed: boolean,
  profile: ShotFxProfile,
  hits: number,
  rng: () => number,
  skipRepel = false,
): { state: GameState; sounds: SoundId[]; kills: number } {
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  let next = state;
  const sounds: SoundId[] = [];
  let kills = 0;
  if (!def?.special) return { state, sounds, kills };

  const attacker = buildSalvagerSnapshot(salvager);
  const { launcher, ammo } = resolveRangedPairForSalvager(salvager);
  const singleLauncher = { ...launcher, burstCount: 1 };

  switch (def.special) {
    case 'CHAIN': {
      if (!killed) break;
      const jump = adjacentSpored(next, target.x, target.y, target.id)[0];
      if (!jump) break;
      const res = resolveAttack(
        {
          kind: 'RANGED',
          attacker,
          defender: buildSporedSnapshot(jump),
          launcher: singleLauncher,
          ammo,
          distance: 1,
          coverPenalty: computeCover(next, target, jump, { isArea: true }).penalty,
        },
        rng,
      );
      const jumpKilled = res.finalDefenderHP <= 0;
      next = appendSecondaryShot(next, profile, target, jump, res.hits > 0);
      if (jumpKilled) {
        next = removeSpored(next, jump.id);
        next = appendEffect(next, { type: 'KILL_BURST', x: jump.x, y: jump.y, color: '#84cc16' }, 620);
        next = appendFloatingText(next, jump.x, jump.y, 'ARC !', profile.color);
        next = appendLog(
          next,
          `⚡ L'arc rebondit et foudroie ${sporedLabel(jump)} (${Math.round(res.totalHpDamage)} PV) !`,
          'kill',
        );
        kills++;
      } else if (res.hits > 0) {
        next = applySporedD100Result(next, jump, res);
        next = appendLog(
          next,
          `• L'arc rebondit sur ${sporedLabel(jump)} (-${Math.round(res.totalHpDamage)} PV).`,
          'muted',
        );
        next = logAppliedStatuses(next, sporedLabel(jump), res.appliedStatuses);
      } else {
        next = appendLog(next, `• L'arc rebondit vers ${sporedLabel(jump)} sans l'atteindre.`, 'muted');
      }
      break;
    }
    case 'PIERCE': {
      const behind = findSporedBehind(next, salvager, target, weaponRange(weapon));
      if (!behind) break;
      const dist = Math.max(Math.abs(behind.x - salvager.x), Math.abs(behind.y - salvager.y));
      const res = resolveAttack(
        {
          kind: 'RANGED',
          attacker,
          defender: buildSporedSnapshot(behind),
          launcher: singleLauncher,
          ammo,
          distance: dist,
          coverPenalty: computeCover(next, salvager, behind).penalty,
        },
        rng,
      );
      const behindKilled = res.finalDefenderHP <= 0;
      next = appendSecondaryShot(next, profile, target, behind, res.hits > 0);
      if (behindKilled) {
        next = removeSpored(next, behind.id);
        next = appendEffect(
          next,
          { type: 'KILL_BURST', x: behind.x, y: behind.y, color: '#a3e635' },
          620,
        );
        next = appendFloatingText(next, behind.x, behind.y, 'TRANSPERCÉ !', '#84cc16');
        next = appendLog(
          next,
          `🎯 Le projectile traverse et abat ${sporedLabel(behind)} (${Math.round(res.totalHpDamage)} PV) !`,
          'kill',
        );
        kills++;
      } else if (res.hits > 0) {
        next = applySporedD100Result(next, behind, res);
        next = appendLog(
          next,
          `• Le projectile traverse et blesse ${sporedLabel(behind)} (-${Math.round(res.totalHpDamage)} PV).`,
          'muted',
        );
        next = logAppliedStatuses(next, sporedLabel(behind), res.appliedStatuses);
      } else {
        next = appendLog(next, `• Le projectile traverse mais manque ${sporedLabel(behind)}.`, 'muted');
      }
      break;
    }
    case 'REPEL': {
      if (skipRepel || killed || hits <= 0) break;
      const dest = getRepelTile(next, salvager, target);
      if (!dest) break;
      next = {
        ...next,
        spored: next.spored.map((s) => (s.id === target.id ? { ...s, x: dest.x, y: dest.y } : s)),
      };
      next = appendFloatingText(next, dest.x, dest.y, 'REPOUSSÉ', profile.color);
      next = appendLog(next, `• L'onde sonique repousse ${sporedLabel(target)} d'une case.`, 'muted');
      break;
    }
    case 'BLAST': {
      next = appendEffect(
        next,
        { type: 'KILL_BURST', x: target.x, y: target.y, color: profile.color },
        620,
      );
      for (const st of adjacentSpored(next, target.x, target.y, target.id)) {
        if (getEnemyProfile(st).immuneBlast) continue;
        const dist = Math.max(Math.abs(st.x - salvager.x), Math.abs(st.y - salvager.y));
        const res = resolveAttack(
          {
            kind: 'RANGED',
            attacker,
            defender: buildSporedSnapshot(st),
            launcher: singleLauncher,
            ammo,
            distance: dist,
            coverPenalty: computeCover(next, salvager, st, { isArea: true }).penalty,
          },
          rng,
        );
        if (res.finalDefenderHP <= 0) {
          next = removeSpored(next, st.id);
          next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#fb923c' }, 620);
          kills++;
        } else if (res.hits > 0) {
          next = applySporedD100Result(next, st, res);
          next = logAppliedStatuses(next, getEnemyProfile(st).definite, res.appliedStatuses);
        }
      }
      const near = (x: number, y: number) =>
        Math.max(Math.abs(x - target.x), Math.abs(y - target.y)) === 1 &&
        sameSection(next, target.x, target.y, x, y);
      for (const b of state.blips) {
        if (!b.alive || !near(b.x, b.y)) continue;
        const dist = Math.max(Math.abs(b.x - salvager.x), Math.abs(b.y - salvager.y));
        const res = resolveAttack(
          {
            kind: 'RANGED',
            attacker,
            defender: buildSporedSnapshot({}),
            launcher: singleLauncher,
            ammo,
            distance: dist,
            coverPenalty: computeCover(next, salvager, b, { isArea: true }).penalty,
          },
          rng,
        );
        if (res.finalDefenderHP <= 0) {
          kills += b.count;
          next = removeBlip(next, b.id);
        }
      }
      for (const ally of state.salvagers) {
        if (!ally.alive || ally.id === salvager.id || !near(ally.x, ally.y)) continue;
        if (next.phase === 'GAMEOVER') break;
        const dist = Math.max(Math.abs(ally.x - salvager.x), Math.abs(ally.y - salvager.y));
        const res = resolveAttack(
          {
            kind: 'RANGED',
            attacker,
            defender: buildSalvagerSnapshot(ally),
            launcher: singleLauncher,
            ammo,
            distance: dist,
            coverPenalty: computeCover(next, salvager, ally, { isArea: true }).penalty,
          },
          rng,
        );
        if (res.finalDefenderHP <= 0) {
          const kRes = killSalvager(next, ally.id, 'pris dans le souffle des micro-missiles !');
          next = kRes.state;
          sounds.push(...kRes.sounds);
        } else if (res.hits > 0) {
          next = applySalvagerD100Result(next, ally, res);
          next = logAppliedStatuses(next, ally.name, res.appliedStatuses);
        }
      }
      sounds.push('EXPLOSION');
      if (kills > 0) {
        next = appendLog(next, `💥 L'explosion emporte ${kills} Sporulé(s) de plus !`, 'kill');
      }
      break;
    }
    case 'ANTI_ALPHA':
      break;
  }
  return { state: next, sounds, kills };
}

function fireRiveterAtD100(
  state: GameState,
  salvagerId: string,
  targetId: string,
  isOverwatch: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const target = state.spored.find((s) => s.id === targetId && s.alive);
  if (!salvager || !target) return { state, sounds: [] };
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  if (!def || !isDirectWeapon(weapon)) return { state, sounds: [] };
  const limitedAmmo = def.ammo !== null;

  const sustained = salvager.sustainedTarget === target.id;
  const { launcher, ammo } = resolveRangedPairForSalvager(salvager, { sustained });
  const distance = Math.max(Math.abs(target.x - salvager.x), Math.abs(target.y - salvager.y));
  const attacker = buildSalvagerSnapshot(salvager);
  const defender = buildSporedSnapshot(target);
  const cover = computeCover(state, salvager, target);

  const result = resolveAttack(
    {
      kind: 'RANGED',
      attacker,
      defender,
      launcher,
      ammo,
      distance,
      coverPenalty: cover.penalty,
    },
    rng,
  );

  if (
    def.explodesOnReloadedTriple &&
    salvager.reloaded &&
    result.criticalFailures >= (launcher.burstCount >= 2 ? 2 : 1)
  ) {
    const spent: GameState = {
      ...state,
      salvagers: state.salvagers.map((u) =>
        u.id === salvagerId ? { ...u, ammo: Math.max(0, u.ammo - 1) } : u,
      ),
    };
    const logged = appendLog(
      spent,
      `💥 ${salvager.name} : incident critique — le ${def.name} surchauffe et explose !`,
      'danger',
    );
    return explodeAutocannonD100(logged, salvagerId, deps);
  }

  const hits = result.hits;
  const killed = result.finalDefenderHP <= 0;
  const jammed = isD100Jam(def.jam, result.criticalFailures, isOverwatch);
  const rollsShown = result.projectiles.map((p) => p.roll).join(',');
  const targetProfile = getEnemyProfile(target);

  const sounds: SoundId[] = [def.sound];
  let next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => {
      if (u.id !== salvagerId) return u;
      return {
        ...u,
        sustainedTarget: killed ? null : target.id,
        jammed: jammed ? true : u.jammed,
        ammo: limitedAmmo ? Math.max(0, u.ammo - 1) : u.ammo,
      };
    }),
  };

  const profile = resolveShotFx(salvager);
  const burst = buildShotBurst(state, salvager, target, hits > 0, profile);
  next = appendEffect(
    next,
    {
      type: 'LASER',
      x1: salvager.x,
      y1: salvager.y,
      x2: target.x,
      y2: target.y,
      color: profile.color,
      hit: hits > 0,
      burst,
      fx: toShotFxSpec(profile),
    },
    shotDurationMs(profile),
  );
  if (profile.shake > 0) {
    next = withShake(next, profile.shake, Math.min(260, shotDurationMs(profile)));
  }
  if (hits === 0 && burst.some((b) => b.hitWall)) sounds.push('RICOCHET');

  const tag = isOverwatch ? ' (Alerte)' : sustained ? ' (Tir Soutenu)' : '';
  const coverTag = cover.penalty > 0 ? `, couvert -${cover.penalty}%` : '';
  const dmgRounded = Math.round(result.totalHpDamage);
  let targetKilled = killed;
  let skipRepel = false;
  if (killed) {
    sounds.push('SCREECH');
    next = removeSpored(next, target.id);
    next = withShake(next, 5, 220);
    next = appendLog(
      next,
      `🎯 ${salvager.name}${tag} abat ${sporedLabel(target)} [${rollsShown}] (${dmgRounded} PV) !`,
      'kill',
    );
    next = appendEffect(next, { type: 'KILL_BURST', x: target.x, y: target.y, color: '#a3e635' }, 620);
    next = appendFloatingText(next, target.x, target.y, 'ABATTU !', '#84cc16');
  } else if (hits > 0) {
    next = applySporedD100Result(next, target, result);
    next = appendLog(
      next,
      `• ${salvager.name}${tag} touche ${targetProfile.definite} (${hits}/${launcher.burstCount}, -${dmgRounded} PV, ${Math.ceil(result.finalDefenderHP)} PV restants) [${rollsShown}].`,
      'muted',
    );
    next = logAppliedStatuses(next, targetProfile.definite, result.appliedStatuses);
    next = appendFloatingText(
      next,
      target.x,
      target.y,
      dmgRounded > 0 ? `-${dmgRounded} PV` : 'BLOQUÉ',
      '#fbbf24',
    );
    if (result.appliedStatuses.includes('KNOCKBACK')) {
      const kb = resolveKnockbackOnSporedD100(next, salvager, target.id, profile.color);
      next = kb.state;
      skipRepel = kb.repelled;
      if (kb.killed) targetKilled = true;
    }
  } else {
    next = appendLog(
      next,
      `• ${salvager.name}${tag} manque sa cible [${rollsShown}] (seuil ${Math.round(result.preview.hitThreshold)}%${coverTag}).`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, 'MANQUÉ', '#94a3b8');
  }

  const special = resolveWeaponSpecialD100(
    next,
    salvager,
    target,
    targetKilled,
    profile,
    hits,
    rng,
    skipRepel,
  );
  next = special.state;
  sounds.push(...special.sounds);
  next = appendEvent(next, {
    kind: 'SHOT',
    salvagerId,
    weapon: def.id,
    overwatch: isOverwatch,
    sustained,
    hits,
    kills: (targetKilled ? 1 : 0) + special.kills,
    jammed,
  });

  if (jammed) {
    const overheat = def.jam === 'ANY_DOUBLE';
    sounds.push('JAM');
    next = withShake(next, 3, 180);
    next = appendLog(
      next,
      overheat
        ? `⚠️ ${salvager.name}${tag} : [${rollsShown}] ÉCHEC CRITIQUE — SURCHAUFFE ! Purgez l'outil avant de tirer.`
        : `⚠️ ${salvager.name}${tag} : [${rollsShown}] ÉCHEC CRITIQUE — ENRAYEMENT !`,
      'alert',
    );
    next = appendFloatingText(
      next,
      salvager.x,
      salvager.y,
      overheat ? 'SURCHAUFFE !' : 'ENRAYÉ !',
      '#f59e0b',
    );
  }

  if (targetKilled || special.kills > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds };
}

function fireTorchAtD100(
  state: GameState,
  salvagerId: string,
  tx: number,
  ty: number,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[]; toast: string | null } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [], toast: null };

  const check = checkTorchTarget(state, salvager, tx, ty);
  if (check) return { state, sounds: [], toast: check };

  const def = getWeaponDef(getRangedWeapon(salvager)) ?? RANGED_WEAPONS.TORCH_PURGER;
  const blastTiles = getTorchBlastTiles(state, tx, ty);
  const inBlast = (x: number, y: number) => blastTiles.some((t) => t.x === x && t.y === y);
  const sounds: SoundId[] = [def.sound];
  const fireTiles = { ...state.fireTiles };
  if (def.persistentFire !== false) for (const t of blastTiles) fireTiles[`${t.x},${t.y}`] = true;

  const attacker = buildSalvagerSnapshot(salvager);
  const { launcher, ammo } = resolveRangedPairForSalvager(salvager);

  let next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => (u.id === salvagerId ? { ...u, ammo: u.ammo - 1 } : u)),
    targetMode: null,
    fireTiles,
  };

  let burned = 0;
  let spared = 0;
  for (const st of state.spored) {
    if (!st.alive || !inBlast(st.x, st.y)) continue;
    if (getEnemyProfile(st).immuneFire) {
      spared++;
      continue;
    }
    const dist = Math.max(Math.abs(st.x - salvager.x), Math.abs(st.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker,
        defender: buildSporedSnapshot(st),
        launcher,
        ammo,
        distance: dist,
        coverPenalty: computeCover(next, salvager, st, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      next = removeSpored(next, st.id);
      next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#fb923c' }, 620);
      burned++;
    } else if (res.hits > 0) {
      next = applySporedD100Result(next, st, res);
      next = logAppliedStatuses(next, getEnemyProfile(st).definite, res.appliedStatuses);
    }
  }
  for (const b of state.blips) {
    if (!b.alive || !inBlast(b.x, b.y)) continue;
    const dist = Math.max(Math.abs(b.x - salvager.x), Math.abs(b.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker,
        defender: buildSporedSnapshot({}),
        launcher,
        ammo,
        distance: dist,
        coverPenalty: computeCover(next, salvager, b, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      burned += b.count;
      next = removeBlip(next, b.id);
    }
  }
  for (const ally of state.salvagers) {
    if (!ally.alive || ally.id === salvagerId || !inBlast(ally.x, ally.y)) continue;
    if (next.phase === 'GAMEOVER') break;
    const dist = Math.max(Math.abs(ally.x - salvager.x), Math.abs(ally.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker,
        defender: buildSalvagerSnapshot(ally),
        launcher,
        ammo,
        distance: dist,
        coverPenalty: computeCover(next, salvager, ally, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      const kRes = killSalvager(
        next,
        ally.id,
        def.id === 'TORCH_PURGER'
          ? 'calciné par le jet thermique de son équipier !'
          : `consumé par le ${def.name} de son équipier !`,
      );
      next = kRes.state;
      sounds.push(...kRes.sounds);
    } else if (res.hits > 0) {
      next = applySalvagerD100Result(next, ally, res);
      next = logAppliedStatuses(next, ally.name, res.appliedStatuses);
    }
  }

  const friendlyKills = state.salvagers.filter(
    (u) => u.alive && !next.salvagers.find((n) => n.id === u.id)?.alive,
  ).length;
  next = appendEvent(next, { kind: 'AREA_SHOT', salvagerId, weapon: def.id, kills: burned, friendlyKills });
  next = withShake(next, 7, 360);
  const flameFx = resolveShotFx(salvager);
  next = appendEffect(
    next,
    { type: 'TORCH_BURST', x1: salvager.x, y1: salvager.y, x2: tx, y2: ty, fx: toShotFxSpec(flameFx) },
    shotDurationMs(flameFx),
  );
  next = appendLog(
    next,
    `🔥 ${salvager.name} sature la section (${blastTiles.length} cases) ! ${burned} Sporulé(s) incinéré(s).${
      spared ? ` ${spared} hôte(s) insensible(s) au feu traverse(nt) les flammes.` : ''
    }`,
    'fire',
  );
  next = appendFloatingText(next, tx, ty, '🔥 PURGE !', resolveShotFx(salvager).color);

  next = evaluateEndConditions(next, { type: 'TORCH', salvager, tiles: blastTiles });
  if (burned > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  if (next.phase === 'GAMEOVER' && next.gameOver?.victory && !sounds.includes('SCREECH')) {
    sounds.push('SCREECH');
  }
  return { state: next, sounds, toast: null };
}

function resolveCloseAssaultD100(
  state: GameState,
  salvagerId: string,
  sporedId: string,
  salvagerAttacked: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const spored = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!salvager || !spored) return { state, sounds: [] };

  const salvagerFront = isDirectlyInFront(state, salvager.x, salvager.y, salvager.dir, spored.x, spored.y);
  const sporedFront = isDirectlyInFront(state, spored.x, spored.y, spored.dir, salvager.x, salvager.y);
  const foeProfile = getEnemyProfile(spored);
  const foe = foeProfile.definite;

  const salvagerSnap = buildSalvagerSnapshot(salvager);
  const sporedSnap = buildSporedSnapshot(spored);
  const salvagerWeapon = resolveMeleeWeaponForSalvager(salvager, { guarding: salvager.guard });
  const sporedWeapon = resolveMeleeWeaponForSpored(spored);

  const res = salvagerAttacked
    ? resolveAttack(
        {
          kind: 'MELEE',
          attacker: salvagerSnap,
          defender: sporedSnap,
          weapon: salvagerWeapon,
          defenderWeapon: sporedFront ? sporedWeapon : null,
        },
        rng,
      )
    : resolveAttack(
        {
          kind: 'MELEE',
          attacker: sporedSnap,
          defender: salvagerSnap,
          weapon: sporedWeapon,
          defenderWeapon: salvagerFront ? salvagerWeapon : null,
        },
        rng,
      );

  const sounds: SoundId[] = ['MELEE'];
  let next = withShake(state, 5, 240);
  next = appendEffect(
    next,
    { type: 'MELEE_SLASH', x: (salvager.x + spored.x) / 2, y: (salvager.y + spored.y) / 2 },
    360,
  );

  if (salvagerAttacked && res.attackerEnergySpent > 0 && salvager.d100) {
    const nextSalvagerD100 = { ...salvager.d100, energy: res.finalAttackerEnergy };
    next = {
      ...next,
      salvagers: next.salvagers.map((u) =>
        u.id === salvager.id ? { ...u, d100: nextSalvagerD100 } : u,
      ),
    };
  }

  let outcome: MeleeResult;
  if (salvagerAttacked) {
    if (res.finalDefenderHP <= 0) outcome = 'SALVAGER_WINS';
    else if (!sporedFront) outcome = 'DEFENDER_TURNS';
    else outcome = 'DRAW';
  } else {
    if (res.finalDefenderHP <= 0) outcome = 'SPORED_WINS';
    else if (!salvagerFront) outcome = 'DEFENDER_TURNS';
    else outcome = 'DRAW';
  }

  const dmgRounded = Math.round(res.totalHpDamage);
  const rollInfo = `[${res.projectiles[0]?.roll ?? '-'} <= ${Math.round(res.preview.hitThreshold)}%]`;

  next = appendEvent(next, {
    kind: 'MELEE',
    salvagerId: salvager.id,
    melee: salvager.melee ?? null,
    salvagerAttacked,
    result: outcome,
    mother: foeProfile.alpha,
    enemy: foeProfile.presetId ?? foeProfile.key,
  });

  switch (outcome) {
    case 'SALVAGER_WINS':
      sounds.push('SCREECH');
      next = removeSpored(next, spored.id);
      next = appendLog(
        next,
        `⚔️ CàC : ${salvager.name} neutralise ${foe} (-${dmgRounded} PV) ${rollInfo}.`,
        'kill',
      );
      next = appendEffect(next, { type: 'KILL_BURST', x: spored.x, y: spored.y, color: '#a3e635' }, 620);
      next = appendFloatingText(next, spored.x, spored.y, 'ABATTU !', '#84cc16');
      next = evaluateEndConditions(next, { type: 'KILL' });
      return { state: next, sounds };
    case 'SPORED_WINS': {
      const killed = killSalvager(
        next,
        salvager.id,
        `submergé au CàC (-${dmgRounded} PV) ${rollInfo} !`,
      );
      return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
    }
    case 'DRAW': {
      if (salvagerAttacked) {
        next = applySporedD100Result(next, spored, res);
        next = appendLog(
          next,
          `⚔️ CàC : ${salvager.name} ${res.hits > 0 ? `blesse ${foe} (-${dmgRounded} PV, ${Math.ceil(res.finalDefenderHP)} PV restants)` : `manque ${foe}`} ${rollInfo}.`,
          'warning',
        );
        if (res.hits > 0) {
          next = logAppliedStatuses(next, foe, res.appliedStatuses);
          if (res.appliedStatuses.includes('KNOCKBACK')) {
            const kb = resolveKnockbackOnSporedD100(next, salvager, spored.id, '#94a3b8');
            next = kb.state;
            if (kb.killed) next = evaluateEndConditions(next, { type: 'KILL' });
          }
        }
      } else {
        next = applySalvagerD100Result(next, salvager, res);
        next = appendLog(
          next,
          `⚔️ CàC : ${salvager.name} encaisse ${foe} ${res.hits > 0 ? `(-${dmgRounded} PV, ${Math.ceil(res.finalDefenderHP)} PV restants)` : '(paré/esquivé)'} ${rollInfo}.`,
          'warning',
        );
        if (res.hits > 0) {
          next = logAppliedStatuses(next, salvager.name, res.appliedStatuses);
          if (res.appliedStatuses.includes('KNOCKBACK')) {
            const kb = resolveKnockbackOnSalvagerD100(next, spored, salvager.id);
            next = kb.state;
            sounds.push(...kb.sounds);
          }
        }
      }
      next = appendFloatingText(
        next,
        salvagerAttacked ? spored.x : salvager.x,
        salvagerAttacked ? spored.y : salvager.y,
        res.hits > 0 && dmgRounded > 0 ? `-${dmgRounded} PV` : 'PARÉ',
        '#f59e0b',
      );
      return { state: next, sounds };
    }
    case 'DEFENDER_TURNS': {
      if (salvagerAttacked) {
        next = applySporedD100Result(next, spored, res);
        const dir = getDirBetween(spored.x, spored.y, salvager.x, salvager.y);
        next = {
          ...next,
          spored: next.spored.map((s) => (s.id === spored.id ? { ...s, dir } : s)),
        };
        next = appendLog(
          next,
          `⚔️ CàC : ${foe} encaisse de flanc (-${dmgRounded} PV) et se retourne ${rollInfo}.`,
          'warning',
        );
        if (res.hits > 0) {
          next = logAppliedStatuses(next, foe, res.appliedStatuses);
        }
      } else {
        next = applySalvagerD100Result(next, salvager, res);
        const dir = getDirBetween(salvager.x, salvager.y, spored.x, spored.y);
        next = {
          ...next,
          salvagers: next.salvagers.map((u) => (u.id === salvager.id ? { ...u, dir } : u)),
        };
        next = appendLog(
          next,
          `⚔️ CàC : ${salvager.name} tient bon de flanc (-${dmgRounded} PV) et pivote face à la menace ${rollInfo}.`,
          'warning',
        );
        if (res.hits > 0) {
          next = logAppliedStatuses(next, salvager.name, res.appliedStatuses);
        }
      }
      next = appendFloatingText(next, salvager.x, salvager.y, 'TIENT BON', '#f59e0b');
      return { state: next, sounds };
    }
  }
}

function resolveCemSurgeD100(
  state: GameState,
  salvagerId: string,
  tx: number,
  ty: number,
  wholeSection: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [] };
  const inZone = (x: number, y: number) =>
    wholeSection ? sameSection(state, tx, ty, x, y) : x === tx && y === ty;

  const attacker = buildSalvagerSnapshot(salvager);
  const { launcher, ammo } = resolveCemSurgePair(wholeSection);

  let next = state;
  let destroyed = 0;
  let resisted = false;
  for (const st of state.spored) {
    if (!st.alive || !inZone(st.x, st.y)) continue;
    if (getEnemyProfile(st).immuneCem) {
      resisted = true;
      continue;
    }
    const dist = Math.max(Math.abs(st.x - salvager.x), Math.abs(st.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker,
        defender: buildSporedSnapshot(st),
        launcher,
        ammo,
        distance: dist,
        coverPenalty: computeCover(next, salvager, st, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      next = removeSpored(next, st.id);
      destroyed++;
    } else if (res.hits > 0) {
      next = applySporedD100Result(next, st, res);
      next = logAppliedStatuses(next, getEnemyProfile(st).definite, res.appliedStatuses);
    }
  }
  for (const b of state.blips) {
    if (!b.alive || !inZone(b.x, b.y)) continue;
    const dist = Math.max(Math.abs(b.x - salvager.x), Math.abs(b.y - salvager.y));
    const res = resolveAttack(
      {
        kind: 'RANGED',
        attacker,
        defender: buildSporedSnapshot({}),
        launcher,
        ammo,
        distance: dist,
        coverPenalty: computeCover(next, salvager, b, { isArea: true }).penalty,
      },
      rng,
    );
    if (res.finalDefenderHP <= 0) {
      destroyed += b.count;
      next = removeBlip(next, b.id);
    }
  }
  next = appendEffect(next, { type: 'RADAR_PING', x: tx, y: ty, color: '#22d3ee' }, 700);
  next = withShake(next, 4, 260);
  next = appendLog(
    next,
    `⚡ ${salvager.name} déclenche une Décharge CEM${wholeSection ? ' sur la section' : ''} : ${destroyed} Sporulé(s) neutralisé(s).${
      resisted ? ' Un hôte insensible à la CEM résiste.' : ''
    }`,
    'tactic',
  );
  next = appendEvent(next, { kind: 'CEM_SURGE', salvagerId: salvager.id, kills: destroyed });
  if (destroyed > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds: destroyed > 0 ? ['CEM', 'SCREECH'] : ['CEM'] };
}
