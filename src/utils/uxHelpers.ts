import {
  DIR_DX,
  DIR_DY,
  getActionableDoorsTouchingTile,
  getDoorBetween,
  getSelectedMarine,
  inBounds,
  sameSection,
  type ActionableDoor,
} from '../game/board';
import {
  canMarineAct,
  checkFireButton,
  checkMarineAction,
  checkPhase,
  getActionCost,
  getFireMode,
  getFrontClosedDoor,
  type MarineActionKind,
} from '../game/actions';
import { getRangedWeapon } from '../game/combat';
import { checkPsychicPower, resolveClickIntent } from '../game/engine';
import {
  getMeleeTargetForMarine,
  hasLineOfSight,
  isInFrontArc,
} from '../game/pathfinding';
import { RULES } from '../game/rules';
import type { GameState, LoadoutId, Marine, Point } from '../game/types';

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
  /** Portes actionnables touchées par le clic lorsqu'un choix explicite (ou une porte diagonale) est proposé. */
  doorChoices?: ActionableDoor[];
}

export type TacticalActionKind =
  | 'FWD'
  | 'DIAG_L'
  | 'DIAG_R'
  | 'BACK'
  | 'BACK_L'
  | 'BACK_R'
  | 'LADDER'
  | 'RELOAD'
  | 'GIVE'
  | 'ATTACK_DOOR'
  | 'TURN_L'
  | 'TURN_R'
  | 'FIRE'
  | 'SHOOT'
  | 'MELEE'
  | 'OVERWATCH'
  | 'DOOR'
  | 'GUARD'
  | 'SPEND_CP'
  | 'END_TURN';

export function formatMarineWeapon(
  marine: Pick<Marine, 'weapon' | 'isFlamer' | 'ammo'> & Partial<Pick<Marine, 'ranged' | 'psi' | 'reloaded'>>,
): string {
  if (marine.isFlamer) {
    return `Lance-Flammes (${marine.ammo}/${RULES.flamerAmmo})`;
  }
  if (marine.ranged === 'ASSAULT_CANNON') {
    return `Canon d'Assaut (${marine.ammo} tirs${marine.reloaded ? '' : ' · 1 recharge'})`;
  }
  if (marine.psi !== undefined) return `${marine.weapon} · Psi ${marine.psi}`;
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
  if (marine.activation === 'DONE' && marine.ap <= 0) {
    return {
      label: 'ACTIVÉ',
      shortIcon: '',
      canvasSymbol: '',
      canvasColor: null,
      tone: 'spent',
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

export type CatRetrievalFocus =
  | { kind: 'NONE' }
  | { kind: 'PICKUP_CAT'; catPos: Point; extractionZone: readonly Point[] }
  | { kind: 'DELIVER_CAT'; carrierId: string; carrierCode: string; extractionZone: readonly Point[] };

/**
 * Détermine la cible visuelle prioritaire d'une mission `CAT_RETRIEVAL` :
 * - tant que le C.A.T. est au sol → `PICKUP_CAT` (mettre en avant le colis) ;
 * - une fois porté par un Terminator vivant → `DELIVER_CAT` (mettre en avant la zone de dépôt) ;
 * - pour tout autre type de mission → `NONE` (zone ignorée).
 */
export function getCatRetrievalFocus(
  state: Pick<GameState, 'mission' | 'catPos' | 'marines'>,
): CatRetrievalFocus {
  if (state.mission.winType !== 'CAT_RETRIEVAL') {
    return { kind: 'NONE' };
  }
  const extractionZone = state.mission.extractionZone ?? [];
  const carrier = state.marines.find((m) => m.alive && m.hasCat);
  if (carrier) {
    return {
      kind: 'DELIVER_CAT',
      carrierId: carrier.id,
      carrierCode: carrier.code,
      extractionZone,
    };
  }
  if (state.catPos) {
    return {
      kind: 'PICKUP_CAT',
      catPos: state.catPos,
      extractionZone,
    };
  }
  return { kind: 'NONE' };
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
    return carrier
      ? `Extraire C.A.T. (${carrier.code}) — Porter le C.A.T. vers la zone`
      : state.mission.shortObj;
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
 * Analyse en lecture seule un clic sur la case (x, y) afin de fournir un feedback
 * visuel et textuel précis pour chaque clic invalide sans modifier la logique moteur.
 */
export function explainCanvasClick(
  state: GameState,
  x: number,
  y: number,
): CanvasClickDiagnostic {
  if (state.placement) {
    return resolveClickIntent(state, x, y).kind === 'PLACE'
      ? { accepted: true, reason: null }
      : { accepted: false, reason: 'Placez les Genestealers sur une case en surbrillance, adjacente à l’écho.' };
  }
  const phaseReason = checkPhase(state);
  if (phaseReason && state.phase !== 'GAMEOVER') {
    return { accepted: false, reason: phaseReason };
  }
  if (state.phase === 'GAMEOVER') {
    return { accepted: false, reason: 'Partie terminée — relancez ou changez de mission.' };
  }
  if (!inBounds(state, x, y)) {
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
          !sameSection(state, sel.x, sel.y, x, y) &&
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
    case 'PLACE':
    case 'PSI':
      return { accepted: true, reason: null };
    case 'NONE':
      break;
  }

  // Si la case cliquée borde des portes actionnables (ex. porte frontale diagonale ou plusieurs portes ambiguës),
  // proposer le choix explicite au lieu d'un refus muet.
  if (!state.targetMode && state.grid[y][x] !== 0) {
    const touchingDoors = getActionableDoorsTouchingTile(state, sel, x, y);
    if (touchingDoors.length > 0) {
      return { accepted: false, reason: null, doorChoices: touchingDoors };
    }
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
    if (sel.ranged === null) {
      return {
        accepted: false,
        reason: `${sel.name} n'a pas d'arme de tir : engagez le corps-à-corps.`,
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
  BACK_L: 'BACK_L',
  BACK_R: 'BACK_R',
  LADDER: 'LADDER',
  RELOAD: 'RELOAD',
  GIVE: 'GIVE',
  ATTACK_DOOR: 'ATTACK_DOOR',
  TURN_L: 'TURN',
  TURN_R: 'TURN',
  SHOOT: 'SHOOT',
  MELEE: 'MELEE',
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

/** Un bandeau tactique (placement, réaction, Commandement, ciblage psy) est affiché. */
export function hasTacticalPrompt(
  state: Pick<
    GameState,
    'started' | 'phase' | 'placement' | 'reaction' | 'isAnimating' | 'targetMode'
  >,
): boolean {
  if (!state.started || state.phase === 'GAMEOVER') return false;
  if (state.placement || state.reaction) return true;
  return state.phase === 'MARINES' && state.targetMode !== null && state.targetMode !== 'FLAMER';
}

export interface TooltipLayout {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

export const TOOLTIP_MAX_WIDTH = 240;
const TOOLTIP_EDGE_PADDING = 8;
const TOOLTIP_GAP = 8;

/**
 * Calcule la position d'un tooltip pour qu'il reste lisible au-dessus ou au-dessous
 * du bouton survolé sans jamais déborder de la fenêtre.
 */
export function computeTooltipPosition(
  rect: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width'>,
  viewportWidth: number,
  viewportHeight: number,
): TooltipLayout {
  const halfEst = Math.min(TOOLTIP_MAX_WIDTH / 2, (viewportWidth - TOOLTIP_EDGE_PADDING * 2) / 2);
  const centerX = rect.left + rect.width / 2;
  const clampedCenterX = Math.max(
    TOOLTIP_EDGE_PADDING + halfEst,
    Math.min(viewportWidth - TOOLTIP_EDGE_PADDING - halfEst, centerX),
  );

  const placement: 'above' | 'below' =
    rect.top >= 74 || rect.bottom + 74 > viewportHeight ? 'above' : 'below';
  const top = placement === 'above' ? rect.top - TOOLTIP_GAP : rect.bottom + TOOLTIP_GAP;

  return {
    left: Math.round(clampedCenterX),
    top: Math.round(top),
    placement,
  };
}

export type VisibleControlId =
  | 'turn-left'
  | 'turn-right'
  | 'ladder'
  | 'fire'
  | 'overwatch'
  | 'door'
  | 'guard'
  | 'reroll-cp'
  | 'shoot-melee'
  | 'melee-alt'
  | 'reload'
  | 'attack-door'
  | 'give'
  | 'psi-prescience'
  | 'psi-barrier'
  | 'psi-storm'
  | 'psi-storm-section'
  | 'spend-cp'
  | 'undo'
  | 'end-turn'
  | 'reaction-pass'
  | 'skip-ai';

/**
 * Calcule l'ensemble exact des boutons de commande réellement utilisables à cet instant,
 * afin de ne jamais encombrer l'interface avec des boutons morts ou hors contexte.
 */
export function getVisibleControlIds(
  state: GameState,
  canUndo = false,
): Set<VisibleControlId> {
  const visible = new Set<VisibleControlId>();
  if (!state.started || state.phase === 'GAMEOVER' || state.phase === 'MENU') {
    return visible;
  }

  if (state.phase === 'STEALERS' && !state.reaction && !state.placement) {
    visible.add('skip-ai');
    return visible;
  }

  const m = getSelectedMarine(state);
  const canAct = canMarineAct(state) && m !== null;
  const inReaction = state.reaction?.stage === 'CP';

  if (canAct && m) {
    if (checkMarineAction(state, m, 'TURN').ok) {
      visible.add('turn-left');
      visible.add('turn-right');
    }
    if (checkMarineAction(state, m, 'LADDER').ok) {
      visible.add('ladder');
    }

    const fireMode = getFireMode(state, m);
    const cancelFlamer = fireMode === 'FLAMER' && state.targetMode === 'FLAMER';
    if (cancelFlamer || checkFireButton(state, m).ok) {
      visible.add('fire');
    }
    if (checkMarineAction(state, m, 'OVERWATCH').ok) {
      visible.add('overwatch');
    }
    if (checkMarineAction(state, m, 'DOOR').ok) {
      visible.add('door');
    }
    if (checkMarineAction(state, m, 'GUARD').ok) {
      visible.add('guard');
    }

    if (
      state.phase === 'MARINES' &&
      state.cpRerollAvailable &&
      state.marines.some((u) => u.alive && u.role === 'SERGEANT')
    ) {
      visible.add('reroll-cp');
    }

    const weapon = getRangedWeapon(m);
    const meleeTarget = getMeleeTargetForMarine(state, m);
    if (meleeTarget && weapon !== null) {
      if (fireMode === 'MELEE') {
        const ok =
          weapon === 'HEAVY_FLAMER'
            ? state.targetMode === 'FLAMER' || checkMarineAction(state, m, 'FLAMER').ok
            : checkMarineAction(state, m, 'SHOOT').ok;
        if (ok) visible.add('shoot-melee');
      } else if (fireMode === 'UNJAM' && checkMarineAction(state, m, 'MELEE').ok) {
        visible.add('melee-alt');
      }
    }

    if (
      weapon === 'ASSAULT_CANNON' &&
      m.ammo < RULES.cannonAmmo &&
      checkMarineAction(state, m, 'RELOAD').ok
    ) {
      visible.add('reload');
    }
    if (
      getFrontClosedDoor(state, m) &&
      fireMode !== 'ATTACK_DOOR' &&
      checkMarineAction(state, m, 'ATTACK_DOOR').ok
    ) {
      visible.add('attack-door');
    }
    if (m.hasCat && checkMarineAction(state, m, 'GIVE').ok) {
      visible.add('give');
    }

    if (m.role === 'LIBRARIAN' && state.phase === 'MARINES') {
      if (checkPsychicPower(state, RULES.psi.prescience) === null && state.cpSpent > 0) {
        visible.add('psi-prescience');
      }
      if (
        state.targetMode === 'PSI_BARRIER' ||
        checkPsychicPower(state, RULES.psi.barrier) === null
      ) {
        visible.add('psi-barrier');
      }
      if (
        state.targetMode === 'PSI_STORM' ||
        checkPsychicPower(state, RULES.psi.storm) === null
      ) {
        visible.add('psi-storm');
      }
      if (
        state.targetMode === 'PSI_STORM_SECTION' ||
        checkPsychicPower(state, RULES.psi.storm) === null
      ) {
        visible.add('psi-storm-section');
      }
    }

    if (checkMarineAction(state, m, 'SPEND_CP').ok) {
      visible.add('spend-cp');
    }
  }

  if (canUndo && state.phase === 'MARINES' && !state.placement) {
    visible.add('undo');
  }
  if (state.phase === 'MARINES' && !state.isAnimating && !state.placement) {
    visible.add('end-turn');
  }
  if (inReaction) {
    visible.add('reaction-pass');
  }

  return visible;
}

export const ROLE_WEAPON_ACCENT: Readonly<Record<LoadoutId, string>> = {
  SERGEANT_SWORD: 'text-amber-300',
  HEAVY_FLAMER: 'text-orange-400',
  ASSAULT_CANNON: 'text-sky-300',
  STORM_BOLTER: 'text-slate-200',
  CHAINFIST: 'text-cyan-300',
  LIGHTNING_CLAWS: 'text-emerald-300',
  THUNDER_HAMMER: 'text-indigo-300',
  LIBRARIAN: 'text-purple-300',
};

export interface RectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LocatorSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  targetRadius: number;
}

/**
 * Calcule le segment écran reliant le bord le plus proche du bouton d'escouade (`chipRect`)
 * au centre exact de la case `(tileX, tileY)` du Terminator sur le `<canvas>` (`canvasRect`).
 */
export function computeTerminatorLocatorSegment(
  chipRect: RectLike,
  canvasRect: RectLike,
  cols: number,
  rows: number,
  tileX: number,
  tileY: number,
  borderPx = 1,
): LocatorSegment | null {
  if (
    cols <= 0 ||
    rows <= 0 ||
    canvasRect.width <= borderPx * 2 ||
    canvasRect.height <= borderPx * 2
  ) {
    return null;
  }

  const innerW = canvasRect.width - borderPx * 2;
  const innerH = canvasRect.height - borderPx * 2;
  const tileW = innerW / cols;
  const tileH = innerH / rows;

  const x2 = canvasRect.left + borderPx + (tileX + 0.5) * tileW;
  const y2 = canvasRect.top + borderPx + (tileY + 0.5) * tileH;

  const cx = chipRect.left + chipRect.width / 2;
  const cy = chipRect.top + chipRect.height / 2;

  const x1 = Math.max(chipRect.left, Math.min(chipRect.left + chipRect.width, x2));
  const y1 = Math.max(chipRect.top, Math.min(chipRect.top + chipRect.height, y2));

  const startX = Math.hypot(x2 - x1, y2 - y1) < 4 ? cx : x1;
  const startY = Math.hypot(x2 - x1, y2 - y1) < 4 ? cy : y1;

  return {
    x1: Math.round(startX * 10) / 10,
    y1: Math.round(startY * 10) / 10,
    x2: Math.round(x2 * 10) / 10,
    y2: Math.round(y2 * 10) / 10,
    targetRadius: Math.max(13, Math.min(28, Math.round(Math.min(tileW, tileH) * 0.56))),
  };
}

export type ControlAccordionId = 'combat' | 'equipment';

/**
 * Bascule l'ouverture d'un groupe de boutons en mode accordéon strict :
 * déplier un second groupe referme automatiquement celui précédemment ouvert.
 */
export function toggleControlAccordion(
  current: ControlAccordionId | null,
  target: ControlAccordionId,
): ControlAccordionId | null {
  return current === target ? null : target;
}
