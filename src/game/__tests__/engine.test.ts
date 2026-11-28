import { describe, expect, it } from 'vitest';
import { getEdgeKey } from '../board';
import { fireBolterAt, fireFlamerAt, killMarine } from '../combat';
import {
  createInitialState,
  dispatchGameAction,
  marineGuard,
  marineMove,
  marineOverwatch,
  marineToggleDoor,
  marineTurn,
  marineUnjam,
  spendCommandPoint,
  startMission,
  tickTimer,
} from '../engine';
import type { GameState } from '../types';

const fixedRng = () => 0.5; // rollD6 -> 4

describe('engine: PA/PC management, doors, timer and victory conditions', () => {
  it('enforces PA costs for door opening, forward/backward movement, turning, guard, overwatch and CP spending', () => {
    const init = startMission(createInitialState(0), 0, true, { rng: fixedRng }).state;
    // Lorenzo (m1) commence en (4,8) face Est, 4 PA, CP = 4
    expect(init.cp).toBe(4);
    expect(init.marines[0].ap).toBe(4);

    // Ouvrir la porte devant (4,8)|(5,8) -> 1 PA
    const s1 = marineToggleDoor(init, null).state;
    expect(s1.doors[getEdgeKey(4, 8, 5, 8)].open).toBe(true);
    expect(s1.marines[0].ap).toBe(3);

    // Avancer FWD vers (5,8) -> 1 PA
    const s2 = marineMove(s1, 'FWD').state;
    expect(s2.marines[0].x).toBe(5);
    expect(s2.marines[0].y).toBe(8);
    expect(s2.marines[0].ap).toBe(2);

    // Reculer BACK vers (4,8) -> 2 PA
    const s3 = marineMove(s2, 'BACK').state;
    expect(s3.marines[0].x).toBe(4);
    expect(s3.marines[0].ap).toBe(0);

    // À 0 PA, pivoter est refusé
    const deniedTurn = marineTurn(s3, 1);
    expect(deniedTurn.toast).toContain('1 PA');
    expect(deniedTurn.state.marines[0].dir).toBe(1);

    // Dépenser 2 PC -> +2 PA, puis activer Garde (2 PA)
    const s4 = spendCommandPoint(spendCommandPoint(s3).state).state;
    expect(s4.cp).toBe(2);
    expect(s4.marines[0].ap).toBe(2);
    const s5 = marineGuard(s4).state;
    expect(s5.marines[0].guard).toBe(true);
    expect(s5.marines[0].ap).toBe(0);

    // Interdire l'État d'Alerte au Lance-Flammes (Frère Zael m2)
    const selZael = dispatchGameAction(s5, { type: 'SELECT_MARINE', marineId: 'm2' }).state;
    const owZael = marineOverwatch(selZael);
    expect(owZael.toast).toContain('Lance-Flammes');
    expect(owZael.state.marines[1].overwatch).toBe(false);
  });

  it('unjams a jammed storm bolter for 1 PA', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: fixedRng }).state;
    const jammed: GameState = {
      ...base,
      marines: base.marines.map((m) => (m.id === 'm1' ? { ...m, jammed: true, ap: 2 } : m)),
    };
    const res = marineUnjam(jammed);
    expect(res.state.marines[0].jammed).toBe(false);
    expect(res.state.marines[0].ap).toBe(1);
    expect(res.sounds).toContain('DOOR');
  });

  it('triggers Mission I victory when Frère Zael flames the Control Room and defeat if Zael dies', () => {
    const base = startMission(createInitialState(0), 0, true, { rng: fixedRng }).state;
    const doorKey = getEdgeKey(15, 2, 15, 3);
    const ready: GameState = {
      ...base,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
      marines: base.marines.map((m) =>
        m.id === 'm2' ? { ...m, x: 15, y: 3, dir: 0, ap: 4, ammo: 6 } : m,
      ),
    };

    // Tir de lance-flammes sur (15,2) (Salle de Contrôle, tuile 3) -> Victoire immédiate
    const win = fireFlamerAt(ready, 'm2', 15, 2, { rng: fixedRng }).state;
    expect(win.phase).toBe('GAMEOVER');
    expect(win.gameOver?.victory).toBe(true);

    // Mort de Frère Zael en Mission I -> Défaite immédiate même si 4 autres Marines vivent
    const loss = killMarine(base, 'm2', 'tué en test').state;
    expect(loss.phase).toBe('GAMEOVER');
    expect(loss.gameOver?.victory).toBe(false);
  });

  it('handles Mission III C.A.T. pickup, drop on death, and extraction victory', () => {
    const base = startMission(createInitialState(2), 2, true, { rng: fixedRng }).state;
    // Placer Lorenzo (m1) juste à côté du C.A.T. (14,6) -> en (13,6) face Est
    const nearCat: GameState = {
      ...base,
      marines: base.marines.map((m) =>
        m.id === 'm1' ? { ...m, x: 13, y: 6, dir: 1, ap: 4 } : m,
      ),
    };

    const picked = marineMove(nearCat, 'FWD');
    expect(picked.state.catPos).toBeNull();
    expect(picked.state.marines[0].hasCat).toBe(true);

    // Si le porteur meurt, le C.A.T. tombe au sol à sa position
    const dropped = killMarine(picked.state, 'm1', 'tombé au combat').state;
    expect(dropped.catPos).toEqual({ x: 14, y: 6 });

    // Si un porteur entre dans la zone d'extraction (tuile 4 en (2,6)), victoire immédiate !
    const doorExit = getEdgeKey(2, 6, 3, 6);
    const atExitDoor: GameState = {
      ...base,
      catPos: null,
      doors: { ...base.doors, [doorExit]: { ...base.doors[doorExit], open: true } },
      marines: base.marines.map((m) =>
        m.id === 'm1'
          ? { ...m, x: 3, y: 6, dir: 3, ap: 4, hasCat: true }
          : m.x === 2 && m.y === 6
            ? { ...m, x: 1, y: 7 }
            : m,
      ),
    };
    const extracted = marineMove(atExitDoor, 'FWD').state;
    expect(extracted.phase).toBe('GAMEOVER');
    expect(extracted.gameOver?.victory).toBe(true);
  });

  it('defaults createInitialState timerEnabled to false (unlimited) and auto-ends Marine turn immediately when timed turn hits zero', () => {
    expect(createInitialState(0).timerEnabled).toBe(false);

    const base = startMission(createInitialState(0), 0, true, { rng: fixedRng }).state;
    // Aucune modale bloquante de début de tour : le sablier tourne immédiatement dès le début du tour.
    expect(base.commandPhase).toBe(false);
    const almostOut: GameState = { ...base, timeLeft: 1 };
    const res = tickTimer(almostOut);
    expect(res.state.phase).toBe('STEALERS');
    expect(res.state.isAnimating).toBe(true);
    expect(res.toast).toContain('Sablier écoulé');
  });

  it('triggers Mission II victory when reaching 10 Genestealer kills', () => {
    const base = startMission(createInitialState(1), 1, true, { rng: fixedRng }).state;
    const doorKey = getEdgeKey(2, 6, 3, 6);
    const state: GameState = {
      ...base,
      kills: 9,
      doors: { ...base.doors, [doorKey]: { ...base.doors[doorKey], open: true } },
      stealers: [{ id: 's_last', x: 5, y: 6, dir: 3, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir qui touche sur 6 -> 10e kill -> victoire Mission II
    const res = fireBolterAt(state, 'm1', 's_last', false, {
      rng: () => 5.5 / 6,
    });
    expect(res.state.kills).toBe(10);
    expect(res.state.phase).toBe('GAMEOVER');
    expect(res.state.gameOver?.victory).toBe(true);
  });

  it('applies custom Terminator names on mission start and live mid-game without disrupting state', () => {
    const started = dispatchGameAction(
      createInitialState(0),
      {
        type: 'START_MISSION',
        missionIndex: 0,
        timerEnabled: true,
        customNames: { L: 'Capitaine Tycho', Z: 'Frère Ignis' },
      },
      { rng: fixedRng },
    ).state;

    expect(started.marines[0].name).toBe('Capitaine Tycho');
    expect(started.marines[1].name).toBe('Frère Ignis');
    expect(started.marines[2].name).toBe('Frère Goriel');

    // Renommage à chaud en cours de partie sans toucher aux PA, positions ni tour
    const renamed = dispatchGameAction(started, {
      type: 'APPLY_TERMINATOR_NAMES',
      namesByCode: { L: 'Sgt. Dante', Z: 'Frère Pyros' },
    }).state;

    expect(renamed.turn).toBe(started.turn);
    expect(renamed.phase).toBe(started.phase);
    expect(renamed.marines[0].name).toBe('Sgt. Dante');
    expect(renamed.marines[0].x).toBe(started.marines[0].x);
    expect(renamed.marines[0].ap).toBe(started.marines[0].ap);

    // Les journaux et bilans utilisent le nom personnalisé
    const guarded = marineGuard(renamed).state;
    expect(guarded.logs[0].msg).toContain('Sgt. Dante');

    const loss = killMarine(renamed, 'm2', 'tué en test').state;
    expect(loss.gameOver?.message).toContain('Frère Pyros');
  });
});
