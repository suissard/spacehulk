import {
  DIR_DX,
  DIR_DY,
  chebyshev,
  getBestWeldDoorForSalvager,
  getEdgeKey,
  getEntryPointAt,
  getFrontDoorForSalvager,
  getSpendableAp,
  isDoorAdjacentToSalvager,
  isDoorGroupAdjacentToFire,
  isEntryInSealRange,
  isEntrySealed,
} from './board';
import { getRangedWeapon } from './combat';
import { hasFreeFirstQuarterTurn, resolveSalvagerArmor } from './armors';
import {
  getWeaponDef,
  isAreaWeapon,
  isDirectWeapon,
  weaponHasLimitedAmmo,
  weaponRange,
  weaponStartingAmmo,
} from './weapons';
import {
  canSeeDoor,
  getMeleeTargetForSalvager,
  getSalvagerMoveOptions,
  getShootableDoorsForSalvager,
  getGrapplingSpored,
  getMoveAndShootTarget,
  getVisibleSporedForSalvager,
} from './pathfinding';
import { RULES } from './rules';
import { getEnemyProfile } from './enemyProfile';
import { ENERGY_RECHARGE_AP_COST, canRechargeEnergy } from './d100';
import { isLootInRangeForSalvager } from './loot';
import type { Door, GameState, MoveType, Point, Salvager } from './types';

/**
 * Source unique des conditions des actions d'un Ferrailleur.
 *
 * Le moteur s'en sert pour refuser une action (et son message de toast), l'interface
 * pour griser un bouton et expliquer pourquoi. Ajouter une condition ici la rend
 * immédiatement effective partout.
 */
export type SalvagerActionKind =
  | MoveType
  | 'TURN'
  | 'DOOR'
  | 'WELD_DOOR'
  | 'OVERWATCH'
  | 'GUARD'
  | 'UNJAM'
  | 'MELEE'
  | 'SHOOT'
  | 'SHOOT_DOOR'
  | 'SHOOT_AND_MOVE'
  | 'TORCH'
  | 'RELOAD'
  | 'RECHARGE_ENERGY'
  | 'GIVE'
  | 'PICKUP_LOOT'
  | 'SEAL_SPAWN'
  | 'ATTACK_DOOR'
  | 'SPEND_CP';

export type ActionCheck = { ok: true; cost: number } | { ok: false; cost: number; reason: string };

/** Coût en PA de chaque action (0 pour la dépense d'un PC). */
export function getActionCost(kind: SalvagerActionKind): number {
  const c = RULES.salvagerCosts;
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
    case 'WELD_DOOR':
      return c.weld;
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
    case 'SHOOT_DOOR':
      return c.shoot;
    case 'SHOOT_AND_MOVE':
      return RULES.moveAndShoot.cost;
    case 'TORCH':
      return c.torch;
    case 'RELOAD':
      return c.reload;
    case 'RECHARGE_ENERGY':
      return ENERGY_RECHARGE_AP_COST;
    case 'GIVE':
      return c.give;
    case 'PICKUP_LOOT':
      return c.pickupLoot;
    case 'SEAL_SPAWN':
      return c.sealSpawn;
    case 'SPEND_CP':
      return 0;
  }
}

/** Ce que fait le bouton « Tirer » du Ferrailleur dans la situation actuelle. */
export type FireMode = 'UNJAM' | 'MELEE' | 'TORCH' | 'SHOOT' | 'ATTACK_DOOR' | 'NONE';

/** Sas fermé (et intact) sur l'arête directement devant le Ferrailleur. */
export function getFrontClosedDoor(
  state: Pick<GameState, 'doors'>,
  salvager: Pick<Salvager, 'x' | 'y' | 'dir'>,
): { key: string; door: Door } | null {
  const key = getEdgeKey(
    salvager.x,
    salvager.y,
    salvager.x + DIR_DX[salvager.dir],
    salvager.y + DIR_DY[salvager.dir],
  );
  const door = state.doors[key];
  return door && !door.open && !door.destroyed ? { key, door } : null;
}

/** Ferrailleur allié vivant sur la case directement devant. */
export function getFrontAlly(state: Pick<GameState, 'salvagers'>, salvager: Salvager): Salvager | null {
  const fx = salvager.x + DIR_DX[salvager.dir];
  const fy = salvager.y + DIR_DY[salvager.dir];
  return state.salvagers.find((u) => u.alive && u.id !== salvager.id && u.x === fx && u.y === fy) ?? null;
}

export function getFireMode(state: GameState, salvager: Salvager): FireMode {
  const weapon = getRangedWeapon(salvager);
  if (salvager.jammed && weapon !== null) return 'UNJAM';
  if (getMeleeTargetForSalvager(state, salvager)) return 'MELEE';
  if (isAreaWeapon(weapon)) return 'TORCH';
  if (isDirectWeapon(weapon)) return 'SHOOT';
  if (getFrontClosedDoor(state, salvager)) return 'ATTACK_DOOR';
  return 'NONE';
}

function refuse(cost: number, reason: string): ActionCheck {
  return { ok: false, cost, reason };
}

function needAp(state: GameState, salvager: Salvager, cost: number, what: string): ActionCheck {
  const budget = getSpendableAp(state, salvager);
  if (budget >= cost) return { ok: true, cost };
  if (state.reaction) return refuse(cost, `${cost} PC requis pour ${what} (${state.cp} PC restants).`);
  return refuse(cost, `${cost} PA requis pour ${what} (${salvager.name} : ${salvager.ap} PA).`);
}

export interface ActionContext {
  /** Sas visé explicitement (clic sur le plateau) ; sinon le sas devant le Ferrailleur. */
  doorKey?: string | null;
  /** Objet de butin visé explicitement (clic sur pastille) ; sinon le plus proche à portée. */
  lootId?: string | null;
  /** Brèche d'accès visée explicitement ; sinon la brèche active la plus proche à portée. */
  entryPos?: Point | null;
}

/**
 * Indique si `salvager` peut effectuer `kind` maintenant, avec le coût et, sinon, la raison.
 * Ne vérifie pas la phase de jeu (voir `checkPhase`).
 */
/** True si `salvager` dispose encore de son premier quart de tour gratuit pour cette activation. */
export function canSalvagerUseFreeTurn(
  state: Pick<GameState, 'reaction'>,
  salvager: Pick<Salvager, 'armor' | 'loadout' | 'role' | 'freeTurnUsed' | 'activation'>,
): boolean {
  if (state.reaction) return false;
  if (salvager.activation === 'DONE') return false;
  if (salvager.freeTurnUsed) return false;
  return hasFreeFirstQuarterTurn(resolveSalvagerArmor(salvager));
}

/** Coût réel (en PA, ou PC en réaction) d'un quart de tour pour `salvager`. */
export function getSalvagerTurnCost(
  state: Pick<GameState, 'reaction'>,
  salvager: Pick<Salvager, 'armor' | 'loadout' | 'role' | 'freeTurnUsed' | 'activation'>,
): number {
  return canSalvagerUseFreeTurn(state, salvager) ? 0 : getActionCost('TURN');
}

/** Coût contextuel d'une action pour `salvager` (reflète le premier quart de tour gratuit). */
export function getActionCostForSalvager(
  state: Pick<GameState, 'reaction'>,
  salvager: Pick<Salvager, 'armor' | 'loadout' | 'role' | 'freeTurnUsed' | 'activation'>,
  kind: SalvagerActionKind,
): number {
  return kind === 'TURN' ? getSalvagerTurnCost(state, salvager) : getActionCost(kind);
}

export function checkSalvagerAction(
  state: GameState,
  salvager: Salvager,
  kind: SalvagerActionKind,
  ctx: ActionContext = {},
): ActionCheck {
  const cost = getActionCostForSalvager(state, salvager, kind);
  const weapon = getRangedWeapon(salvager);
  const def = getWeaponDef(weapon);
  const dry = weaponHasLimitedAmmo(weapon) && salvager.ammo <= 0;
  switch (kind) {
    case 'FWD':
    case 'DIAG_L':
    case 'DIAG_R':
    case 'BACK':
    case 'BACK_L':
    case 'BACK_R':
    case 'LADDER': {
      const ap = needAp(state, salvager, cost, 'ce déplacement');
      if (!ap.ok) return ap;
      if (getSalvagerMoveOptions(state, salvager).some((o) => o.type === kind)) {
        return { ok: true, cost };
      }
      if (kind === 'LADDER') return refuse(cost, 'Aucune échelle libre sous ce Ferrailleur.');
      if (kind.startsWith('BACK')) {
        const grappler = getGrapplingSpored(state, salvager);
        if (grappler) {
          return refuse(cost, `Agrippé par ${getEnemyProfile(grappler).definite} : impossible de reculer.`);
        }
      }
      const frontDoor = kind === 'FWD' ? getFrontDoorForSalvager(state, salvager) : null;
      if (frontDoor && !frontDoor.door.open) {
        return refuse(
          cost,
          `Sas fermé devant le Ferrailleur — ouvrez-le d’abord (${getActionCost('DOOR')} PA).`,
        );
      }
      return refuse(cost, 'Passage bloqué (cloison, sas fermé, flammes, barrière ou unité).');
    }

    case 'TURN':
      return needAp(state, salvager, cost, 'pivoter');

    case 'DOOR': {
      const found = ctx.doorKey
        ? state.doors[ctx.doorKey]
          ? { key: ctx.doorKey, door: state.doors[ctx.doorKey] }
          : null
        : getFrontDoorForSalvager(state, salvager);
      if (!found) return refuse(cost, 'Aucun sas blindé devant ce Ferrailleur.');
      if (found.door.destroyed) return refuse(cost, 'Ce sas a été cisaillé.');
      if (found.door.welded) return refuse(cost, 'Ce sas est soudé et ne peut plus être ouvert.');
      if (!found.door.open && isDoorGroupAdjacentToFire(state, found.key)) {
        return refuse(cost, "Impossible d'ouvrir un sas donnant sur une section en feu.");
      }
      return needAp(state, salvager, cost, 'actionner un sas');
    }

    case 'WELD_DOOR': {
      const found = ctx.doorKey
        ? state.doors[ctx.doorKey] && isDoorAdjacentToSalvager(state, salvager, ctx.doorKey)
          ? { key: ctx.doorKey, door: state.doors[ctx.doorKey] }
          : null
        : getBestWeldDoorForSalvager(state, salvager);
      if (!found) return refuse(cost, 'Aucun sas adjacent à souder.');
      if (found.door.destroyed) return refuse(cost, 'Ce sas est détruit et ne peut plus être soudé.');
      if (found.door.welded) return refuse(cost, 'Ce sas est déjà soudé.');
      return needAp(state, salvager, cost, 'souder le sas');
    }

    case 'SHOOT_DOOR': {
      if (weapon === null || !def) return refuse(cost, "Ce Ferrailleur n'a pas d'arme de tir.");
      if (isAreaWeapon(weapon)) return refuse(cost, `Le ${def.name} vise une section.`);
      if (dry) {
        return refuse(
          cost,
          def.reloadAmmo === null
            ? `${def.name} à sec : plus aucune munition.`
            : salvager.reloaded
              ? `${def.name} à sec (rechargement déjà utilisé).`
              : `${def.name} à sec — rechargez-le (${getActionCost('RELOAD')} PA).`,
        );
      }
      if (salvager.jammed) return refuse(cost, 'Outil enrayé !');
      const ap = needAp(state, salvager, cost, 'tirer sur le sas');
      if (!ap.ok) return ap;
      if (ctx.doorKey) {
        const d = state.doors[ctx.doorKey];
        if (!d) return refuse(cost, 'Sas introuvable.');
        if (d.destroyed || d.open) return refuse(cost, 'Ce sas est déjà ouvert.');
        if (!canSeeDoor(state, salvager, ctx.doorKey, weaponRange(weapon))) {
          return refuse(cost, 'Sas hors ligne de vue frontale ou hors portée.');
        }
        return ap;
      }
      if (getShootableDoorsForSalvager(state, salvager).length === 0) {
        return refuse(cost, 'Aucun sas fermé en ligne de vue frontale.');
      }
      return ap;
    }

    case 'ATTACK_DOOR':
      if (!getFrontClosedDoor(state, salvager)) {
        return refuse(cost, 'Aucun sas fermé directement devant ce Ferrailleur.');
      }
      return needAp(state, salvager, cost, 'cisailler le sas');

    case 'OVERWATCH':
      if (weapon === null || !def) return refuse(cost, "Aucune arme de tir : l'Alerte est impossible.");
      if (!def.overwatch) {
        return refuse(cost, `Le ${def.name} ne peut pas se mettre en Alerte.`);
      }
      if (dry) {
        return refuse(
          cost,
          def.reloadAmmo !== null && !salvager.reloaded
            ? `${def.name} à sec — rechargez-le d’abord.`
            : `${def.name} à sec.`,
        );
      }
      if (salvager.jammed) {
        return refuse(cost, `Outil enrayé ! Débloquez-le d’abord (${getActionCost('UNJAM')} PA).`);
      }
      if (salvager.overwatch) return refuse(cost, `${salvager.name} est déjà en État d’Alerte.`);
      return needAp(state, salvager, cost, 'l’État d’Alerte');

    case 'GUARD':
      if (salvager.guard) return refuse(cost, `${salvager.name} est déjà en Position de Garde.`);
      return needAp(state, salvager, cost, 'la Position de Garde');

    case 'UNJAM':
      if (!salvager.jammed) return refuse(cost, "Cet outil n'est pas enrayé.");
      return needAp(state, salvager, cost, `désenrayer le ${def?.name ?? 'Rivetier'}`);

    case 'MELEE':
      if (!getMeleeTargetForSalvager(state, salvager)) {
        return refuse(cost, 'Aucun Sporulé directement devant ce Ferrailleur.');
      }
      return needAp(state, salvager, cost, "l'assaut au corps-à-corps");

    case 'TORCH':
      if (!isAreaWeapon(weapon) || !def) return refuse(cost, "Ce Ferrailleur n'a pas d'arme de zone.");
      if (salvager.ammo <= 0) {
        return refuse(cost, `Plus de charges dans le ${def.name} (0/${weaponStartingAmmo(weapon)}).`);
      }
      return needAp(state, salvager, cost, `le ${def.name}`);

    case 'SHOOT':
    case 'SHOOT_AND_MOVE': {
      if (weapon === null || !def) return refuse(cost, "Ce Ferrailleur n'a pas d'arme de tir.");
      if (isAreaWeapon(weapon)) return refuse(cost, `Le ${def.name} vise une section.`);
      if (dry) {
        return refuse(
          cost,
          def.reloadAmmo === null
            ? `${def.name} à sec : plus aucune munition.`
            : salvager.reloaded
              ? `${def.name} à sec (rechargement déjà utilisé).`
              : `${def.name} à sec — rechargez-le (${getActionCost('RELOAD')} PA).`,
        );
      }
      if (salvager.jammed) return refuse(cost, 'Outil enrayé !');
      const ap = needAp(
        state,
        salvager,
        cost,
        kind === 'SHOOT_AND_MOVE' ? 'avancer et tirer' : 'tirer',
      );
      if (!ap.ok) return ap;
      if (kind === 'SHOOT_AND_MOVE') {
        if (!getSalvagerMoveOptions(state, salvager).some((o) => o.type === 'FWD')) {
          return refuse(cost, 'Passage bloqué devant le Ferrailleur : impossible d’avancer.');
        }
        if (!getMoveAndShootTarget(state, salvager)) {
          return refuse(cost, 'Aucun Sporulé en ligne de vue après le pas en avant.');
        }
        return ap;
      }
      if (getVisibleSporedForSalvager(state, salvager).length === 0) {
        return refuse(cost, 'Aucun Sporulé en ligne de vue frontale.');
      }
      return ap;
    }

    case 'RELOAD':
      if (!def || def.reloadAmmo === null) return refuse(cost, "Cet outil ne se recharge pas.");
      if (salvager.reloaded) return refuse(cost, `Le ${def.name} a déjà été rechargé (une fois par contrat).`);
      return needAp(state, salvager, cost, `recharger le ${def.name}`);

    case 'RECHARGE_ENERGY': {
      const rechargeCheck = canRechargeEnergy(salvager.d100);
      if (!rechargeCheck.ok) return refuse(cost, rechargeCheck.reason);
      return needAp(state, salvager, cost, 'recharger la batterie');
    }

    case 'GIVE':
      if (!salvager.hasBlackBox) return refuse(cost, "Ce Ferrailleur ne porte aucune balise.");
      if (!getFrontAlly(state, salvager)) {
        return refuse(cost, 'Aucun équipier sur la case directement devant.');
      }
      return needAp(state, salvager, cost, 'transmettre la Boîte Noire');

    case 'PICKUP_LOOT': {
      const boardLoot = state.loot ?? [];
      if (boardLoot.length === 0) {
        return refuse(cost, 'Aucun butin à ramasser sur le plateau.');
      }
      if (ctx.lootId) {
        const target = boardLoot.find((item) => item.id === ctx.lootId);
        if (!target) return refuse(cost, 'Butin introuvable.');
        if (!isLootInRangeForSalvager(state, salvager, target)) {
          return refuse(cost, 'Butin hors de portée (placez-vous dessus ou sur une case adjacente).');
        }
      } else if (!boardLoot.some((item) => isLootInRangeForSalvager(state, salvager, item))) {
        return refuse(cost, 'Aucun butin à portée de ce Ferrailleur.');
      }
      return needAp(state, salvager, cost, 'ramasser le butin');
    }

    case 'SEAL_SPAWN': {
      if (state.entryPoints.length === 0) {
        return refuse(cost, 'Aucune brèche fongique sur ce secteur.');
      }
      const hasEnemyOnTile = (p: Point) =>
        state.spored.some((s) => s.alive && s.x === p.x && s.y === p.y) ||
        state.blips.some((b) => b.alive && b.x === p.x && b.y === p.y);
      if (ctx.entryPos) {
        const target = getEntryPointAt(state, ctx.entryPos.x, ctx.entryPos.y);
        if (!target) {
          return refuse(cost, 'Aucune brèche fongique sur cette case.');
        }
        if (isEntrySealed(state, target.x, target.y)) {
          return refuse(cost, 'Cette brèche est déjà scellée.');
        }
        if (!isEntryInSealRange(state, salvager, target)) {
          if (chebyshev(salvager.x, salvager.y, target.x, target.y) <= 1) {
            return refuse(cost, 'Ouvrez ou contournez le sas pour accéder à cette brèche.');
          }
          return refuse(cost, 'Approchez-vous d’une brèche active (case ou case adjacente) pour la sceller.');
        }
        if (hasEnemyOnTile(target)) {
          return refuse(cost, 'Dégagez la brèche avant de la sceller (ennemi présent).');
        }
        return needAp(state, salvager, cost, 'sceller la brèche');
      }
      const inRange = state.entryPoints.filter((ep) => isEntryInSealRange(state, salvager, ep));
      if (inRange.length === 0) {
        return refuse(cost, 'Aucune brèche active adjacente à ce Ferrailleur.');
      }
      const unsealed = inRange.filter((ep) => !isEntrySealed(state, ep.x, ep.y));
      if (unsealed.length === 0) {
        return refuse(cost, 'Cette brèche est déjà scellée.');
      }
      if (!unsealed.some((ep) => !hasEnemyOnTile(ep))) {
        return refuse(cost, 'Dégagez la brèche avant de la sceller (ennemi présent).');
      }
      return needAp(state, salvager, cost, 'sceller la brèche');
    }

    case 'SPEND_CP':
      if (state.reaction) return refuse(cost, 'En réaction, les PC paient directement l’action.');
      return state.cp > 0
        ? { ok: true, cost }
        : refuse(cost, 'Plus de Points de Commandement (PC) ce tour.');
  }
}

/** Vérifie l'action déclenchée par le bouton « Tirer » (désenrayer, mêlée, chalumeau ou tir). */
export function checkFireButton(state: GameState, salvager: Salvager): ActionCheck {
  const mode = getFireMode(state, salvager);
  if (mode === 'NONE') return refuse(0, "Aucune arme de tir — attaquez au corps-à-corps.");
  return checkSalvagerAction(state, salvager, mode);
}

/** Le joueur peut agir : tour de l'équipe, ou fenêtre de réaction à PC de la phase Sporulée. */
export function canSalvagerAct(state: GameState): boolean {
  if (state.placement) return false;
  if (state.reaction?.stage === 'UNJAM') return false;
  if (state.phase === 'SALVAGERS') return !state.isAnimating;
  return state.phase === 'SPORED' && state.reaction?.stage === 'CP';
}

/** Raison pour laquelle aucune action de Ferrailleur n'est possible dans la phase actuelle, sinon null. */
export function checkPhase(state: GameState): string | null {
  if (state.placement) return 'Placez d’abord les Sporulés révélés.';
  if (state.reaction?.stage === 'UNJAM') return 'Décidez du désenrayement avant de continuer.';
  if (state.phase === 'SPORED') {
    if (state.reaction?.stage === 'CP') return null;
    return 'Phase Sporulée en cours — patientez.';
  }
  if (state.isAnimating) return 'Phase Sporulée en cours — patientez.';
  if (state.phase === 'GAMEOVER') return 'Le contrat est terminé.';
  if (state.phase !== 'SALVAGERS') return 'Aucun contrat en cours.';
  return null;
}
