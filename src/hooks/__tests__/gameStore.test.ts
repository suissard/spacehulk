import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../../game/board';
import { createInitialState } from '../../game/engine';
import type { GameAction, GameState } from '../../game/types';
import { parseSavedGame, serializeGame } from '../../utils/savegame';
import {
  UNDO_LIMIT,
  canUndo,
  createStore,
  isDoorPickerInvalidated,
  storeReducer,
  type StoreState,
} from '../gameStore';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';

const NOW = 50_000;

function play(store: StoreState, action: GameAction, now = NOW): StoreState {
  return storeReducer(store, { kind: 'GAME', action, now });
}

function startedStore(seed = 3): StoreState {
  return play(createStore(createInitialState(0, REFERENCE_MISSIONS[0])), {
    type: 'START_MISSION',
    missionIndex: 0,
    mission: REFERENCE_MISSIONS[0],
    timerEnabled: true,
    seed,
  });
}

describe('store : annulation', () => {
  it('annule un pivot puis restaure PA, orientation et temps courant', () => {
    const s0 = startedStore();
    const before = s0.game.salvagers[0];
    const s1 = play(s0, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(canUndo(s1)).toBe(true);
    const ticked = play(s1, { type: 'TICK_TIMER' });
    const undone = storeReducer(ticked, { kind: 'UNDO' });
    const after = undone.game.salvagers[0];
    expect(after.ap).toBe(before.ap);
    expect(after.dir).toBe(before.dir);
    // Le temps écoulé n'est pas rendu par l'annulation
    expect(undone.game.timeLeft).toBe(ticked.game.timeLeft);
    expect(undone.history).toHaveLength(0);
    expect(undone.game.logs[0].msg).toContain('annulée');
    expect(undone.game.nextLogId).toBeGreaterThan(ticked.game.nextLogId);
  });

  it("les jets de dés vident l'historique (pas de relance par annulation)", () => {
    const s0 = startedStore();
    const d1 = getEdgeKey(4, 8, 5, 8);
    const withTarget: StoreState = {
      ...s0,
      game: {
        ...s0.game,
        doors: { ...s0.game.doors, [d1]: { ...s0.game.doors[d1], open: true } },
        spored: [{ id: 's_far', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
      },
    };
    const turned = play(play(withTarget, { type: 'TURN_SALVAGER', deltaDir: 1 }), {
      type: 'TURN_SALVAGER',
      deltaDir: -1,
    });
    expect(turned.history).toHaveLength(2);
    const fired = play(turned, { type: 'FIRE_BUTTON' });
    expect(fired.game.rngState).not.toBe(turned.game.rngState);
    expect(fired.history).toHaveLength(0);
    expect(canUndo(fired)).toBe(false);
    const refused = storeReducer(fired, { kind: 'UNDO' });
    expect(refused.game).toBe(fired.game);
    expect(refused.lastToast).toContain('Rien à annuler');
  });

  it("la sélection et les préférences d'affichage ne créent pas de point d'annulation", () => {
    const s0 = startedStore();
    const s1 = play(s0, { type: 'SELECT_SALVAGER', salvagerId: 'm2' });
    const s2 = play(s1, { type: 'TOGGLE_ENEMY_RANGE' });
    expect(s2.history).toHaveLength(0);
  });

  it("l'historique est borné et vidé en fin de tour", () => {
    let s = startedStore();
    s = { ...s, game: { ...s.game, salvagers: s.game.salvagers.map((m) => ({ ...m, ap: 99 })) } };
    for (let i = 0; i < UNDO_LIMIT + 5; i++) s = play(s, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(s.history).toHaveLength(UNDO_LIMIT);
    const ended = play(s, { type: 'END_SALVAGER_TURN' });
    expect(ended.history).toHaveLength(0);
  });

  it('horodate les effets visuels hors du moteur et les retire de GameState', () => {
    const s0 = startedStore();
    expect(s0.game.fx).toEqual([]);
    expect(s0.visuals.effects.length).toBeGreaterThanOrEqual(0);
    const d1 = getEdgeKey(4, 8, 5, 8);
    const ready: StoreState = {
      ...s0,
      game: {
        ...s0.game,
        doors: { ...s0.game.doors, [d1]: { ...s0.game.doors[d1], open: true } },
        spored: [{ id: 's_far', x: 7, y: 8, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
      },
    };
    const fired = play(ready, { type: 'FIRE_BUTTON' }, 1234);
    expect(fired.game.fx).toEqual([]);
    const laser = fired.visuals.effects.find((e) => e.type === 'LASER');
    expect(laser).toMatchObject({ start: 1234, expires: 1234 + 340 });
    // Purge des effets expirés à l'action suivante
    const later = play(fired, { type: 'TOGGLE_ENEMY_RANGE' }, 1234 + 10_000);
    expect(later.visuals.effects).toHaveLength(0);
  });
});

describe('sauvegarde', () => {
  it('fait un aller-retour JSON fidèle d’une partie en cours', () => {
    const game = startedStore(77).game;
    const restored = parseSavedGame(serializeGame(game, 1));
    expect(restored).toEqual(game);
  });

  it('rejette les sauvegardes corrompues, d’une autre version ou terminées', () => {
    const game = startedStore().game;
    expect(parseSavedGame(null)).toBeNull();
    expect(parseSavedGame('{pas du json')).toBeNull();
    expect(parseSavedGame(JSON.stringify({ version: 999, game }))).toBeNull();
    const over: GameState = { ...game, phase: 'GAMEOVER' };
    expect(parseSavedGame(serializeGame(over, 1))).toBeNull();
    const broken = { ...game, grid: 'nope' } as unknown as GameState;
    expect(parseSavedGame(serializeGame(broken, 1))).toBeNull();
  });

  it('RESTORE remplace la partie et repart d’un historique vide', () => {
    const a = play(startedStore(), { type: 'TURN_SALVAGER', deltaDir: 1 });
    const b = startedStore(9).game;
    const restored = storeReducer(a, { kind: 'RESTORE', game: b });
    expect(restored.game).toEqual(b);
    expect(restored.history).toHaveLength(0);
  });
});

describe('abandon de contrat', () => {
  it('termine la partie en défaite et vide l’historique', () => {
    const s = play(play(startedStore(), { type: 'TURN_SALVAGER', deltaDir: 1 }), {
      type: 'ABANDON_MISSION',
    });
    expect(s.game.phase).toBe('GAMEOVER');
    expect(s.game.gameOver?.victory).toBe(false);
    expect(s.history).toHaveLength(0);
  });
});

describe('store : sélecteur de portes (N1)', () => {
  it('un tick du sablier ne referme pas le sélecteur', () => {
    const s0 = startedStore();
    expect(s0.game.timerEnabled).toBe(true);
    const ticked = play(s0, { type: 'TICK_TIMER' });
    // Le tick produit bien un nouvel état (sinon le test ne prouverait rien).
    expect(ticked.game).not.toBe(s0.game);
    expect(ticked.game.timeLeft).toBe(s0.game.timeLeft - 1);
    expect(isDoorPickerInvalidated(s0.game, ticked.game)).toBe(false);
  });

  it('une action sur le plateau referme le sélecteur', () => {
    const s0 = startedStore();
    const turned = play(s0, { type: 'TURN_SALVAGER', deltaDir: 1 });
    expect(isDoorPickerInvalidated(s0.game, turned.game)).toBe(true);
  });

  it('changer de Ferrailleur ou de phase referme le sélecteur', () => {
    const g = startedStore().game;
    expect(isDoorPickerInvalidated(g, { ...g, selectedSalvagerId: 'autre' })).toBe(true);
    expect(isDoorPickerInvalidated(g, { ...g, phase: 'SPORED' })).toBe(true);
  });
});
