import {
  DIR_DX,
  DIR_DY,
  getActionableDoorsTouchingTile,
  getDoorBetween,
  getSelectedSalvager,
  inBounds,
  sameSection,
  type ActionableDoor,
} from '../game/board';
import {
  canSalvagerAct,
  checkFireButton,
  checkSalvagerAction,
  checkPhase,
  getActionCost,
  getActionCostForSalvager,
  getFireMode,
  getFrontClosedDoor,
  type SalvagerActionKind,
} from '../game/actions';
import { getRangedWeapon } from '../game/combat';
import { buildD100TargetPreview, type D100TargetPreviewInfo } from '../game/d100';
import {
  getWeaponDef,
  isAreaWeapon,
  weaponHasLimitedAmmo,
  weaponRange,
  weaponStartingAmmo,
} from '../game/weapons';
import { checkCemModule, resolveClickIntent } from '../game/engine';
import { planSalvagerMove } from '../game/movePreview';
import {
  getMeleeTargetForSalvager,
  getShootableDoorsForSalvager,
  getVisibleSporedForSalvager,
  hasLineOfSight,
  isInFrontArc,
} from '../game/pathfinding';
import { RULES } from '../game/rules';
import { isHoldZoneOccupied } from '../game/victory/defendZone';
import { requiresPostObjectiveExtraction } from '../game/victory/extractAfterObjective';
import type { GameState, LoadoutId, Point, Salvager, WinType } from '../game/types';

export type SalvagerStatusTone = 'ready' | 'jammed' | 'overwatch' | 'guard' | 'box' | 'spent';

export interface SalvagerStatusInfo {
  label: string;
  shortIcon: string;
  canvasSymbol: string;
  canvasColor: string | null;
  tone: SalvagerStatusTone;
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
  | 'PICKUP_LOOT'
  | 'SEAL_SPAWN'
  | 'ATTACK_DOOR'
  | 'TURN_L'
  | 'TURN_R'
  | 'FIRE'
  | 'SHOOT'
  | 'MELEE'
  | 'OVERWATCH'
  | 'DOOR'
  | 'WELD_DOOR'
  | 'SHOOT_DOOR'
  | 'GUARD'
  | 'SPEND_CP'
  | 'END_TURN';

export function formatSalvagerWeapon(
  salvager: Pick<Salvager, 'weapon' | 'isTorch' | 'ammo'> & Partial<Pick<Salvager, 'ranged' | 'cem' | 'reloaded'>>,
): string {
  const weapon = getRangedWeapon({ ranged: salvager.ranged, isTorch: salvager.isTorch });
  const def = getWeaponDef(weapon);
  if (def && def.ammo !== null) {
    if (def.mode === 'AREA') return `${def.shortName} (${salvager.ammo}/${def.ammo})`;
    const reload = def.reloadAmmo !== null && !salvager.reloaded ? ' · 1 recharge' : '';
    return `${def.name} (${salvager.ammo} tirs${reload})`;
  }
  if (salvager.cem !== undefined) return `${salvager.weapon} · CEM ${salvager.cem}`;
  return salvager.weapon;
}

export function getSalvagerStatusInfo(salvager: Salvager | null): SalvagerStatusInfo {
  if (!salvager) {
    return {
      label: 'PRÊT',
      shortIcon: '',
      canvasSymbol: '',
      canvasColor: null,
      tone: 'ready',
    };
  }
  if (salvager.jammed) {
    return {
      label: 'ENRAYÉ',
      shortIcon: '!',
      canvasSymbol: '!',
      canvasColor: '#f59e0b',
      tone: 'jammed',
    };
  }
  if (salvager.overwatch) {
    return {
      label: 'ALERTE',
      shortIcon: '👁',
      canvasSymbol: 'A',
      canvasColor: '#0284c7',
      tone: 'overwatch',
    };
  }
  if (salvager.guard) {
    return {
      label: 'GARDE',
      shortIcon: '🛡',
      canvasSymbol: 'G',
      canvasColor: '#0e7490',
      tone: 'guard',
    };
  }
  if (salvager.hasBlackBox) {
    return {
      label: 'PORTE BALISE',
      shortIcon: 'B',
      canvasSymbol: 'B',
      canvasColor: '#06b6d4',
      tone: 'box',
    };
  }
  if (salvager.activation === 'DONE' && salvager.ap <= 0) {
    return {
      label: 'ACTIVÉ',
      shortIcon: '',
      canvasSymbol: '',
      canvasColor: null,
      tone: 'spent',
    };
  }
  if (salvager.ap <= 0) {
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

export function getSquadRemainingAp(state: Pick<GameState, 'salvagers'>): number {
  let total = 0;
  for (const m of state.salvagers) {
    if (m.alive) total += Math.max(0, m.ap);
  }
  return total;
}

export type BoxRetrievalFocus =
  | { kind: 'NONE' }
  | { kind: 'PICKUP_BOX'; blackBoxPos: Point; extractionZone: readonly Point[] }
  | { kind: 'DELIVER_BOX'; carrierId: string; carrierCode: string; extractionZone: readonly Point[] };

/**
 * Détermine la cible visuelle prioritaire d'un contrat `BOX_RETRIEVAL` :
 * - tant que la Boîte Noire est au sol → `PICKUP_BOX` (mettre en avant la balise) ;
 * - une fois portée par un Ferrailleur vivant → `DELIVER_BOX` (mettre en avant la zone d'extraction) ;
 * - pour tout autre type de contrat → `NONE` (zone ignorée).
 */
export function getBoxRetrievalFocus(
  state: Pick<GameState, 'mission' | 'blackBoxPos' | 'salvagers'>,
): BoxRetrievalFocus {
  if (state.mission.winType !== 'BOX_RETRIEVAL') {
    return { kind: 'NONE' };
  }
  const extractionZone = state.mission.extractionZone ?? [];
  const carrier = state.salvagers.find((m) => m.alive && m.hasBlackBox);
  if (carrier) {
    return {
      kind: 'DELIVER_BOX',
      carrierId: carrier.id,
      carrierCode: carrier.code,
      extractionZone,
    };
  }
  if (state.blackBoxPos) {
    return {
      kind: 'PICKUP_BOX',
      blackBoxPos: state.blackBoxPos,
      extractionZone,
    };
  }
  return { kind: 'NONE' };
}

export function getObjectiveIcon(winType: WinType): string {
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
    case 'ASSASSINATION':
      return '🎯';
    case 'SECURE':
      return '🔒';
    case 'DEFEND':
      return '🏰';
  }
}

export function getObjectiveSummary(
  state: Pick<GameState, 'mission' | 'kills' | 'turn' | 'salvagers' | 'objectiveComplete'> &
    Partial<
      Pick<
        GameState,
        | 'bossId'
        | 'spored'
        | 'sealedEntries'
        | 'holdTurns'
        | 'purgedSectors'
        | 'objectiveImpossible'
        | 'objectiveImpossibleReason'
      >
    >,
): string {
  if (state.objectiveImpossible) {
    const reasonText =
      state.objectiveImpossibleReason === 'TORCH_LOST'
        ? 'Chalumeau perdu'
        : state.objectiveImpossibleReason === 'BLACK_BOX_LOST'
          ? 'Balise perdue'
          : 'Objectif irréalisable';
    return `Mission perdue (${reasonText}) — repli vers la zone d'extraction`;
  }
  if (state.objectiveComplete && requiresPostObjectiveExtraction(state.mission)) {
    return "Objectif accompli — rejoindre la zone d'extraction";
  }
  if (state.mission.winType === 'PURGE_ROOM') {
    const sectors = state.mission.infestedSectors;
    if (sectors && sectors.length > 1) {
      const purged = state.purgedSectors?.length ?? 0;
      return `Secteurs purgés : ${purged}/${sectors.length}`;
    }
    return state.mission.shortObj;
  }
  if (state.mission.winType === 'DEFEND') {
    const held = state.holdTurns ?? 0;
    const target = state.mission.winTarget;
    const occupied = isHoldZoneOccupied(state);
    if (held > 0 && !occupied) {
      return `⚠️ Zone vide (${held}/${target}) — RAZ en fin de tour !`;
    }
    if (occupied) {
      return `🏰 Zone tenue : ${held}/${target} tours`;
    }
    return `🏰 Tenir la zone : ${held}/${target} tours`;
  }
  if (state.mission.winType === 'KILL_COUNT') {
    return `Sporulés : ${state.kills}/${state.mission.winTarget}`;
  }
  if (state.mission.winType === 'SURVIVE_TURNS') {
    return `Survivre : Tour ${state.turn}/${state.mission.winTarget}`;
  }
  if (state.mission.winType === 'ASSASSINATION') {
    const boss = state.bossId
      ? state.spored?.find((s) => s.id === state.bossId)
      : undefined;
    if (boss) {
      if (!boss.alive) {
        return requiresPostObjectiveExtraction(state.mission)
          ? "Objectif accompli — rejoindre la zone d'extraction"
          : 'Cible Alpha éliminée';
      }
      if (boss.d100) {
        return `Cible Alpha : ${Math.max(0, boss.d100.hp)}/${boss.d100.maxHp} PV`;
      }
      return 'Cible Alpha : active';
    }
    return state.mission.shortObj;
  }
  if (state.mission.winType === 'SECURE') {
    const sealed = state.sealedEntries?.length ?? 0;
    return `Brèches scellées : ${sealed}/${state.mission.winTarget}`;
  }
  if (state.mission.winType === 'BOX_RETRIEVAL') {
    const carrier = state.salvagers.find((m) => m.alive && m.hasBlackBox);
    if (carrier) {
      return state.mission.isExtractionAtEntry === false
        ? `Extraire balise (${carrier.code}) — Rejoindre la zone d'extraction`
        : `Extraire balise (${carrier.code}) — Porter la Boîte Noire vers le sas`;
    }
    return state.mission.shortObj;
  }
  return state.mission.shortObj;
}

/**
 * Calcule toutes les cases visibles dans l'arc frontal 90° du Ferrailleur sélectionné
 * (lecture seule, sans effet sur les règles).
 */
export function getFiringArcTiles(state: GameState, salvager: Salvager | null): Point[] {
  if (!salvager || !salvager.alive) return [];
  const maxRange = weaponRange(getRangedWeapon(salvager));
  const tiles: Point[] = [];
  for (let y = 0; y < state.rows; y++) {
    for (let x = 0; x < state.cols; x++) {
      if (state.grid[y][x] === 0) continue;
      if (x === salvager.x && y === salvager.y) continue;
      if (hasLineOfSight(state, salvager.x, salvager.y, salvager.dir, x, y, maxRange)) {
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
      : { accepted: false, reason: 'Placez les Sporulés sur une case en surbrillance, adjacente au signal.' };
  }
  const phaseReason = checkPhase(state);
  if (phaseReason && state.phase !== 'GAMEOVER') {
    return { accepted: false, reason: phaseReason };
  }
  if (state.phase === 'GAMEOVER') {
    return { accepted: false, reason: 'Contrat terminé — relancez ou changez de secteur.' };
  }
  if (!inBounds(state, x, y)) {
    return { accepted: false, reason: null };
  }

  const sel = getSelectedSalvager(state);
  if (!sel) {
    return { accepted: false, reason: 'Aucun Ferrailleur actif.' };
  }

  // Même décision que le moteur : si le clic déclenche une action, il est « accepté ».
  // Les refus déjà signalés par un toast moteur (PA manquants…) gardent `reason: null`.
  const intent = resolveClickIntent(state, x, y);
  switch (intent.kind) {
    case 'TORCH':
      return {
        accepted:
          state.grid[y][x] !== 0 &&
          !sameSection(state, sel.x, sel.y, x, y) &&
          hasLineOfSight(state, sel.x, sel.y, sel.dir, x, y, weaponRange(getRangedWeapon(sel))),
        reason: null,
      };
    case 'MELEE':
      return { accepted: checkSalvagerAction(state, sel, 'MELEE').ok, reason: null };
    case 'DOOR':
      return {
        accepted: checkSalvagerAction(state, sel, 'DOOR', { doorKey: intent.doorKey }).ok,
        reason: null,
      };
    case 'SELECT':
    case 'SHOOT':
    case 'MOVE':
    case 'MOVE_PATH':
    case 'PLACE':
    case 'CEM':
      return { accepted: true, reason: null };
    case 'NONE':
      break;
  }

  // Si la case cliquée borde des portes actionnables (ex. porte frontale diagonale ou plusieurs portes ambiguës),
  // proposer le choix explicite au lieu d'un refus muet.
  if (!state.targetMode && state.grid[y][x] !== 0) {
    if (planSalvagerMove(state, sel, x, y).possible) {
      return { accepted: true, reason: null };
    }
    const touchingDoors = getActionableDoorsTouchingTile(state, sel, x, y);
    if (touchingDoors.length > 0) {
      return { accepted: false, reason: null, doorChoices: touchingDoors };
    }
  }

  // Aucun effet : on explique pourquoi.
  const clickedSpored = state.spored.find((s) => s.alive && s.x === x && s.y === y);
  if (clickedSpored) {
    const dist = Math.abs(sel.x - x) + Math.abs(sel.y - y);
    const isFrontAdj =
      dist === 1 &&
      sel.x + DIR_DX[sel.dir] === x &&
      sel.y + DIR_DY[sel.dir] === y;

    if (isFrontAdj) {
      return { accepted: false, reason: `Sas fermé devant ce Sporulé (${getActionCost('DOOR')} PA pour ouvrir).` };
    }

    if (dist === 1) {
      return {
        accepted: false,
        reason: `Pivotez face au Sporulé (${getActionCostForSalvager(state, sel, 'TURN')} PA) pour engager le corps-à-corps.`,
      };
    }

    const selWeapon = getRangedWeapon(sel);
    if (isAreaWeapon(selWeapon)) {
      return {
        accepted: false,
        reason: `${sel.name} utilise une arme de zone : activez « Chalumeau » (${getActionCost('TORCH')} PA) puis visez.`,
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
        reason: `${getWeaponDef(selWeapon)?.shortName ?? 'Arme'} enrayé(e) ! Cliquez sur « Désenrayer » (${getActionCost('UNJAM')} PA) avant de tirer.`,
      };
    }
    if (sel.ap < getActionCost('SHOOT')) {
      return {
        accepted: false,
        reason: `${sel.name} n'a plus de PA — utilisez +${RULES.apPerCommandPoint} PA (PC) ou changez de Ferrailleur.`,
      };
    }
    if (!isInFrontArc(sel.x, sel.y, sel.dir, x, y)) {
      return {
        accepted: false,
        reason: `Cible hors arc frontal 90° — pivotez votre Ferrailleur (${getActionCostForSalvager(state, sel, 'TURN')} PA).`,
      };
    }
    if (weaponHasLimitedAmmo(selWeapon) && sel.ammo <= 0) {
      return { accepted: false, reason: `${getWeaponDef(selWeapon)?.name ?? 'Arme'} à sec.` };
    }
    if (Math.max(Math.abs(x - sel.x), Math.abs(y - sel.y)) > weaponRange(selWeapon)) {
      return {
        accepted: false,
        reason: `Sporulé hors portée (max ${weaponRange(selWeapon)} cases).`,
      };
    }
    return {
      accepted: false,
      reason: 'Ligne de vue bloquée (cloison, sas fermé, torchère ou unité).',
    };
  }

  const clickedBlip = state.blips.find((b) => b.alive && b.x === x && b.y === y);
  if (clickedBlip) {
    return {
      accepted: false,
      reason: 'Écho spore : avancez en ligne de vue pour le révéler avant de tirer.',
    };
  }

  const frontDoor = getDoorBetween(state, sel.x, sel.y, x, y);

  if (state.grid[y][x] === 0) {
    return { accepted: false, reason: 'Cloison soudée : case impraticable.' };
  }

  if (frontDoor && !frontDoor.open) {
    return {
      accepted: false,
      reason: `Pivotez face au sas pressurisé pour l’ouvrir (${getActionCostForSalvager(state, sel, 'TURN')} PA).`,
    };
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
      reason: `${sel.name} n'a plus de PA — utilisez +${RULES.apPerCommandPoint} PA (PC) ou un autre Ferrailleur.`,
    };
  }

  const manhattan = Math.abs(x - sel.x) + Math.abs(y - sel.y);
  if (manhattan === 1) {
    return {
      accepted: false,
      reason: `Pas de déplacement latéral : pivotez de 90° (${getActionCostForSalvager(state, sel, 'TURN')} PA) puis avancez.`,
    };
  }

  return {
    accepted: false,
    reason: 'Case hors de portée — touchez une case surlignée en vert.',
  };
}

/** Action du pavé tactique → action vérifiée par `game/actions`. */
const TACTICAL_TO_ACTION: Partial<Record<TacticalActionKind, SalvagerActionKind>> = {
  FWD: 'FWD',
  DIAG_L: 'DIAG_L',
  DIAG_R: 'DIAG_R',
  BACK: 'BACK',
  BACK_L: 'BACK_L',
  BACK_R: 'BACK_R',
  LADDER: 'LADDER',
  RELOAD: 'RELOAD',
  GIVE: 'GIVE',
  PICKUP_LOOT: 'PICKUP_LOOT',
  SEAL_SPAWN: 'SEAL_SPAWN',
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
  salvager: Salvager | null,
): string {
  const phaseReason = checkPhase(state);
  if (phaseReason) return phaseReason;
  if (!salvager) return 'Aucun Ferrailleur actif.';

  const check =
    kind === 'FIRE'
      ? checkFireButton(state, salvager)
      : TACTICAL_TO_ACTION[kind]
        ? checkSalvagerAction(state, salvager, TACTICAL_TO_ACTION[kind]!)
        : null;
  if (check && !check.ok) return check.reason;
  return 'Action indisponible actuellement.';
}

/** Un bandeau tactique (placement, réaction, Commandement, ciblage CEM) est affiché. */
export function hasTacticalPrompt(
  state: Pick<
    GameState,
    'started' | 'phase' | 'placement' | 'reaction' | 'isAnimating' | 'targetMode'
  >,
): boolean {
  if (!state.started || state.phase === 'GAMEOVER') return false;
  if (state.placement || state.reaction) return true;
  return state.phase === 'SALVAGERS' && state.targetMode !== null && state.targetMode !== 'TORCH';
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
  | 'weld-door'
  | 'shoot-door'
  | 'guard'
  | 'reroll-cp'
  | 'shoot-melee'
  | 'shoot-and-move'
  | 'melee-alt'
  | 'reload'
  | 'recharge-energy'
  | 'attack-door'
  | 'give'
  | 'pickup-loot'
  | 'seal-spawn'
  | 'cem-analyze'
  | 'cem-barrier'
  | 'cem-surge'
  | 'cem-surge-section'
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

  if (state.phase === 'SPORED' && !state.reaction && !state.placement) {
    visible.add('skip-ai');
    return visible;
  }

  const m = getSelectedSalvager(state);
  const canAct = canSalvagerAct(state) && m !== null;
  const inReaction = state.reaction?.stage === 'CP';

  if (canAct && m) {
    if (checkSalvagerAction(state, m, 'TURN').ok) {
      visible.add('turn-left');
      visible.add('turn-right');
    }
    if (checkSalvagerAction(state, m, 'LADDER').ok) {
      visible.add('ladder');
    }

    const fireMode = getFireMode(state, m);
    const cancelTorch = fireMode === 'TORCH' && state.targetMode === 'TORCH';
    if (cancelTorch || checkFireButton(state, m).ok) {
      visible.add('fire');
    }
    if (checkSalvagerAction(state, m, 'OVERWATCH').ok) {
      visible.add('overwatch');
    }
    if (checkSalvagerAction(state, m, 'DOOR').ok) {
      visible.add('door');
    }
    if (checkSalvagerAction(state, m, 'WELD_DOOR').ok) {
      visible.add('weld-door');
    }
    const shootableDoors = getShootableDoorsForSalvager(state, m);
    if (
      shootableDoors.length > 0 &&
      checkSalvagerAction(state, m, 'SHOOT_DOOR', { doorKey: shootableDoors[0].key }).ok
    ) {
      visible.add('shoot-door');
    }
    if (checkSalvagerAction(state, m, 'GUARD').ok) {
      visible.add('guard');
    }

    if (
      state.phase === 'SALVAGERS' &&
      state.cpRerollAvailable &&
      state.salvagers.some((u) => u.alive && u.role === 'FOREMAN')
    ) {
      visible.add('reroll-cp');
    }

    const weapon = getRangedWeapon(m);
    if (checkSalvagerAction(state, m, 'SHOOT_AND_MOVE').ok) {
      visible.add('shoot-and-move');
    }
    const meleeTarget = getMeleeTargetForSalvager(state, m);
    if (meleeTarget && weapon !== null) {
      if (fireMode === 'MELEE') {
        const ok =
          isAreaWeapon(weapon)
            ? state.targetMode === 'TORCH' || checkSalvagerAction(state, m, 'TORCH').ok
            : checkSalvagerAction(state, m, 'SHOOT').ok;
        if (ok) visible.add('shoot-melee');
      } else if (fireMode === 'UNJAM' && checkSalvagerAction(state, m, 'MELEE').ok) {
        visible.add('melee-alt');
      }
    }

    if (
      getWeaponDef(weapon)?.reloadAmmo != null &&
      m.ammo < weaponStartingAmmo(weapon) &&
      checkSalvagerAction(state, m, 'RELOAD').ok
    ) {
      visible.add('reload');
    }
    if (checkSalvagerAction(state, m, 'RECHARGE_ENERGY').ok) {
      visible.add('recharge-energy');
    }
    if (
      getFrontClosedDoor(state, m) &&
      fireMode !== 'ATTACK_DOOR' &&
      checkSalvagerAction(state, m, 'ATTACK_DOOR').ok
    ) {
      visible.add('attack-door');
    }
    if (m.hasBlackBox && checkSalvagerAction(state, m, 'GIVE').ok) {
      visible.add('give');
    }
    if (checkSalvagerAction(state, m, 'PICKUP_LOOT').ok) {
      visible.add('pickup-loot');
    }
    if (checkSalvagerAction(state, m, 'SEAL_SPAWN').ok) {
      visible.add('seal-spawn');
    }

    if (m.role === 'CEM_OP' && state.phase === 'SALVAGERS') {
      if (checkCemModule(state, RULES.cem.analyze) === null && state.cpSpent > 0) {
        visible.add('cem-analyze');
      }
      if (
        state.targetMode === 'CEM_BARRIER' ||
        checkCemModule(state, RULES.cem.barrier) === null
      ) {
        visible.add('cem-barrier');
      }
      if (
        state.targetMode === 'CEM_SURGE' ||
        checkCemModule(state, RULES.cem.surge) === null
      ) {
        visible.add('cem-surge');
      }
      if (
        state.targetMode === 'CEM_SURGE_SECTION' ||
        checkCemModule(state, RULES.cem.surge) === null
      ) {
        visible.add('cem-surge-section');
      }
    }

    if (checkSalvagerAction(state, m, 'SPEND_CP').ok) {
      visible.add('spend-cp');
    }
  }

  if (canUndo && state.phase === 'SALVAGERS' && !state.placement) {
    visible.add('undo');
  }
  if (state.phase === 'SALVAGERS' && !state.isAnimating && !state.placement) {
    visible.add('end-turn');
  }
  if (inReaction) {
    visible.add('reaction-pass');
  }

  return visible;
}

export const ROLE_WEAPON_ACCENT: Readonly<Record<LoadoutId, string>> = {
  FOREMAN_CUTTER: 'text-amber-300',
  TORCH_PURGER: 'text-orange-400',
  ROTARY_AUTOCANNON: 'text-sky-300',
  HEAVY_RIVETER: 'text-slate-200',
  BREACH_SAW: 'text-cyan-300',
  DUAL_SHEARS: 'text-teal-300',
  RAM_SHIELD: 'text-blue-300',
  CEM_OPERATOR: 'text-cyan-200',
  PULSE_CARBINE: 'text-teal-200',
  ARC_PROJECTOR: 'text-sky-200',
  CRYO_FLECHETTE: 'text-cyan-200',
  COHERENT_BEAM: 'text-amber-200',
  SONIC_CANNON: 'text-yellow-200',
  HELIO_PLASMA: 'text-orange-300',
  THERMAL_LANCE: 'text-amber-300',
  SWARM_MISSILES: 'text-orange-300',
  MAG_RAIL: 'text-sky-200',
  GRAVITY_LANCE: 'text-indigo-200',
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
 * Calcule le segment écran reliant le bord le plus proche du bouton d'équipe (`chipRect`)
 * au centre exact de la case `(tileX, tileY)` du Ferrailleur sur le `<canvas>` (`canvasRect`).
 */
export function computeSalvagerLocatorSegment(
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

/**
 * Détermine si un tap sur la case `(x, y)` doit ouvrir la fiche consultative
 * de l'unité déjà sélectionnée, sans perturber les modes de ciblage ou de placement.
 */
export function shouldOpenSelectedUnitDetail(
  state: GameState,
  x: number,
  y: number,
  options?: { readonly doorPickerOpen?: boolean },
): boolean {
  if (!state.started || state.gameOver) return false;
  if (state.targetMode || state.placement || options?.doorPickerOpen) return false;
  const sel = getSelectedSalvager(state);
  return Boolean(sel && sel.alive && sel.x === x && sel.y === y);
}

/**
 * Construit un aperçu d100 contextuel pour la fiche d'unité
 * (mêlée au contact, sinon tir sur la première cible en ligne de vue).
 */
export function getSalvagerContextualPreview(
  state: GameState,
  salvager: Salvager,
): D100TargetPreviewInfo | null {
  if (!salvager.alive) return null;
  const meleeTarget = getMeleeTargetForSalvager(state, salvager);
  if (meleeTarget) {
    return buildD100TargetPreview(salvager, meleeTarget, 'MELEE');
  }
  if (getRangedWeapon(salvager) === null) return null;
  const rangedTarget = getVisibleSporedForSalvager(state, salvager)[0] ?? null;
  if (!rangedTarget) return null;
  return buildD100TargetPreview(salvager, rangedTarget, 'RANGED', { board: state });
}
