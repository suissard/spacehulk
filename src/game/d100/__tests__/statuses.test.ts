import { describe, expect, it } from 'vitest';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_LAUNCHERS,
  STATUS_DEFINITIONS,
  applyStatusEffects,
  computeKnockbackImpactDamage,
  getVisibleStatusBadges,
  hasActiveStatus,
  isHealingBlocked,
  resolveAttack,
  tickUnitStatuses,
} from '..';

function seqRng(values: readonly number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)];
}

function d100Float(roll: number): number {
  return (roll - 0.5) / 100;
}

describe('moteur de statuts d100 — logique pure', () => {
  it('définit des durées et modes de cumul cohérents pour les 7 statuts', () => {
    expect(STATUS_DEFINITIONS.BLEED.stacking).toBe('REFRESH');
    expect(STATUS_DEFINITIONS.BLEED.maxStacks).toBe(1);
    expect(STATUS_DEFINITIONS.BURN.stacking).toBe('STACK');
    expect(STATUS_DEFINITIONS.SEVERE_BURN.stacking).toBe('REFRESH');
    expect(STATUS_DEFINITIONS.STUN.stacking).toBe('REFRESH');
    expect(STATUS_DEFINITIONS.SERVO_LOCK.stacking).toBe('REFRESH');
    expect(STATUS_DEFINITIONS.KNOCKBACK.stacking).toBe('INSTANT');
    expect(STATUS_DEFINITIONS.ANNIHILATION.stacking).toBe('REFRESH');
  });

  it('applique, empile jusqu’au plafond et rafraîchit sans muter l’entrée', () => {
    const initial = Object.freeze([]);
    const r1 = applyStatusEffects(initial, ['BLEED']);
    expect(r1.statuses).toEqual([{ type: 'BLEED', remainingTurns: 2, stacks: 1 }]);

    // Rafraîchissement BLEED (max 1) et empilement BURN jusqu'à 2
    const r2 = applyStatusEffects(r1.statuses, ['BLEED', 'BLEED']);
    expect(r2.statuses).toEqual([{ type: 'BLEED', remainingTurns: 2, stacks: 1 }]);
    const b2 = applyStatusEffects([], ['BURN', 'BURN', 'BURN']);
    expect(b2.statuses).toEqual([{ type: 'BURN', remainingTurns: 2, stacks: 2 }]);

    // STUN ne s'empile pas
    const s1 = applyStatusEffects([], ['STUN', 'STUN']);
    expect(s1.statuses).toEqual([{ type: 'STUN', remainingTurns: 1, stacks: 1 }]);

    // SEVERE_BURN remplace BURN, et BURN ne rétrograde pas SEVERE_BURN
    const burned = applyStatusEffects([], ['BURN', 'BURN']).statuses;
    const upgraded = applyStatusEffects(burned, ['SEVERE_BURN']).statuses;
    expect(upgraded).toEqual([{ type: 'SEVERE_BURN', remainingTurns: 2, stacks: 1 }]);
    const noDowngrade = applyStatusEffects(upgraded, ['BURN']).statuses;
    expect(noDowngrade).toEqual([{ type: 'SEVERE_BURN', remainingTurns: 2, stacks: 1 }]);

    // KNOCKBACK est instantané (non stocké)
    const kb = applyStatusEffects([], ['KNOCKBACK']);
    expect(kb.knockbackTriggered).toBe(true);
    expect(kb.statuses).toEqual([]);
  });

  it('exécute les ticks déterministes et expire exactement au bout de N tours', () => {
    let active = applyStatusEffects([], ['BLEED', 'BURN']).statuses;
    const neutralArmor = { typeResistances: {} };

    const t1 = tickUnitStatuses(active, neutralArmor);
    expect(t1.hpDamage).toBe(6); // 2 BLEED + 4 BURN
    expect(t1.expired).toEqual([]);
    expect(t1.nextStatuses.map((s) => s.remainingTurns)).toEqual([1, 1]);

    active = [...t1.nextStatuses];
    const t2 = tickUnitStatuses(active, neutralArmor);
    expect(t2.hpDamage).toBe(6);
    expect(t2.expired).toEqual(['BLEED', 'BURN']);
    expect(t2.nextStatuses).toEqual([]);

    // SEVERE_BURN : 6 PV + 4 intégrité sur 2 tours
    const sb = applyStatusEffects([], ['SEVERE_BURN']).statuses;
    const sb1 = tickUnitStatuses(sb, neutralArmor);
    expect(sb1.hpDamage).toBe(6);
    expect(sb1.integrityWear).toBe(4);
    expect(sb1.nextStatuses).toHaveLength(1);

    // STUN : 2 PA retirés pour 1 tour
    const stunned = applyStatusEffects([], ['STUN']).statuses;
    const stunTick = tickUnitStatuses(stunned, neutralArmor);
    expect(stunTick.apPenalty).toBe(2);
    expect(stunTick.expired).toEqual(['STUN']);
    expect(stunTick.nextStatuses).toEqual([]);

    // ANNIHILATION : bloque les soins et use le blindage sur 3 tours
    const ann = applyStatusEffects([], ['ANNIHILATION']).statuses;
    expect(isHealingBlocked(ann)).toBe(true);
    expect(hasActiveStatus(ann, 'ANNIHILATION')).toBe(true);
    const ann1 = tickUnitStatuses(ann, neutralArmor);
    expect(ann1.integrityWear).toBe(3);
    expect(ann1.nextStatuses[0].remainingTurns).toBe(2);
    const ann2 = tickUnitStatuses(ann1.nextStatuses, neutralArmor);
    const ann3 = tickUnitStatuses(ann2.nextStatuses, neutralArmor);
    expect(ann3.expired).toEqual(['ANNIHILATION']);
    expect(isHealingBlocked(ann3.nextStatuses)).toBe(false);
  });

  it('module les dégâts périodiques selon les résistances de type (FIRE et KINETIC)', () => {
    // Sporulé : FIRE = -15 % → BURN (4) passe à 4.6 PV
    const burn = applyStatusEffects([], ['BURN']).statuses;
    const sporedTick = tickUnitStatuses(burn, D100_ENEMY_ARMORS.spored_host);
    expect(sporedTick.hpDamage).toBe(4.6);

    // Mycète-Mère : FIRE = 100 % → 0 PV de brûlure
    const motherTick = tickUnitStatuses(burn, D100_ENEMY_ARMORS.mycelium_mother);
    expect(motherTick.hpDamage).toBe(0);

    // Armure SUPER_HEAVY : KINETIC = 30 %, FIRE = 35 %
    const bleedAndBurn = applyStatusEffects([], ['BLEED', 'BURN']).statuses;
    const heavyTick = tickUnitStatuses(bleedAndBurn, D100_ARMORS.SUPER_HEAVY);
    // BLEED: 2 * 0.7 = 1.4 ; BURN: 4 * 0.65 = 2.6 → 4.0
    expect(heavyTick.hpDamage).toBe(4);
    expect(computeKnockbackImpactDamage(D100_ARMORS.SUPER_HEAVY)).toBe(1.4);
  });

  it('respecte les résistances à l’application dans resolveAttack (100 % = jamais appliqué)', () => {
    // Mycète-Mère immunisée à BURN (100 %) : ne consomme même pas de jet statut
    const resMother = resolveAttack(
      {
        kind: 'RANGED',
        attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM },
        defender: { body: D100_BODIES.mycelium_mother, armor: D100_ENEMY_ARMORS.mycelium_mother },
        launcher: D100_LAUNCHERS.torch_purger,
        ammo: D100_AMMUNITIONS.ammo_thermal_gel,
        distance: 3,
      },
      seqRng([d100Float(10), 0.5]),
    );
    expect(resMother.hits).toBe(1);
    expect(resMother.appliedStatuses).toEqual([]);
    expect(resMother.projectiles[0].statusAttempt?.applied).toBe(false);
    expect(resMother.projectiles[0].statusAttempt?.roll).toBeNull();

    // Sporulé normal vulnérable à BURN (0 % résistance, applyChance 55 %) : roll 30 applique BURN
    const resSpored = resolveAttack(
      {
        kind: 'RANGED',
        attacker: { body: D100_BODIES.salvager_standard, armor: D100_ARMORS.MEDIUM },
        defender: { body: D100_BODIES.spored_host, armor: D100_ENEMY_ARMORS.spored_host },
        launcher: D100_LAUNCHERS.torch_purger,
        ammo: D100_AMMUNITIONS.ammo_thermal_gel,
        distance: 3,
      },
      seqRng([d100Float(10), 0.5, d100Float(30)]),
    );
    expect(resSpored.appliedStatuses).toEqual(['BURN']);
  });

  it('produit des badges visuels compacts et déterministes pour les statuts et pannes d’énergie', () => {
    const badges = getVisibleStatusBadges({
      energy: 0,
      maxEnergy: 100,
      empDisabled: false,
      statuses: [{ type: 'BLEED', remainingTurns: 2, stacks: 2 }],
    });
    expect(badges).toHaveLength(2);
    expect(badges[0]).toMatchObject({ key: 'BLEED', label: 'Saignement ×2', remainingTurns: 2 });
    expect(badges[1]).toMatchObject({ key: 'LOW_BATTERY', label: 'Batterie vide' });
  });
});
