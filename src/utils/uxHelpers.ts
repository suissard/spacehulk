import {
  DIR_DX,
  DIR_DY,
  getDoorBetween,
  getSelectedMarine,
  inBounds,
} from '../game/board';
import {
  checkFireButton,
  checkMarineAction,
  checkPhase,
  getActionCost,
  type MarineActionKind,
} from '../game/actions';
import { resolveClickIntent } from '../game/engine';
import {
  hasLineOfSight,
  isInFrontArc,
} from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { GameState, Marine, Point } from '../game/types';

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
    return `Lance-Flammes (${marine.ammo}/${RULES.flamerAmmo})`;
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
  const maxRange = marine.isFlamer ? RULES.flamerRange : RULES.bolterRange;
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

  // Même décision que le moteur : si le clic déclenche une action, il est « accepté ».
  // Les refus déjà signalés par un toast moteur (PA manquants…) gardent `reason: null`.
  const intent = resolveClickIntent(state, x, y);
  switch (intent.kind) {
    case 'FLAMER':
      return {
        accepted:
          state.grid[y][x] !== 0 &&
          hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, RULES.flamerRange),
        reason: null,
      };
    case 'MELEE':
      return { accepted: checkMarineAction(state, sel, 'MELEE').ok, reason: null };
    case 'DOOR':
      return {
        accepted: checkMarineAction(state, sel, 'DOOR', { doorKey: intent.doorKey }).ok,
        reason: null,
      };
    case 'SELECT':
    case 'SHOOT':
    case 'MOVE':
      return { accepted: true, reason: null };
    case 'NONE':
      break;
  }

  // Aucun effet : on explique pourquoi.
  const clickedStealer = state.stealers.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedStealer) {
    const dist = Math.abs(sel.x - x) + Math.abs(sel.y - y);
    const isFrontAdj =
      dist === 1 &&
      sel.x + DIR_DX[sel.dir] === x &&
      sel.y + DIR_DY[sel.dir] === y;

    if (isFrontAdj) {
      return { accepted: false, reason: `Porte fermée devant ce Genestealer (${getActionCost('DOOR')} PA pour ouvrir).` };
    }

    if (dist === 1) {
      return {
        accepted: false,
        reason: `Pivotez face au Genestealer (${getActionCost('TURN')} PA) pour engager le corps-à-corps.`,
      };
    }

    if (sel.isFlamer) {
      return {
        accepted: false,
        reason: `${sel.name} utilise le Lance-Flammes : activez « Flamme » (${getActionCost('FLAMER')} PA) puis visez.`,
      };
    }
    if (sel.jammed) {
      return {
        accepted: false,
        reason: `Fulgurant enrayé ! Cliquez sur « Désenrayer » (${getActionCost('UNJAM')} PA) avant de tirer.`,
      };
    }
    if (sel.ap < getActionCost('SHOOT')) {
      return {
        accepted: false,
        reason: `${sel.name} n'a plus de PA — utilisez +${RULES.apPerCommandPoint} PA (PC) ou changez de Marine.`,
      };
    }
    if (!isInFrontArc(sel.x, sel.y, sel.dir, x, y)) {
      return {
        accepted: false,
        reason: `Cible hors arc frontal 90° — pivotez votre Terminator (${getActionCost('TURN')} PA).`,
      };
    }
    if (Math.max(Math.abs(x - sel.x), Math.abs(y - sel.y)) > RULES.bolterRange) {
      return {
        accepted: false,
        reason: `Genestealer hors portée (max ${RULES.bolterRange} cases).`,
      };
    }
    return {
      accepted: false,
      reason: 'Ligne de vue bloquée (mur, porte fermée, flammes ou unité).',
    };
  }

  const clickedBlip = state.blips.find((b) => b.alive && b.x === x && b.y === y);
  if (clickedBlip) {
    return {
      accepted: false,
      reason: 'Écho radar (Blip) : avancez en ligne de vue pour le révéler avant de tirer.',
    };
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);

  if (state.grid[y][x] === 0) {
    return { accepted: false, reason: 'Cloison blindée : case impraticable.' };
  }

  if (state.fireTiles[`${x},${y}`]) {
    return { accepted: false, reason: 'Case en flammes : passage bloqué jusqu’au tour suivant.' };
  }

  if (frontDoor && !frontDoor.open) {
    return { accepted: false, reason: `Pivotez face à la porte blindée pour l’ouvrir (${getActionCost('TURN')} PA).` };
  }

  const backX = sel.x - DIR_DX[sel.dir];
  const backY = sel.y - DIR_DY[sel.dir];
  if (x === backX && y === backY && sel.ap < getActionCost('BACK')) {
    return {
      accepted: false,
      reason: `Reculer coûte ${getActionCost('BACK')} PA (${sel.name} : ${sel.ap} PA).`,
    };
  }

  if (sel.ap <= 0) {
    return {
      accepted: false,
      reason: `${sel.name} n'a plus de PA — utilisez +${RULES.apPerCommandPoint} PA (PC) ou un autre Marine.`,
    };
  }

  const manhattan = Math.abs(x - sel.x) + Math.abs(y - sel.y);
  if (manhattan === 1) {
    return {
      accepted: false,
      reason: `Pas de déplacement latéral : pivotez de 90° (${getActionCost('TURN')} PA) puis avancez.`,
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
/** Action du pavé tactique → action vérifiée par `game/actions`. */
const TACTICAL_TO_ACTION: Partial<Record<TacticalActionKind, MarineActionKind>> = {
  FWD: 'FWD',
  DIAG_L: 'DIAG_L',
  DIAG_R: 'DIAG_R',
  BACK: 'BACK',
  TURN_L: 'TURN',
  TURN_R: 'TURN',
  OVERWATCH: 'OVERWATCH',
  DOOR: 'DOOR',
  GUARD: 'GUARD',
  SPEND_CP: 'SPEND_CP',
};

/** Explique pourquoi une action du pavé tactique est indisponible (mêmes règles que le moteur). */
export function explainActionUnavailable(
  kind: TacticalActionKind,
  state: GameState,
  marine: Marine | null,
): string {
  const phaseReason = checkPhase(state);
  if (phaseReason) return phaseReason;
  if (!marine) return 'Aucun Terminator actif.';

  const check =
    kind === 'FIRE'
      ? checkFireButton(state, marine)
      : TACTICAL_TO_ACTION[kind]
        ? checkMarineAction(state, marine, TACTICAL_TO_ACTION[kind]!)
        : null;
  if (check && !check.ok) return check.reason;
  return 'Action indisponible actuellement.';
}
