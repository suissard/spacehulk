import {
  getDirBetween,
  getDoorGroupKeys,
  getDoorGroupPrimaryKey,
  getEdgeKey,
  getSectionTiles,
  inBounds,
  isDoorClosedBetween,
  sameSection,
  setDoorState,
} from './board';
import { hasLineOfSight, isDirectlyInFront } from './pathfinding';
import { createRng, mixSeed } from './rng';
import { RULES } from './rules';
import { evaluateEndConditions } from './victory';
import type {
  BolterTracer,
  Direction,
  EngineDeps,
  GameState,
  LogTone,
  Marine,
  Point,
  RangedWeapon,
  SoundId,
  Stealer,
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

/** Arme de tir effective d'un Terminator (compatibilité : `isFlamer` sans `ranged`). */
export function getRangedWeapon(marine: Pick<Marine, 'ranged' | 'isFlamer'>): RangedWeapon {
  if (marine.ranged !== undefined) return marine.ranged;
  return marine.isFlamer ? 'HEAVY_FLAMER' : 'STORM_BOLTER';
}

/** Dés et seuil de touche d'une arme à tir direct (Fulgurant, Canon d'Assaut). */
export function getRangedProfile(weapon: RangedWeapon, sustained: boolean): RangedProfile {
  const d = RULES.dice;
  if (weapon === 'ASSAULT_CANNON') {
    return { dice: d.cannonDice, hit: sustained ? d.cannonSustainedHit : d.cannonHit };
  }
  return { dice: d.bolterDice, hit: sustained ? d.sustainedHit : d.bolterHit };
}

/** Seuil de touche du Fulgurant (Tir Soutenu = même cible sans autre action). */
export function getBolterHitThreshold(sustained: boolean): number {
  return getRangedProfile('STORM_BOLTER', sustained).hit;
}

/** Chance (%) qu'un tir touche au moins une fois (`minHits` : 2 contre le Genestealer Alpha). */
export function getRangedHitChance(
  weapon: RangedWeapon,
  sustained: boolean,
  minHits = 1,
): number {
  const { dice, hit } = getRangedProfile(weapon, sustained);
  const p = (7 - hit) / 6;
  let total = 0;
  for (let k = minHits; k <= dice; k++) total += binomial(dice, k) * p ** k * (1 - p) ** (dice - k);
  return toPercent(total);
}

function binomial(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

/** Chance (%) qu'un tir de Fulgurant touche. */
export function getBolterHitChance(sustained: boolean): number {
  return getRangedHitChance('STORM_BOLTER', sustained);
}

/** Un double (deux dés identiques) en État d'Alerte enraye le Fulgurant. */
export function isJamRoll(rolls: readonly number[]): boolean {
  return new Set(rolls).size < rolls.length;
}

/** Triple (trois dés identiques) : explosion d'un Canon d'Assaut déjà rechargé. */
export function isTripleRoll(rolls: readonly number[]): boolean {
  return rolls.length >= 3 && rolls.every((r) => r === rolls[0]);
}

/** Chance (%) qu'un tir d'Alerte au Fulgurant touche sans s'enrayer. */
export function getOverwatchHitChance(): number {
  const n = RULES.dice.bolterDice;
  const threshold = getBolterHitThreshold(false);
  let good = 0;
  for (let i = 0; i < 6 ** n; i++) {
    const rolls = Array.from({ length: n }, (_, d) => (Math.floor(i / 6 ** d) % 6) + 1);
    if (rolls.some((r) => r >= threshold) && !isJamRoll(rolls)) good++;
  }
  return toPercent(good / 6 ** n);
}

/** Chance (%) de calciner une figurine dans la section du Lance-Flammes. */
export function getFlamerKillChance(): number {
  return toPercent((7 - RULES.dice.flamerKill) / 6);
}

/**
 * Cases embrasées par un tir de Lance-Flammes visant (tx, ty) : toute la section de la case
 * (une section est bornée par les portes, la flamme ne les traverse donc pas).
 * Utilisée à la fois par le tir et par l'aperçu au survol.
 */
export function getFlamerBlastTiles(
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

/** Données d'un Terminator utiles au corps-à-corps. */
export type MeleeMarine = Pick<Marine, 'meleeBonus' | 'guard'> &
  Partial<Pick<Marine, 'melee' | 'psi'>>;

export interface MeleeContext {
  marine: MeleeMarine;
  /** Le Terminator est l'attaquant (sinon il se défend contre le Genestealer). */
  marineAttacks: boolean;
  /** Le Terminator fait face au Genestealer. */
  marineFront: boolean;
  /** Le Genestealer fait face au Terminator. */
  stealerFront: boolean;
  /** Le Genestealer est l'Alpha (Coup Puissant de face). */
  broodlord: boolean;
}

export type MeleeResult = 'MARINE_WINS' | 'STEALER_WINS' | 'DRAW' | 'DEFENDER_TURNS';

export interface MeleeResolution {
  result: MeleeResult;
  marineRolls: number[];
  stealerRolls: number[];
  marineScore: number;
  stealerScore: number;
  parried: boolean;
  guardReroll: boolean;
  psiSpent: number;
}

/** Nombre de dés et bonus du Terminator selon son arme et son orientation. */
export function getMarineMeleeProfile(
  marine: MeleeMarine,
  front: boolean,
): { dice: number; bonus: number } {
  if (!front) return { dice: 1, bonus: 0 };
  const w = marine.melee;
  const weaponBonus = w === 'LIGHTNING_CLAWS' || w === 'THUNDER_HAMMER' ? 1 : 0;
  return {
    dice: w === 'LIGHTNING_CLAWS' ? 2 : 1,
    bonus: (marine.meleeBonus || 0) + weaponBonus,
  };
}

function scoreStealer(rolls: readonly number[], broodlord: boolean, front: boolean): number {
  const best = Math.max(...rolls);
  return broodlord && front ? best + Math.min(...rolls) : best;
}

function meleeOutcome(ctx: MeleeContext, m: number, s: number): MeleeResult {
  if (ctx.marineAttacks) {
    if (m > s) return 'MARINE_WINS';
    if (!ctx.stealerFront) return 'DEFENDER_TURNS';
    return s > m ? 'STEALER_WINS' : 'DRAW';
  }
  if (s > m) return 'STEALER_WINS';
  if (!ctx.marineFront) return 'DEFENDER_TURNS';
  return m > s ? 'MARINE_WINS' : 'DRAW';
}

/**
 * Résout un corps-à-corps à partir des dés fournis (jets opposés, meilleur dé conservé).
 *  1. Épée Énergétique (de face) : force le Genestealer à relancer son meilleur dé ;
 *  2. Garde : relance du plus faible dé du Terminator s'il allait mourir (résultat définitif) ;
 *  3. Hache de Force (de face) : Points Psi ajoutés au score, au plus juste, pour l'emporter.
 * `draw` fournit les dés de relance à la demande (l'ordre de consommation fait partie de la règle).
 */
export function computeMelee(
  ctx: MeleeContext,
  marineRolls: number[],
  stealerRolls: number[],
  draw: () => number,
): MeleeResolution {
  const { bonus } = getMarineMeleeProfile(ctx.marine, ctx.marineFront);
  const mRolls = [...marineRolls];
  const sRolls = [...stealerRolls];
  let m = Math.max(...mRolls) + bonus;
  let s = scoreStealer(sRolls, ctx.broodlord, ctx.stealerFront);

  let parried = false;
  if (ctx.marine.melee === 'POWER_SWORD' && ctx.marineFront && meleeOutcome(ctx, m, s) !== 'MARINE_WINS') {
    const idx = sRolls.indexOf(Math.max(...sRolls));
    sRolls[idx] = draw();
    s = scoreStealer(sRolls, ctx.broodlord, ctx.stealerFront);
    parried = true;
  }

  let guardReroll = false;
  if (ctx.marine.guard && meleeOutcome(ctx, m, s) === 'STEALER_WINS') {
    const idx = mRolls.indexOf(Math.min(...mRolls));
    mRolls[idx] = draw();
    m = Math.max(...mRolls) + bonus;
    guardReroll = true;
  }

  let psiSpent = 0;
  if (ctx.marine.melee === 'FORCE_AXE' && ctx.marineFront && meleeOutcome(ctx, m, s) !== 'MARINE_WINS') {
    const need = s - m + 1;
    if (need <= Math.min(ctx.marine.psi ?? 0, RULES.forceAxeAutoMax)) {
      m += need;
      psiSpent = need;
    }
  }

  return {
    result: meleeOutcome(ctx, m, s),
    marineRolls: mRolls,
    stealerRolls: sRolls,
    marineScore: m,
    stealerScore: s,
    parried,
    guardReroll,
    psiSpent,
  };
}

/** Nombre de dés lancés par le Genestealer (Bouclier Tempête : un dé de moins de face). */
export function getStealerMeleeDice(ctx: Pick<MeleeContext, 'marine' | 'marineAttacks' | 'marineFront'>): number {
  const shield = ctx.marine.melee === 'THUNDER_HAMMER' && ctx.marineFront && !ctx.marineAttacks;
  return RULES.dice.stealerMeleeDice - (shield ? 1 : 0);
}

const meleeChanceMemo = new Map<string, { win: number; lose: number }>();

/**
 * Probabilité exacte (%) de chaque issue, par énumération complète des dés (relances comprises).
 */
export function getMeleeOdds(ctx: MeleeContext): { win: number; lose: number } {
  const key = JSON.stringify([
    ctx.marine.meleeBonus,
    ctx.marine.guard,
    ctx.marine.melee ?? null,
    Math.min(ctx.marine.psi ?? 0, RULES.forceAxeAutoMax),
    ctx.marineAttacks,
    ctx.marineFront,
    ctx.stealerFront,
    ctx.broodlord,
  ]);
  const cached = meleeChanceMemo.get(key);
  if (cached) return cached;
  const mDice = getMarineMeleeProfile(ctx.marine, ctx.marineFront).dice;
  const sDice = getStealerMeleeDice(ctx);
  // Dés de relance réellement possibles (parade, Garde) : énumération au plus juste.
  const extraDraws =
    (ctx.marine.melee === 'POWER_SWORD' && ctx.marineFront ? 1 : 0) + (ctx.marine.guard ? 1 : 0);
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
    if (res.result === 'MARINE_WINS') win++;
    else if (res.result === 'STEALER_WINS') lose++;
  }
  const odds = { win: toPercent(win / total), lose: toPercent(lose / total) };
  meleeChanceMemo.set(key, odds);
  return odds;
}

/**
 * Chance (%) qu'un Terminator remporte un assaut frontal contre un Genestealer qui lui fait face
 * (égalité = combat indécis). `forceGuard` : aperçu de la Position de Garde.
 */
export function getMeleeWinChance(marine: MeleeMarine, forceGuard = false): number {
  return getMeleeOdds({
    marine: { ...marine, guard: forceGuard || marine.guard },
    marineAttacks: true,
    marineFront: true,
    stealerFront: true,
    broodlord: false,
  }).win;
}

/** Chance (%) qu'un Terminator survive à une attaque de face d'un Genestealer. */
export function getMeleeSurvivalChance(marine: MeleeMarine, forceGuard = false): number {
  return (
    100 -
    getMeleeOdds({
      marine: { ...marine, guard: forceGuard || marine.guard },
      marineAttacks: false,
      marineFront: true,
      stealerFront: true,
      broodlord: false,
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

/** Conservé ici pour compatibilité : la fin de partie vit dans `victory/`. */
export { triggerGameOver } from './victory';

export function killMarine(
  state: GameState,
  marineId: string,
  reason: string,
): { state: GameState; sounds: SoundId[] } {
  const marine = state.marines.find((u) => u.id === marineId);
  if (!marine || !marine.alive) return { state, sounds: [] };

  const sounds: SoundId[] = ['SCREECH'];
  const droppedCat = marine.hasCat;
  const marines = state.marines.map((u) =>
    u.id === marineId ? { ...u, alive: false, hasCat: false } : u,
  );

  let next: GameState = {
    ...state,
    marines,
    catPos: droppedCat ? { x: marine.x, y: marine.y } : state.catPos,
  };

  next = appendLog(next, `☠️ ${marine.name} est ${reason}`, 'death');
  next = appendFloatingText(next, marine.x, marine.y, '☠️ MORT', '#ef4444');

  if (droppedCat) {
    next = appendLog(
      next,
      `⚠️ Le C.A.T. est tombé au sol en (${marine.x},${marine.y}) !`,
      'objective',
    );
  }

  next = evaluateEndConditions(next, { type: 'MARINE_DEATH', marine });
  if (next.phase === 'GAMEOVER') return { state: next, sounds };

  const aliveMarines = next.marines.filter((u) => u.alive);

  if (next.selectedMarineId === marineId) {
    next = {
      ...next,
      selectedMarineId: aliveMarines[0].id,
    };
  }

  return { state: next, sounds };
}

/**
 * Trace une balle perdue depuis `(sx, sy)` selon l'angle `angle` jusqu'au premier mur,
 * bord de carte ou porte fermée (ou `maxDist` en couloir ouvert).
 */
function traceBulletRay(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'>,
  sx: number,
  sy: number,
  angle: number,
  maxDist = RULES.bolterRange,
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
  marine: Pick<Marine, 'x' | 'y'>,
  target: Pick<Stealer, 'x' | 'y'>,
  hit: boolean,
): () => number {
  const s1 = mixSeed(marine.x * 97 + marine.y * 389, target.x * 193 + target.y * 769);
  const s2 = mixSeed(s1, (state.nextLogId << 1) | (hit ? 1 : 0));
  const localRng = createRng(s2);
  return () => localRng.next();
}

/**
 * Construit une rafale jaune de 5 balles de Fulgurant avec dispersion.
 * Si le tir échoue, les balles passent au-dessus/à côté du Genestealer jusqu'au mur.
 */
function buildBolterBurst(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors' | 'nextLogId'>,
  marine: Pick<Marine, 'x' | 'y'>,
  target: Pick<Stealer, 'x' | 'y'>,
  hit: boolean,
): BolterTracer[] {
  const fxRng = createCosmeticBurstRng(state, marine, target, hit);
  const sx = marine.x + 0.5;
  const sy = marine.y + 0.5;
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

  const count = 5;
  const burst: BolterTracer[] = [];

  for (let i = 0; i < count; i++) {
    const delay = i * 0.08;
    const baseJitter = (i - (count - 1) / 2) * 0.075 + (fxRng() - 0.5) * 0.14;

    if (hit) {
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
      // puis poursuite du trajet jusqu'au premier mur ou porte fermée.
      const lateral = Math.max(-0.34, Math.min(0.34, baseJitter));
      const passX = tx + px * lateral;
      const passY = ty + py * lateral;
      const angle = Math.atan2(passY - sy, passX - sx);
      const traced = traceBulletRay(state, sx, sy, angle, RULES.bolterRange);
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

/** Retire un Genestealer du plateau et incrémente le compteur d'éliminations. */
function removeStealer(state: GameState, stealerId: string): GameState {
  return {
    ...state,
    stealers: state.stealers.map((s) => (s.id === stealerId ? { ...s, alive: false } : s)),
    kills: state.kills + 1,
  };
}

/** Détruit un Blip (sa valeur cachée compte dans les éliminations). */
function removeBlip(state: GameState, blipId: string): GameState {
  const blip = state.blips.find((b) => b.id === blipId);
  return {
    ...state,
    blips: state.blips.map((b) => (b.id === blipId ? { ...b, alive: false } : b)),
    kills: state.kills + (blip?.count ?? 0),
  };
}

function stealerLabel(st: Pick<Stealer, 'broodlord'>): string {
  return st.broodlord ? "le Genestealer Alpha" : 'un Xenos';
}

/**
 * Tir direct d'un Terminator (Fulgurant ou Canon d'Assaut) sur un Genestealer.
 * Les PA sont payés par l'appelant ; ce module ne gère que la résolution.
 *  - une touche par dé atteignant le seuil, deux touches simultanées contre l'Alpha ;
 *  - Tir Soutenu : bonus si la cible est celle du tir précédent (aussi en Alerte) ;
 *  - Fulgurant en Alerte : un double enraye l'arme après résolution (un double 6 tue puis enraye) ;
 *  - Canon d'Assaut rechargé : un triple fait exploser l'arme.
 */
export function fireBolterAt(
  state: GameState,
  marineId: string,
  targetId: string,
  isOverwatch: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  const target = state.stealers.find((s) => s.id === targetId && s.alive);
  if (!marine || !target) return { state, sounds: [] };
  const weapon = getRangedWeapon(marine);
  if (weapon !== 'STORM_BOLTER' && weapon !== 'ASSAULT_CANNON') return { state, sounds: [] };
  const cannon = weapon === 'ASSAULT_CANNON';

  const sustained = marine.sustainedTarget === target.id;
  const { dice, hit } = getRangedProfile(weapon, sustained);
  const rolls = rollDice(dice, rng);
  const shown = rolls.join(',');

  if (cannon && marine.reloaded && isTripleRoll(rolls)) {
    const spent: GameState = {
      ...state,
      marines: state.marines.map((u) =>
        u.id === marineId ? { ...u, ammo: Math.max(0, u.ammo - 1) } : u,
      ),
    };
    const logged = appendLog(
      spent,
      `💥 ${marine.name} : [${shown}] TRIPLE — le Canon d'Assaut surchauffe et explose !`,
      'danger',
    );
    return explodeAssaultCannon(logged, marineId, deps);
  }

  const hits = rolls.filter((r) => r >= hit).length;
  const needed = target.broodlord ? 2 : 1;
  const killed = hits >= needed;
  const jammed = !cannon && isOverwatch && isJamRoll(rolls);

  const sounds: SoundId[] = [cannon ? 'CANNON' : 'BOLTER'];
  let next: GameState = {
    ...state,
    marines: state.marines.map((u) => {
      if (u.id !== marineId) return u;
      return {
        ...u,
        sustainedTarget: killed ? null : target.id,
        jammed: jammed ? true : u.jammed,
        ammo: cannon ? Math.max(0, u.ammo - 1) : u.ammo,
      };
    }),
  };

  const burst = buildBolterBurst(state, marine, target, killed);
  next = appendEffect(
    next,
    {
      type: 'LASER',
      x1: marine.x,
      y1: marine.y,
      x2: target.x,
      y2: target.y,
      color: cannon ? '#38bdf8' : '#facc15',
      hit: killed,
      burst,
    },
    340,
  );
  if (!killed && burst.some((b) => b.hitWall)) sounds.push('RICOCHET');

  const tag = isOverwatch ? ' (Alerte)' : sustained ? ' (Tir Soutenu)' : '';
  if (killed) {
    sounds.push('SCREECH');
    next = removeStealer(next, target.id);
    next = withShake(next, 5, 220);
    next = appendLog(next, `🎯 ${marine.name}${tag} abat ${stealerLabel(target)} [${shown}] !`, 'kill');
    next = appendEffect(next, { type: 'KILL_BURST', x: target.x, y: target.y, color: '#a3e635' }, 620);
    next = appendFloatingText(next, target.x, target.y, 'ÉLIMINÉ !', '#22c55e');
  } else if (hits > 0) {
    next = appendLog(
      next,
      `• ${marine.name}${tag} touche l'Alpha une seule fois [${shown}] — il faut 2 touches simultanées.`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, '1 TOUCHE', '#fbbf24');
  } else {
    next = appendLog(
      next,
      `• ${marine.name}${tag} manque sa cible [${shown}] (${hit}+ requis).`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, 'MANQUÉ', '#94a3b8');
  }

  if (jammed) {
    sounds.push('JAM');
    next = withShake(next, 3, 180);
    next = appendLog(next, `⚠️ ${marine.name} (Alerte) : [${shown}] DOUBLE — ENRAYEMENT !`, 'alert');
    next = appendFloatingText(next, marine.x, marine.y, 'ENRAYÉ !', '#f59e0b');
  }

  if (killed) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds };
}

/**
 * Explosion du Canon d'Assaut : le porteur est tué, puis chaque figurine, Blip et porte de
 * sa section est détruit sur 4+ (un D6 par élément, dans l'ordre Terminators, Genestealers,
 * Blips, portes).
 */
export function explodeAssaultCannon(
  state: GameState,
  marineId: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  if (!marine) return { state, sounds: [] };
  const sounds: SoundId[] = ['EXPLOSION'];
  let next = withShake(state, 9, 420);
  next = appendEffect(next, { type: 'FLAME_BURST', x1: marine.x, y1: marine.y, x2: marine.x, y2: marine.y }, 520);
  const inSection = (x: number, y: number) => sameSection(next, marine.x, marine.y, x, y);
  const threshold = RULES.dice.cannonExplosion;

  const victims = state.marines.filter((u) => u.alive && u.id !== marineId && inSection(u.x, u.y));
  const stealers = state.stealers.filter((s) => s.alive && inSection(s.x, s.y));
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

  const killed = killMarine(next, marineId, 'pulvérisé par l’explosion de son Canon d’Assaut !');
  next = killed.state;
  sounds.push(...killed.sounds);

  for (const v of victims) {
    if (rollD6(rng) >= threshold && next.phase !== 'GAMEOVER') {
      const res = killMarine(next, v.id, "emporté par l'explosion !");
      next = res.state;
      sounds.push(...res.sounds);
    }
  }
  for (const st of stealers) {
    if (rollD6(rng) >= threshold) next = removeStealer(next, st.id);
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
 * Tir de Lance-Flammes Lourd visant la case (tx, ty), en ligne de vue à 12 cases au plus :
 * toute la section s'embrase jusqu'à la fin du tour. Chaque figurine ou Blip de la section
 * (Terminators compris) est détruit sur 2+ ; l'Alpha, qui ne subit qu'une touche, est épargné.
 */
export function fireFlamerAt(
  state: GameState,
  marineId: string,
  tx: number,
  ty: number,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[]; toast: string | null } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  if (!marine) return { state, sounds: [], toast: null };

  const check = checkFlamerTarget(state, marine, tx, ty);
  if (check) return { state, sounds: [], toast: check };

  const blastTiles = getFlamerBlastTiles(state, tx, ty);
  const inBlast = (x: number, y: number) => blastTiles.some((t) => t.x === x && t.y === y);
  const sounds: SoundId[] = ['FLAMER'];
  const fireTiles = { ...state.fireTiles };
  for (const t of blastTiles) fireTiles[`${t.x},${t.y}`] = true;

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) => (u.id === marineId ? { ...u, ammo: u.ammo - 1 } : u)),
    targetMode: null,
    fireTiles,
  };

  let burned = 0;
  let spared = 0;
  for (const st of state.stealers) {
    if (!st.alive || !inBlast(st.x, st.y)) continue;
    if (st.broodlord) {
      spared++;
      continue;
    }
    if (rollD6(rng) >= RULES.dice.flamerKill) {
      next = removeStealer(next, st.id);
      next = appendEffect(next, { type: 'KILL_BURST', x: st.x, y: st.y, color: '#fb923c' }, 620);
      burned++;
    }
  }
  for (const b of state.blips) {
    if (!b.alive || !inBlast(b.x, b.y)) continue;
    if (rollD6(rng) >= RULES.dice.flamerKill) {
      burned += b.count;
      next = removeBlip(next, b.id);
    }
  }
  for (const ally of state.marines) {
    if (!ally.alive || ally.id === marineId || !inBlast(ally.x, ally.y)) continue;
    if (rollD6(rng) >= RULES.dice.flamerKill && next.phase !== 'GAMEOVER') {
      const res = killMarine(next, ally.id, 'calciné par le prométhium de son frère !');
      next = res.state;
      sounds.push(...res.sounds);
    }
  }

  next = withShake(next, 7, 360);
  next = appendEffect(next, { type: 'FLAME_BURST', x1: marine.x, y1: marine.y, x2: tx, y2: ty }, 520);
  next = appendLog(
    next,
    `🔥 ${marine.name} embrase la section (${blastTiles.length} cases) ! ${burned} Xenos calciné(s).${
      spared ? " L'Alpha traverse les flammes." : ''
    }`,
    'fire',
  );
  next = appendFloatingText(next, tx, ty, '🔥 PURGE !', '#fb923c');

  next = evaluateEndConditions(next, { type: 'FLAME', marine, tiles: blastTiles });
  if (burned > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  if (next.phase === 'GAMEOVER' && next.gameOver?.victory && !sounds.includes('SCREECH')) {
    sounds.push('SCREECH');
  }
  return { state: next, sounds, toast: null };
}

/** Raison pour laquelle (tx, ty) n'est pas une cible valide du Lance-Flammes, sinon null. */
export function checkFlamerTarget(
  state: GameState,
  marine: Marine,
  tx: number,
  ty: number,
): string | null {
  if (!hasLineOfSight(state, marine.x, marine.y, marine.dir, tx, ty, RULES.flamerRange)) {
    return `Cible hors ligne de vue ou trop lointaine (max ${RULES.flamerRange} cases).`;
  }
  if (sameSection(state, marine.x, marine.y, tx, ty)) {
    return 'Impossible d’embraser la section où se trouve le Lance-Flammes.';
  }
  return null;
}

/**
 * Corps-à-corps entre un Terminator et un Genestealer (jets opposés, voir `computeMelee`).
 * Attaquant > défenseur : défenseur tué. Défenseur de face > attaquant : attaquant tué.
 * Défenseur de flanc/dos qui tient (≥) : personne ne meurt, il pivote face à l'attaquant.
 */
export function resolveCloseAssault(
  state: GameState,
  marineId: string,
  stealerId: string,
  marineAttacked: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  const stealer = state.stealers.find((s) => s.id === stealerId && s.alive);
  if (!marine || !stealer) return { state, sounds: [] };

  const ctx: MeleeContext = {
    marine,
    marineAttacks: marineAttacked,
    marineFront: isDirectlyInFront(state, marine.x, marine.y, marine.dir, stealer.x, stealer.y),
    stealerFront: isDirectlyInFront(state, stealer.x, stealer.y, stealer.dir, marine.x, marine.y),
    broodlord: Boolean(stealer.broodlord),
  };

  const mDice = getMarineMeleeProfile(marine, ctx.marineFront).dice;
  const mRolls = rollDice(mDice, rng);
  const sRolls = rollDice(getStealerMeleeDice(ctx), rng);
  const res = computeMelee(ctx, mRolls, sRolls, () => rollD6(rng));

  const sounds: SoundId[] = ['MELEE'];
  let next = withShake(state, 5, 240);
  next = appendEffect(
    next,
    { type: 'MELEE_SLASH', x: (marine.x + stealer.x) / 2, y: (marine.y + stealer.y) / 2 },
    360,
  );
  if (res.psiSpent > 0) {
    next = {
      ...next,
      marines: next.marines.map((u) =>
        u.id === marine.id ? { ...u, psi: Math.max(0, (u.psi ?? 0) - res.psiSpent) } : u,
      ),
    };
  }

  const details = [
    res.parried ? 'parade' : '',
    res.guardReroll ? 'relance de Garde' : '',
    res.psiSpent ? `Hache de Force +${res.psiSpent}` : '',
  ]
    .filter(Boolean)
    .join(', ');
  const score = `${res.marineScore} vs ${res.stealerScore} [${res.stealerRolls.join(',')}]${
    details ? ` (${details})` : ''
  }`;
  const foe = stealer.broodlord ? "l'Alpha" : 'le Genestealer';

  switch (res.result) {
    case 'MARINE_WINS':
      sounds.push('SCREECH');
      next = removeStealer(next, stealer.id);
      next = appendLog(next, `⚔️ CàC : ${marine.name} pulvérise ${foe} — ${score}.`, 'kill');
      next = appendEffect(next, { type: 'KILL_BURST', x: stealer.x, y: stealer.y, color: '#a3e635' }, 620);
      next = appendFloatingText(next, stealer.x, stealer.y, 'TUÉ !', '#22c55e');
      next = evaluateEndConditions(next, { type: 'KILL' });
      return { state: next, sounds };
    case 'STEALER_WINS': {
      const killed = killMarine(next, marine.id, `déchiqueté au CàC — ${score} !`);
      return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
    }
    case 'DRAW':
      next = appendLog(next, `⚔️ CàC : égalité — ${score}, combat indécis.`, 'warning');
      next = appendFloatingText(next, marine.x, marine.y, 'ÉGALITÉ', '#f59e0b');
      return { state: next, sounds };
    case 'DEFENDER_TURNS': {
      if (marineAttacked) {
        const dir = getDirBetween(stealer.x, stealer.y, marine.x, marine.y);
        next = {
          ...next,
          stealers: next.stealers.map((s) => (s.id === stealer.id ? { ...s, dir } : s)),
        };
        next = appendLog(next, `⚔️ CàC : ${foe} encaisse de flanc et se retourne — ${score}.`, 'warning');
      } else {
        const dir = getDirBetween(marine.x, marine.y, stealer.x, stealer.y);
        next = {
          ...next,
          marines: next.marines.map((u) => (u.id === marine.id ? { ...u, dir } : u)),
        };
        next = appendLog(
          next,
          `⚔️ CàC : ${marine.name} tient bon de flanc et pivote face à l'ennemi — ${score}.`,
          'warning',
        );
      }
      next = appendFloatingText(next, marine.x, marine.y, 'TIENT BON', '#f59e0b');
      return { state: next, sounds };
    }
  }
}

/**
 * Attaque d'une porte fermée devant le Terminator : détruite sur un 6 naturel,
 * automatiquement avec un Poing Tronçonneur.
 */
export function attackDoor(
  state: GameState,
  marineId: string,
  doorKey: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  const door = state.doors[doorKey];
  if (!marine || !door) return { state, sounds: [] };
  const chainfist = marine.melee === 'CHAINFIST';
  const roll = chainfist ? RULES.dice.doorAttack : rollD6(rng);
  const destroyed = roll >= RULES.dice.doorAttack;
  let next: GameState = destroyed
    ? { ...state, doors: setDoorState(state.doors, doorKey, { open: true, destroyed: true }) }
    : state;
  next = appendLog(
    next,
    destroyed
      ? `🪓 ${marine.name} ${chainfist ? 'découpe' : 'enfonce'} la porte blindée${chainfist ? '' : ` [${roll}]`} !`
      : `• ${marine.name} frappe la porte sans l'enfoncer [${roll}] (6 requis).`,
    destroyed ? 'door' : 'muted',
  );
  return { state: withShake(next, destroyed ? 4 : 2, 200), sounds: ['MELEE'] };
}

/**
 * Tempête Psychique de l'Archiviste (Points Psi payés par l'appelant) : cible unique
 * (Genestealer ou Blip, détruit sur 2+) ou section entière (chacun détruit sur 4+).
 * L'Alpha y est totalement immunisé (Résistance Mentale).
 */
export function resolvePsychicStorm(
  state: GameState,
  marineId: string,
  tx: number,
  ty: number,
  wholeSection: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  if (!marine) return { state, sounds: [] };
  const threshold = wholeSection ? RULES.dice.stormSection : RULES.dice.stormSingle;
  const inZone = (x: number, y: number) =>
    wholeSection ? sameSection(state, tx, ty, x, y) : x === tx && y === ty;

  let next = state;
  let destroyed = 0;
  let resisted = false;
  for (const st of state.stealers) {
    if (!st.alive || !inZone(st.x, st.y)) continue;
    if (st.broodlord) {
      resisted = true;
      continue;
    }
    if (rollD6(rng) >= threshold) {
      next = removeStealer(next, st.id);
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
  next = appendEffect(next, { type: 'RADAR_PING', x: tx, y: ty, color: '#a78bfa' }, 700);
  next = withShake(next, 4, 260);
  next = appendLog(
    next,
    `🌀 ${marine.name} déchaîne une Tempête Psychique${wholeSection ? ' sur la section' : ''} : ${destroyed} Xenos détruit(s).${
      resisted ? " L'Alpha y résiste." : ''
    }`,
    'tactic',
  );
  if (destroyed > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds: destroyed > 0 ? ['PSI', 'SCREECH'] : ['PSI'] };
}

/** Toutes les clés de porte ayant une extrémité dans la section de (x, y). */
export function getSectionDoorKeys(state: GameState, x: number, y: number): string[] {
  return Object.values(state.doors)
    .filter((d) => sameSection(state, x, y, d.x1, d.y1) || sameSection(state, x, y, d.x2, d.y2))
    .map((d) => getEdgeKey(d.x1, d.y1, d.x2, d.y2));
}

/** Orientation de (x1, y1) vers (x2, y2), exposée pour le moteur. */
export function faceToward(x1: number, y1: number, x2: number, y2: number): Direction {
  return getDirBetween(x1, y1, x2, y2);
}
