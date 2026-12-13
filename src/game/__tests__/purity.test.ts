import { describe, expect, it } from 'vitest';
import { initAiTurn } from '../ai';
import { getEdgeKey } from '../board';
import { TURN_COST, applyAiStep, applyGameAction, createInitialState } from '../engine';
import type { GameAction, GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

/** Gèle récursivement : toute mutation lève une TypeError (modules ESM en mode strict). */
function deepFreeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const v of Object.values(value as Record<string, unknown>)) deepFreeze(v);
  }
  return value;
}

function started(seed = 42): GameState {
  return applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: true,
    seed,
  }).state;
}

/** Chef Lask (m1) face au sas ouvert, un Sporulé en ligne de vue, un autre au contact. */
function combatState(): GameState {
  const base = started();
  const d1 = getEdgeKey(4, 8, 5, 8);
  return {
    ...base,
    doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
    spored: [
      { id: 's_adj', x: 5, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
      { id: 's_far', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true },
    ],
  };
}

const SALVAGER_ACTIONS: GameAction[] = [
  { type: 'SELECT_SALVAGER', salvagerId: 'm2' },
  { type: 'MOVE_SALVAGER', moveType: 'FWD' },
  { type: 'MOVE_SALVAGER', moveType: 'BACK' },
  { type: 'MOVE_SALVAGER', moveType: 'DIAG_L' },
  { type: 'MOVE_SALVAGER', moveType: 'DIAG_R' },
  { type: 'TURN_SALVAGER', deltaDir: 1 },
  { type: 'TURN_SALVAGER', deltaDir: -1 },
  { type: 'TOGGLE_DOOR', doorKey: null },
  { type: 'PICKUP_LOOT', lootId: null },
  { type: 'OVERWATCH' },
  { type: 'GUARD' },
  { type: 'UNJAM' },
  { type: 'SPEND_CP' },
  { type: 'FIRE_BUTTON' },
  { type: 'SHOOT_BUTTON' },
  { type: 'MELEE_BUTTON' },
  { type: 'CANVAS_CLICK', x: 5, y: 8 },
  { type: 'CANVAS_CLICK', x: 7, y: 8 },
  { type: 'TICK_TIMER' },
  { type: 'EXPIRE_TIMER' },
  { type: 'TOGGLE_ENEMY_RANGE' },
  { type: 'SET_TIMER_ENABLED', enabled: false },
  { type: 'APPLY_SALVAGER_NAMES', namesByCode: { L: 'Test' } },
  { type: 'END_SALVAGER_TURN' },
];

describe('reducer purity (applyGameAction / applyAiStep)', () => {
  for (const action of SALVAGER_ACTIONS) {
    it(`${action.type} ${JSON.stringify(action).slice(0, 60)} ne mute pas l'état et est déterministe`, () => {
      const state = deepFreeze(combatState());
      const a = applyGameAction(state, action);
      const b = applyGameAction(state, action);
      expect(b).toEqual(a);
    });
  }

  it('START_MISSION est déterministe pour une même graine et varie selon la graine', () => {
    const init = deepFreeze(createInitialState(0, REFERENCE_MISSIONS[0]));
    const act = (seed: number) =>
      applyGameAction(init, {
        type: 'START_MISSION',
        missionIndex: 0,
        mission: REFERENCE_MISSIONS[0],
        timerEnabled: true,
        seed,
      }).state;
    expect(act(7)).toEqual(act(7));
    const signature = (s: GameState) => [s.cp, ...s.blips.map((b) => b.count)].join(',');
    const signatures = new Set([1, 2, 3, 4, 5, 6, 7, 8].map((seed) => signature(act(seed))));
    expect(signatures.size).toBeGreaterThan(1);
  });

  it('fait avancer rngState quand des dés sont lancés, et pas pour une action sans dé', () => {
    const state = deepFreeze(combatState());
    const fired = applyGameAction(state, { type: 'FIRE_BUTTON' }).state;
    expect(fired.rngState).not.toBe(state.rngState);
    const toggled = applyGameAction(state, { type: 'TOGGLE_ENEMY_RANGE' }).state;
    expect(toggled.rngState).toBe(state.rngState);
  });

  it('un tour IA complet ne mute aucun état intermédiaire et se rejoue à l’identique', () => {
    const runTurn = () => {
      let s = deepFreeze(initAiTurn(started(1234)));
      const trace: GameState[] = [];
      for (let i = 0; i < 500 && s.phase === 'SPORED'; i++) {
        // Rejouer chaque pas deux fois (comme StrictMode) doit donner le même résultat.
        const first = applyAiStep(s);
        const second = applyAiStep(s);
        expect(second).toEqual(first);
        s = deepFreeze(first.state);
        trace.push(s);
      }
      return trace;
    };
    const t1 = runTurn();
    expect(t1.at(-1)!.phase).not.toBe('SPORED');
    expect(runTurn()).toEqual(t1);
  });

  it('chaque Écho de la file est activé exactement une fois même si un pas est rejoué', () => {
    let s = applyAiStep(initAiTurn(started(99))).state; // REINFORCE → BLIPS
    const queued = new Set(s.ai!.blipQueue);
    const touched = new Set<string>();
    for (let i = 0; i < 500 && s.ai?.stage === 'BLIPS'; i++) {
      applyAiStep(s); // pas rejoué et jeté (simulation StrictMode)
      const next = applyAiStep(s).state;
      for (const b of s.blips) {
        const after = next.blips.find((x) => x.id === b.id);
        if (b.alive && (!after?.alive || after.x !== b.x || after.y !== b.y)) touched.add(b.id);
      }
      if (s.ai?.activeBlipId) touched.add(s.ai.activeBlipId);
      s = next;
    }
    for (const id of queued) expect(touched.has(id)).toBe(true);
  });
});

describe('coût de pivot fixé par le moteur', () => {
  it(`1er quart de tour gratuit (0 PA) puis ${TURN_COST} PA ensuite, exception SUPER_HEAVY à ${TURN_COST} PA`, () => {
    const state = started();
    const m = state.salvagers.find((u) => u.id === state.selectedSalvagerId)!;
    const res1 = applyGameAction(state, { type: 'TURN_SALVAGER', deltaDir: 1 }).state;
    const after1 = res1.salvagers.find((u) => u.id === m.id)!;
    expect(after1.ap).toBe(m.ap);
    expect(after1.freeTurnUsed).toBe(true);
    expect(after1.dir).toBe((m.dir + 1) % 4);

    const res2 = applyGameAction(res1, { type: 'TURN_SALVAGER', deltaDir: 1 }).state;
    const after2 = res2.salvagers.find((u) => u.id === m.id)!;
    expect(after2.ap).toBe(m.ap - TURN_COST);
    expect(after2.dir).toBe((m.dir + 2) % 4);

    const superHeavyState: GameState = {
      ...state,
      salvagers: state.salvagers.map((u) =>
        u.id === m.id ? { ...u, armor: 'SUPER_HEAVY' as const } : u,
      ),
    };
    const shRes = applyGameAction(superHeavyState, { type: 'TURN_SALVAGER', deltaDir: 1 }).state;
    const shAfter = shRes.salvagers.find((u) => u.id === m.id)!;
    expect(shAfter.ap).toBe(m.ap - TURN_COST);
  });
});

const FORBIDDEN_IP_PATTERNS: readonly { label: string; regex: RegExp }[] = [
  { label: 'warhammer', regex: /\bwarhammer\b/i },
  { label: 'games workshop', regex: /games\s*workshop/i },
  { label: 'space hulk', regex: /space\s*hulk/i },
  { label: 'spacehulk', regex: /spacehulk/i },
  { label: 'space marine', regex: /space\s*marines?/i },
  { label: 'marine', regex: /\bmarines?\b/i },
  { label: 'adeptus', regex: /\badeptus\b/i },
  { label: 'astartes', regex: /\bastartes\b/i },
  { label: 'imperium', regex: /imperium/i },
  { label: 'terminator', regex: /terminator/i },
  { label: 'genestealer', regex: /genestealer/i },
  { label: 'xenomorph', regex: /xenomorph|xénomorphe/i },
  { label: 'alien', regex: /\baliens?\b/i },
  { label: 'stealer', regex: /\bstealers?\b/i },
  { label: 'broodlord', regex: /broodlord/i },
  { label: 'xenos', regex: /xenos/i },
  { label: 'tyranid', regex: /tyranid/i },
  { label: 'blood angels', regex: /blood[\s_-]*angels/i },
  { label: 'ultramarines', regex: /ultramarines/i },
  { label: 'dark angels', regex: /dark[\s_-]*angels/i },
  { label: 'deathwing', regex: /deathwing/i },
  { label: 'imperial fists', regex: /imperial[\s_-]*fists/i },
  { label: 'space wolves', regex: /space[\s_-]*wolves/i },
  { label: 'salamanders', regex: /\bsalamanders\b/i },
  { label: 'black templars', regex: /black[\s_-]*templars/i },
  { label: 'crimson fists', regex: /crimson[\s_-]*fists/i },
  { label: 'flesh tearers', regex: /flesh[\s_-]*tearers/i },
  { label: 'custodes', regex: /\bcustodes\b/i },
  { label: 'sanguinary', regex: /sanguinary/i },
  { label: 'storm bolter', regex: /storm[\s_-]*bolter/i },
  { label: 'bolter', regex: /\bbolters?\b/i },
  { label: 'fulgurant', regex: /fulgurant/i },
  { label: 'heavy flamer', regex: /heavy[\s_-]*flamer/i },
  { label: 'flamer', regex: /\bflamers?\b/i },
  { label: 'lance-flammes', regex: /lance-flammes/i },
  { label: 'assault cannon', regex: /assault[\s_-]*cannon/i },
  { label: "canon d'assaut", regex: /canon\s+d['’]assaut/i },
  { label: 'lightning claws', regex: /lightning[\s_-]*claws/i },
  { label: 'griffes éclair', regex: /griffes\s*éclair/i },
  { label: 'thunder hammer', regex: /thunder[\s_-]*hammer/i },
  { label: 'marteau tonnerre', regex: /marteau\s+tonnerre/i },
  { label: 'chainfist', regex: /chainfist/i },
  { label: 'gantelet tronçonneur', regex: /gantelet\s*tronçonneur/i },
  { label: 'power sword', regex: /power[\s_-]*sword/i },
  { label: 'épée énergétique', regex: /épée\s*énergétique/i },
  { label: 'power fist', regex: /power[\s_-]*fist/i },
  { label: 'librarian', regex: /librarian/i },
  { label: 'archiviste', regex: /archiviste/i },
  { label: 'psyker', regex: /psyker/i },
  { label: 'psychique', regex: /psychique/i },
  { label: 'reliquaire', regex: /reliquaire/i },
  { label: 'reliquary', regex: /reliquary/i },
  { label: 'sceau de pureté', regex: /sceau\s+de\s+pureté/i },
  { label: 'auspex', regex: /auspex/i },
  { label: 'C.A.T.', regex: /\bc\.a\.t\.\b/i },
  { label: 'sin of damnation', regex: /sin\s+of\s+damnation/i },
  { label: 'lorenzo', regex: /\blorenzo\b/i },
  { label: 'calistarius', regex: /calistarius/i },
  { label: 'gideon', regex: /\bgideon\b/i },
  { label: 'claudio', regex: /\bclaudio\b/i },
  { label: 'valencio', regex: /\bvalencio\b/i },
  { label: 'omnissiah', regex: /omnissiah/i },
  { label: 'empereur', regex: /\bempereur\b/i },
];

const SRC_FILES = import.meta.glob('/src/**/*.{ts,tsx,css,svg,json,js}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const PUBLIC_SPRITE_FILES = import.meta.glob('/public/sprites/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

describe('IP purity — Terra Nullius', () => {
  it('ne contient aucun terme sous licence Warhammer 40k / Space Hulk / Games Workshop ni vocabulaire alien dans src/ et public/sprites/', () => {
    const violations: string[] = [];

    for (const [filePath, content] of Object.entries({ ...SRC_FILES, ...PUBLIC_SPRITE_FILES })) {
      if (filePath.endsWith('/src/game/__tests__/purity.test.ts')) continue;
      const rel = filePath.replace(/^\//, '');
      for (const { label, regex } of FORBIDDEN_IP_PATTERNS) {
        if (regex.test(rel)) {
          violations.push(`${rel} [filename:${label}]`);
        }
      }
      const lines = content.split(/\r?\n/);
      lines.forEach((line, idx) => {
        for (const { label, regex } of FORBIDDEN_IP_PATTERNS) {
          if (regex.test(line)) {
            violations.push(`${rel}:${idx + 1} [${label}] -> ${line.trim()}`);
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
