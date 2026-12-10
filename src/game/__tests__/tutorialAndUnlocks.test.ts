import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { fireTorchAt } from '../combat';
import {
  applyAiStep,
  applyGameAction,
  createInitialState,
  salvagerAttackDoor,
  salvagerMove,
  salvagerOverwatch,
  salvagerToggleDoor,
  salvagerTurn,
  spendCommandPoint,
  startMission,
} from '../engine';
import { SQUAD_SLOTS } from '../missions';
import { createRng } from '../rng';
import {
  LOADOUT_ORDER,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  validateSquadLoadout,
} from '../squad';
import { TUTORIAL_MISSIONS, getNextTutorialMission, getTutorialCoachTip } from '../tutorial';
import {
  ROLE_UNLOCK_SCHEDULE,
  getNewlyUnlockedLoadouts,
  getNextRoleUnlock,
  getUnlockedLoadoutList,
  getUnlockedLoadouts,
  isLoadoutUnlocked,
} from '../unlocks';
import {
  createEmptyProgression,
  getCompletedLevelsCount,
  getCompletedTutorialsCount,
  getMissionProgressKey,
  recordMissionVictory,
} from '../../utils/progression';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const fixedRng = () => 0.5;

describe('progressive Salvager role unlocking', () => {
  it('starts with only HEAVY_RIVETER and FOREMAN_CUTTER unlocked, then unlocks roles across completed levels', () => {
    let prog = createEmptyProgression();
    expect(getUnlockedLoadoutList(prog)).toEqual(['HEAVY_RIVETER', 'FOREMAN_CUTTER']);
    expect(getNextRoleUnlock(prog)?.loadoutId).toBe('TORCH_PURGER');

    // Les chapitres Tuto 1..3 ne comptent pas comme des contrats d'épave
    for (const id of ['tuto1', 'tuto2', 'tuto3']) {
      prog = recordMissionVictory(prog, {
        missionKey: `tuto:${id}`,
        turns: 3,
        kills: 2,
        salvagersAlive: 2,
      });
    }
    expect(getCompletedTutorialsCount(prog)).toBe(3);
    expect(getCompletedLevelsCount(prog)).toBe(0);
    expect(isLoadoutUnlocked('TORCH_PURGER', prog)).toBe(false);

    // Réussir Tuto 4 débloque immédiatement le Purgeur Thermique
    const afterTuto4 = recordMissionVictory(prog, {
      missionKey: 'tuto:tuto4',
      turns: 4,
      kills: 2,
      salvagersAlive: 3,
    });
    expect(getNewlyUnlockedLoadouts(prog, afterTuto4)).toEqual(['TORCH_PURGER']);
    expect(isLoadoutUnlocked('TORCH_PURGER', afterTuto4)).toBe(true);
    prog = afterTuto4;

    // Gagner les niveaux procéduraux 1..30 débloque 1 arme tous les 2 contrats (niveaux pairs 2..30)
    const expectedAtLevel: Record<number, string[]> = {
      1: [], // TORCH_PURGER déjà débloqué via tuto4
      2: ['BREACH_SAW'],
      4: ['PULSE_CARBINE'],
      6: ['ROTARY_AUTOCANNON'],
      8: ['ARC_PROJECTOR'],
      10: ['DUAL_SHEARS'],
      12: ['CRYO_FLECHETTE'],
      14: ['RAM_SHIELD'],
      16: ['COHERENT_BEAM'],
      18: ['CEM_OPERATOR'],
      20: ['SONIC_CANNON'],
      22: ['HELIO_PLASMA'],
      24: ['THERMAL_LANCE'],
      26: ['SWARM_MISSILES'],
      28: ['MAG_RAIL'],
      30: ['GRAVITY_LANCE'],
    };

    for (let n = 1; n <= 30; n++) {
      const next = recordMissionVictory(prog, {
        missionKey: `proc:${n}`,
        missionNumber: n,
        turns: 6,
        kills: 8,
        salvagersAlive: 5,
      });
      expect(getNewlyUnlockedLoadouts(prog, next)).toEqual(expectedAtLevel[n] ?? []);
      prog = next;
    }

    expect(getUnlockedLoadouts(prog).size).toBe(LOADOUT_ORDER.length);
    expect(getUnlockedLoadouts(prog).size).toBe(ROLE_UNLOCK_SCHEDULE.length);
    expect(getNextRoleUnlock(prog)).toBeNull();
  });

  it('does not double-count replaying the same completed contract toward role unlocks', () => {
    let prog = createEmptyProgression();
    prog = recordMissionVictory(prog, {
      missionKey: 'proc:1',
      missionNumber: 1,
      turns: 7,
      kills: 5,
      salvagersAlive: 5,
    });
    expect(isLoadoutUnlocked('TORCH_PURGER', prog)).toBe(true);
    expect(isLoadoutUnlocked('BREACH_SAW', prog)).toBe(false);

    // Rejouer proc:1 améliore le record mais ne compte pas comme un 2e contrat unique
    prog = recordMissionVictory(prog, {
      missionKey: 'proc:1',
      missionNumber: 1,
      turns: 5,
      kills: 9,
      salvagersAlive: 5,
    });
    expect(getCompletedLevelsCount(prog)).toBe(1);
    expect(isLoadoutUnlocked('BREACH_SAW', prog)).toBe(false);
  });

  it('filters locked loadouts at deployment while loaning 1 TORCH_PURGER on PURGE_ROOM contracts', () => {
    const starterUnlocked = getUnlockedLoadoutList(createEmptyProgression()); // HEAVY_RIVETER + FOREMAN_CUTTER

    // Sur Contrat II (KILL_COUNT), les rôles verrouillés retombent sur HEAVY_RIVETER
    const m2 = applyGameAction(createInitialState(1, REFERENCE_MISSIONS[1]), {
      type: 'START_MISSION',
      missionIndex: 1,
      mission: REFERENCE_MISSIONS[1],
      timerEnabled: false,
      seed: 7,
      customLoadouts: {
        L: 'FOREMAN_CUTTER',
        Z: 'ROTARY_AUTOCANNON',
        G: 'CEM_OPERATOR',
        D: 'DUAL_SHEARS',
        N: 'RAM_SHIELD',
      },
      unlockedLoadouts: starterUnlocked,
    }).state;

    expect(m2.salvagers[0].loadout).toBe('FOREMAN_CUTTER');
    expect(m2.salvagers.slice(1).every((m) => m.loadout === 'HEAVY_RIVETER')).toBe(true);

    // Sur Contrat I (PURGE_ROOM), 1 Chalumeau Purgeur est prêté automatiquement à Zora
    const m1 = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 7,
      unlockedLoadouts: starterUnlocked,
    }).state;
    expect(m1.salvagers.filter((m) => m.isTorch)).toHaveLength(1);
    expect(m1.salvagers[1].loadout).toBe('TORCH_PURGER');
    expect(m1.salvagers[2].loadout).toBe('HEAVY_RIVETER');

    // Validation refuse un rôle verrouillé non obligatoire, mais autorise le prêt unique sur PURGE_ROOM
    const validLoan = enforceMissionSquadRequirements(null, REFERENCE_MISSIONS[0], starterUnlocked);
    expect(validateSquadLoadout(validLoan, REFERENCE_MISSIONS[0], starterUnlocked).valid).toBe(
      true,
    );
    expect(
      validateSquadLoadout(
        { ...validLoan, G: 'CEM_OPERATOR' },
        REFERENCE_MISSIONS[0],
        starterUnlocked,
      ).valid,
    ).toBe(false);

    // Le générateur aléatoire ne tire jamais de rôles verrouillés (hors prêt obligatoire)
    for (let s = 1; s <= 25; s++) {
      const rng = createRng(s);
      const rnd = generateRandomSquadLoadout(
        REFERENCE_MISSIONS[1],
        () => rng.next(),
        starterUnlocked,
      );
      for (const slot of SQUAD_SLOTS) {
        expect(starterUnlocked).toContain(rnd[slot.code]);
      }
    }
  });
});

describe('4-part guided playable tutorial', () => {
  it('chains all 4 tutorial chapters and deploys their exact fixed instructional squads', () => {
    expect(TUTORIAL_MISSIONS).toHaveLength(5);
    expect(getNextTutorialMission('tuto1')?.id).toBe('tuto2');
    expect(getNextTutorialMission('tuto2')?.id).toBe('tuto3');
    expect(getNextTutorialMission('tuto3')?.id).toBe('tuto4');
    expect(getNextTutorialMission('tuto4')?.id).toBe('tuto5');
    expect(getNextTutorialMission('tuto5')).toBeNull();

    const starterUnlocked = getUnlockedLoadoutList(createEmptyProgression());
    const expectedSizes = [1, 2, 2, 3, 2];

    TUTORIAL_MISSIONS.forEach((tuto, idx) => {
      expect(getMissionProgressKey(tuto)).toBe(`tuto:${tuto.id}`);
      const started = startMission(
        createInitialState(0, tuto),
        0,
        false,
        { rng: fixedRng },
        tuto,
        undefined,
        undefined,
        { L: 'HEAVY_RIVETER' },
        starterUnlocked,
      ).state;
      expect(started.salvagers).toHaveLength(expectedSizes[idx]);
      expect(getTutorialCoachTip(started)).not.toBeNull();
      if (tuto.id === 'tuto5') {
        expect(started.loot?.length).toBe(1);
        expect(getTutorialCoachTip(started)?.title).toContain('butin');
      }
    });

    // Tuto 4 déploie bien la Scie de Brèche et le Chalumeau Purgeur même avant leur déblocage
    const s4 = startMission(
      createInitialState(0, TUTORIAL_MISSIONS[3]),
      0,
      false,
      { rng: fixedRng },
      TUTORIAL_MISSIONS[3],
      undefined,
      undefined,
      undefined,
      starterUnlocked,
    ).state;
    expect(s4.salvagers.map((m) => m.loadout)).toEqual([
      'FOREMAN_CUTTER',
      'TORCH_PURGER',
      'BREACH_SAW',
    ]);
  });

  it('completes Tutorial I step-by-step and triggers REACH_EXIT victory on the objective zone', () => {
    const tuto1 = TUTORIAL_MISSIONS[0];
    let s = startMission(createInitialState(0, tuto1), 0, false, { rng: fixedRng }, tuto1).state;

    // Étape 1 : avancer vers (3,1)
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);
    s = salvagerMove(s, 'FWD').state;

    // Étape 2 : ouvrir la porte (3,1)|(4,1)
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);
    s = salvagerToggleDoor(s, null).state;
    expect(s.doors[getEdgeKey(3, 1, 4, 1)].open).toBe(true);

    // Étape 3 : avancer jusqu'au coude (6,1), pivoter Sud, descendre vers (6,4) en utilisant des PC
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(3);
    s = salvagerMove(s, 'FWD').state; // (4,1), 1 PA restant
    s = salvagerMove(s, 'FWD').state; // (5,1), 0 PA restant
    expect(getTutorialCoachTip(s)?.actionHint).toContain('+1 PA');
    expect(getTutorialCoachTip(s)?.instruction).toContain('PC');

    // Dépenser des PC pour continuer jusqu'en bas
    while (s.cp > 0) s = spendCommandPoint(s).state;
    s = salvagerMove(s, 'FWD').state; // (6,1)
    s = salvagerTurn(s, 1).state; // dir = 2 (Sud)
    s = salvagerMove(s, 'FWD').state; // (6,2)
    s = salvagerMove(s, 'FWD').state; // (6,3)
    s = salvagerMove(s, 'FWD').state; // (6,4)

    // Nouveau tour réel via l'IA (0 ennemi -> passe immédiatement au tour 2)
    s = applyGameAction(s, { type: 'END_SALVAGER_TURN' }).state;
    for (let i = 0; i < 10 && s.phase === 'SPORED'; i++) {
      s = applyAiStep(s).state;
    }
    expect(s.phase).toBe('SALVAGERS');
    expect(s.turn).toBe(2);

    // Finir le parcours réel : descendre jusqu'à (6,4), pivoter Est, avancer en (7,4), ouvrir la porte et entrer en (8,4)
    while (s.salvagers[0].y < 4) {
      if (s.salvagers[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
      s = salvagerMove(s, 'FWD').state;
    }
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(4);
    if (s.salvagers[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = salvagerTurn(s, -1).state; // face Est (dir = 1)
    if (s.salvagers[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = salvagerMove(s, 'FWD').state; // (7,4)
    if (s.salvagers[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = salvagerToggleDoor(s, null).state; // ouvre (7,4)|(8,4)
    if (s.salvagers[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    const won = salvagerMove(s, 'FWD').state; // entre en (8,4), tuile 3 !
    expect(won.phase).toBe('GAMEOVER');
    expect(won.gameOver?.victory).toBe(true);
  });

  it('guides Breach Saw breach and Torch Purger purge in Tutorial IV', () => {
    const tuto4 = TUTORIAL_MISSIONS[3];
    let s = startMission(createInitialState(0, tuto4), 0, false, { rng: fixedRng }, tuto4).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);

    // Sélectionner Gordo (m3, Scie de Brèche) et détruire automatiquement la 1re porte
    s = applyGameAction(s, { type: 'SELECT_SALVAGER', salvagerId: 'm3' }).state;
    s = salvagerAttackDoor(s, { rng: () => 0.01 }).state; // même un 1 réussit avec la Scie de Brèche !
    expect(s.doors[getEdgeKey(2, 3, 3, 3)].destroyed).toBe(true);
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);

    // Ouvrir la porte de la Baie des Réacteurs et amener Zora (m2) à portée
    const d2 = getEdgeKey(8, 3, 9, 3);
    s = {
      ...s,
      doors: { ...s.doors, [d2]: { ...s.doors[d2], open: true } },
      salvagers: s.salvagers.map((m) => (m.id === 'm2' ? { ...m, x: 7, y: 3, dir: 1, ap: 4 } : m)),
    };
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(3);

    // Tirer au Chalumeau Purgeur dans la Baie des Réacteurs (9,3) -> Victoire !
    const purged = fireTorchAt(s, 'm2', 9, 3, { rng: fixedRng }).state;
    expect(purged.phase).toBe('GAMEOVER');
    expect(purged.gameOver?.victory).toBe(true);
  });

  it('updates Tutorial III coach tips on Overwatch and weapon jam', () => {
    const tuto3 = TUTORIAL_MISSIONS[2];
    let s = startMission(createInitialState(0, tuto3), 0, false, { rng: fixedRng }, tuto3).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);

    s = salvagerOverwatch(s).state;
    s = applyGameAction(s, { type: 'SELECT_SALVAGER', salvagerId: 'm2' }).state;
    s = salvagerOverwatch(s).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);

    const jammed = {
      ...s,
      salvagers: s.salvagers.map((m, i) =>
        i === 0 ? { ...m, jammed: true, overwatch: false } : m,
      ),
    };
    expect(getTutorialCoachTip(jammed)?.stepNumber).toBe(3);
  });
});
