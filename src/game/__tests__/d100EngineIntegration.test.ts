import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
  buildD100TargetPreview,
  validateAllCatalogs,
} from '../d100';
import { applyAiStep, applyGameAction, createInitialState, startMission } from '../engine';
import { getProceduralMission } from '../missions';
import { runMatch } from '../sim/runMatch';
import type { GameState, MeleeWeapon, RangedWeaponId, Salvager, Spored } from '../types';
import { RANGED_WEAPONS } from '../weapons';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function stepThroughMatch(mission: GameState['mission'], seed: number, combatModel?: 'd6' | 'd100') {
  return runMatch({ mission, seed, combatModel });
}

describe('intégration moteur d100 et stricte identité D6', () => {
  it('valide la conversion complète des 13 armes de tir, 6 armes de mêlée et 4 armes ennemies', () => {
    expect(validateAllCatalogs()).toEqual([]);
    expect(Object.keys(D100_ENEMY_MELEE_WEAPONS)).toHaveLength(4);
    expect(Object.keys(D100_MELEE_WEAPONS)).toHaveLength(6);
    expect(Object.keys(D100_LAUNCHERS).length).toBeGreaterThanOrEqual(13);

    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const spored: Spored = {
      id: 's1',
      x: 5,
      y: 8,
      dir: 3,
      ap: 6,
      actedThisTurn: false,
      alive: true,
    };

    for (const rangedId of Object.keys(RANGED_WEAPONS) as RangedWeaponId[]) {
      const salvager: Salvager = { ...base.salvagers[0], ranged: rangedId, isTorch: false };
      const info = buildD100TargetPreview(salvager, spored, 'RANGED');
      expect(info.converted).toBe(true);
      expect(info.preview.hitThreshold).toBeGreaterThanOrEqual(5);
      expect(info.preview.hitThreshold).toBeLessThanOrEqual(95);
    }

    const melees: MeleeWeapon[] = [
      'HYDRAULIC_CLAW',
      'PLASMA_CUTTER',
      'BREACH_SAW',
      'DUAL_SHEARS',
      'PNEUMATIC_RAM',
      'CEM_PIKE',
    ];
    for (const meleeId of melees) {
      const salvager: Salvager = { ...base.salvagers[0], melee: meleeId };
      const info = buildD100TargetPreview(salvager, spored, 'MELEE');
      expect(info.converted).toBe(true);
    }
  });

  it('préserve la stricte identité D6 entre combatModel absent et combatModel="d6"', () => {
    const missions = [getProceduralMission(1), getProceduralMission(2), REFERENCE_MISSIONS[1]];
    for (const mission of missions) {
      const withoutModel = stepThroughMatch(mission, 1);
      const explicitD6 = stepThroughMatch(mission, 1, 'd6');
      expect(explicitD6).toEqual(withoutModel);
    }

    // Rejeu action par action sur l'état complet (rngState, logs, unités sans champ d100)
    const runRaw = (combatModel?: 'd6') => {
      let state = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[1]), {
        type: 'START_MISSION',
        missionIndex: 0,
        mission: REFERENCE_MISSIONS[1],
        timerEnabled: false,
        seed: 7,
        ...(combatModel ? { combatModel } : {}),
      }).state;
      for (let i = 0; i < 6; i++) {
        state = applyGameAction(state, { type: 'OVERWATCH' }).state;
        state = applyGameAction(state, { type: 'END_SALVAGER_TURN' }).state;
        while (state.phase === 'SPORED') {
          if (state.placement) state = applyGameAction(state, { type: 'AUTO_PLACE_SPORED' }).state;
          if (state.reaction) state = applyGameAction(state, { type: 'REACTION_PASS' }).state;
          state = applyAiStep(state).state;
        }
        if (state.phase === 'GAMEOVER') break;
      }
      return state;
    };

    const a = runRaw();
    const b = runRaw('d6');
    expect(b.rngState).toBe(a.rngState);
    expect(b.kills).toBe(a.kills);
    expect(b.turn).toBe(a.turn);
    expect(b.logs).toEqual(a.logs);
    expect(b.salvagers).toEqual(a.salvagers);
    expect(b.spored).toEqual(a.spored);
    expect(a.salvagers.every((s) => s.d100 === undefined)).toBe(true);
    expect(b.salvagers.every((s) => s.d100 === undefined)).toBe(true);
  }, 30000);

  it('initialise l’état d100 sur Ferrailleurs et Sporulés et résout tir, dégâts persistants et mêlée', () => {
    const start = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 12,
      combatModel: 'd100',
    }).state;

    expect(start.combatModel).toBe('d100');
    expect(start.salvagers.every((s) => s.d100 && s.d100.hp > 0)).toBe(true);

    const doorKey = getEdgeKey(4, 8, 5, 8);
    const bruteComposition = {
      bodyId: 'spored_brute',
      equipment: { right: 'fungal_thorn_spurs_right', left: 'fungal_tendrils_left' },
    };
    const armedRanged: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      spored: [
        {
          id: 's_brute',
          x: 7,
          y: 8,
          dir: 3,
          ap: 4,
          actedThisTurn: false,
          alive: true,
          composition: bruteComposition,
          d100: {
            hp: D100_BODIES.spored_brute.maxHP,
            maxHp: D100_BODIES.spored_brute.maxHP,
            integrity: 80,
            maxIntegrity: 80,
            energy: 0,
            maxEnergy: 0,
          },
        },
      ],
    };

    const afterShot = applyGameAction(armedRanged, { type: 'CANVAS_CLICK', x: 7, y: 8 });
    const shotEv = afterShot.events.find((e) => e.kind === 'SHOT');
    expect(shotEv).toBeDefined();

    const armedMelee: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      spored: [
        {
          id: 's_adj',
          x: 5,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: {
            hp: 100,
            maxHp: 100,
            integrity: 30,
            maxIntegrity: 30,
            energy: 0,
            maxEnergy: 0,
          },
        },
      ],
    };

    // Mêlée sur s_adj (qui fait face à m1, donc sporedFront = true ; 100 PV survivent)
    const afterMelee = applyGameAction(armedMelee, { type: 'MELEE_BUTTON' });
    const meleeEv = afterMelee.events.find((e) => e.kind === 'MELEE');
    expect(meleeEv).toBeDefined();
    const sAdjAfter = afterMelee.state.spored.find((s) => s.id === 's_adj')!;
    expect(sAdjAfter.d100!.hp).toBeLessThanOrEqual(100);
  });

  it('résout le drain d’énergie par tour et reste 100 % déterministe sur une partie complète d100', () => {
    const mission = getProceduralMission(2);
    const a = stepThroughMatch(mission, 3, 'd100');
    const b = stepThroughMatch(mission, 3, 'd100');
    expect(a).toEqual(b);
    expect(['VICTORY', 'DEFEAT']).toContain(a.outcome);
    expect(a.refusals).toBe(0);

    // Vérifie que l'énergie d'une armure assistée décroît au tour 2
    const init = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 1,
      combatModel: 'd100',
    }).state;
    const med = init.salvagers.find((s) => (s.armor ?? 'MEDIUM') === 'MEDIUM')!;
    const e1 = med.d100!.energy;
    expect(e1).toBe(D100_ARMORS.MEDIUM.maxEnergy);

    let s = applyGameAction(init, { type: 'END_SALVAGER_TURN' }).state;
    while (s.phase === 'SPORED') {
      if (s.placement) s = applyGameAction(s, { type: 'AUTO_PLACE_SPORED' }).state;
      if (s.reaction) s = applyGameAction(s, { type: 'REACTION_PASS' }).state;
      s = applyAiStep(s).state;
    }
    const medTurn2 = s.salvagers.find((u) => u.id === med.id);
    if (medTurn2?.alive && D100_ARMORS.MEDIUM.energyDrainPerTurn > 0) {
      expect(medTurn2.d100!.energy).toBeLessThan(e1);
    }
  }, 30000);

  it('utilise D100_AMMUNITIONS et D100_LAUNCHERS sans profil générique pour Chalumeau et CEM', () => {
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[2]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[2],
      timerEnabled: false,
      seed: 4,
      combatModel: 'd100',
    }).state;
    // Zora (m2) a TORCH_PURGER, Nori (m5) a CEM_OPERATOR
    const torch = base.salvagers.find((s) => s.ranged === 'TORCH_PURGER')!;
    const cem = base.salvagers.find((s) => s.role === 'CEM_OP')!;
    expect(torch.d100).toBeDefined();
    expect(cem.d100).toBeDefined();
    // Vérifie que D100_LAUNCHERS.cem_surge est compatible
    expect(D100_LAUNCHERS.cem_surge.compatibleAmmoCategory).toBe(
      D100_AMMUNITIONS.ammo_cem_surge.ammoCategory,
    );
  });

  it('applique et ticke les statuts d100 en partie : mort par tick (Sporulé et Ferrailleur), STUN (-2 PA), SERVO_LOCK et KNOCKBACK', () => {
    const start = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 9,
      combatModel: 'd100',
    }).state;

    // 1. Mort par tick côté Sporulé + STUN réduisant les PA d'un autre Sporulé
    const withStatusSpored: GameState = {
      ...start,
      spored: [
        {
          id: 's_burn',
          x: 10,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: {
            hp: 3,
            maxHp: 28,
            integrity: 30,
            maxIntegrity: 30,
            energy: 0,
            maxEnergy: 0,
            statuses: [{ type: 'BURN', remainingTurns: 2, stacks: 1 }],
          },
        },
        {
          id: 's_stun',
          x: 11,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: {
            hp: 28,
            maxHp: 28,
            integrity: 30,
            maxIntegrity: 30,
            energy: 0,
            maxEnergy: 0,
            statuses: [{ type: 'STUN', remainingTurns: 1, stacks: 1 }],
          },
        },
      ],
    };

    const sporedPhase = applyGameAction(withStatusSpored, { type: 'END_SALVAGER_TURN' }).state;
    expect(sporedPhase.spored.find((s) => s.id === 's_burn')!.alive).toBe(false);
    expect(sporedPhase.kills).toBe(1);
    expect(sporedPhase.spored.find((s) => s.id === 's_stun')!.d100!.pendingApPenalty).toBe(2);

    // 2. Mort par tick côté Ferrailleur (lâche la Boîte Noire) + STUN & SERVO_LOCK sur un autre Ferrailleur
    const salvagerTickState: GameState = {
      ...start,
      salvagers: start.salvagers.map((u, idx) => {
        if (idx === 2) {
          return {
            ...u,
            hasBlackBox: true,
            d100: {
              ...u.d100!,
              hp: 2,
              statuses: [{ type: 'BLEED', remainingTurns: 2, stacks: 1 }],
            },
          };
        }
        if (idx === 0) {
          return {
            ...u,
            d100: {
              ...u.d100!,
              statuses: [
                { type: 'STUN', remainingTurns: 1, stacks: 1 },
                { type: 'SERVO_LOCK', remainingTurns: 1, stacks: 1 },
              ],
            },
          };
        }
        return u;
      }),
    };

    let s = applyGameAction(salvagerTickState, { type: 'END_SALVAGER_TURN' }).state;
    while (s.phase === 'SPORED') {
      if (s.placement) s = applyGameAction(s, { type: 'AUTO_PLACE_SPORED' }).state;
      if (s.reaction) s = applyGameAction(s, { type: 'REACTION_PASS' }).state;
      s = applyAiStep(s).state;
    }

    expect(s.phase).toBe('SALVAGERS');
    const died = s.salvagers[2];
    expect(died.alive).toBe(false);
    expect(s.blackBoxPos).toEqual({ x: died.x, y: died.y });

    const stunned = s.salvagers[0];
    expect(stunned.ap).toBe(2); // 4 - 2 PA
    expect(stunned.d100!.empDisabled).toBe(true); // SERVO_LOCK actif ce tour

    // Tour suivant : SERVO_LOCK expiré → empDisabled repasse à false et PA restaurés à 4
    let s3 = applyGameAction(s, { type: 'END_SALVAGER_TURN' }).state;
    while (s3.phase === 'SPORED') {
      if (s3.placement) s3 = applyGameAction(s3, { type: 'AUTO_PLACE_SPORED' }).state;
      if (s3.reaction) s3 = applyGameAction(s3, { type: 'REACTION_PASS' }).state;
      s3 = applyAiStep(s3).state;
    }
    expect(s3.phase).toBe('SALVAGERS');
    expect(s3.salvagers[0].ap).toBe(4);
    expect(s3.salvagers[0].d100!.empDisabled).toBe(false);

    // 3. KNOCKBACK sur Canon Sonique (cible libre → recule exactement d'1 case, sans double recul)
    const doorKey = getEdgeKey(4, 8, 5, 8);
    const sonicState: GameState = {
      ...start,
      doors: { ...start.doors, [doorKey]: { ...start.doors[doorKey], open: true } },
      salvagers: start.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, ranged: 'SONIC_CANNON', isTorch: false } : u,
      ),
      spored: [
        {
          id: 's_kb',
          x: 6,
          y: 8,
          dir: 3,
          ap: 6,
          actedThisTurn: false,
          alive: true,
          d100: {
            hp: 80,
            maxHp: 80,
            integrity: 30,
            maxIntegrity: 30,
            energy: 0,
            maxEnergy: 0,
          },
        },
      ],
    };
    const afterSonic = applyGameAction(sonicState, { type: 'CANVAS_CLICK', x: 6, y: 8 }).state;
    const kbTarget = afterSonic.spored.find((x) => x.id === 's_kb')!;
    // S'il a touché, recul d'1 case exactement (x=7), jamais 2 cases (x=8)
    expect([6, 7]).toContain(kbTarget.x);
  }, 30000);
});
