import type { UnitD100State } from '../types';
import { KILL_PHYSICS_CONSTANTS } from './knockback';
import type {
  ActiveStatusEffect,
  PoweredArmor,
  StatusBadgeInfo,
  StatusDefinition,
  StatusEffectType,
  StatusTickDetail,
  StatusTickOutcome,
} from './types';

/** Définitions déterministes des 7 statuts du système de combat d100. */
export const STATUS_DEFINITIONS: Readonly<Record<StatusEffectType, StatusDefinition>> = {
  BLEED: {
    type: 'BLEED',
    label: 'Saignement',
    shortSymbol: 'S',
    color: '#ef4444',
    stacking: 'REFRESH',
    maxStacks: 1,
    defaultDuration: 2,
    damagePerTurn: 2,
    integrityWearPerTurn: 0,
    apPenalty: 0,
    damageResistanceType: 'KINETIC',
    blocksServo: false,
    blocksHealing: false,
  },
  BURN: {
    type: 'BURN',
    label: 'Brûlure',
    shortSymbol: 'B',
    color: '#f97316',
    stacking: 'STACK',
    maxStacks: 2,
    defaultDuration: 2,
    damagePerTurn: 4,
    integrityWearPerTurn: 0,
    apPenalty: 0,
    damageResistanceType: 'FIRE',
    blocksServo: false,
    blocksHealing: false,
  },
  SEVERE_BURN: {
    type: 'SEVERE_BURN',
    label: 'Brûlure grave',
    shortSymbol: 'B+',
    color: '#ea580c',
    stacking: 'REFRESH',
    maxStacks: 1,
    defaultDuration: 2,
    damagePerTurn: 6,
    integrityWearPerTurn: 4,
    apPenalty: 0,
    damageResistanceType: 'FIRE',
    blocksServo: false,
    blocksHealing: false,
  },
  STUN: {
    type: 'STUN',
    label: 'Étourdi',
    shortSymbol: 'E',
    color: '#eab308',
    stacking: 'REFRESH',
    maxStacks: 1,
    defaultDuration: 1,
    damagePerTurn: 0,
    integrityWearPerTurn: 0,
    apPenalty: 2,
    damageResistanceType: null,
    blocksServo: false,
    blocksHealing: false,
  },
  SERVO_LOCK: {
    type: 'SERVO_LOCK',
    label: 'Servo coupé',
    shortSymbol: 'I',
    color: '#38bdf8',
    stacking: 'REFRESH',
    maxStacks: 1,
    defaultDuration: 1,
    damagePerTurn: 0,
    integrityWearPerTurn: 0,
    apPenalty: 0,
    damageResistanceType: null,
    blocksServo: true,
    blocksHealing: false,
  },
  KNOCKBACK: {
    type: 'KNOCKBACK',
    label: 'Recul',
    shortSymbol: 'R',
    color: '#94a3b8',
    stacking: 'INSTANT',
    maxStacks: 1,
    defaultDuration: 0,
    damagePerTurn: 0,
    integrityWearPerTurn: 0,
    apPenalty: 0,
    damageResistanceType: 'KINETIC',
    blocksServo: false,
    blocksHealing: false,
  },
  ANNIHILATION: {
    type: 'ANNIHILATION',
    label: 'Annihilation',
    shortSymbol: 'A',
    color: '#c084fc',
    stacking: 'REFRESH',
    maxStacks: 1,
    defaultDuration: 3,
    damagePerTurn: 0,
    integrityWearPerTurn: 3,
    apPenalty: 0,
    damageResistanceType: null,
    blocksServo: false,
    blocksHealing: true,
  },
};

export interface ApplyStatusesResult {
  readonly statuses: ActiveStatusEffect[];
  readonly applied: readonly StatusEffectType[];
  readonly knockbackTriggered: boolean;
}

/**
 * Applique une liste ordonnée de statuts déclenchés sur l'état courant d'une unité.
 * Pure : ne mute pas `current`.
 * - `KNOCKBACK` (`INSTANT`) n'est pas stocké mais positionne `knockbackTriggered: true`.
 * - `BLEED` et `BURN` s'empilent jusqu'à `maxStacks = 2` et rafraîchissent la durée.
 * - `SEVERE_BURN` remplace `BURN`, et `BURN` ne rétrograde pas une `SEVERE_BURN` active.
 */
export function applyStatusEffects(
  current: readonly ActiveStatusEffect[] | undefined,
  incoming: readonly StatusEffectType[],
): ApplyStatusesResult {
  const map = new Map<StatusEffectType, ActiveStatusEffect>();
  for (const s of current ?? []) {
    if (s.remainingTurns > 0 && s.stacks > 0) {
      map.set(s.type, { ...s });
    }
  }

  const applied: StatusEffectType[] = [];
  let knockbackTriggered = false;

  for (const type of incoming) {
    const def = STATUS_DEFINITIONS[type];
    if (def.stacking === 'INSTANT') {
      knockbackTriggered = true;
      applied.push(type);
      continue;
    }

    // Hiérarchie thermique : SEVERE_BURN surclasse BURN sans rétrogradation.
    if (type === 'BURN' && map.has('SEVERE_BURN')) {
      const severe = map.get('SEVERE_BURN')!;
      map.set('SEVERE_BURN', {
        ...severe,
        remainingTurns: STATUS_DEFINITIONS.SEVERE_BURN.defaultDuration,
      });
      applied.push('SEVERE_BURN');
      continue;
    }
    if (type === 'SEVERE_BURN') {
      map.delete('BURN');
    }

    const existing = map.get(type);
    if (existing) {
      const nextStacks =
        def.stacking === 'STACK'
          ? Math.min(def.maxStacks, existing.stacks + 1)
          : 1;
      map.set(type, {
        type,
        remainingTurns: def.defaultDuration,
        stacks: nextStacks,
      });
    } else {
      map.set(type, {
        type,
        remainingTurns: def.defaultDuration,
        stacks: 1,
      });
    }
    applied.push(type);
  }

  return {
    statuses: [...map.values()],
    applied,
    knockbackTriggered,
  };
}

function computeTickDamageMultiplier(
  type: StatusEffectType,
  armor: Pick<PoweredArmor, 'typeResistances'>,
): number {
  const def = STATUS_DEFINITIONS[type];
  if (!def.damageResistanceType) return 1;
  const resistance = armor.typeResistances[def.damageResistanceType] ?? 0;
  // Pour le saignement (KINETIC), une armure fragile n'amplifie pas l'hémorragie ;
  // pour les brûlures (FIRE), une vulnérabilité négative augmente les dégâts thermiques.
  const effectiveResistance = type === 'BLEED' ? Math.max(0, resistance) : resistance;
  return Math.max(0, 1 - effectiveResistance / 100);
}

/**
 * Exécute un tick déterministe de début de tour sur tous les statuts actifs d'une unité,
 * décrémente leurs durées et supprime ceux qui expirent.
 */
export function tickUnitStatuses(
  statuses: readonly ActiveStatusEffect[] | undefined,
  armor: Pick<PoweredArmor, 'typeResistances'>,
): StatusTickOutcome {
  if (!statuses || statuses.length === 0) {
    return {
      nextStatuses: [],
      hpDamage: 0,
      integrityWear: 0,
      apPenalty: 0,
      servoLocked: false,
      expired: [],
      details: [],
    };
  }

  const nextStatuses: ActiveStatusEffect[] = [];
  const expired: StatusEffectType[] = [];
  const details: StatusTickDetail[] = [];

  let totalHpDamage = 0;
  let totalIntegrityWear = 0;
  let apPenalty = 0;
  let servoLocked = false;

  for (const status of statuses) {
    if (status.remainingTurns <= 0 || status.stacks <= 0) continue;
    const def = STATUS_DEFINITIONS[status.type];
    const mult = computeTickDamageMultiplier(status.type, armor);
    const hpDamage =
      def.damagePerTurn > 0
        ? Math.round(def.damagePerTurn * status.stacks * mult * 100) / 100
        : 0;
    const integrityWear = def.integrityWearPerTurn * status.stacks;
    const stunPenalty = def.apPenalty;

    totalHpDamage += hpDamage;
    totalIntegrityWear += integrityWear;
    if (stunPenalty > apPenalty) apPenalty = stunPenalty;
    if (def.blocksServo) servoLocked = true;

    const remaining = status.remainingTurns - 1;
    const isExpired = remaining <= 0;
    if (isExpired) {
      expired.push(status.type);
    } else {
      nextStatuses.push({
        ...status,
        remainingTurns: remaining,
      });
    }

    details.push({
      type: status.type,
      label: def.label,
      hpDamage,
      integrityWear,
      apPenalty: stunPenalty,
      expired: isExpired,
    });
  }

  return {
    nextStatuses,
    hpDamage: Math.round(totalHpDamage * 100) / 100,
    integrityWear: Math.round(totalIntegrityWear * 100) / 100,
    apPenalty,
    servoLocked,
    expired,
    details,
  };
}

export interface KnockbackImpactDamageOptions {
  readonly impactSpeed?: number;
  readonly maxRawDamage?: number;
}

/**
 * Dégâts de choc cinétique quand un recul est bloqué par un obstacle ou un sas fermé.
 * Sans option, conserve le repli historique de 2 PV modulé par la résistance cinétique ;
 * avec `impactSpeed`, croît avec la vitesse d'impact et reste strictement borné.
 */
export function computeKnockbackImpactDamage(
  armor: Pick<PoweredArmor, 'typeResistances'>,
  options?: KnockbackImpactDamageOptions,
): number {
  const maxRaw = Math.max(
    0,
    options?.maxRawDamage ?? KILL_PHYSICS_CONSTANTS.MAX_OBSTACLE_IMPACT_DAMAGE,
  );
  const rawDamage =
    options?.impactSpeed !== undefined
      ? Math.min(
          maxRaw,
          Math.max(0, options.impactSpeed) * KILL_PHYSICS_CONSTANTS.IMPACT_DAMAGE_PER_SPEED,
        )
      : 2;
  const kineticRes = Math.max(0, armor.typeResistances.KINETIC ?? 0);
  return Math.round(rawDamage * Math.max(0, 1 - kineticRes / 100) * 100) / 100;
}

export function hasActiveStatus(
  statuses: readonly ActiveStatusEffect[] | undefined,
  type: StatusEffectType,
): boolean {
  return Boolean(statuses?.some((s) => s.type === type && s.remainingTurns > 0));
}

export function isHealingBlocked(statuses: readonly ActiveStatusEffect[] | undefined): boolean {
  return hasActiveStatus(statuses, 'ANNIHILATION');
}

/**
 * Construit la liste ordonnée des indicateurs compacts visibles sur une unité d100
 * (partagée entre le rendu Canvas, `SquadBar` et `D100TargetPreview`).
 */
export function getVisibleStatusBadges(
  d100: Pick<UnitD100State, 'statuses' | 'empDisabled' | 'energy' | 'maxEnergy'> | undefined,
): StatusBadgeInfo[] {
  if (!d100) return [];
  const badges: StatusBadgeInfo[] = [];
  const seen = new Set<string>();

  for (const s of d100.statuses ?? []) {
    if (s.remainingTurns <= 0 || s.stacks <= 0) continue;
    const def = STATUS_DEFINITIONS[s.type];
    seen.add(s.type);
    badges.push({
      key: s.type,
      label: s.stacks > 1 ? `${def.label} ×${s.stacks}` : def.label,
      shortSymbol: def.shortSymbol,
      color: def.color,
      remainingTurns: s.remainingTurns,
      stacks: s.stacks,
    });
  }

  if (d100.empDisabled && !seen.has('SERVO_LOCK')) {
    const def = STATUS_DEFINITIONS.SERVO_LOCK;
    badges.push({
      key: 'SERVO_LOCK',
      label: def.label,
      shortSymbol: def.shortSymbol,
      color: def.color,
      remainingTurns: 1,
      stacks: 1,
    });
  } else if (d100.maxEnergy > 0 && d100.energy <= 0) {
    badges.push({
      key: 'LOW_BATTERY',
      label: 'Batterie vide',
      shortSymbol: '0E',
      color: '#f59e0b',
      remainingTurns: null,
      stacks: 1,
    });
  }

  return badges;
}
