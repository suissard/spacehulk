import {
  DIR_DX,
  DIR_DY,
  getEdgeKey,
  getFrontDoorForMarine,
  getSpendableAp,
  isDoorGroupAdjacentToFire,
} from './board';
import { getRangedWeapon } from './combat';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
} from './pathfinding';
import { RULES } from './rules';
import type { Door, GameState, Marine, MoveType } from './types';

/**
 * Source unique des conditions des actions d'un Terminator.
 *
 * Le moteur s'en sert pour refuser une action (et son message de toast), l'interface
 * pour griser un bouton et expliquer pourquoi. Ajouter une condition ici la rend
 * immédiatement effective partout.
 */
export type MarineActionKind =
  | MoveType
  | 'TURN'
  | 'DOOR'
  | 'OVERWATCH'
  | 'GUARD'
  | 'UNJAM'
  | 'MELEE'
  | 'SHOOT'
  | 'FLAMER'
  | 'RELOAD'
  | 'GIVE'
  | 'ATTACK_DOOR'
  | 'SPEND_CP';

export type ActionCheck = { ok: true; cost: number } | { ok: false; cost: number; reason: string };

/** Coût en PA de chaque action (0 pour la dépense d'un PC). */
export function getActionCost(kind: MarineActionKind): number {
  const c = RULES.marineCosts;
  switch (kind) {
    case 'FWD':
      return c.forward;
    case 'DIAG_L':
    case 'DIAG_R':
      return c.diagonal;
    case 'BACK':
    case 'BACK_L':
    case 'BACK_R':
      return c.back;
    case 'LADDER':
      return c.ladder;
    case 'TURN':
      return c.turn;
    case 'DOOR':
      return c.door;
    case 'OVERWATCH':
      return c.overwatch;
    case 'GUARD':
      return c.guard;
    case 'UNJAM':
      return c.unjam;
    case 'MELEE':
    case 'ATTACK_DOOR':
      return c.melee;
    case 'SHOOT':
      return c.shoot;
    case 'FLAMER':
      return c.flamer;
    case 'RELOAD':
      return c.reload;
    case 'GIVE':
      return c.give;
    case 'SPEND_CP':
      return 0;
  }
}

/** Ce que fait le bouton « Tirer » du Terminator dans la situation actuelle. */
export type FireMode = 'UNJAM' | 'MELEE' | 'FLAMER' | 'SHOOT' | 'ATTACK_DOOR' | 'NONE';

/** Porte fermée (et intacte) sur l'arête directement devant le Terminator. */
export function getFrontClosedDoor(
  state: Pick<GameState, 'doors'>,
  marine: Pick<Marine, 'x' | 'y' | 'dir'>,
): { key: string; door: Door } | null {
  const key = getEdgeKey(marine.x, marine.y, marine.x + DIR_DX[marine.dir], marine.y + DIR_DY[marine.dir]);
  const door = state.doors[key];
  return door && !door.open && !door.destroyed ? { key, door } : null;
}

/** Terminator allié vivant sur la case directement devant. */
export function getFrontAlly(state: Pick<GameState, 'marines'>, marine: Marine): Marine | null {
  const fx = marine.x + DIR_DX[marine.dir];
  const fy = marine.y + DIR_DY[marine.dir];
  return state.marines.find((u) => u.alive && u.id !== marine.id && u.x === fx && u.y === fy) ?? null;
}

export function getFireMode(state: GameState, marine: Marine): FireMode {
  const weapon = getRangedWeapon(marine);
  if (marine.jammed && weapon === 'STORM_BOLTER') return 'UNJAM';
  if (getMeleeTargetForMarine(state, marine)) return 'MELEE';
  if (weapon === 'HEAVY_FLAMER') return 'FLAMER';
  if (weapon === 'STORM_BOLTER' || weapon === 'ASSAULT_CANNON') return 'SHOOT';
  if (getFrontClosedDoor(state, marine)) return 'ATTACK_DOOR';
  return 'NONE';
}

function refuse(cost: number, reason: string): ActionCheck {
  return { ok: false, cost, reason };
}

function needAp(state: GameState, marine: Marine, cost: number, what: string): ActionCheck {
  const budget = getSpendableAp(state, marine);
  if (budget >= cost) return { ok: true, cost };
  if (state.reaction) return refuse(cost, `${cost} PC requis pour ${what} (${state.cp} PC restants).`);
  return refuse(cost, `${cost} PA requis pour ${what} (${marine.name} : ${marine.ap} PA).`);
}

export interface ActionContext {
  /** Porte visée explicitement (clic sur le plateau) ; sinon la porte devant le Terminator. */
  doorKey?: string | null;
}

/**
 * Indique si `marine` peut effectuer `kind` maintenant, avec le coût et, sinon, la raison.
 * Ne vérifie pas la phase de jeu (voir `checkPhase`).
 */
export function checkMarineAction(
  state: GameState,
  marine: Marine,
  kind: MarineActionKind,
  ctx: ActionContext = {},
): ActionCheck {
  const cost = getActionCost(kind);
  const weapon = getRangedWeapon(marine);
  switch (kind) {
    case 'FWD':
    case 'DIAG_L':
    case 'DIAG_R':
    case 'BACK':
    case 'BACK_L':
    case 'BACK_R':
    case 'LADDER': {
      const ap = needAp(state, marine, cost, 'ce déplacement');
      if (!ap.ok) return ap;
      if (getMarineMoveOptions(state, marine).some((o) => o.type === kind)) {
        return { ok: true, cost };
      }
      if (kind === 'LADDER') return refuse(cost, 'Aucune échelle libre sous ce Terminator.');
      const frontDoor = kind === 'FWD' ? getFrontDoorForMarine(state, marine) : null;
      if (frontDoor && !frontDoor.door.open) {
        return refuse(
          cost,
          `Porte fermée devant le Terminator — ouvrez-la d’abord (${getActionCost('DOOR')} PA).`,
        );
      }
      return refuse(cost, 'Passage bloqué (mur, porte fermée, flammes, barrière ou unité).');
    }

    case 'TURN':
      return needAp(state, marine, cost, 'pivoter');

    case 'DOOR': {
      const found = ctx.doorKey
        ? state.doors[ctx.doorKey]
          ? { key: ctx.doorKey, door: state.doors[ctx.doorKey] }
          : null
        : getFrontDoorForMarine(state, marine);
      if (!found) return refuse(cost, 'Aucune porte blindée devant ce Terminator.');
      if (found.door.destroyed) return refuse(cost, 'Cette porte a été détruite.');
      if (!found.door.open && isDoorGroupAdjacentToFire(state, found.key)) {
        return refuse(cost, "Impossible d'ouvrir une porte donnant sur une section en feu.");
      }
      return needAp(state, marine, cost, 'actionner une porte');
    }

    case 'ATTACK_DOOR':
      if (!getFrontClosedDoor(state, marine)) {
        return refuse(cost, 'Aucune porte fermée directement devant ce Terminator.');
      }
      return needAp(state, marine, cost, 'enfoncer la porte');

    case 'OVERWATCH':
      if (weapon === 'HEAVY_FLAMER') {
        return refuse(cost, 'Le Lance-Flammes ne peut pas se mettre en Alerte.');
      }
      if (weapon === null) return refuse(cost, "Aucune arme de tir : l'Alerte est impossible.");
      if (weapon === 'ASSAULT_CANNON' && marine.ammo <= 0) {
        return refuse(cost, "Canon d'Assaut à sec — rechargez-le d’abord.");
      }
      if (marine.jammed) {
        return refuse(cost, `Arme enrayée ! Désenrayez-la d’abord (${getActionCost('UNJAM')} PA).`);
      }
      if (marine.overwatch) return refuse(cost, `${marine.name} est déjà en État d’Alerte.`);
      return needAp(state, marine, cost, 'l’État d’Alerte');

    case 'GUARD':
      if (marine.guard) return refuse(cost, `${marine.name} est déjà en Position de Garde.`);
      return needAp(state, marine, cost, 'la Position de Garde');

    case 'UNJAM':
      if (!marine.jammed) return refuse(cost, "Cette arme n'est pas enrayée.");
      return needAp(state, marine, cost, 'désenrayer le Fulgurant');

    case 'MELEE':
      if (!getMeleeTargetForMarine(state, marine)) {
        return refuse(cost, 'Aucun Genestealer directement devant ce Terminator.');
      }
      return needAp(state, marine, cost, "l'assaut au corps-à-corps");

    case 'FLAMER':
      if (weapon !== 'HEAVY_FLAMER') return refuse(cost, "Ce Terminator n'a pas de Lance-Flammes.");
      if (marine.ammo <= 0) {
        return refuse(cost, `Plus de prométhium dans le Lance-Flammes (0/${RULES.flamerAmmo}).`);
      }
      return needAp(state, marine, cost, 'le Lance-Flammes Lourd');

    case 'SHOOT': {
      if (weapon === null) return refuse(cost, "Ce Terminator n'a pas d'arme de tir.");
      if (weapon === 'HEAVY_FLAMER') return refuse(cost, 'Le Lance-Flammes vise une section.');
      if (weapon === 'ASSAULT_CANNON' && marine.ammo <= 0) {
        return refuse(
          cost,
          marine.reloaded
            ? "Canon d'Assaut à sec (rechargement déjà utilisé)."
            : `Canon d'Assaut à sec — rechargez-le (${getActionCost('RELOAD')} PA).`,
        );
      }
      if (marine.jammed) return refuse(cost, 'Arme enrayée !');
      const ap = needAp(state, marine, cost, 'tirer');
      if (!ap.ok) return ap;
      if (getVisibleStealersForMarine(state, marine).length === 0) {
        return refuse(cost, 'Aucun Genestealer en ligne de vue frontale.');
      }
      return ap;
    }

    case 'RELOAD':
      if (weapon !== 'ASSAULT_CANNON') return refuse(cost, "Seul le Canon d'Assaut se recharge.");
      if (marine.reloaded) return refuse(cost, "Le Canon d'Assaut a déjà été rechargé (une fois par partie).");
      return needAp(state, marine, cost, "recharger le Canon d'Assaut");

    case 'GIVE':
      if (!marine.hasCat) return refuse(cost, "Ce Terminator ne porte aucun objet.");
      if (!getFrontAlly(state, marine)) {
        return refuse(cost, 'Aucun allié sur la case directement devant.');
      }
      return needAp(state, marine, cost, "donner l'objet");

    case 'SPEND_CP':
      if (state.reaction) return refuse(cost, 'En réaction, les PC paient directement l’action.');
      return state.cp > 0
        ? { ok: true, cost }
        : refuse(cost, 'Plus de Points de Commandement (PC) ce tour.');
  }
}

/** Vérifie l'action déclenchée par le bouton « Tirer » (désenrayer, assaut, flamme ou tir). */
export function checkFireButton(state: GameState, marine: Marine): ActionCheck {
  const mode = getFireMode(state, marine);
  if (mode === 'NONE') return refuse(0, "Aucune arme de tir — attaquez au corps-à-corps.");
  return checkMarineAction(state, marine, mode);
}

/** Le joueur Marine peut agir : son tour, ou une fenêtre de réaction à PC du tour Genestealer. */
export function canMarineAct(state: GameState): boolean {
  if (state.placement) return false;
  if (state.phase === 'MARINES') return !state.isAnimating;
  return state.phase === 'STEALERS' && state.reaction?.stage === 'CP';
}

/** Raison pour laquelle aucune action Marine n'est possible dans la phase actuelle, sinon null. */
export function checkPhase(state: GameState): string | null {
  if (state.placement) return 'Placez d’abord les Genestealers révélés.';
  if (state.phase === 'STEALERS') {
    if (state.reaction?.stage === 'CP') return null;
    return 'Tour Genestealer en cours — patientez.';
  }
  if (state.isAnimating) return 'Tour Genestealer en cours — patientez.';
  if (state.phase === 'GAMEOVER') return 'La partie est terminée.';
  if (state.phase !== 'MARINES') return 'Aucune mission en cours.';
  return null;
}
