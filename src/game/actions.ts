import { getFrontDoorForMarine } from './board';
import {
  getMarineMoveOptions,
  getMeleeTargetForMarine,
  getVisibleStealersForMarine,
} from './pathfinding';
import { RULES } from './rules';
import type { GameState, Marine, MoveType } from './types';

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
      return c.back;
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
      return c.melee;
    case 'SHOOT':
      return c.shoot;
    case 'FLAMER':
      return c.flamer;
    case 'SPEND_CP':
      return 0;
  }
}

/** Ce que fait le bouton « Tirer » du Terminator dans la situation actuelle. */
export type FireMode = 'UNJAM' | 'MELEE' | 'FLAMER' | 'SHOOT';

export function getFireMode(state: GameState, marine: Marine): FireMode {
  if (marine.jammed) return 'UNJAM';
  if (getMeleeTargetForMarine(state, marine)) return 'MELEE';
  if (marine.isFlamer) return 'FLAMER';
  return 'SHOOT';
}

function refuse(cost: number, reason: string): ActionCheck {
  return { ok: false, cost, reason };
}

function needAp(marine: Marine, cost: number, what: string): ActionCheck {
  return marine.ap >= cost
    ? { ok: true, cost }
    : refuse(cost, `${cost} PA requis pour ${what} (${marine.name} : ${marine.ap} PA).`);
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
  switch (kind) {
    case 'FWD':
    case 'DIAG_L':
    case 'DIAG_R':
    case 'BACK': {
      if (marine.ap < cost) {
        return refuse(
          cost,
          `${cost} PA requis pour ce déplacement (${marine.name} : ${marine.ap} PA).`,
        );
      }
      if (getMarineMoveOptions(state, marine).some((o) => o.type === kind)) {
        return { ok: true, cost };
      }
      const frontDoor = kind === 'FWD' ? getFrontDoorForMarine(state, marine) : null;
      if (frontDoor && !frontDoor.door.open) {
        return refuse(
          cost,
          `Porte fermée devant le Terminator — ouvrez-la d’abord (${getActionCost('DOOR')} PA).`,
        );
      }
      return refuse(cost, 'Passage bloqué (mur, porte fermée, flammes ou unité).');
    }

    case 'TURN':
      return needAp(marine, cost, 'pivoter');

    case 'DOOR': {
      const hasDoor = ctx.doorKey
        ? Boolean(state.doors[ctx.doorKey])
        : getFrontDoorForMarine(state, marine) !== null;
      if (!hasDoor) return refuse(cost, 'Aucune porte blindée devant ce Terminator.');
      return needAp(marine, cost, 'actionner une porte');
    }

    case 'OVERWATCH':
      if (marine.isFlamer) return refuse(cost, 'Le Lance-Flammes ne peut pas se mettre en Alerte.');
      if (marine.jammed) {
        return refuse(cost, `Arme enrayée ! Désenrayez-la d’abord (${getActionCost('UNJAM')} PA).`);
      }
      if (marine.overwatch) return refuse(cost, `${marine.name} est déjà en État d’Alerte.`);
      return needAp(marine, cost, 'l’État d’Alerte');

    case 'GUARD':
      if (marine.guard) return refuse(cost, `${marine.name} est déjà en Position de Garde.`);
      return needAp(marine, cost, 'la Position de Garde');

    case 'UNJAM':
      if (!marine.jammed) return refuse(cost, "Cette arme n'est pas enrayée.");
      return needAp(marine, cost, 'désenrayer le Fulgurant');

    case 'MELEE':
      return needAp(marine, cost, "l'assaut au corps-à-corps");

    case 'FLAMER':
      if (marine.ammo <= 0) {
        return refuse(cost, `Plus de prométhium dans le Lance-Flammes (0/${RULES.flamerAmmo}).`);
      }
      return needAp(marine, cost, 'le Lance-Flammes Lourd');

    case 'SHOOT': {
      const ap = needAp(marine, cost, 'tirer');
      if (!ap.ok) return ap;
      if (getVisibleStealersForMarine(state, marine).length === 0) {
        return refuse(cost, 'Aucun Genestealer en ligne de vue frontale 90°.');
      }
      return ap;
    }

    case 'SPEND_CP':
      return state.cp > 0
        ? { ok: true, cost }
        : refuse(cost, 'Plus de Points de Commandement (PC) ce tour.');
  }
}

/** Vérifie l'action déclenchée par le bouton « Tirer » (désenrayer, assaut, flamme ou tir). */
export function checkFireButton(state: GameState, marine: Marine): ActionCheck {
  return checkMarineAction(state, marine, getFireMode(state, marine));
}

/** Raison pour laquelle aucune action Marine n'est possible dans la phase actuelle, sinon null. */
export function checkPhase(state: GameState): string | null {
  if (state.phase === 'STEALERS' || state.isAnimating)
    return 'Tour Genestealer en cours — patientez.';
  if (state.phase === 'GAMEOVER') return 'La partie est terminée.';
  if (state.phase !== 'MARINES') return 'Aucune mission en cours.';
  return null;
}
