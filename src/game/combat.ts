import {
  chebyshev,
  getDirBetween,
  getDoorEdgeCenter,
  getDoorGroupKeys,
  getDoorGroupPrimaryKey,
  getDoorStructure,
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
import { createRng, hashString, mixSeed } from './rng';
import { resolveSalvagerArmor } from './armors';
import { RULES } from './rules';
import { NOISE_EMISSIONS, addNoise, getWeaponShotNoise } from './noise';
import { resolveShotFx, shotDurationMs, toShotFxSpec, type ShotFxProfile } from './shotFx';
import {
  RANGED_WEAPONS,
  getRangedWeapon,
  getWeaponDef,
  isAreaWeapon,
  isAutoMoveFireWeapon,
  isDirectWeapon,
  weaponRange,
} from './weapons';
import { evaluateEndConditions } from './victory';
import { enemyStatId, getEnemyProfile, targetRangeAgainst } from './enemyProfile';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  STATUS_DEFINITIONS,
  applyStatusEffects,
  buildD100TargetPreview,
  buildDoorSnapshot,
  buildSalvagerSnapshot,
  buildSporedSnapshot,
  computeCover,
  computeKnockbackImpactDamage,
  computeObstacleImpactSpeed,
  createInitialSalvagerD100State,
  createInitialSporedD100State,
  getBodyMass,
  resolveAttack,
  resolveCemSurgePair,
  resolveMeleeWeaponForSalvager,
  resolveMeleeWeaponForSpored,
  resolveRangedPairForSalvager,
  resolveWeaponKnockback,
  rollD100,
  type CombatResult,
  type KnockbackSpec,
  type StatusEffectType,
} from './d100';
import type {
  Direction,
  EngineDeps,
  GameEvent,
  GameState,
  LogTone,
  Point,
  Salvager,
  ShotTracer,
  SoundId,
  Spored,
  VisualEffectSpec,
} from './types';

export { getRangedWeapon };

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

export type MeleeResult = 'SALVAGER_WINS' | 'SPORED_WINS' | 'DRAW' | 'DEFENDER_TURNS';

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

/**
 * Émet les événements purement visuels de mort d'un Sporulé (`KILL_BURST` + `KILL_PHYSICS`),
 * avec une graine déterministe dérivée de l'événement sans jamais toucher `state.rngState`.
 */
function emitSporedKillFx(
  state: GameState,
  spored: Pick<Spored, 'id' | 'x' | 'y' | 'dir' | 'composition'>,
  origin: Point,
  knockback: KnockbackSpec | null,
  color: string,
): GameState {
  const profile = getEnemyProfile(spored);
  const seed = mixSeed(
    mixSeed(state.enemySeed ?? 0x9e3779b9, hashString(spored.id)),
    state.nextLogId,
  );
  let next = appendEffect(state, { type: 'KILL_BURST', x: spored.x, y: spored.y, color }, 620);
  next = appendEffect(
    next,
    {
      type: 'KILL_PHYSICS',
      sporedId: spored.id,
      x: spored.x,
      y: spored.y,
      originX: origin.x,
      originY: origin.y,
      dir: spored.dir,
      force: knockback?.force ?? 0,
      kind: knockback?.kind ?? 'none',
      mass: getBodyMass(profile.bodyId),
      bodyId: profile.bodyId,
      color,
      seed,
    },
    1500,
  );
  return next;
}

/** Émet une petite éclaboussure persistante (purement visuelle) lors d'une touche non mortelle. */
function emitSporedSplashFx(
  state: GameState,
  spored: Pick<Spored, 'id' | 'x' | 'y' | 'composition'>,
  origin: Point,
  color = '#65a30d',
): GameState {
  const profile = getEnemyProfile(spored);
  const seed = mixSeed(
    mixSeed(state.enemySeed ?? 0x9e3779b9, hashString(spored.id)),
    state.nextLogId + 17,
  );
  return appendEffect(
    state,
    {
      type: 'DECAL_SPLASH',
      x: spored.x,
      y: spored.y,
      originX: origin.x,
      originY: origin.y,
      bodyId: profile.bodyId,
      color,
      seed,
    },
    0,
  );
}

/** Ajoute un événement de jeu structuré (statistiques), sans effet sur les règles. */
export function appendEvent(state: GameState, event: GameEvent): GameState {
  return { ...state, events: [...(state.events ?? []), event] };
}

/** Cumule les dégâts infligés et abattages d'un Ferrailleur pour les données de combat. */
function recordSalvagerCombatStats(
  state: GameState,
  salvagerId: string,
  damageDealt: number,
  kills: number,
): GameState {
  const dmg = Number.isFinite(damageDealt) ? Math.max(0, Math.round(damageDealt)) : 0;
  const k = Number.isFinite(kills) ? Math.max(0, Math.floor(kills)) : 0;
  if (dmg === 0 && k === 0) return state;
  return {
    ...state,
    salvagers: state.salvagers.map((u) => {
      if (u.id !== salvagerId) return u;
      const prev = u.combatStats ?? { damageDealt: 0, kills: 0, turnsSurvived: state.turn };
      return {
        ...u,
        combatStats: {
          damageDealt: prev.damageDealt + dmg,
          kills: prev.kills + k,
          turnsSurvived: Math.max(prev.turnsSurvived, state.turn),
        },
      };
    }),
  };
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
  const lostLootCount = salvager.carriedLoot?.length ?? 0;
  const salvagers = state.salvagers.map((u) =>
    u.id === salvagerId ? { ...u, alive: false, hasBlackBox: false, carriedLoot: [] } : u,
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
  if (lostLootCount > 0) {
    next = appendLog(
      next,
      `⚠️ Le butin porté par ${salvager.name} (${lostLootCount} objet${lostLootCount > 1 ? 's' : ''}) est perdu !`,
      'warning',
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
 * Attaque d'un sas fermé devant le Ferrailleur : forcé sur un jet d100 ≤ 17 %,
 * automatiquement avec une Scie de Brèche. Sur un sas soudé, la Scie découpe directement
 * tandis qu'un assaut ordinaire applique les dégâts de mêlée à sa structure.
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

  if (door.welded && !breachSaw) {
    const res = resolveAttack(
      {
        kind: 'MELEE',
        attacker: buildSalvagerSnapshot(salvager),
        defender: buildDoorSnapshot(door),
        weapon: resolveMeleeWeaponForSalvager(salvager),
        defenderWeapon: null,
      },
      rng,
    );
    const { maxHp } = getDoorStructure(door);
    const destroyed = res.finalDefenderHP <= 0;
    const next: GameState = destroyed
      ? {
          ...state,
          doors: setDoorState(state.doors, doorKey, {
            open: true,
            destroyed: true,
            welded: false,
            hp: 0,
          }),
        }
      : {
          ...state,
          doors: setDoorState(state.doors, doorKey, { hp: res.finalDefenderHP }),
        };
    const dmg = Math.round(res.totalHpDamage);
    const logged = appendLog(
      addNoise(next, destroyed ? NOISE_EMISSIONS.doorBreach : NOISE_EMISSIONS.doorBashHit),
      destroyed
        ? `🪓 ${salvager.name} brise le sas soudé au corps-à-corps (-${dmg} PV) !`
        : dmg > 0
          ? `• ${salvager.name} entaille le sas soudé (-${dmg} PV, ${Math.ceil(res.finalDefenderHP)}/${maxHp} PV restants).`
          : `• ${salvager.name} frappe le sas soudé sans entamer sa structure.`,
      destroyed ? 'door' : 'muted',
    );
    return { state: withShake(logged, destroyed ? 5 : 2, 220), sounds: ['MELEE'] };
  }

  const roll = breachSaw ? 1 : rollD100(rng);
  const destroyed = breachSaw || roll <= 17;
  const next: GameState = destroyed
    ? {
        ...state,
        doors: setDoorState(state.doors, doorKey, {
          open: true,
          destroyed: true,
          welded: false,
          hp: 0,
        }),
      }
    : state;
  const doorNoise = breachSaw
    ? NOISE_EMISSIONS.doorBreachSaw
    : destroyed
      ? NOISE_EMISSIONS.doorBreach
      : NOISE_EMISSIONS.doorBashHit;
  const logged = appendLog(
    addNoise(next, doorNoise),
    destroyed
      ? `🪓 ${salvager.name} ${breachSaw ? 'découpe' : 'enfonce'} le sas blindé${breachSaw ? '' : ` [${roll}]`} !`
      : `• ${salvager.name} frappe le sas sans l'ouvrir [${roll}] (seuil 17%).`,
    destroyed ? 'door' : 'muted',
  );
  return { state: withShake(logged, destroyed ? 4 : 2, 200), sounds: ['MELEE'] };
}

/**
 * Tir à distance sur un sas fermé ou soudé : applique le pipeline d100 complet
 * (pénétration, dégâts bruts, RD/Absorption de structure). À 0 PV, le sas est détruit
 * et libère le passage.
 */
export function fireDoorAt(
  state: GameState,
  salvagerId: string,
  doorKey: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  const door = state.doors[doorKey];
  if (!salvager || !door || door.open || door.destroyed) return { state, sounds: [] };

  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  if (!def || !isDirectWeapon(weapon)) return { state, sounds: [] };
  const limitedAmmo = def.ammo !== null;

  const { launcher, ammo } = resolveRangedPairForSalvager(salvager);
  const keys = getDoorGroupKeys(state.doors, doorKey);
  const members = keys.map((k) => state.doors[k]);
  const distance = Math.min(
    ...members.flatMap((d) => [
      chebyshev(salvager.x, salvager.y, d.x1, d.y1),
      chebyshev(salvager.x, salvager.y, d.x2, d.y2),
    ]),
  );

  const result = resolveAttack(
    {
      kind: 'RANGED',
      attacker: buildSalvagerSnapshot(salvager),
      defender: buildDoorSnapshot(door),
      launcher,
      ammo,
      distance,
      coverPenalty: 0,
    },
    rng,
  );

  const hits = result.hits;
  const { maxHp } = getDoorStructure(door);
  const destroyed = result.finalDefenderHP <= 0;
  const jammed = isD100Jam(def.jam, result.criticalFailures, false);
  const rollsShown = result.projectiles.map((p) => p.roll).join(',');
  const sounds: SoundId[] = [def.sound];
  const wasWelded = Boolean(door.welded);

  let next: GameState = {
    ...state,
    salvagers: state.salvagers.map((u) => {
      if (u.id !== salvagerId) return u;
      return {
        ...u,
        sustainedTarget: null,
        jammed: jammed ? true : u.jammed,
        ammo: limitedAmmo ? Math.max(0, u.ammo - 1) : u.ammo,
      };
    }),
  };

  const centers = members.map(getDoorEdgeCenter);
  const edgeCenter = {
    x: centers.reduce((a, c) => a + c.x, 0) / centers.length,
    y: centers.reduce((a, c) => a + c.y, 0) / centers.length,
  };
  const profile = resolveShotFx(salvager);
  const fxCount = Math.max(1, Math.round(profile.count));
  const totalMs = shotDurationMs(profile);
  const burst: ShotTracer[] = Array.from({ length: fxCount }, (_, i) => ({
    ex: edgeCenter.x,
    ey: edgeCenter.y,
    delay: (i * profile.cadenceMs) / totalMs,
    hitWall: true,
    hitTarget: hits > 0,
  }));

  next = appendEffect(
    next,
    {
      type: 'LASER',
      x1: salvager.x,
      y1: salvager.y,
      x2: edgeCenter.x - 0.5,
      y2: edgeCenter.y - 0.5,
      color: profile.color,
      hit: hits > 0,
      burst,
      fx: toShotFxSpec(profile),
    },
    totalMs,
  );

  const dmgRounded = Math.round(result.totalHpDamage);
  if (destroyed) {
    sounds.push('EXPLOSION');
    next = {
      ...next,
      doors: setDoorState(next.doors, doorKey, {
        open: true,
        destroyed: true,
        welded: false,
        hp: 0,
      }),
    };
    next = withShake(next, 5, 240);
    next = appendLog(
      next,
      `💥 ${salvager.name} détruit le sas ${wasWelded ? 'soudé ' : ''}à distance (${dmgRounded} PV) [${rollsShown}] !`,
      'door',
    );
    next = appendFloatingText(next, edgeCenter.x - 0.5, edgeCenter.y - 0.5, 'SAS DÉTRUIT !', '#fb923c');
  } else if (hits > 0) {
    next = {
      ...next,
      doors: setDoorState(next.doors, doorKey, { hp: result.finalDefenderHP }),
    };
    next = withShake(next, 2, 160);
    next = appendLog(
      next,
      dmgRounded > 0
        ? `🎯 ${salvager.name} endommage le sas ${wasWelded ? 'soudé ' : ''}(-${dmgRounded} PV, ${Math.ceil(result.finalDefenderHP)}/${maxHp} PV restants) [${rollsShown}].`
        : `• ${salvager.name} touche le sas ${wasWelded ? 'soudé ' : ''}sans percer son blindage [${rollsShown}].`,
      dmgRounded > 0 ? 'door' : 'muted',
    );
    next = appendFloatingText(
      next,
      edgeCenter.x - 0.5,
      edgeCenter.y - 0.5,
      dmgRounded > 0 ? `-${dmgRounded} PV` : 'BLINDÉ',
      dmgRounded > 0 ? '#fbbf24' : '#94a3b8',
    );
  } else {
    sounds.push('RICOCHET');
    next = appendLog(
      next,
      `• ${salvager.name} manque le sas blindé [${rollsShown}].`,
      'muted',
    );
    next = appendFloatingText(next, edgeCenter.x - 0.5, edgeCenter.y - 0.5, 'MANQUÉ', '#94a3b8');
  }

  if (jammed) {
    sounds.push('JAM');
    next = withShake(next, 3, 180);
    next = appendLog(
      next,
      `⚠️ ${salvager.name} : [${rollsShown}] ÉCHEC CRITIQUE — ENRAYEMENT !`,
      'alert',
    );
  }

  next = addNoise(
    next,
    getWeaponShotNoise(weapon) + (destroyed ? NOISE_EMISSIONS.doorShotDestroyedBonus : 0),
  );
  return { state: next, sounds };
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
// Résolution de combat d100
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

/** Applique le danger thermique lorsqu'un Ferrailleur pénètre sur une case en feu (d100). */
export function resolveSalvagerFireStep(
  state: GameState,
  salvagerId: string,
  rng: () => number = Math.random,
): { state: GameState; burnedFatal: boolean; sounds: SoundId[]; toast: string; toastTone: 'info' | 'warning' } {
  const m = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!m) {
    return { state, burnedFatal: false, sounds: [], toast: '', toastTone: 'info' };
  }
  const res = resolveAttack(
    {
      kind: 'RANGED',
      attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.HEAVY },
      defender: buildSalvagerSnapshot(m),
      launcher: D100_LAUNCHERS.torch_purger,
      ammo: D100_AMMUNITIONS.ammo_thermal_gel,
      distance: 0,
      coverPenalty: 0,
    },
    rng,
  );
  if (res.finalDefenderHP <= 0) {
    const burned = killSalvager(state, m.id, 'calciné en traversant une section en feu !');
    return {
      state: burned.state,
      burnedFatal: true,
      sounds: burned.sounds,
      toast: `🔥 ${m.name} succombe aux flammes !`,
      toastTone: 'warning',
    };
  }
  if (res.hits > 0) {
    let next = applySalvagerD100Result(state, m, res);
    const dmg = Math.round(res.totalHpDamage);
    next = appendLog(
      next,
      `🔥 ${m.name} traverse une case en feu (-${dmg} PV, ${Math.ceil(res.finalDefenderHP)} PV restants).`,
      'fire',
    );
    next = logAppliedStatuses(next, m.name, res.appliedStatuses);
    return {
      state: next,
      burnedFatal: false,
      sounds: [],
      toast: `🔥 ${m.name} subit -${dmg} PV dans les flammes !`,
      toastTone: 'warning',
    };
  }
  const next = appendLog(state, `🔥 ${m.name} traverse une case en feu indemne.`, 'fire');
  return {
    state: next,
    burnedFatal: false,
    sounds: [],
    toast: `🔥 ${m.name} échappe aux flammes !`,
    toastTone: 'info',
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
  next = emitSporedKillFx(next, st, st, null, '#f97316');
  next = appendFloatingText(next, st.x, st.y, 'ABATTU !', '#84cc16');
  next = appendLog(next, `☠️ ${profile.definite} ${cause}`, 'kill');
  return evaluateEndConditions(next, { type: 'KILL' });
}

function resolveKnockbackOnSporedD100(
  state: GameState,
  attackerPos: Point,
  sporedId: string,
  color: string,
  options?: {
    readonly knockback?: KnockbackSpec | null;
    readonly hits?: number;
    readonly verb?: string;
  },
): { state: GameState; repelled: boolean; killed: boolean; damage: number } {
  const current = state.spored.find((s) => s.id === sporedId && s.alive);
  if (!current) return { state, repelled: false, killed: false, damage: 0 };
  const dest = getRepelTile(state, attackerPos, current);
  if (dest) {
    let next: GameState = {
      ...state,
      spored: state.spored.map((s) => (s.id === current.id ? { ...s, x: dest.x, y: dest.y } : s)),
    };
    const isSonic = options?.knockback?.kind === 'sonic';
    next = appendFloatingText(next, dest.x, dest.y, isSonic ? 'REPOUSSÉ' : 'RECUL', color);
    next = appendLog(
      next,
      isSonic
        ? `• L'onde sonique repousse ${sporedLabel(current)} d'une case.`
        : `• Le choc repousse ${sporedLabel(current)} d'une case.`,
      'muted',
    );
    return { state: next, repelled: true, killed: false, damage: 0 };
  }
  const profile = getEnemyProfile(current);
  const armor = D100_ENEMY_ARMORS[profile.bodyId] ?? D100_ENEMY_ARMORS.spored_host;
  const kbForce = options?.knockback?.force ?? 0;
  const shock =
    kbForce > 0
      ? computeKnockbackImpactDamage(armor, {
          impactSpeed: computeObstacleImpactSpeed({
            force: kbForce,
            mass: getBodyMass(profile.bodyId),
            hits: options?.hits ?? 1,
          }),
        })
      : computeKnockbackImpactDamage(armor);
  if (shock <= 0) return { state, repelled: false, killed: false, damage: 0 };
  const prev = current.d100 ?? createInitialSporedD100State(current);
  const nextHp = Math.max(0, prev.hp - shock);
  if (nextHp <= 0) {
    let next = removeSpored(state, current.id);
    next = emitSporedKillFx(next, current, attackerPos, null, '#a3e635');
    next = appendFloatingText(next, current.x, current.y, 'IMPACT !', '#84cc16');
    next = appendLog(
      next,
      `💥 ${sporedLabel(current)} s'écrase contre l'obstacle (-${Math.round(shock)} PV) !`,
      'kill',
    );
    return { state: next, repelled: false, killed: true, damage: Math.round(shock) };
  }
  let next: GameState = {
    ...state,
    spored: state.spored.map((s) =>
      s.id === current.id ? { ...s, d100: { ...prev, hp: nextHp } } : s,
    ),
  };
  next = appendFloatingText(next, current.x, current.y, `-${Math.round(shock)} MUR`, color);
  next = appendLog(
    next,
    `• ${sporedLabel(current)} heurte un obstacle (-${Math.round(shock)} PV).`,
    'muted',
  );
  return { state: next, repelled: false, killed: false, damage: Math.round(shock) };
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

export function explodeAutocannon(
  state: GameState,
  salvagerId: string,
  deps: EngineDeps = {},
): { state: GameState; sounds: SoundId[] } {
  const rng = deps.rng ?? Math.random;
  const salvager = state.salvagers.find((u) => u.id === salvagerId && u.alive);
  if (!salvager) return { state, sounds: [] };
  const sounds: SoundId[] = ['EXPLOSION'];
  let next = addNoise(
    appendEvent(withShake(state, 9, 420), { kind: 'EXPLOSION', salvagerId }),
    NOISE_EMISSIONS.explosion,
  );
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
    if (res.finalDefenderHP <= 0) {
      next = removeSpored(next, st.id);
      next = emitSporedKillFx(next, st, salvager, blastAmmo.knockback ?? null, '#fb923c');
    } else next = applySporedD100Result(next, st, res);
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
): { state: GameState; sounds: SoundId[]; kills: number; damage: number } {
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  let next = state;
  const sounds: SoundId[] = [];
  let kills = 0;
  let damage = 0;
  if (!def?.special) return { state, sounds, kills, damage };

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
      damage += Math.max(0, Math.round(res.totalHpDamage));
      const jumpKilled = res.finalDefenderHP <= 0;
      next = appendSecondaryShot(next, profile, target, jump, res.hits > 0);
      if (jumpKilled) {
        next = removeSpored(next, jump.id);
        next = emitSporedKillFx(next, jump, target, null, '#84cc16');
        next = appendFloatingText(next, jump.x, jump.y, 'ARC !', profile.color);
        next = appendLog(
          next,
          `⚡ L'arc rebondit et foudroie ${sporedLabel(jump)} (${Math.round(res.totalHpDamage)} PV) !`,
          'kill',
        );
        kills++;
      } else if (res.hits > 0) {
        next = applySporedD100Result(next, jump, res);
        next = emitSporedSplashFx(next, jump, target);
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
      damage += Math.max(0, Math.round(res.totalHpDamage));
      const behindKilled = res.finalDefenderHP <= 0;
      next = appendSecondaryShot(next, profile, target, behind, res.hits > 0);
      if (behindKilled) {
        next = removeSpored(next, behind.id);
        next = emitSporedKillFx(
          next,
          behind,
          salvager,
          resolveWeaponKnockback(launcher, ammo),
          '#a3e635',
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
        next = emitSporedSplashFx(next, behind, salvager);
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
        damage += Math.max(0, Math.round(res.totalHpDamage));
        if (res.finalDefenderHP <= 0) {
          next = removeSpored(next, st.id);
          next = emitSporedKillFx(next, st, target, ammo.knockback ?? null, '#fb923c');
          kills++;
        } else if (res.hits > 0) {
          next = applySporedD100Result(next, st, res);
          next = emitSporedSplashFx(next, st, target);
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
        damage += Math.max(0, Math.round(res.totalHpDamage));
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
  return { state: next, sounds, kills, damage };
}

export interface AutoMoveTargetCandidate {
  readonly target: Spored;
  readonly distance: number;
  readonly hitThreshold: number;
  readonly hpRatio: number;
  readonly hp: number;
}

/**
 * Vrai si `salvager` remplit les prérequis matériels du tir automatique en avançant :
 * arme directe à munitions (`ammo !== null`), non enrayée, et au moins 1 munition restante.
 */
export function canSalvagerAutoFireOnMove(salvager: Salvager | null | undefined): boolean {
  if (!salvager || !salvager.alive) return false;
  if (!isAutoMoveFireWeapon(getRangedWeapon(salvager))) return false;
  if (salvager.jammed) return false;
  return salvager.ammo > 0;
}

/**
 * Sélectionne de manière déterministe la cible d'un tir automatique en avançant :
 * 1. ennemi visible le plus proche (distance de Chebyshev) ;
 * 2. à distance égale, meilleure chance de toucher (`hitThreshold` à `accuracyMultiplier: 0.5`) ;
 * 3. à égalité, le plus blessé (`hp / maxHp` puis `hp` croissants) ;
 * 4. repli déterministe par identifiant (`id`).
 */
export function selectAutoMoveTarget(
  state: GameState,
  salvager: Salvager,
): AutoMoveTargetCandidate | null {
  if (!canSalvagerAutoFireOnMove(salvager)) return null;
  const maxRange = weaponRange(getRangedWeapon(salvager));
  // Un déplacement rompt le Tir Soutenu : l'aperçu comme la résolution s'évaluent sans Tir Soutenu.
  const probe: Salvager = salvager.sustainedTarget ? { ...salvager, sustainedTarget: null } : salvager;
  const candidates: AutoMoveTargetCandidate[] = [];

  for (const s of state.spored) {
    if (!s.alive) continue;
    if (!hasLineOfSight(state, probe.x, probe.y, probe.dir, s.x, s.y, targetRangeAgainst(s, maxRange))) {
      continue;
    }
    const distance = chebyshev(probe.x, probe.y, s.x, s.y);
    const hitThreshold = buildD100TargetPreview(probe, s, 'RANGED', {
      board: state,
      accuracyMultiplier: RULES.moveAndShoot.accuracyMultiplier,
    }).preview.hitThreshold;
    const hp = s.d100?.hp ?? 28;
    const maxHp = Math.max(1, s.d100?.maxHp ?? hp);
    candidates.push({
      target: s,
      distance,
      hitThreshold,
      hpRatio: hp / maxHp,
      hp,
    });
  }

  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) =>
      a.distance - b.distance ||
      b.hitThreshold - a.hitThreshold ||
      a.hpRatio - b.hpRatio ||
      a.hp - b.hp ||
      a.target.id.localeCompare(b.target.id),
  );
  return candidates[0];
}

export function fireRiveterAt(
  state: GameState,
  salvagerId: string,
  targetId: string,
  isOverwatch: boolean,
  deps: EngineDeps = {},
  opts: { accuracyMultiplier?: number; autoMove?: boolean } = {},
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
      accuracyMultiplier: opts.accuracyMultiplier,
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
    return explodeAutocannon(logged, salvagerId, deps);
  }

  const hits = result.hits;
  const killed = result.finalDefenderHP <= 0;
  const jammed = isD100Jam(def.jam, result.criticalFailures, isOverwatch);
  const rollsShown = result.projectiles.map((p) => p.roll).join(',');
  const targetProfile = getEnemyProfile(target);

  const sounds: SoundId[] = [def.sound];
  let next: GameState = addNoise(
    {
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
    },
    getWeaponShotNoise(weapon),
  );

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
  if (opts.autoMove) {
    next = appendEffect(next, { type: 'RADAR_PING', x: target.x, y: target.y, color: profile.color }, 480);
  }
  if (hits === 0 && burst.some((b) => b.hitWall)) sounds.push('RICOCHET');

  const tag = opts.autoMove
    ? ` (Tir auto — ${def.shortName})`
    : isOverwatch
      ? ' (Alerte)'
      : sustained
        ? ' (Tir Soutenu)'
        : '';
  const coverTag = cover.penalty > 0 ? `, couvert -${cover.penalty}%` : '';
  const dmgRounded = Math.round(result.totalHpDamage);
  let targetKilled = killed;
  let skipRepel = false;
  let kbDamage = 0;
  if (killed) {
    sounds.push('SCREECH');
    next = removeSpored(next, target.id);
    next = withShake(next, 5, 220);
    next = appendLog(
      next,
      `🎯 ${salvager.name}${tag} abat ${sporedLabel(target)} [${rollsShown}] (${dmgRounded} PV) !`,
      'kill',
    );
    next = emitSporedKillFx(
      next,
      target,
      salvager,
      resolveWeaponKnockback(launcher, ammo),
      '#a3e635',
    );
    next = appendFloatingText(next, target.x, target.y, 'ABATTU !', '#84cc16');
  } else if (hits > 0) {
    next = applySporedD100Result(next, target, result);
    next = emitSporedSplashFx(next, target, salvager);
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
    if (def.special === 'REPEL' || result.appliedStatuses.includes('KNOCKBACK')) {
      const kb = resolveKnockbackOnSporedD100(next, salvager, target.id, profile.color, {
        knockback: resolveWeaponKnockback(launcher, ammo),
        hits,
      });
      next = kb.state;
      skipRepel = true;
      kbDamage = kb.damage;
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
  const totalShotKills = (targetKilled ? 1 : 0) + special.kills;
  const totalShotDamage = Math.max(0, dmgRounded) + kbDamage + special.damage;
  next = recordSalvagerCombatStats(next, salvagerId, totalShotDamage, totalShotKills);
  next = appendEvent(next, {
    kind: 'SHOT',
    salvagerId,
    weapon: def.id,
    overwatch: isOverwatch,
    sustained,
    hits,
    kills: totalShotKills,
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

export function fireTorchAt(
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

  let next: GameState = addNoise(
    {
      ...state,
      salvagers: state.salvagers.map((u) => (u.id === salvagerId ? { ...u, ammo: u.ammo - 1 } : u)),
      targetMode: null,
      fireTiles,
    },
    getWeaponShotNoise(def.id),
  );

  let burned = 0;
  let spared = 0;
  let areaDamage = 0;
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
    areaDamage += Math.max(0, Math.round(res.totalHpDamage));
    if (res.finalDefenderHP <= 0) {
      next = removeSpored(next, st.id);
      next = emitSporedKillFx(next, st, salvager, null, '#fb923c');
      burned++;
    } else if (res.hits > 0) {
      next = applySporedD100Result(next, st, res);
      next = emitSporedSplashFx(next, st, salvager);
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
    areaDamage += Math.max(0, Math.round(res.totalHpDamage));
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
  next = recordSalvagerCombatStats(next, salvagerId, areaDamage, burned);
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

export function resolveCloseAssault(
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
      next = recordSalvagerCombatStats(next, salvager.id, dmgRounded, 1);
      next = appendLog(
        next,
        `⚔️ CàC : ${salvager.name} neutralise ${foe} (-${dmgRounded} PV) ${rollInfo}.`,
        'kill',
      );
      next = emitSporedKillFx(next, spored, salvager, salvagerWeapon.knockback ?? null, '#a3e635');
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
        let kbDamage = 0;
        let kbKilled = false;
        if (res.hits > 0) next = emitSporedSplashFx(next, spored, salvager);
        next = appendLog(
          next,
          `⚔️ CàC : ${salvager.name} ${res.hits > 0 ? `blesse ${foe} (-${dmgRounded} PV, ${Math.ceil(res.finalDefenderHP)} PV restants)` : `manque ${foe}`} ${rollInfo}.`,
          'warning',
        );
        if (res.hits > 0) {
          next = logAppliedStatuses(next, foe, res.appliedStatuses);
          if (res.appliedStatuses.includes('KNOCKBACK')) {
            const kb = resolveKnockbackOnSporedD100(next, salvager, spored.id, '#94a3b8', {
              knockback: salvagerWeapon.knockback ?? null,
              hits: res.hits,
            });
            next = kb.state;
            kbDamage = kb.damage;
            kbKilled = kb.killed;
            if (kb.killed) next = evaluateEndConditions(next, { type: 'KILL' });
          }
        }
        next = recordSalvagerCombatStats(next, salvager.id, dmgRounded + kbDamage, kbKilled ? 1 : 0);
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
        next = recordSalvagerCombatStats(next, salvager.id, dmgRounded, 0);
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

export function resolveCemSurge(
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
  let cemDamage = 0;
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
    cemDamage += Math.max(0, Math.round(res.totalHpDamage));
    if (res.finalDefenderHP <= 0) {
      next = removeSpored(next, st.id);
      next = emitSporedKillFx(next, st, salvager, null, '#22d3ee');
      destroyed++;
    } else if (res.hits > 0) {
      next = applySporedD100Result(next, st, res);
      next = emitSporedSplashFx(next, st, salvager);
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
    cemDamage += Math.max(0, Math.round(res.totalHpDamage));
    if (res.finalDefenderHP <= 0) {
      destroyed += b.count;
      next = removeBlip(next, b.id);
    }
  }
  next = recordSalvagerCombatStats(next, salvager.id, cemDamage, destroyed);
  next = appendEffect(next, { type: 'RADAR_PING', x: tx, y: ty, color: '#22d3ee' }, 700);
  next = withShake(next, 4, 260);
  next = appendLog(
    next,
    `⚡ ${salvager.name} déclenche une Décharge CEM${wholeSection ? ' sur la section' : ''} : ${destroyed} Sporulé(s) neutralisé(s).${
      resisted ? ' Un hôte insensible à la CEM résiste.' : ''
    }`,
    'tactic',
  );
  next = addNoise(
    next,
    wholeSection ? NOISE_EMISSIONS.cemSurgeSection : NOISE_EMISSIONS.cemSurgeSingle,
  );
  next = appendEvent(next, { kind: 'CEM_SURGE', salvagerId: salvager.id, kills: destroyed });
  if (destroyed > 0) next = evaluateEndConditions(next, { type: 'KILL' });
  return { state: next, sounds: destroyed > 0 ? ['CEM', 'SCREECH'] : ['CEM'] };
}
