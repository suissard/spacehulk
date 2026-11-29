import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { fireFlamerAt } from '../combat';
import {
  applyAiStep,
  applyGameAction,
  createInitialState,
  marineAttackDoor,
  marineMove,
  marineOverwatch,
  marineToggleDoor,
  marineTurn,
  spendCommandPoint,
  startMission,
} from '../engine';
import { MISSIONS, SQUAD_SLOTS } from '../missions';
import { createRng } from '../rng';
import {
  LOADOUT_ORDER,
  enforceMissionSquadRequirements,
  generateRandomSquadLoadout,
  validateSquadLoadout,
} from '../squad';
import {
  TUTORIAL_MISSIONS,
  getNextTutorialMission,
  getTutorialCoachTip,
} from '../tutorial';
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

const fixedRng = () => 0.5;

describe('progressive Terminator role unlocking', () => {
  it('starts with only STORM_BOLTER and SERGEANT_SWORD unlocked, then unlocks roles across completed levels', () => {
    let prog = createEmptyProgression();
    expect(getUnlockedLoadoutList(prog)).toEqual(['STORM_BOLTER', 'SERGEANT_SWORD']);
    expect(getNextRoleUnlock(prog)?.loadoutId).toBe('HEAVY_FLAMER');

    // Les chapitres Tuto 1..3 ne comptent pas comme des niveaux de campagne
    for (const id of ['tuto1', 'tuto2', 'tuto3']) {
      prog = recordMissionVictory(prog, {
        missionKey: `tuto:${id}`,
        turns: 3,
        kills: 2,
        marinesAlive: 2,
      });
    }
    expect(getCompletedTutorialsCount(prog)).toBe(3);
    expect(getCompletedLevelsCount(prog)).toBe(0);
    expect(isLoadoutUnlocked('HEAVY_FLAMER', prog)).toBe(false);

    // Réussir Tuto 4 débloque immédiatement le Spécialiste Flamme
    const afterTuto4 = recordMissionVictory(prog, {
      missionKey: 'tuto:tuto4',
      turns: 4,
      kills: 2,
      marinesAlive: 3,
    });
    expect(getNewlyUnlockedLoadouts(prog, afterTuto4)).toEqual(['HEAVY_FLAMER']);
    expect(isLoadoutUnlocked('HEAVY_FLAMER', afterTuto4)).toBe(true);
    prog = afterTuto4;

    // Gagner les niveaux procéduraux 1..9 débloque progressivement tous les rôles restants
    const expectedAtLevel: Record<number, string[]> = {
      1: [], // HEAVY_FLAMER déjà débloqué via tuto4
      2: ['CHAINFIST'],
      3: ['ASSAULT_CANNON'],
      4: [],
      5: ['LIGHTNING_CLAWS'],
      6: [],
      7: ['THUNDER_HAMMER'],
      8: [],
      9: ['LIBRARIAN'],
    };

    for (let n = 1; n <= 9; n++) {
      const next = recordMissionVictory(prog, {
        missionKey: `proc:${n}`,
        missionNumber: n,
        turns: 6,
        kills: 8,
        marinesAlive: 5,
      });
      expect(getNewlyUnlockedLoadouts(prog, next)).toEqual(expectedAtLevel[n]);
      prog = next;
    }

    expect(getUnlockedLoadouts(prog).size).toBe(LOADOUT_ORDER.length);
    expect(getUnlockedLoadouts(prog).size).toBe(ROLE_UNLOCK_SCHEDULE.length);
    expect(getNextRoleUnlock(prog)).toBeNull();
  });

  it('does not double-count replaying the same completed mission toward role unlocks', () => {
    let prog = createEmptyProgression();
    prog = recordMissionVictory(prog, {
      missionKey: 'proc:1',
      missionNumber: 1,
      turns: 7,
      kills: 5,
      marinesAlive: 5,
    });
    expect(isLoadoutUnlocked('HEAVY_FLAMER', prog)).toBe(true);
    expect(isLoadoutUnlocked('CHAINFIST', prog)).toBe(false);

    // Rejouer proc:1 améliore le record mais ne compte pas comme un 2e niveau unique
    prog = recordMissionVictory(prog, {
      missionKey: 'proc:1',
      missionNumber: 1,
      turns: 5,
      kills: 9,
      marinesAlive: 5,
    });
    expect(getCompletedLevelsCount(prog)).toBe(1);
    expect(isLoadoutUnlocked('CHAINFIST', prog)).toBe(false);
  });

  it('filters locked loadouts at deployment while loaning 1 HEAVY_FLAMER on PURGE_ROOM missions', () => {
    const starterUnlocked = getUnlockedLoadoutList(createEmptyProgression()); // STORM_BOLTER + SERGEANT_SWORD

    // Sur Mission II (KILL_COUNT), les rôles verrouillés retombent sur STORM_BOLTER
    const m2 = applyGameAction(createInitialState(1), {
      type: 'START_MISSION',
      missionIndex: 1,
      timerEnabled: false,
      seed: 7,
      customLoadouts: {
        L: 'SERGEANT_SWORD',
        Z: 'ASSAULT_CANNON',
        G: 'LIBRARIAN',
        D: 'LIGHTNING_CLAWS',
        N: 'THUNDER_HAMMER',
      },
      unlockedLoadouts: starterUnlocked,
    }).state;

    expect(m2.marines[0].loadout).toBe('SERGEANT_SWORD');
    expect(m2.marines.slice(1).every((m) => m.loadout === 'STORM_BOLTER')).toBe(true);

    // Sur Mission I (PURGE_ROOM), 1 Lance-Flammes Lourd est prêté automatiquement à Zael
    const m1 = applyGameAction(createInitialState(0), {
      type: 'START_MISSION',
      missionIndex: 0,
      timerEnabled: false,
      seed: 7,
      unlockedLoadouts: starterUnlocked,
    }).state;
    expect(m1.marines.filter((m) => m.isFlamer)).toHaveLength(1);
    expect(m1.marines[1].loadout).toBe('HEAVY_FLAMER');
    expect(m1.marines[2].loadout).toBe('STORM_BOLTER');

    // Validation refuse un rôle verrouillé non obligatoire, mais autorise le prêt unique sur PURGE_ROOM
    const validLoan = enforceMissionSquadRequirements(null, MISSIONS[0], starterUnlocked);
    expect(validateSquadLoadout(validLoan, MISSIONS[0], starterUnlocked).valid).toBe(true);
    expect(
      validateSquadLoadout({ ...validLoan, G: 'LIBRARIAN' }, MISSIONS[0], starterUnlocked).valid,
    ).toBe(false);

    // Le générateur aléatoire ne tire jamais de rôles verrouillés (hors prêt obligatoire)
    for (let s = 1; s <= 25; s++) {
      const rng = createRng(s);
      const rnd = generateRandomSquadLoadout(MISSIONS[1], () => rng.next(), starterUnlocked);
      for (const slot of SQUAD_SLOTS) {
        expect(starterUnlocked).toContain(rnd[slot.code]);
      }
    }
  });
});

describe('4-part guided playable tutorial', () => {
  it('chains all 4 tutorial chapters and deploys their exact fixed instructional squads', () => {
    expect(TUTORIAL_MISSIONS).toHaveLength(4);
    expect(getNextTutorialMission('tuto1')?.id).toBe('tuto2');
    expect(getNextTutorialMission('tuto2')?.id).toBe('tuto3');
    expect(getNextTutorialMission('tuto3')?.id).toBe('tuto4');
    expect(getNextTutorialMission('tuto4')).toBeNull();

    const starterUnlocked = getUnlockedLoadoutList(createEmptyProgression());
    const expectedSizes = [1, 2, 2, 3];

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
        { L: 'STORM_BOLTER' },
        starterUnlocked,
      ).state;
      expect(started.marines).toHaveLength(expectedSizes[idx]);
      expect(getTutorialCoachTip(started)).not.toBeNull();
    });

    // Tuto 4 déploie bien le Poing Tronçonneur et le Lance-Flammes même avant leur déblocage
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
    expect(s4.marines.map((m) => m.loadout)).toEqual([
      'SERGEANT_SWORD',
      'HEAVY_FLAMER',
      'CHAINFIST',
    ]);
  });

  it('completes Tutorial I step-by-step and triggers REACH_EXIT victory on the objective zone', () => {
    const tuto1 = TUTORIAL_MISSIONS[0];
    let s = startMission(createInitialState(0, tuto1), 0, false, { rng: fixedRng }, tuto1).state;

    // Étape 1 : avancer vers (3,1)
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);
    s = marineMove(s, 'FWD').state;

    // Étape 2 : ouvrir la porte (3,1)|(4,1)
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);
    s = marineToggleDoor(s, null).state;
    expect(s.doors[getEdgeKey(3, 1, 4, 1)].open).toBe(true);

    // Étape 3 : avancer jusqu'au coude (6,1), pivoter Sud, descendre vers (6,4) en utilisant des PC
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(3);
    s = marineMove(s, 'FWD').state; // (4,1), 1 PA restant
    s = marineMove(s, 'FWD').state; // (5,1), 0 PA restant
    expect(getTutorialCoachTip(s)?.actionHint).toContain('+1 PA');
    expect(getTutorialCoachTip(s)?.instruction).toContain('PC');

    // Dépenser des PC pour continuer jusqu'en bas
    while (s.cp > 0) s = spendCommandPoint(s).state;
    s = marineMove(s, 'FWD').state; // (6,1)
    s = marineTurn(s, 1).state; // dir = 2 (Sud)
    s = marineMove(s, 'FWD').state; // (6,2)
    s = marineMove(s, 'FWD').state; // (6,3)
    s = marineMove(s, 'FWD').state; // (6,4)

    // Nouveau tour réel via l'IA (0 ennemi -> passe immédiatement au tour 2)
    s = applyGameAction(s, { type: 'END_MARINE_TURN' }).state;
    for (let i = 0; i < 10 && s.phase === 'STEALERS'; i++) {
      s = applyAiStep(s).state;
    }
    expect(s.phase).toBe('MARINES');
    expect(s.turn).toBe(2);

    // Finir le parcours réel : descendre jusqu'à (6,4), pivoter Est, avancer en (7,4), ouvrir la porte et entrer en (8,4)
    while (s.marines[0].y < 4) {
      if (s.marines[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
      s = marineMove(s, 'FWD').state;
    }
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(4);
    if (s.marines[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = marineTurn(s, -1).state; // face Est (dir = 1)
    if (s.marines[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = marineMove(s, 'FWD').state; // (7,4)
    if (s.marines[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    s = marineToggleDoor(s, null).state; // ouvre (7,4)|(8,4)
    if (s.marines[0].ap === 0 && s.cp > 0) s = spendCommandPoint(s).state;
    const won = marineMove(s, 'FWD').state; // entre en (8,4), tuile 3 !
    expect(won.phase).toBe('GAMEOVER');
    expect(won.gameOver?.victory).toBe(true);
  });

  it('guides Chainfist breach and Flamer purge in Tutorial IV', () => {
    const tuto4 = TUTORIAL_MISSIONS[3];
    let s = startMission(createInitialState(0, tuto4), 0, false, { rng: fixedRng }, tuto4).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);

    // Sélectionner Goriel (m3, Poing Tronçonneur) et détruire automatiquement la 1re porte
    s = applyGameAction(s, { type: 'SELECT_MARINE', marineId: 'm3' }).state;
    s = marineAttackDoor(s, { rng: () => 0.01 }).state; // même un 1 réussit avec le Poing Tronçonneur !
    expect(s.doors[getEdgeKey(2, 3, 3, 3)].destroyed).toBe(true);
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);

    // Ouvrir la porte de la Salle de Contrôle et amener Zael (m2) à portée
    const d2 = getEdgeKey(8, 3, 9, 3);
    s = {
      ...s,
      doors: { ...s.doors, [d2]: { ...s.doors[d2], open: true } },
      marines: s.marines.map((m) =>
        m.id === 'm2' ? { ...m, x: 7, y: 3, dir: 1, ap: 4 } : m,
      ),
    };
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(3);

    // Tirer au Lance-Flammes dans la Salle de Contrôle (9,3) -> Victoire !
    const purged = fireFlamerAt(s, 'm2', 9, 3, { rng: fixedRng }).state;
    expect(purged.phase).toBe('GAMEOVER');
    expect(purged.gameOver?.victory).toBe(true);
  });

  it('updates Tutorial III coach tips on Overwatch and weapon jam', () => {
    const tuto3 = TUTORIAL_MISSIONS[2];
    let s = startMission(createInitialState(0, tuto3), 0, false, { rng: fixedRng }, tuto3).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(1);

    s = marineOverwatch(s).state;
    s = applyGameAction(s, { type: 'SELECT_MARINE', marineId: 'm2' }).state;
    s = marineOverwatch(s).state;
    expect(getTutorialCoachTip(s)?.stepNumber).toBe(2);

    const jammed = {
      ...s,
      marines: s.marines.map((m, i) => (i === 0 ? { ...m, jammed: true, overwatch: false } : m)),
    };
    expect(getTutorialCoachTip(jammed)?.stepNumber).toBe(3);
  });
});
