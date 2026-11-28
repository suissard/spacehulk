import { getDirBetween, inBounds, isDoorClosedBetween } from './board';
import { canPassBetween, hasLineOfSight } from './pathfinding';
import { RULES } from './rules';
import { evaluateEndConditions } from './victory';
import type {
  BolterTracer,
  EngineDeps,
  GameState,
  LogTone,
  Marine,
  Point,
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

/** Nombre d'issues (sur 6^n) où le meilleur de `n` D6 vaut exactement `k`. */
function maxOfDiceCount(n: number, k: number): number {
  return k ** n - (k - 1) ** n;
}

function toPercent(p: number): number {
  return Math.round(p * 100);
}

/** Chance (%) qu'un Terminator remporte un corps-à-corps (égalité = combat indécis). */
export function getMeleeWinChance(
  marine: Pick<Marine, 'meleeBonus' | 'guard'>,
  forceGuard = false,
): number {
  const bonus = marine.meleeBonus || 0;
  const marineDice = forceGuard || marine.guard ? RULES.dice.guardMeleeDice : 1;
  const stealerDice = RULES.dice.stealerMeleeDice;
  let wins = 0;
  for (let m = 1; m <= 6; m++) {
    for (let s = 1; s <= 6; s++) {
      if (m + bonus > s) wins += maxOfDiceCount(marineDice, m) * maxOfDiceCount(stealerDice, s);
    }
  }
  return toPercent(wins / 6 ** (marineDice + stealerDice));
}

/** Seuil de touche du Fulgurant (Tir Soutenu = même cible sans autre action). */
export function getBolterHitThreshold(sustained: boolean): number {
  return sustained ? RULES.dice.sustainedHit : RULES.dice.bolterHit;
}

/** Chance (%) qu'un tir de Fulgurant touche. */
export function getBolterHitChance(sustained: boolean): number {
  const miss = (getBolterHitThreshold(sustained) - 1) / 6;
  return toPercent(1 - miss ** RULES.dice.bolterDice);
}

/** Un double (deux dés identiques) en État d'Alerte enraye le Fulgurant. */
export function isJamRoll(rolls: readonly number[]): boolean {
  return new Set(rolls).size < rolls.length;
}

/** Chance (%) qu'un tir d'Alerte touche sans s'enrayer. */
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

/** Chance (%) de calciner une figurine dans la zone du Lance-Flammes. */
export function getFlamerKillChance(): number {
  return toPercent((7 - RULES.dice.flamerKill) / 6);
}

/**
 * Cases embrasées par un tir de Lance-Flammes centré sur (tx, ty) : zone 3×3,
 * sans traverser les murs ni les portes fermées depuis la case centrale.
 * Utilisée à la fois par le tir et par l'aperçu au survol.
 */
export function getFlamerBlastTiles(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'fireTiles' | 'doors'>,
  tx: number,
  ty: number,
): Point[] {
  const tiles: Point[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const fx = tx + dx;
      const fy = ty + dy;
      if (!inBounds(state, fx, fy)) continue;
      if (state.grid[fy][fx] === 0) continue;
      if ((dx !== 0 || dy !== 0) && !canPassBetween(state, tx, ty, fx, fy)) continue;
      tiles.push({ x: fx, y: fy });
    }
  }
  return tiles;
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
 * Construit une rafale jaune de 5 balles de Fulgurant avec dispersion.
 * Si le tir échoue, les balles passent au-dessus/à côté du Genestealer jusqu'au mur.
 */
function buildBolterBurst(
  state: Pick<GameState, 'cols' | 'rows' | 'grid' | 'doors'>,
  marine: Pick<Marine, 'x' | 'y'>,
  target: Pick<Stealer, 'x' | 'y'>,
  hit: boolean,
  rng: () => number,
): BolterTracer[] {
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
    const baseJitter = (i - (count - 1) / 2) * 0.075 + (rng() - 0.5) * 0.14;

    if (hit) {
      const lateral = Math.max(-0.18, Math.min(0.18, baseJitter * 0.55));
      const depth = (rng() - 0.5) * 0.18;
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

  const rolls = rollDice(RULES.dice.bolterDice, rng);
  const shown = rolls.join(',');
  const sustained = !isOverwatch && marine.sustainedTarget === target.id;
  const needed = getBolterHitThreshold(sustained);
  const hit = rolls.some((r) => r >= needed);
  const jammed = isOverwatch && isJamRoll(rolls);

  const sounds: SoundId[] = [];
  let next: GameState = {
    ...state,
    marines: state.marines.map((u) => {
      if (u.id !== marineId) return u;
      return {
        ...u,
        ap: isOverwatch ? u.ap : u.ap - RULES.marineCosts.shoot,
        sustainedTarget: target.id,
        jammed: jammed ? true : u.jammed,
        overwatch: jammed ? false : u.overwatch,
      };
    }),
  };

  const burst = !jammed ? buildBolterBurst(state, marine, target, hit, rng) : [];

  next = appendEffect(
    next,
    {
      type: 'LASER',
      x1: marine.x,
      y1: marine.y,
      x2: target.x,
      y2: target.y,
      color: '#facc15',
      hit: hit && !jammed,
      burst,
    },
    340,
  );

  if (jammed) {
    sounds.push('JAM');
    next = withShake(next, 3, 180);
    next = appendLog(
      next,
      `⚠️ ${marine.name} (Alerte) : [${shown}] DOUBLE — ENRAYEMENT !`,
      'alert',
    );
    next = appendFloatingText(next, marine.x, marine.y, 'ENRAYÉ !', '#f59e0b');
  } else {
    sounds.push('BOLTER');
    if (!hit && burst.some((b) => b.hitWall)) {
      sounds.push('RICOCHET');
    }
  }

  if (hit && !jammed) {
    sounds.push('SCREECH');
    next = {
      ...next,
      stealers: next.stealers.map((s) => (s.id === target.id ? { ...s, alive: false } : s)),
      kills: next.kills + 1,
    };
    next = withShake(next, 5, 220);
    next = appendLog(
      next,
      `🎯 ${marine.name} ${isOverwatch ? '(Alerte)' : sustained ? '(Tir Soutenu)' : ''} abat un Xenos [${shown}] !`,
      'kill',
    );
    next = appendFloatingText(next, target.x, target.y, 'ÉLIMINÉ !', '#22c55e');
    next = evaluateEndConditions(next, { type: 'KILL' });
  } else if (!jammed) {
    next = appendLog(
      next,
      `• ${marine.name} manque sa cible [${shown}] (${needed}+ requis).`,
      'muted',
    );
    next = appendFloatingText(next, target.x, target.y, 'MANQUÉ', '#94a3b8');
  }

  return { state: next, sounds };
}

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

  if (!hasLineOfSight(state, marine.x, marine.y, marine.dir, tx, ty, RULES.flamerRange)) {
    return {
      state,
      sounds: [],
      toast: `Cible hors ligne de vue ou trop lointaine (max ${RULES.flamerRange} cases).`,
    };
  }

  const newAmmo = marine.ammo - 1;
  const sounds: SoundId[] = ['FLAMER'];
  const fireTiles = { ...state.fireTiles };
  const stealers = state.stealers.map((s) => ({ ...s }));
  const blips = state.blips.map((b) => ({ ...b }));

  let killed = 0;

  const blastTiles = getFlamerBlastTiles(state, tx, ty);
  for (const { x: fx, y: fy } of blastTiles) {
    fireTiles[`${fx},${fy}`] = true;

    for (const s of stealers) {
      if (s.alive && s.x === fx && s.y === fy && rollD6(rng) >= RULES.dice.flamerKill) {
        s.alive = false;
        killed++;
      }
    }
    for (const b of blips) {
      if (b.alive && b.x === fx && b.y === fy) {
        b.alive = false;
        killed += b.count;
      }
    }
  }

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) =>
      u.id === marineId
        ? {
            ...u,
            ap: u.ap - RULES.marineCosts.flamer,
            ammo: newAmmo,
          }
        : u,
    ),
    targetMode: null,
    fireTiles,
    stealers,
    blips,
    kills: state.kills + killed,
  };

  next = withShake(next, 7, 360);
  next = appendEffect(
    next,
    {
      type: 'FLAME_BURST',
      x1: marine.x,
      y1: marine.y,
      x2: tx,
      y2: ty,
    },
    520,
  );
  next = appendLog(
    next,
    `🔥 ${marine.name} embrase la zone (${tx},${ty}) ! ${killed} Xenos calciné(s).`,
    'fire',
  );
  next = appendFloatingText(next, tx, ty, '🔥 PURGE !', '#fb923c');

  next = evaluateEndConditions(next, { type: 'FLAME', marine, tiles: blastTiles });
  if (next.phase === 'GAMEOVER' && next.gameOver?.victory && !sounds.includes('SCREECH')) {
    sounds.push('SCREECH');
  }
  return { state: next, sounds, toast: null };
}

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

  const sounds: SoundId[] = ['MELEE'];
  let next = withShake(state, 5, 240);
  next = appendEffect(
    next,
    {
      type: 'MELEE_SLASH',
      x: (marine.x + stealer.x) / 2,
      y: (marine.y + stealer.y) / 2,
    },
    360,
  );

  const attackDir = getDirBetween(marine.x, marine.y, stealer.x, stealer.y);
  const isFront = attackDir === marine.dir;

  if (!marineAttacked && !isFront && !marine.guard) {
    const killed = killMarine(next, marine.id, 'massacré de flanc/dos au corps-à-corps !');
    return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
  }

  if (!isFront && marine.guard) {
    next = {
      ...next,
      marines: next.marines.map((u) => (u.id === marine.id ? { ...u, dir: attackDir } : u)),
    };
  }

  const marineDice = marine.guard ? RULES.dice.guardMeleeDice : 1;
  const mRoll = Math.max(...rollDice(marineDice, rng)) + marine.meleeBonus;

  const sRolls = rollDice(RULES.dice.stealerMeleeDice, rng);
  const sBest = Math.max(...sRolls);

  if (mRoll > sBest) {
    sounds.push('SCREECH');
    next = {
      ...next,
      stealers: next.stealers.map((s) => (s.id === stealer.id ? { ...s, alive: false } : s)),
      kills: next.kills + 1,
    };
    next = appendLog(
      next,
      `⚔️ CàC : ${marine.name} (${mRoll}) pulvérise le Genestealer (${sRolls.join(',')}) !`,
      'kill',
    );
    next = appendFloatingText(next, stealer.x, stealer.y, 'TUÉ !', '#22c55e');
    next = evaluateEndConditions(next, { type: 'KILL' });
  } else if (sBest > mRoll) {
    const killed = killMarine(
      next,
      marine.id,
      `déchiqueté au CàC (${mRoll} vs ${sRolls.join(',')}) !`,
    );
    return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
  } else {
    next = appendLog(
      next,
      `⚔️ CàC : Égalité (${mRoll} vs ${sBest}) — combat indécis !`,
      'warning',
    );
    next = appendFloatingText(next, marine.x, marine.y, 'ÉGALITÉ', '#f59e0b');
  }

  return { state: next, sounds };
}
