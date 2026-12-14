import { describe, expect, it } from 'vitest';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';
import { initAiTurn, runAiTurnToCompletion } from '../ai';
import {
  ALPHA_RALLY_PARAMS,
  computeSalvagerDistanceField,
  countAlphaRalliedAllies,
  planSpored,
} from '../aiPlanning';
import { getEdgeKey } from '../board';
import { createInitialSporedD100State } from '../d100';
import { enemyCompositionOf, MOTHER_ENEMY_PRESET_ID } from '../enemyProfile';
import {
  applyGameAction,
  createInitialState,
  dispatchGameAction,
  startMission,
  withActionPipelineObserver,
  type ActionPipelineTraceEntry,
} from '../engine';
import { buildSalvagerTemplate, getProceduralMission } from '../missions';
import { RULES } from '../rules';
import {
  SALVAGER_AI_PROFILES,
  chooseReaction,
  chooseSalvagerAction,
  getObjectiveRunnerId,
  playSalvagerTurn,
  playSporedPhase,
  projectPlayerVisibleState,
} from '../salvagerAi';
import { runMatch } from '../sim/runMatch';
import type { GameAction, GameState, MissionDef, Spored, TileType } from '../types';
import { weaponStartingAmmo } from '../weapons';

const prudent = SALVAGER_AI_PROFILES.prudent;

function startCorridor(seed = 11): GameState {
  const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0], seed), 0, false, {
    rng: () => 0.5,
  }).state;
  const d1 = getEdgeKey(4, 8, 5, 8);
  const d2 = getEdgeKey(7, 8, 8, 8);
  return {
    ...base,
    entryPoints: [],
    blips: [],
    blipReserve: [],
    spored: [],
    doors: {
      ...base.doors,
      [d1]: { ...base.doors[d1], open: true },
      [d2]: { ...base.doors[d2], open: true },
    },
  };
}

function makeSpored(id: string, x: number, y: number, extra: Partial<Spored> = {}): Spored {
  const base: Spored = {
    id,
    x,
    y,
    dir: 3,
    ap: 6,
    actedThisTurn: false,
    alive: true,
    ...extra,
  };
  return {
    ...base,
    d100: createInitialSporedD100State(base),
  };
}

function salvagerCostStateSignature(s: GameState): string {
  return JSON.stringify({
    cp: s.cp,
    cpSpent: s.cpSpent,
    doors: Object.entries(s.doors)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, d]) => [k, d.open, d.destroyed, d.welded]),
    salvagers: s.salvagers.map((u) => [
      u.id,
      u.x,
      u.y,
      u.dir,
      u.ap,
      u.overwatch,
      u.guard,
      u.jammed,
      u.ammo,
      u.reloaded,
      u.hasBlackBox,
      u.carriedLoot?.length ?? 0,
    ]),
    sealed: s.sealedEntries?.length ?? 0,
  });
}

const NON_COST_ACTIONS = new Set<GameAction['type']>([
  'SELECT_SALVAGER',
  'CONFIRM_CP',
  'REROLL_CP',
  'END_SALVAGER_TURN',
  'AUTO_PLACE_SPORED',
  'PLACE_SPORED',
  'REACTION_PASS',
  'REACTION_TOGGLE_SHOOTER',
  'REACTION_CONFIRM_SHOOTERS',
]);

describe('1. Pipeline joueur unique (checkSalvagerAction + payAction)', () => {
  it('toute action coûteuse émise par l’IA passe par checkSalvagerAction puis payAction (aucun chemin direct)', () => {
    const missions = [REFERENCE_MISSIONS[0], REFERENCE_MISSIONS[2], getProceduralMission(1)];
    let checkedActions = 0;

    for (const mission of missions) {
      let state = applyGameAction(createInitialState(0, mission), {
        type: 'START_MISSION',
        missionIndex: 0,
        mission,
        timerEnabled: false,
        seed: 7,
      }).state;

      for (let turn = 0; turn < 5 && state.phase !== 'GAMEOVER'; turn++) {
        // Phase SALVAGERS : chaque action émise par chooseSalvagerAction est instrumentée individuellement.
        let guard = 0;
        while (state.phase === 'SALVAGERS' && guard++ < 150) {
          const action = chooseSalvagerAction(state, prudent);
          if (!action) break;
          const trace: ActionPipelineTraceEntry[] = [];
          const beforeSig = salvagerCostStateSignature(state);
          const beforeTargetMode = state.targetMode;
          const res = withActionPipelineObserver(
            (entry) => trace.push(entry),
            () => applyGameAction(state, action),
          );
          const afterSig = salvagerCostStateSignature(res.state);
          const toggledTorchTargeting =
            action.type === 'SHOOT_BUTTON' && res.state.targetMode !== beforeTargetMode;

          if (afterSig !== beforeSig && !NON_COST_ACTIONS.has(action.type) && !toggledTorchTargeting) {
            const checks = trace.filter((e) => e.stage === 'check' && e.ok === true);
            const pays = trace.filter((e) => e.stage === 'pay');
            expect(
              checks.length,
              `Action ${action.type} a modifié l'état sans checkSalvagerAction`,
            ).toBeGreaterThanOrEqual(1);
            expect(
              pays.length,
              `Action ${action.type} a modifié l'état sans payAction`,
            ).toBeGreaterThanOrEqual(1);
            // L'ordre strict : validation avant paiement.
            const firstCheckIdx = trace.findIndex((e) => e.stage === 'check' && e.ok === true);
            const firstPayIdx = trace.findIndex((e) => e.stage === 'pay');
            expect(firstCheckIdx).toBeLessThan(firstPayIdx);
            checkedActions++;
          }
          state = res.state;
        }

        // Phase SPORED + réactions (PC / UNJAM / OVERWATCH) : instrumenter chaque réaction IA.
        if (state.phase === 'SPORED') {
          const trace: ActionPipelineTraceEntry[] = [];
          const verdure = withActionPipelineObserver(
            (entry) => trace.push(entry),
            () => playSporedPhase(state, prudent),
          );
          expect(verdure.refusals).toEqual([]);
          // Toute réaction qui paie (pay) a été précédée d'un check valide.
          const pays = trace.filter((e) => e.stage === 'pay');
          const okChecks = trace.filter((e) => e.stage === 'check' && e.ok === true);
          expect(okChecks.length).toBeGreaterThanOrEqual(pays.length);
          state = verdure.state;
        }
      }
    }

    expect(checkedActions).toBeGreaterThan(20);
  }, 30_000);

  it('SPEND_CP et REACTION_UNJAM passent explicitement par checkSalvagerAction + payAction', () => {
    const base = startCorridor();
    const state: GameState = {
      ...base,
      cp: 3,
      selectedSalvagerId: 'm1',
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1' ? { ...u, x: 4, y: 8, dir: 1, ap: 1, jammed: true, overwatch: true } : { ...u, alive: false },
      ),
    };

    const spendTrace: ActionPipelineTraceEntry[] = [];
    const spent = withActionPipelineObserver(
      (e) => spendTrace.push(e),
      () => applyGameAction(state, { type: 'SPEND_CP' }),
    );
    expect(spent.state.cp).toBe(2);
    expect(spent.state.salvagers[0].ap).toBe(2);
    expect(spendTrace.map((e) => `${e.stage}:${e.kind}`)).toEqual(['check:SPEND_CP', 'pay:SPEND_CP']);

    const unjamState: GameState = {
      ...state,
      phase: 'SPORED',
      reaction: {
        sporedId: 's1',
        stage: 'UNJAM',
        unjamSalvagerId: 'm1',
        overwatchIds: [],
        selectedIds: [],
      },
    };
    const reactionAction = chooseReaction(unjamState, prudent);
    expect(reactionAction).toEqual({ type: 'REACTION_UNJAM' });
    const unjamTrace: ActionPipelineTraceEntry[] = [];
    const unjammed = withActionPipelineObserver(
      (e) => unjamTrace.push(e),
      () => applyGameAction(unjamState, reactionAction!),
    );
    expect(unjammed.state.cp).toBe(2);
    expect(unjammed.state.salvagers[0].jammed).toBe(false);
    expect(unjammed.state.salvagers[0].overwatch).toBe(true);
    expect(unjamTrace.map((e) => `${e.stage}:${e.kind}`)).toEqual(['check:UNJAM', 'pay:UNJAM']);
  });
});

describe('2. Véritable État d’Alerte (Overwatch) aux coûts joueur', () => {
  it('déclenche un véritable État d’Alerte à 2 PA face à un Sporulé approchant et tire en phase Sporulée', () => {
    const base = startCorridor();
    // Lask en (4,8) face Est avec exactement 2 PA, Sporulé en (9,8) (distance 5 dans son arc).
    const state: GameState = {
      ...base,
      cp: 0,
      selectedSalvagerId: 'm1',
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1'
          ? { ...u, x: 4, y: 8, dir: 1, ap: RULES.salvagerCosts.overwatch, alive: true }
          : { ...u, alive: false },
      ),
      spored: [makeSpored('s_far', 9, 8)],
    };

    const action = chooseSalvagerAction(state, prudent);
    expect(action).toEqual({ type: 'OVERWATCH' });

    const trace: ActionPipelineTraceEntry[] = [];
    const res = withActionPipelineObserver(
      (e) => trace.push(e),
      () => applyGameAction(state, action!),
    );
    const laskAfter = res.state.salvagers.find((u) => u.id === 'm1')!;
    expect(laskAfter.overwatch).toBe(true);
    expect(laskAfter.ap).toBe(0);
    expect(laskAfter.activation).toBe('DONE');
    expect(trace.map((e) => `${e.stage}:${e.kind}:${e.cost}`)).toEqual([
      `check:OVERWATCH:${RULES.salvagerCosts.overwatch}`,
      `pay:OVERWATCH:${RULES.salvagerCosts.overwatch}`,
    ]);

    // En phase Sporulée, le véritable Overwatch déclenche un tir automatique sur l'avancée du Sporulé.
    const ended = applyGameAction(res.state, { type: 'END_SALVAGER_TURN' }).state;
    const afterSpored = playSporedPhase(ended, prudent);
    const owShots = afterSpored.events.filter((e) => e.kind === 'SHOT' && e.overwatch);
    expect(owShots.length).toBeGreaterThanOrEqual(1);
  });

  it('n’entre jamais en Alerte sans munitions ou avec une arme incompatible (Chalumeau)', () => {
    const base = startCorridor();
    const gordoTpl = buildSalvagerTemplate({ id: 'm1', code: 'G', name: 'Gordo' }, 'ROTARY_AUTOCANNON');
    const emptyCannon: GameState = {
      ...base,
      cp: 0,
      selectedSalvagerId: 'm1',
      salvagers: base.salvagers.map((u) =>
        u.id === 'm1'
          ? { ...u, ...gordoTpl, x: 4, y: 8, dir: 1, ap: 2, ammo: 0, reloaded: true, alive: true }
          : { ...u, alive: false },
      ),
      spored: [makeSpored('s_far', 9, 8)],
    };
    const actionEmpty = chooseSalvagerAction(emptyCannon, prudent);
    expect(actionEmpty?.type).not.toBe('OVERWATCH');

    const torchOnly: GameState = {
      ...base,
      cp: 0,
      selectedSalvagerId: 'm2',
      salvagers: base.salvagers.map((u) =>
        u.id === 'm2' ? { ...u, x: 4, y: 8, dir: 1, ap: 2, alive: true } : { ...u, alive: false },
      ),
      spored: [makeSpored('s_far', 9, 8)],
    };
    const turnTorch = playSalvagerTurn(torchOnly, prudent);
    expect(turnTorch.actions.some((a) => a.type === 'OVERWATCH')).toBe(false);
    expect(turnTorch.refusals).toEqual([]);
  });
});

describe('3. Politique d’information (zéro lecture d’entités ou champs cachés)', () => {
  it('masque intégralement count/presets des échos, réserves, pioche et état interne IA', () => {
    const base = startCorridor();
    const d = getEdgeKey(7, 8, 8, 8);
    const makeStateWithHidden = (hidden: {
      blipCount: number;
      blipPresets: string[];
      reserveCount: number;
      reserveTurn: number;
      deck: number[];
      alphaWaitTurns: number;
      alphaCommitted: boolean;
    }): GameState => ({
      ...base,
      turn: 2,
      cp: 2,
      doors: { ...base.doors, [d]: { ...base.doors[d], open: true } },
      entryPoints: [{ x: 19, y: 5 }],
      blipDeck: hidden.deck,
      blips: [
        {
          id: 'b_hidden',
          x: 9,
          y: 8,
          count: hidden.blipCount,
          alive: true,
          dir: 3,
          idleTurns: 4,
          presets: hidden.blipPresets,
        },
      ],
      blipReserve: [
        {
          id: 'r_hidden',
          count: hidden.reserveCount,
          entryIndex: 0,
          availableTurn: hidden.reserveTurn,
          presets: ['mycelium_mother'],
        },
      ],
      spored: [
        makeSpored('s_far', 15, 8, {
          alphaWaitTurns: hidden.alphaWaitTurns,
          alphaCommitted: hidden.alphaCommitted,
          idleTurns: 3,
          spawnOrigin: { x: 19, y: 5 },
        }),
      ],
      salvagers: base.salvagers.map((u) =>
        u.code === 'Z' ? { ...u, x: 6, y: 8, dir: 1, ap: 4, alive: true } : { ...u, alive: false },
      ),
      selectedSalvagerId: base.salvagers.find((u) => u.code === 'Z')!.id,
    });

    // Cas A : écho de valeur 1 vs écho de valeur 3 avec Mycète-Mère — le joueur ne voit qu'un `?`.
    const s1 = makeStateWithHidden({
      blipCount: 1,
      blipPresets: ['spored'],
      reserveCount: 1,
      reserveTurn: 3,
      deck: [1, 1, 1],
      alphaWaitTurns: 0,
      alphaCommitted: false,
    });
    const s3 = makeStateWithHidden({
      blipCount: 3,
      blipPresets: [MOTHER_ENEMY_PRESET_ID],
      reserveCount: 3,
      reserveTurn: 9,
      deck: [3, 3, 3],
      alphaWaitTurns: 5,
      alphaCommitted: true,
    });

    expect(projectPlayerVisibleState(s1)).toEqual(projectPlayerVisibleState(s3));
    expect(chooseSalvagerAction(s1, prudent)).toEqual(chooseSalvagerAction(s3, prudent));
    expect(getObjectiveRunnerId(s1)).toEqual(getObjectiveRunnerId(s3));

    // Cas B : en réaction, l'IA ne lit jamais `state.ai.pendingMeleeSalvagerId`.
    const rxBase: GameState = {
      ...initAiTurn({
        ...base,
        cp: 2,
        salvagers: base.salvagers.map((u) =>
          u.id === 'm1' ? { ...u, x: 4, y: 8, dir: 1, alive: true } : { ...u, alive: false },
        ),
        spored: [makeSpored('s_rx', 6, 8, { dir: 3 })],
      }),
      reaction: { sporedId: 's_rx', stage: 'CP', overwatchIds: [], selectedIds: [] },
    };
    const rxWithHiddenPending: GameState = {
      ...rxBase,
      ai: { ...rxBase.ai!, pendingMeleeSalvagerId: 'm1' },
    };
    const rxWithoutHiddenPending: GameState = {
      ...rxBase,
      ai: { ...rxBase.ai!, pendingMeleeSalvagerId: null },
    };
    expect(chooseReaction(rxWithHiddenPending, prudent)).toEqual(
      chooseReaction(rxWithoutHiddenPending, prudent),
    );
  });
});

describe('4. Déterminisme strict', () => {
  it('deux parties complètes à même mission, graine et politique produisent exactement le même résultat', () => {
    const mission = getProceduralMission(8);
    const a = runMatch({ mission, seed: 42, policy: prudent, reactions: true });
    const b = runMatch({ mission, seed: 42, policy: prudent, reactions: true });
    expect(b).toEqual(a);
    expect(a.refusals).toBe(0);
    expect(a.forcedEnds).toBe(0);
  }, 30_000);
});

describe('5. Comportement des Sporulés (fonceurs) et de la Chitine Alpha (ralliement coordonné)', () => {
  it('les Sporulés ordinaires restent des fonceurs face à l’Overwatch (non-régression)', () => {
    const base = startCorridor();
    const state: GameState = {
      ...base,
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: 4, y: 8, dir: 1, overwatch: true, alive: true } : { ...u, alive: false },
      ),
      spored: [makeSpored('s_rush', 10, 8, { dir: 3 })],
    };
    const plan = planSpored(state, state.spored[0], 6, {
      field: computeSalvagerDistanceField(state),
    });
    expect(plan.kind === 'MOVE' || plan.kind === 'ATTACK').toBe(true);
    if (plan.kind !== 'WAIT') {
      expect(plan.node.x).toBeLessThan(10);
    }
  });

  it('la Chitine Alpha hors vue ne charge pas seule au tour 1, rallie son groupe puis laisse l’avant-garde ouvrir l’assaut', () => {
    // Salle 5×5 + couloir : Ferrailleur en (1,3) face Est, Alpha hors vue en (6,1), alliés en (6,4) et (7,4).
    const map: TileType[][] = [
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0],
    ];
    const mission: MissionDef = {
      id: 'alpha_rally_test',
      code: 'ALPHA',
      title: 'Ralliement Alpha',
      shortObj: 'Test',
      desc: 'Test',
      winType: 'KILL_COUNT',
      winTarget: 3,
      blackBoxPos: null,
      map,
      doors: [],
      salvagers: [{ x: 1, y: 3, dir: 1 }],
      initialBlips: [],
    };
    let state = applyGameAction(createInitialState(0, mission, 3), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 3,
    }).state;
    const alphaComp = enemyCompositionOf(MOTHER_ENEMY_PRESET_ID);
    state = {
      ...state,
      entryPoints: [],
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: 1, y: 3, dir: 1, overwatch: true, alive: true } : { ...u, alive: false },
      ),
      spored: [
        makeSpored('s_alpha', 6, 1, { dir: 2, composition: alphaComp }),
        makeSpored('s_ally1', 7, 4, { dir: 0 }),
        makeSpored('s_ally2', 6, 4, { dir: 0 }),
      ],
    };

    // Tour 1 : Alpha est hors vue avec 0 allié rallié (distance 3 pour s_ally1/s_ally2 ? Ici dist=3 <= 4 !
    // Plaçons les alliés à distance 5 pour vérifier le ralliement puis l'engagement au tour 2).
    const mapWide: TileType[][] = [
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ];
    const missionWide: MissionDef = { ...mission, map: mapWide };
    state = applyGameAction(createInitialState(0, missionWide, 3), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: missionWide,
      timerEnabled: false,
      seed: 3,
    }).state;
    state = {
      ...state,
      entryPoints: [],
      salvagers: state.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: 1, y: 3, dir: 1, alive: true } : { ...u, alive: false },
      ),
      spored: [
        makeSpored('s_alpha', 5, 1, { dir: 2, composition: alphaComp }), // hors vue (couloir est en y=3)
        makeSpored('s_ally1', 10, 1, { dir: 3 }), // distance 5 > rallyRadius (4)
        makeSpored('s_ally2', 10, 2, { dir: 3 }), // distance 5 > rallyRadius (4)
      ],
    };

    expect(countAlphaRalliedAllies(state, state.spored[0])).toBe(0);

    // Tour 1 : Alpha hors vue NE DOIT PAS se réveiller en fin de tour 1 pour charger seule !
    const afterT1 = runAiTurnToCompletion(state, { rng: () => 0.99 }).state;
    const alphaT1 = afterT1.spored.find((s) => s.id === 's_alpha')!;
    expect([alphaT1.x, alphaT1.y]).toEqual([5, 1]);
    expect(alphaT1.alphaCommitted).not.toBe(true);
    expect(alphaT1.alphaWaitTurns).toBe(1);
    expect(countAlphaRalliedAllies(afterT1, alphaT1)).toBeGreaterThanOrEqual(
      ALPHA_RALLY_PARAMS.minRalliedAllies,
    );

    // Tour 2 : l'Alpha valide le ralliement (`alphaCommitted = true`) et engage avec son groupe.
    const afterT2 = runAiTurnToCompletion(afterT1, { rng: () => 0.99 }).state;
    const alphaT2 = afterT2.spored.find((s) => s.id === 's_alpha')!;
    expect(alphaT2.alphaCommitted).toBe(true);
    expect(alphaT2.y > alphaT1.y || alphaT2.x < alphaT1.x).toBe(true);
  });
});

describe('6. Révélation de blip pendant un déplacement multi-cases', () => {
  it('un déplacement de 3 cases qui révèle un blip à la 2e case se termine sur les 3 cases sans PA rendu', () => {
    // Couloir rectiligne avec alcôve latérale en (7,1) visible dès la 2e case (3,3), mais pas depuis (1,3) ni (2,3).
    // (1,3)->(2,3)->(3,3)->(4,3) : mur en (5,2) coupe la vue depuis (1,3) et (2,3),
    // mais depuis (3,3) la diagonale (3,3)->(6,2) ? Construisons une géométrie exacte et triviale :
    // Ferrailleur en (1,2) face Est (1) -> vise (4,2) (3 pas : (2,2), (3,2), (4,2)).
    // Un mur en (2,1) et (3,1) bloque le nord jusqu'à x=4 ; en (3,2) il voit (5,1) (dx=2, dy=-1 -> dans l'arc frontal)
    // mais depuis (1,2) (dx=4, dy=-1 : passe par (2,1) ou (3,1) mur !) et (2,2) (dx=3, dy=-1 : passe par (3,1) mur !).
    const map: TileType[][] = [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ];
    const mission: MissionDef = {
      id: 'blip_reveal_move_test',
      code: 'BLIP',
      title: 'Révélation sans arrêt',
      shortObj: 'Test',
      desc: 'Test',
      winType: 'KILL_COUNT',
      winTarget: 5,
      blackBoxPos: null,
      map,
      doors: [],
      salvagers: [{ x: 1, y: 2, dir: 1 }],
      initialBlips: [],
    };
    const base = applyGameAction(createInitialState(0, mission, 1), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 1,
    }).state;

    // Écho de taille 2 en (6,1) : caché depuis (1,2) et (2,2) par les cloisons (2,1)/(3,1),
    // révélé à la 2e case (3,2) (dx=3, dy=-1 -> passe par (4,2) et (5,1), libre !).
    // Le Ferrailleur doit malgré tout finir sa 3e case en (4,2) et dépenser exactement 3 PA.
    const state: GameState = {
      ...base,
      entryPoints: [],
      spored: [],
      blips: [{ id: 'b_mid', x: 6, y: 1, count: 2, alive: true }],
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: 1, y: 2, dir: 1, ap: 4, alive: true } : { ...u, alive: false },
      ),
      selectedSalvagerId: base.salvagers[0].id,
    };

    const res = dispatchGameAction(state, { type: 'MOVE_TO_TILE', x: 4, y: 2 }, { rng: () => 0.9 });
    const after = res.state.salvagers.find((u) => u.id === base.salvagers[0].id)!;

    // Termine bien ses 3 cases sans interruption ni PA rendu
    expect([after.x, after.y]).toEqual([4, 2]);
    expect(after.ap).toBe(4 - 3);
    // L'écho a bien été révélé avec ses effets (Sporulés vivants, son SCREECH, journal)
    expect(res.state.blips.find((b) => b.id === 'b_mid')!.alive).toBe(false);
    expect(res.state.spored.filter((s) => s.alive)).toHaveLength(2);
    expect(res.state.placement).toBeNull();
    expect(res.sounds).toContain('SCREECH');
    expect(res.state.logs.some((l) => l.msg.includes('Écho révélé'))).toBe(true);
  });

  it('ne permet jamais de traverser un Sporulé révélé qui occupe physiquement la suite du trajet', () => {
    // Couloir étroit : Ferrailleur en (1,2) -> (4,2), sas fermé entre (2,2) et (3,2),
    // Écho en (4,2) (taille 1) caché derrière le sas. L'ouverture révèle le Sporulé sur (4,2) :
    // le Ferrailleur ouvre le sas, avance en (3,2), puis s'arrête devant (4,2) sans traverser l'ennemi.
    const map: TileType[][] = [
      [0, 0, 0, 0, 0, 0],
      [0, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0],
    ];
    const mission: MissionDef = {
      id: 'blip_contact_block_test',
      code: 'BLIP2',
      title: 'Contact réel bloquant',
      shortObj: 'Test',
      desc: 'Test',
      winType: 'KILL_COUNT',
      winTarget: 5,
      blackBoxPos: null,
      map,
      doors: [[2, 1, 3, 1]],
      salvagers: [{ x: 1, y: 1, dir: 1 }],
      initialBlips: [],
    };
    const base = applyGameAction(createInitialState(0, mission, 1), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 1,
    }).state;

    // Écho de taille 2 en (4,1) juste derrière un couloir de 1 case : le 2e Sporulé se place en (3,1) !
    // Le Ferrailleur qui vise (4,1) ne peut pas planifier sur l'écho, donc on place l'écho en (4,1)
    // avec le Ferrailleur visant (3,1) (3 étapes : FWD (2,1), OPEN_DOOR (2,1|3,1), FWD (3,1)).
    // À l'ouverture du sas en (2,1), l'écho (count=2) en (4,1) est révélé et place son 2e Sporulé en (3,1) !
    const state: GameState = {
      ...base,
      entryPoints: [],
      spored: [],
      blips: [{ id: 'b_block', x: 4, y: 1, count: 2, alive: true }],
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0 ? { ...u, x: 1, y: 1, dir: 1, ap: 4, alive: true } : { ...u, alive: false },
      ),
      selectedSalvagerId: base.salvagers[0].id,
    };

    const res = dispatchGameAction(state, { type: 'MOVE_TO_TILE', x: 3, y: 1 }, { rng: () => 0.9 });
    const after = res.state.salvagers.find((u) => u.id === base.salvagers[0].id)!;
    const blockingSpored = res.state.spored.find((s) => s.alive && s.x === 3 && s.y === 1);

    expect(blockingSpored).toBeDefined();
    // Le Ferrailleur s'arrête devant le Sporulé en (2,1) : jamais de chevauchement ni de traversée !
    expect([after.x, after.y]).toEqual([2, 1]);
    // 1 PA pour FWD (1,1->2,1) + 1 PA pour OPEN_DOOR = 2 PA dépensés ; le pas bloqué vers (3,1) n'est pas payé.
    expect(after.ap).toBe(2);
  });

  it('permet au tir automatique de réagir légitimement après une révélation d’écho en cours de trajet', () => {
    const map: TileType[][] = [
      [0, 0, 0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 1, 1, 1, 0],
      [0, 1, 1, 1, 1, 1, 1, 0],
      [0, 0, 0, 0, 0, 0, 0, 0],
    ];
    const mission: MissionDef = {
      id: 'blip_autofire_test',
      code: 'BLIP3',
      title: 'Tir auto après révélation',
      shortObj: 'Test',
      desc: 'Test',
      winType: 'KILL_COUNT',
      winTarget: 5,
      blackBoxPos: null,
      map,
      doors: [],
      salvagers: [{ x: 1, y: 2, dir: 1 }],
      initialBlips: [],
    };
    const base = applyGameAction(createInitialState(0, mission, 1), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      seed: 1,
    }).state;
    const gordoTpl = buildSalvagerTemplate({ id: base.salvagers[0].id, code: 'G', name: 'Gordo' }, 'ROTARY_AUTOCANNON');
    const state: GameState = {
      ...base,
      entryPoints: [],
      spored: [],
      blips: [{ id: 'b_auto', x: 6, y: 1, count: 1, alive: true }],
      salvagers: base.salvagers.map((u, idx) =>
        idx === 0
          ? { ...u, ...gordoTpl, x: 1, y: 2, dir: 1, ap: 4, ammo: weaponStartingAmmo(gordoTpl.ranged), alive: true }
          : { ...u, alive: false },
      ),
      selectedSalvagerId: base.salvagers[0].id,
    };

    const res = dispatchGameAction(state, { type: 'MOVE_TO_TILE', x: 4, y: 2 }, { rng: () => 0.9 });
    const after = res.state.salvagers[0];
    expect([after.x, after.y]).toEqual([4, 2]);
    expect(after.ap).toBe(1);
    expect(res.state.blips[0].alive).toBe(false);
    // Révélé en (3,2) -> tir auto en (3,2) puis en (4,2) (2 tirs auto légitimes)
    expect((res.state.events ?? []).filter((e) => e.kind === 'SHOT').length).toBeGreaterThanOrEqual(1);
  });
});
