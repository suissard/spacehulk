import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ENERGY_SETTINGS } from '../energy';
import { getVisibleControlIds } from '../../../utils/uxHelpers';
import { REFERENCE_MISSIONS } from '../../__fixtures__/referenceMissions';
import { applyAiStep, applyGameAction, createInitialState } from '../../engine';
import type { GameState } from '../../types';
import {
  D100_ARMORS,
  ENERGY_RECHARGE_AP_COST,
  applyEnergyRecharge,
  applyTurnEnergyDrain,
  buildSalvagerSnapshot,
  canRechargeEnergy,
  computeEffectiveStats,
  computeRechargeGain,
} from '..';

function startD100Game(seed = 5): GameState {
  return applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: false,
    seed,
  }).state;
}

// Couvre la mécanique de batterie dormante : l'énergie illimitée est coupée le temps du fichier.
beforeAll(() => {
  ENERGY_SETTINGS.unlimited = false;
});
afterAll(() => {
  ENERGY_SETTINGS.unlimited = true;
});

describe('recharge d’énergie des armures d100', () => {
  it('calcule +40 % de maxEnergy plafonné à maxEnergy sans muter l’état', () => {
    const base = {
      hp: 26,
      maxHp: 26,
      integrity: 60,
      maxIntegrity: 60,
      energy: 20,
      maxEnergy: 100,
    };
    expect(computeRechargeGain(base)).toBe(40);
    const r1 = applyEnergyRecharge(base);
    expect(r1.gained).toBe(40);
    expect(r1.next.energy).toBe(60);
    expect(base.energy).toBe(20);

    // Plafonnement à maxEnergy (80 + 40 → 100, gained = 20)
    const r2 = applyEnergyRecharge({ ...base, energy: 80 });
    expect(r2.gained).toBe(20);
    expect(r2.next.energy).toBe(100);

    // Batterie pleine ou absente
    expect(canRechargeEnergy({ ...base, energy: 100 }).ok).toBe(false);
    expect(canRechargeEnergy({ ...base, energy: 0, maxEnergy: 0 }).ok).toBe(false);
  });

  it('coûte 2 PA, plafonne à maxEnergy et refuse les armures sans batterie', () => {
    const state = startD100Game();
    // Chef Lask (m1, armure MEDIUM maxEnergy=100) avec 75 ÉN
    const entame: GameState = {
      ...state,
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0 && u.d100 ? { ...u, d100: { ...u.d100, energy: 75 } } : u,
      ),
    };
    expect(getVisibleControlIds(entame, false).has('recharge-energy')).toBe(true);

    const res = applyGameAction(entame, { type: 'RECHARGE_ENERGY' });
    const m1After = res.state.salvagers[0];
    expect(m1After.ap).toBe(4 - ENERGY_RECHARGE_AP_COST);
    expect(m1After.d100!.energy).toBe(100); // 75 + 40 plafonné à 100

    // Plus assez de PA (< 2) : refus si on vide à nouveau la batterie avec seulement 1 PA restant
    const lowAp: GameState = {
      ...res.state,
      salvagers: res.state.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, ap: 1, d100: { ...u.d100!, energy: 20 } } : u,
      ),
    };
    const refusedAp = applyGameAction(lowAp, { type: 'RECHARGE_ENERGY' });
    expect(refusedAp.toast).toContain('2 PA requis');
    expect(refusedAp.state.salvagers[0].d100!.energy).toBe(20);

    // Armure LIGHT (maxEnergy = 0) : refusée et masquée
    const lightState: GameState = {
      ...state,
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0
          ? {
              ...u,
              armor: 'LIGHT',
              d100: { ...u.d100!, maxEnergy: 0, energy: 0 },
            }
          : u,
      ),
    };
    expect(getVisibleControlIds(lightState, false).has('recharge-energy')).toBe(false);
    const refusedLight = applyGameAction(lightState, { type: 'RECHARGE_ENERGY' });
    expect(refusedLight.toast).toContain('ne dispose pas de batterie');
  });

  it('est refusée pendant un verrouillage IEM (empDisabled) et reste soumise au drain par tour', () => {
    const state = startD100Game();
    const empLocked: GameState = {
      ...state,
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0 && u.d100
          ? {
              ...u,
              d100: {
                ...u.d100,
                energy: 30,
                empDisabled: true,
              },
            }
          : u,
      ),
    };

    expect(getVisibleControlIds(empLocked, false).has('recharge-energy')).toBe(false);
    const blocked = applyGameAction(empLocked, { type: 'RECHARGE_ENERGY' });
    expect(blocked.toast).toContain('IEM');
    expect(blocked.state.salvagers[0].d100!.energy).toBe(30);

    // Au tour suivant (empDisabled expiré), le drain passif s'applique puis la recharge redevient possible
    let nextTurn = applyGameAction(empLocked, { type: 'END_SALVAGER_TURN' }).state;
    while (nextTurn.phase === 'SPORED') {
      if (nextTurn.placement) nextTurn = applyGameAction(nextTurn, { type: 'AUTO_PLACE_SPORED' }).state;
      if (nextTurn.reaction) nextTurn = applyGameAction(nextTurn, { type: 'REACTION_PASS' }).state;
      nextTurn = applyAiStep(nextTurn).state;
    }
    const m1Turn2 = nextTurn.salvagers[0];
    expect(m1Turn2.d100!.empDisabled).toBe(false);
    const expectedDrain = D100_ARMORS.MEDIUM.energyDrainPerTurn;
    expect(m1Turn2.d100!.energy).toBe(30 - expectedDrain);

    const recharged = applyGameAction(nextTurn, { type: 'RECHARGE_ENERGY' }).state;
    expect(recharged.salvagers[0].d100!.energy).toBe(30 - expectedDrain + 40);

    // Vérification directe de applyTurnEnergyDrain
    expect(applyTurnEnergyDrain(recharged.salvagers[0].d100!, expectedDrain).energy).toBe(
      30 - expectedDrain * 2 + 40,
    );
  });

  it('réactive une armure vidée (servomoteurs, force, esquive et initiative restaurées)', () => {
    const state = startD100Game();
    // Zora (m2) ou Lask (m1, armure MEDIUM) vidé à 0 d'énergie
    const depleted: GameState = {
      ...state,
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0 && u.d100 ? { ...u, d100: { ...u.d100, energy: 0 } } : u,
      ),
    };

    const snapBefore = buildSalvagerSnapshot(depleted.salvagers[0]);
    const statsBefore = computeEffectiveStats(snapBefore.body, snapBefore.armor);
    expect(statsBefore.isPowered).toBe(false);
    expect(statsBefore.effectiveStrength).toBe(snapBefore.body.baseStrength);
    expect(statsBefore.effectiveDodge).toBe(
      Math.max(0, snapBefore.body.baseDodge - snapBefore.armor.unpoweredPenalty),
    );
    expect(statsBefore.effectiveInitiative).toBe(
      snapBefore.body.initiative - snapBefore.armor.unpoweredPenalty,
    );

    const recharged = applyGameAction(depleted, { type: 'RECHARGE_ENERGY' }).state;
    const snapAfter = buildSalvagerSnapshot(recharged.salvagers[0]);
    const statsAfter = computeEffectiveStats(snapAfter.body, snapAfter.armor);
    expect(statsAfter.isPowered).toBe(true);
    expect(statsAfter.effectiveStrength).toBe(
      snapAfter.body.baseStrength + snapAfter.armor.servoStrengthBonus,
    );
    expect(statsAfter.effectiveDodge).toBe(
      snapAfter.body.baseDodge + snapAfter.armor.servoDodgeBonus,
    );
    expect(statsAfter.effectiveInitiative).toBe(snapAfter.body.initiative);
  });
});

describe('énergie illimitée (réglage par défaut)', () => {
  it('ne vide jamais la batterie et masque la recharge', async () => {
    ENERGY_SETTINGS.unlimited = true;
    try {
      const { applyTurnEnergyDrain, canRechargeEnergy } = await import('../energy');
      const d100 = { energy: 10, maxEnergy: 100 } as Parameters<typeof applyTurnEnergyDrain>[0];
      expect(applyTurnEnergyDrain(d100, 15)).toBe(d100);
      const check = canRechargeEnergy(d100);
      expect(check.ok).toBe(false);
    } finally {
      ENERGY_SETTINGS.unlimited = false;
    }
  });
});
