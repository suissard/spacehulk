import { getDirBetween, inBounds } from './board';
import { canPassBetween, hasLineOfSight } from './pathfinding';
import type { EngineDeps, GameState, Marine, SoundId, VisualEffect } from './types';

export function rollD6(rng: () => number = Math.random): number {
  return Math.floor(rng() * 6) + 1;
}

export function getMeleeWinChance(
  marine: Pick<Marine, 'meleeBonus' | 'guard'>,
  forceGuard = false,
): number {
  const bonus = marine.meleeBonus || 0;
  const useGuard = forceGuard || marine.guard;
  // Distribution exacte du maximum de 3D6 (216 issues)
  const sDist = [0, 1, 7, 19, 37, 61, 91];
  let wins = 0;
  let total = 0;
  if (useGuard) {
    for (let m1 = 1; m1 <= 6; m1++) {
      for (let m2 = 1; m2 <= 6; m2++) {
        const mBest = Math.max(m1, m2) + bonus;
        for (let s = 1; s <= 6; s++) {
          total += sDist[s];
          if (mBest > s) wins += sDist[s];
        }
      }
    }
  } else {
    for (let m1 = 1; m1 <= 6; m1++) {
      const mVal = m1 + bonus;
      for (let s = 1; s <= 6; s++) {
        total += sDist[s];
        if (mVal > s) wins += sDist[s];
      }
    }
  }
  return Math.round((wins / total) * 100);
}

export function appendLog(
  state: GameState,
  msg: string,
  colorClass = 'text-slate-300',
): GameState {
  const entry = { id: state.nextLogId, msg, colorClass };
  const logs = [entry, ...state.logs].slice(0, 50);
  return {
    ...state,
    logs,
    nextLogId: state.nextLogId + 1,
  };
}

export function appendEffect(state: GameState, effect: VisualEffect): GameState {
  return {
    ...state,
    effects: [...state.effects, effect],
  };
}

export function appendFloatingText(
  state: GameState,
  x: number,
  y: number,
  text: string,
  color: string,
  now: number,
): GameState {
  return appendEffect(state, {
    type: 'TEXT',
    x,
    y,
    text,
    color,
    start: now,
    expires: now + 950,
  });
}

export function withShake(
  state: GameState,
  intensity = 4,
  duration = 220,
  now = Date.now(),
): GameState {
  return {
    ...state,
    shakeIntensity: Math.max(state.shakeIntensity, intensity),
    shakeUntil: Math.max(state.shakeUntil, now + duration),
  };
}

export function triggerGameOver(
  state: GameState,
  victory: boolean,
  message: string,
): GameState {
  return {
    ...state,
    phase: 'GAMEOVER',
    isAnimating: false,
    targetMode: null,
    ai: null,
    gameOver: { victory, message },
  };
}

export function checkVictory(state: GameState): GameState {
  if (state.phase === 'GAMEOVER') return state;
  const m = state.mission;
  if (m.winType === 'KILL_COUNT' && state.kills >= m.winTarget) {
    return triggerGameOver(
      state,
      true,
      `Objectif d'extermination atteint ! ${state.kills} Genestealers éliminés.`,
    );
  }
  if (m.winType === 'CAT_RETRIEVAL') {
    const carrier = state.marines.find(
      (u) => u.alive && u.hasCat && state.grid[u.y][u.x] === 4,
    );
    if (carrier) {
      return triggerGameOver(
        state,
        true,
        `${carrier.name} a ramené le C.A.T. en sécurité dans la zone d'extraction !`,
      );
    }
  }
  return state;
}

export function killMarine(
  state: GameState,
  marineId: string,
  reason: string,
  now = Date.now(),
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

  next = appendLog(next, `☠️ ${marine.name} est ${reason}`, 'text-red-500 font-bold');
  next = appendFloatingText(next, marine.x, marine.y, '☠️ MORT', '#ef4444', now);

  if (droppedCat) {
    next = appendLog(
      next,
      `⚠️ Le C.A.T. est tombé au sol en (${marine.x},${marine.y}) !`,
      'text-cyan-400 font-bold',
    );
  }

  const aliveMarines = next.marines.filter((u) => u.alive);
  if (aliveMarines.length === 0) {
    next = triggerGameOver(
      next,
      false,
      "Toute l'escouade Blood Angels a été anéantie dans les entrailles du Space Hulk.",
    );
    return { state: next, sounds };
  }

  if (next.mission.winType === 'PURGE_ROOM' && marine.isFlamer) {
    next = triggerGameOver(
      next,
      false,
      `${marine.name} est tombé ! Sans Lance-Flammes Lourd, la Salle de Contrôle ne peut plus être purgée.`,
    );
    return { state: next, sounds };
  }

  if (next.selectedMarineId === marineId) {
    next = {
      ...next,
      selectedMarineId: aliveMarines[0].id,
    };
  }

  return { state: next, sounds };
}

export function fireBolterAt(
  state: GameState,
  marineId: string,
  targetId: string,
  isOverwatch: boolean,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const now = deps.now ?? Date.now();
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  const target = state.stealers.find((s) => s.id === targetId && s.alive);
  if (!marine || !target) return { state, sounds: [] };

  const d1 = rollD6(rng);
  const d2 = rollD6(rng);
  const sustained = !isOverwatch && marine.sustainedTarget === target.id;
  const needed = sustained ? 5 : 6;
  const hit = d1 >= needed || d2 >= needed;
  const jammed = isOverwatch && d1 === d2;

  const sounds: SoundId[] = [];
  let next: GameState = {
    ...state,
    marines: state.marines.map((u) => {
      if (u.id !== marineId) return u;
      return {
        ...u,
        ap: isOverwatch ? u.ap : u.ap - 1,
        sustainedTarget: target.id,
        jammed: jammed ? true : u.jammed,
        overwatch: jammed ? false : u.overwatch,
      };
    }),
  };

  next = appendEffect(next, {
    type: 'LASER',
    x1: marine.x,
    y1: marine.y,
    x2: target.x,
    y2: target.y,
    color: isOverwatch ? '#f59e0b' : '#ef4444',
    hit: hit && !jammed,
    start: now,
    expires: now + 340,
  });

  if (jammed) {
    sounds.push('JAM');
    next = withShake(next, 3, 180, now);
    next = appendLog(
      next,
      `⚠️ ${marine.name} (Alerte) : [${d1},${d2}] DOUBLE — ENRAYEMENT !`,
      'text-amber-400 font-bold',
    );
    next = appendFloatingText(next, marine.x, marine.y, 'ENRAYÉ !', '#f59e0b', now);
  } else {
    sounds.push('BOLTER');
  }

  if (hit && !jammed) {
    sounds.push('SCREECH');
    next = {
      ...next,
      stealers: next.stealers.map((s) => (s.id === target.id ? { ...s, alive: false } : s)),
      kills: next.kills + 1,
    };
    next = withShake(next, 5, 220, now);
    next = appendLog(
      next,
      `🎯 ${marine.name} ${isOverwatch ? '(Alerte)' : sustained ? '(Tir Soutenu)' : ''} abat un Xenos [${d1},${d2}] !`,
      'text-emerald-400 font-bold',
    );
    next = appendFloatingText(next, target.x, target.y, 'ÉLIMINÉ !', '#22c55e', now);
    next = checkVictory(next);
  } else if (!jammed) {
    next = appendLog(
      next,
      `• ${marine.name} manque sa cible [${d1},${d2}] (${needed}+ requis).`,
      'text-slate-400',
    );
    next = appendFloatingText(next, target.x, target.y, 'MANQUÉ', '#94a3b8', now);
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
  const now = deps.now ?? Date.now();
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  if (!marine) return { state, sounds: [], toast: null };

  if (!hasLineOfSight(state, marine.x, marine.y, marine.dir, tx, ty, 12)) {
    return {
      state,
      sounds: [],
      toast: 'Cible hors ligne de vue ou trop lointaine (max 12 cases).',
    };
  }

  const newAmmo = marine.ammo - 1;
  const sounds: SoundId[] = ['FLAMER'];
  const fireTiles = { ...state.fireTiles };
  const stealers = state.stealers.map((s) => ({ ...s }));
  const blips = state.blips.map((b) => ({ ...b }));

  let killed = 0;
  let purgedControlRoom = false;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const fx = tx + dx;
      const fy = ty + dy;
      if (!inBounds(state, fx, fy)) continue;
      const tile = state.grid[fy][fx];
      if (tile === 0) continue;
      if ((dx !== 0 || dy !== 0) && !canPassBetween(state, tx, ty, fx, fy)) continue;

      fireTiles[`${fx},${fy}`] = true;
      if (tile === 3) purgedControlRoom = true;

      for (const s of stealers) {
        if (s.alive && s.x === fx && s.y === fy && rollD6(rng) >= 2) {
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
  }

  let next: GameState = {
    ...state,
    marines: state.marines.map((u) =>
      u.id === marineId
        ? {
            ...u,
            ap: u.ap - 2,
            ammo: newAmmo,
            weapon: `Lance-Flammes (${newAmmo})`,
          }
        : u,
    ),
    targetMode: null,
    fireTiles,
    stealers,
    blips,
    kills: state.kills + killed,
  };

  next = withShake(next, 7, 360, now);
  next = appendEffect(next, {
    type: 'FLAME_BURST',
    x1: marine.x,
    y1: marine.y,
    x2: tx,
    y2: ty,
    start: now,
    expires: now + 520,
  });
  next = appendLog(
    next,
    `🔥 ${marine.name} embrase la zone (${tx},${ty}) ! ${killed} Xenos calciné(s).`,
    'text-orange-400 font-bold',
  );
  next = appendFloatingText(next, tx, ty, '🔥 PURGE !', '#fb923c', now);

  if (next.mission.winType === 'PURGE_ROOM' && purgedControlRoom) {
    next = triggerGameOver(
      next,
      true,
      `La Salle de Contrôle a été entièrement purifiée par le prométhium sacré de ${marine.name} !`,
    );
    return { state: next, sounds, toast: null };
  }

  next = checkVictory(next);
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
  const now = deps.now ?? Date.now();
  const marine = state.marines.find((u) => u.id === marineId && u.alive);
  const stealer = state.stealers.find((s) => s.id === stealerId && s.alive);
  if (!marine || !stealer) return { state, sounds: [] };

  const sounds: SoundId[] = ['MELEE'];
  let next = withShake(state, 5, 240, now);
  next = appendEffect(next, {
    type: 'MELEE_SLASH',
    x: (marine.x + stealer.x) / 2,
    y: (marine.y + stealer.y) / 2,
    start: now,
    expires: now + 360,
  });

  const attackDir = getDirBetween(marine.x, marine.y, stealer.x, stealer.y);
  const isFront = attackDir === marine.dir;

  if (!marineAttacked && !isFront && !marine.guard) {
    const killed = killMarine(next, marine.id, 'massacré de flanc/dos au corps-à-corps !', now);
    return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
  }

  if (!isFront && marine.guard) {
    next = {
      ...next,
      marines: next.marines.map((u) => (u.id === marine.id ? { ...u, dir: attackDir } : u)),
    };
  }

  let mRoll = rollD6(rng) + marine.meleeBonus;
  if (marine.guard) {
    mRoll = Math.max(mRoll, rollD6(rng) + marine.meleeBonus);
  }

  const sRolls = [rollD6(rng), rollD6(rng), rollD6(rng)];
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
      'text-emerald-400 font-bold',
    );
    next = appendFloatingText(next, stealer.x, stealer.y, 'TUÉ !', '#22c55e', now);
    next = checkVictory(next);
  } else if (sBest > mRoll) {
    const killed = killMarine(
      next,
      marine.id,
      `déchiqueté au CàC (${mRoll} vs ${sRolls.join(',')}) !`,
      now,
    );
    return { state: killed.state, sounds: [...sounds, ...killed.sounds] };
  } else {
    next = appendLog(
      next,
      `⚔️ CàC : Égalité (${mRoll} vs ${sBest}) — combat indécis !`,
      'text-amber-300',
    );
    next = appendFloatingText(next, marine.x, marine.y, 'ÉGALITÉ', '#f59e0b', now);
  }

  return { state: next, sounds };
}
