import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { fireRiveterAt, fireTorchAt, killSalvager } from '../combat';
import {
  createInitialState,
  dispatchGameAction,
  salvagerGuard,
  salvagerMove,
  salvagerOverwatch,
  salvagerToggleDoor,
  salvagerTurn,
  salvagerUnjam,
  spendCommandPoint,
  startMission,
  tickTimer,
} from '../engine';
import type { GameState } from '../types';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

const fixedRng = () => 0.5;

describe('engine: PA/PC management, doors, timer and victory conditions', () => {
  it('enforces PA costs for door opening, forward/backward movement, turning, guard, overwatch and CP spending', () => {
    const init = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: fixedRng,
    }).state;
    // Chef Lask (m1) commence en (4,8) face Est, 4 PA ; PC = 3 membres + 1
    expect(init.cp).toBe(init.salvagers.filter((m) => m.alive).length + 1);
    expect(init.cp).toBe(4);
    expect(init.salvagers[0].ap).toBe(4);

    // Ouvrir la porte devant (4,8)|(5,8) -> 1 PA
    const s1 = salvagerToggleDoor(init, null).state;
    expect(s1.doors[getEdgeKey(4, 8, 5, 8)].open).toBe(true);
    expect(s1.salvagers[0].ap).toBe(3);

    // Avancer FWD vers (5,8) -> 1 PA
    const s2 = salvagerMove(s1, 'FWD').state;
    expect(s2.salvagers[0].x).toBe(5);
    expect(s2.salvagers[0].y).toBe(8);
    expect(s2.salvagers[0].ap).toBe(2);

    // Reculer BACK vers (4,8) -> 2 PA
    const s3 = salvagerMove(s2, 'BACK').state;
    expect(s3.salvagers[0].x).toBe(4);
    expect(s3.salvagers[0].ap).toBe(0);

    // À 0 PA, le 1er quart de tour de l'activation est gratuit, le 2e est refusé
    const freePivot = salvagerTurn(s3, 1);
    expect(freePivot.state.salvagers[0].dir).toBe(2);
    expect(freePivot.state.salvagers[0].ap).toBe(0);
    const deniedTurn = salvagerTurn(freePivot.state, 1);
    expect(deniedTurn.toast).toContain('1 PA');
    expect(deniedTurn.state.salvagers[0].dir).toBe(2);

    // Dépenser 2 PC -> +2 PA, puis activer Garde (2 PA)
    const s4 = spendCommandPoint(spendCommandPoint(freePivot.state).state).state;
    expect(s4.cp).toBe(2);
    expect(s4.salvagers[0].ap).toBe(2);
    const s5 = salvagerGuard(s4).state;
    expect(s5.salvagers[0].guard).toBe(true);
    expect(s5.salvagers[0].ap).toBe(0);
    expect(s5.salvagers[0].activation).toBe('DONE');

    // Interdire l'État d'Alerte au Chalumeau Purgeur (Zora m2)
    const selZora = dispatchGameAction(s5, { type: 'SELECT_SALVAGER', salvagerId: 'm2' }).state;
    const owZora = salvagerOverwatch(selZora);
    expect(owZora.toast).toContain('Chalumeau');
    expect(owZora.state.salvagers[1].overwatch).toBe(false);
  });

  it('unjams a jammed heavy riveter for 1 PA', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: fixedRng,
    }).state;
    const jammed: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => (m.id === 'm1' ? { ...m, jammed: true, ap: 2 } : m)),
    };
    const res = salvagerUnjam(jammed);
    expect(res.state.salvagers[0].jammed).toBe(false);
    expect(res.state.salvagers[0].ap).toBe(1);
    expect(res.sounds).toContain('DOOR');
  });

  it('triggers Contract I victory when Zora purges the Reactor Bay and defeat if Zora dies', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: fixedRng,
    }).state;
    const doorKey = getEdgeKey(15, 2, 15, 3);
    const ready: GameState = {
      ...base,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm2' ? { ...m, x: 15, y: 3, dir: 0, ap: 4, ammo: 6 } : m,
      ),
    };

    // Tir de chalumeau sur (15,2) (Baie des Réacteurs, tuile 3) -> Victoire immédiate
    const win = fireTorchAt(ready, 'm2', 15, 2, { rng: fixedRng }).state;
    expect(win.phase).toBe('GAMEOVER');
    expect(win.gameOver?.victory).toBe(true);

    // Mort de Zora en Contrat I -> objectif impossible sans fin de partie immédiate
    const impossible = killSalvager(base, 'm2', 'tombée au test').state;
    expect(impossible.phase).toBe('SALVAGERS');
    expect(impossible.gameOver).toBeNull();
    expect(impossible.objectiveImpossible).toBe(true);
    expect(impossible.objectiveImpossibleReason).toBe('TORCH_LOST');
  });

  it('handles Contract III Black Box pickup, drop on death, and extraction victory', () => {
    const base = startMission(createInitialState(2, REFERENCE_MISSIONS[2]), 2, true, {
      rng: fixedRng,
    }).state;
    // Placer Lask (m1) juste à côté de la Boîte Noire (14,6) -> en (13,6) face Est
    const nearBox: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1' ? { ...m, x: 13, y: 6, dir: 1, ap: 4 } : m,
      ),
    };

    const picked = salvagerMove(nearBox, 'FWD');
    expect(picked.state.blackBoxPos).toBeNull();
    expect(picked.state.salvagers[0].hasBlackBox).toBe(true);

    // Si le porteur meurt, la Boîte Noire tombe au sol à sa position
    const dropped = killSalvager(picked.state, 'm1', 'tombé au combat').state;
    expect(dropped.blackBoxPos).toEqual({ x: 14, y: 6 });

    // Si un porteur entre dans le sas d'extraction (tuile 4 en (2,6)), victoire immédiate !
    const doorExit = getEdgeKey(2, 6, 3, 6);
    const atExitDoor: GameState = {
      ...base,
      blackBoxPos: null,
      doors: { ...base.doors, [doorExit]: { ...base.doors[doorExit], open: true } },
      salvagers: base.salvagers.map((m) =>
        m.id === 'm1'
          ? { ...m, x: 3, y: 6, dir: 3, ap: 4, hasBlackBox: true }
          : m.x === 2 && m.y === 6
            ? { ...m, x: 1, y: 7 }
            : m,
      ),
    };
    const extracted = salvagerMove(atExitDoor, 'FWD').state;
    expect(extracted.phase).toBe('GAMEOVER');
    expect(extracted.gameOver?.victory).toBe(true);
  });

  it('defaults createInitialState timerEnabled to false (unlimited) and auto-ends Salvager turn immediately when timed turn hits zero', () => {
    expect(createInitialState(0, REFERENCE_MISSIONS[0]).timerEnabled).toBe(false);

    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, true, {
      rng: fixedRng,
    }).state;
    // Aucune modale bloquante de début de tour : le sablier tourne immédiatement dès le début du tour.
    expect(base.commandPhase).toBe(false);
    const almostOut: GameState = { ...base, timeLeft: 1 };
    const res = tickTimer(almostOut);
    expect(res.state.phase).toBe('SPORED');
    expect(res.state.isAnimating).toBe(true);
    expect(res.toast).toContain('Chrono écoulé');
  });

  it('triggers Contract II victory when reaching 10 Spored kills', () => {
    const base = startMission(createInitialState(1, REFERENCE_MISSIONS[1]), 1, true, {
      rng: fixedRng,
    }).state;
    const doorKey = getEdgeKey(2, 6, 3, 6);
    const state: GameState = {
      ...base,
      kills: 9,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
      spored: [{ id: 's_last', x: 5, y: 6, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir critique -> 10e kill -> victoire Contrat II
    const res = fireRiveterAt(state, 'm1', 's_last', false, {
      rng: () => 0.01,
    });
    expect(res.state.kills).toBe(10);
    expect(res.state.phase).toBe('GAMEOVER');
    expect(res.state.gameOver?.victory).toBe(true);
  });

  it('applies custom Salvager names on mission start and live mid-game without disrupting state', () => {
    const started = dispatchGameAction(
      createInitialState(0, REFERENCE_MISSIONS[0]),
      {
        type: 'START_MISSION',
        missionIndex: 0,
        mission: REFERENCE_MISSIONS[0],
        timerEnabled: true,
        customNames: { L: 'Chef Varek', Z: 'Sora-9' },
      },
      { rng: fixedRng },
    ).state;

    expect(started.salvagers[0].name).toBe('Chef Varek');
    expect(started.salvagers[1].name).toBe('Sora-9');
    expect(started.salvagers[2].name).toBe('Gordo');

    // Renommage à chaud en cours de partie sans toucher aux PA, positions ni tour
    const renamed = dispatchGameAction(started, {
      type: 'APPLY_SALVAGER_NAMES',
      namesByCode: { L: 'Chef Kael', Z: 'Zora-B' },
    }).state;

    expect(renamed.turn).toBe(started.turn);
    expect(renamed.phase).toBe(started.phase);
    expect(renamed.salvagers[0].name).toBe('Chef Kael');
    expect(renamed.salvagers[0].x).toBe(started.salvagers[0].x);
    expect(renamed.salvagers[0].ap).toBe(started.salvagers[0].ap);

    // Les journaux et bilans utilisent le nom personnalisé
    const guarded = salvagerGuard(renamed).state;
    expect(guarded.logs[0].msg).toContain('Chef Kael');

    const loss = killSalvager(renamed, 'm2', 'tombée en test').state;
    expect(loss.objectiveImpossible).toBe(true);
    expect(loss.logs.some((l) => l.msg.includes('Zora-B'))).toBe(true);
  });
});
