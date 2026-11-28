import { describe, expect, it } from 'vitest';
import { checkFireButton, checkMarineAction, getActionCost } from '../actions';
import { getEdgeKey } from '../board';
import {
  getBolterHitChance,
  getFlamerBlastTiles,
  getFlamerKillChance,
  getMeleeWinChance,
  getOverwatchHitChance,
} from '../combat';
import { createInitialState, marineGuard, marineOverwatch, startMission } from '../engine';
import { RULES } from '../rules';
import type { GameState } from '../types';
import { END_RULES, evaluateEndConditions } from '../victory';

function started(index = 0): GameState {
  return startMission(createInitialState(index), index, true, { rng: () => 0.5 }).state;
}

describe('probabilités dérivées des seuils de RULES', () => {
  it('retrouve les valeurs historiques du jeu', () => {
    expect(getBolterHitChance(false)).toBe(31);
    expect(getBolterHitChance(true)).toBe(56);
    expect(getOverwatchHitChance()).toBe(28);
    expect(getFlamerKillChance()).toBe(83);
    // Valeurs de l'ancienne table codée en dur (max de 3D6) : 17, 34, 28, 53
    expect(getMeleeWinChance({ meleeBonus: 0, guard: false })).toBe(17);
    expect(getMeleeWinChance({ meleeBonus: 1, guard: false })).toBe(34);
    expect(getMeleeWinChance({ meleeBonus: 0, guard: true })).toBe(28);
    expect(getMeleeWinChance({ meleeBonus: 1, guard: true })).toBe(53);
  });
});

describe('disponibilité des actions : une seule source pour le moteur et l’UI', () => {
  it("refuse de réarmer l'Alerte ou la Garde déjà active sans dépenser de PA", () => {
    const base = started();
    const lorenzo = base.marines[0];
    const armed: GameState = {
      ...base,
      marines: base.marines.map((m, i) => (i === 0 ? { ...m, overwatch: true, guard: true } : m)),
    };
    expect(checkMarineAction(armed, armed.marines[0], 'OVERWATCH').ok).toBe(false);
    expect(checkMarineAction(armed, armed.marines[0], 'GUARD').ok).toBe(false);
    const ow = marineOverwatch(armed);
    expect(ow.state.marines[0].ap).toBe(lorenzo.ap);
    expect(ow.toast).toContain('déjà');
    const guard = marineGuard(armed);
    expect(guard.state.marines[0].ap).toBe(lorenzo.ap);
    expect(guard.toast).toContain('déjà');
  });

  it('le moteur refuse avec exactement la raison affichée par l’UI', () => {
    const base = started();
    const tired: GameState = {
      ...base,
      marines: base.marines.map((m, i) => (i === 0 ? { ...m, ap: 0 } : m)),
    };
    const check = checkMarineAction(tired, tired.marines[0], 'OVERWATCH');
    expect(check.ok).toBe(false);
    expect(marineOverwatch(tired).toast).toBe(check.ok ? null : check.reason);
    expect(checkFireButton(tired, tired.marines[0]).ok).toBe(false);
    expect(getActionCost('BACK')).toBe(RULES.marineCosts.back);
  });
});

describe('zone du Lance-Flammes partagée entre tir et aperçu', () => {
  it('ne traverse pas une porte fermée', () => {
    const base = started();
    // Porte fermée (4,8)|(5,8) : un tir centré en (4,8) n'embrase pas (5,8).
    const blast = getFlamerBlastTiles(base, 4, 8);
    expect(blast.some((t) => t.x === 4 && t.y === 8)).toBe(true);
    expect(blast.some((t) => t.x === 5 && t.y === 8)).toBe(false);
    const d = getEdgeKey(4, 8, 5, 8);
    const opened = { ...base, doors: { ...base.doors, [d]: { ...base.doors[d], open: true } } };
    expect(getFlamerBlastTiles(opened, 4, 8).some((t) => t.x === 5 && t.y === 8)).toBe(true);
  });
});

describe('conditions de fin : une règle par fichier', () => {
  it('a des identifiants uniques', () => {
    const ids = END_RULES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('accepte une règle supplémentaire sans toucher au moteur', () => {
    const base = started();
    const custom = {
      id: 'TEST_TURN_ONE',
      on: ['MOVE'] as const,
      applies: () => true,
      evaluate: () => ({ victory: true, message: 'Règle personnalisée' }),
    };
    const ended = evaluateEndConditions(base, { type: 'MOVE' }, [custom]);
    expect(ended.phase).toBe('GAMEOVER');
    expect(ended.gameOver).toEqual({ victory: true, message: 'Règle personnalisée' });
    // Un événement non écouté ne déclenche rien
    expect(evaluateEndConditions(base, { type: 'KILL' }, [custom])).toBe(base);
  });

  it('la défaite « escouade anéantie » passe avant les règles de mission', () => {
    const base = started();
    const wiped: GameState = {
      ...base,
      marines: base.marines.map((m) => ({ ...m, alive: false })),
    };
    const flamer = base.marines.find((m) => m.isFlamer)!;
    const ended = evaluateEndConditions(wiped, { type: 'MARINE_DEATH', marine: flamer });
    expect(ended.gameOver?.message).toContain('anéantie');
  });
});
