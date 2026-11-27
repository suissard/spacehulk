import {
  DIR_DX,
  DIR_DY,
  getDoorBetween,
  getFrontDoorForMarine,
  getSelectedMarine,
  inBounds,
  isDoorClosedBetween,
} from '../game/board';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
  hasLineOfSight,
  isInFrontArc,
} from '../game/pathfinding';
import type { GameState, Marine, MoveType, Point } from '../game/types';

export type MarineStatusTone = 'ready' | 'jammed' | 'overwatch' | 'guard' | 'cat' | 'spent';

export interface MarineStatusInfo {
  label: string;
  shortIcon: string;
  canvasSymbol: string;
  canvasColor: string | null;
  tone: MarineStatusTone;
}

export interface CanvasClickDiagnostic {
  accepted: boolean;
  /** Message de refus à afficher (null si accepté ou si le moteur émet déjà son propre toast). */
  reason: string | null;
}

export type TacticalActionKind =
  | 'FWD'
  | 'DIAG_L'
  | 'DIAG_R'
  | 'BACK'
  | 'TURN_L'
  | 'TURN_R'
  | 'FIRE'
  | 'OVERWATCH'
  | 'DOOR'
  | 'GUARD'
  | 'SPEND_CP'
  | 'END_TURN';

export function formatMarineWeapon(marine: Pick<Marine, 'weapon' | 'isFlamer' | 'ammo'>): string {
  if (marine.isFlamer) {
    return `Lance-Flammes (${marine.ammo}/6)`;
  }
  return marine.weapon;
}

export function getMarineStatusInfo(marine: Marine | null): MarineStatusInfo {
  if (!marine) {
    return {
      label: 'PRÊT',
      shortIcon: '',
      canvasSymbol: '',
      canvasColor: null,
      tone: 'ready',
    };
  }
  if (marine.jammed) {
    return {
      label: 'ENRAYÉ',
      shortIcon: '!',
      canvasSymbol: '!',
      canvasColor: '#f59e0b',
      tone: 'jammed',
    };
  }
  if (marine.overwatch) {
    return {
      label: 'ALERTE',
      shortIcon: '👁',
      canvasSymbol: 'A',
      canvasColor: '#0284c7',
      tone: 'overwatch',
    };
  }
  if (marine.guard) {
    return {
      label: 'GARDE',
      shortIcon: '🛡',
      canvasSymbol: 'G',
      canvasColor: '#4f46e5',
      tone: 'guard',
    };
  }
  if (marine.hasCat) {
    return {
      label: 'PORTE C.A.T.',
      shortIcon: 'C',
      canvasSymbol: 'C',
      canvasColor: '#06b6d4',
      tone: 'cat',
    };
  }
  if (marine.ap <= 0) {
    return {
      label: '0 PA',
      shortIcon: '',
      canvasSymbol: '',
      canvasColor: null,
      tone: 'spent',
    };
  }
  return {
    label: 'PRÊT',
    shortIcon: '',
    canvasSymbol: '',
    canvasColor: null,
    tone: 'ready',
  };
}

export function getSquadRemainingAp(state: Pick<GameState, 'marines'>): number {
  let total = 0;
  for (const m of state.marines) {
    if (m.alive) total += Math.max(0, m.ap);
  }
  return total;
}

export function getObjectiveSummary(
  state: Pick<GameState, 'mission' | 'kills' | 'turn' | 'marines'>,
): string {
  if (state.mission.winType === 'KILL_COUNT') {
    return `Xenos : ${state.kills}/${state.mission.winTarget}`;
  }
  if (state.mission.winType === 'SURVIVE_TURNS') {
    return `Survivre : Tour ${state.turn}/${state.mission.winTarget}`;
  }
  if (state.mission.winType === 'CAT_RETRIEVAL') {
    const carrier = state.marines.find((m) => m.alive && m.hasCat);
    return carrier ? `Extraire C.A.T. (${carrier.code}) vers Ouest` : state.mission.shortObj;
  }
  return state.mission.shortObj;
}

/**
 * Calcule toutes les cases visibles dans l'arc frontal 90° du Marine sélectionné
 * (lecture seule, sans effet sur les règles).
 */
export function getFiringArcTiles(state: GameState, marine: Marine | null): Point[] {
  if (!marine || !marine.alive) return [];
  const maxRange = marine.isFlamer ? 12 : 18;
  const tiles: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      if (x === marine.x && y === marine.y) continue;
      if (hasLineOfSight(state, marine.x, marine.y, marine.dir, x, y, maxRange)) {
        tiles.push({ x, y });
      }
    }
  }
  return tiles;
}

/**
 * Retourne les cases praticables de la zone 3×3 couverte par un tir de Lance-Flammes.
 */
export function getFlamerBlastTiles(
  state: Pick<GameState, 'cols' | 'rows' | 'grid'>,
  cx: number,
  cy: number,
): Point[] {
  const tiles: Point[] = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      if (inBounds(state, tx, ty) && state.grid[ty][tx] !== 0) {
        tiles.push({ x: tx, y: ty });
      }
    }
  }
  return tiles;
}

/**
 * Analyse en lecture seule un clic sur la case (x, y) afin de fournir un feedback
 * visuel et textuel précis pour chaque clic invalide sans modifier la logique moteur.
 */
export function explainCanvasClick(
  state: GameState,
  x: number,
  y: number,
): CanvasClickDiagnostic {
  if (state.phase === 'STEALERS' || state.isAnimating) {
    return { accepted: false, reason: 'Phase Genestealer en cours — patientez.' };
  }
  if (state.phase === 'GAMEOVER') {
    return { accepted: false, reason: 'Partie terminée — relancez ou changez de mission.' };
  }
  if (state.phase !== 'MARINES' || !inBounds(state, x, y)) {
    return { accepted: false, reason: null };
  }

  const sel = getSelectedMarine(state);
  if (!sel) {
    return { accepted: false, reason: 'Aucun Terminator actif.' };
  }

  if (state.targetMode === 'FLAMER') {
    const validFlamerTarget =
      state.grid[y][x] !== 0 &&
      hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, 12);
    // En mode FLAMER, fireFlamerAt émet déjà son propre toast si invalide.
    return { accepted: validFlamerTarget, reason: null };
  }

  const clickedMarine = state.marines.find((u) => u.alive && u.x === x && u.y === y);
  if (clickedMarine) {
    return { accepted: true, reason: null };
  }

  const clickedStealer = state.stealers.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedStealer) {
    const dist = Math.abs(sel.x - x) + Math.abs(sel.y - y);
    const isFrontAdj =
      dist === 1 &&
      sel.x + DIR_DX[sel.dir] === x &&
      sel.y + DIR_DY[sel.dir] === y;

    if (isFrontAdj) {
      if (isDoorClosedBetween(state, sel.x, sel.y, x, y)) {
        return { accepted: false, reason: 'Porte fermée devant ce Genestealer (1 PA pour ouvrir).' };
      }
      // Si ap < 1, le moteur émet déjà "1 PA requis pour l'assaut."
      return { accepted: sel.ap >= 1, reason: null };
    }

    if (dist === 1) {
      return {
        accepted: false,
        reason: 'Pivotez face au Genestealer (1 PA) pour engager le corps-à-corps.',
      };
    }

    if (sel.isFlamer) {
      return {
        accepted: false,
        reason: `${sel.name} utilise le Lance-Flammes : activez « Flamme » (2 PA) puis visez.`,
      };
    }
    if (sel.jammed) {
      return {
        accepted: false,
        reason: 'Fulgurant enrayé ! Cliquez sur « Désenrayer » (1 PA) avant de tirer.',
      };
    }
    if (sel.ap < 1) {
      return {
        accepted: false,
        reason: `${sel.name} n'a plus de PA — utilisez +1 PA (PC) ou changez de Marine.`,
      };
    }
    if (!isInFrontArc(sel.x, sel.y, sel.dir, x, y)) {
      return {
        accepted: false,
        reason: 'Cible hors arc frontal 90° — pivotez votre Terminator (1 PA).',
      };
    }
    if (Math.max(Math.abs(x - sel.x), Math.abs(y - sel.y)) > 18) {
      return { accepted: false, reason: 'Genestealer hors portée (max 18 cases).' };
    }
    if (!hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, 18)) {
      return {
        accepted: false,
        reason: 'Ligne de vue bloquée (mur, porte fermée, flammes ou unité).',
      };
    }
    return { accepted: true, reason: null };
  }

  const clickedBlip = state.blips.find((b) => b.alive && b.x === x && b.y === y);
  if (clickedBlip) {
    return {
      accepted: false,
      reason: 'Écho radar (Blip) : avancez en ligne de vue pour le révéler avant de tirer.',
    };
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);
  if (
    frontDoor &&
    sel.x + DIR_DX[sel.dir] === x &&
    sel.y + DIR_DY[sel.dir] === y &&
    !frontDoor.open
  ) {
    // Si ap < 1, le moteur émet déjà "1 PA requis pour actionner une porte."
    return { accepted: sel.ap >= 1, reason: null };
  }

  const moveOpt = getMarineMoveOptions(state, sel).find((o) => o.x === x && o.y === y);
  if (moveOpt) {
    return { accepted: true, reason: null };
  }

  if (state.grid[y][x] === 0) {
    return { accepted: false, reason: 'Cloison blindée : case impraticable.' };
  }

  if (state.fireTiles[`${x},${y}`]) {
    return { accepted: false, reason: 'Case en flammes : passage bloqué jusqu’au tour suivant.' };
  }

  if (frontDoor && !frontDoor.open) {
    return { accepted: false, reason: 'Pivotez face à la porte blindée pour l’ouvrir (1 PA).' };
  }

  const backX = sel.x - DIR_DX[sel.dir];
  const backY = sel.y - DIR_DY[sel.dir];
  if (x === backX && y === backY && sel.ap < 2) {
    return { accepted: false, reason: `Reculer coûte 2 PA (${sel.name} : ${sel.ap} PA).` };
  }

  if (sel.ap <= 0) {
    return {
      accepted: false,
      reason: `${sel.name} n'a plus de PA — utilisez +1 PA (PC) ou un autre Marine.`,
    };
  }

  const manhattan = Math.abs(x - sel.x) + Math.abs(y - sel.y);
  if (manhattan === 1) {
    return {
      accepted: false,
      reason: 'Pas de déplacement latéral : pivotez de 90° (1 PA) puis avancez.',
    };
  }

  return {
    accepted: false,
    reason: 'Case hors de portée immédiate — touchez une case surlignée en vert/ambre.',
  };
}

/**
 * Retourne une raison concrète lorsqu'un joueur appuie sur un bouton tactique indisponible.
 */
export function explainActionUnavailable(
  kind: TacticalActionKind,
  state: GameState,
  marine: Marine | null,
): string {
  if (state.phase === 'STEALERS' || state.isAnimating) {
    return 'Tour Genestealer en cours — patientez.';
  }
  if (state.phase === 'GAMEOVER') {
    return 'La partie est terminée.';
  }
  if (!marine) {
    return 'Aucun Terminator actif.';
  }

  if (kind === 'FWD' || kind === 'DIAG_L' || kind === 'DIAG_R' || kind === 'BACK') {
    const moveType: MoveType = kind;
    const cost = moveType === 'BACK' ? 2 : 1;
    if (marine.ap < cost) {
      return `${cost} PA requis pour ce déplacement (${marine.name} : ${marine.ap} PA).`;
    }
    const frontDoor = moveType === 'FWD' ? getFrontDoorForMarine(state, marine) : null;
    if (moveType === 'FWD' && frontDoor && !frontDoor.door.open) {
      return 'Porte fermée devant le Terminator — ouvrez-la d’abord (1 PA).';
    }
    return 'Passage bloqué (mur, porte fermée, flammes ou unité).';
  }

  if (kind === 'TURN_L' || kind === 'TURN_R') {
    return `1 PA requis pour pivoter (${marine.name} : ${marine.ap} PA).`;
  }

  if (kind === 'FIRE') {
    if (marine.jammed) {
      return `1 PA requis pour désenrayer le Fulgurant (${marine.ap} PA).`;
    }
    const melee = getMeleeTargetForMarine(state, marine);
    if (melee) {
      return `1 PA requis pour l'assaut au corps-à-corps (${marine.ap} PA).`;
    }
    if (marine.isFlamer) {
      if (marine.ammo <= 0) return 'Plus de prométhium dans le Lance-Flammes (0/6).';
      return `2 PA requis pour le Lance-Flammes (${marine.name} : ${marine.ap} PA).`;
    }
    if (marine.ap < 1) {
      return `1 PA requis pour tirer (${marine.name} : ${marine.ap} PA).`;
    }
    const visible = getVisibleStealersForMarine(state, marine);
    if (visible.length === 0) {
      return 'Aucun Genestealer en ligne de vue frontale 90°.';
    }
    return 'Tir impossible actuellement.';
  }

  if (kind === 'OVERWATCH') {
    if (marine.isFlamer) return 'Le Lance-Flammes ne peut pas se mettre en Alerte.';
    if (marine.jammed) return 'Arme enrayée ! Désenrayez-la d’abord (1 PA).';
    if (marine.overwatch) return `${marine.name} est déjà en État d’Alerte.`;
    return `2 PA requis pour l’État d’Alerte (${marine.name} : ${marine.ap} PA).`;
  }

  if (kind === 'DOOR') {
    const frontDoor = getFrontDoorForMarine(state, marine);
    if (!frontDoor) return 'Aucune porte blindée devant ce Terminator.';
    return `1 PA requis pour actionner la porte (${marine.name} : ${marine.ap} PA).`;
  }

  if (kind === 'GUARD') {
    if (marine.guard) return `${marine.name} est déjà en Position de Garde.`;
    return `2 PA requis pour la Position de Garde (${marine.name} : ${marine.ap} PA).`;
  }

  if (kind === 'SPEND_CP') {
    return 'Plus de Points de Commandement (PC) ce tour.';
  }

  return 'Action indisponible actuellement.';
}
