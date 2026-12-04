import { describe, expect, it } from 'vitest';
import { checkFireButton, checkSalvagerAction, getActionCost } from '../actions';
import { getEdgeKey } from '../board';
import {
  getMeleeWinChance,
  getOverwatchHitChance,
  getRiveterHitChance,
  getTorchBlastTiles,
  getTorchKillChance,
} from '../combat';
import { createInitialState, salvagerGuard, salvagerOverwatch, startMission } from '../engine';
import { RULES } from '../rules';
import type { GameState } from '../types';
import { END_RULES, evaluateEndConditions } from '../victory';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

function started(index = 0): GameState {
  const mission = REFERENCE_MISSIONS[index];
  return startMission(createInitialState(index, mission), index, true, { rng: () => 0.5 }, mission)
    .state;
}

describe('probabilités dérivées des seuils de RULES', () => {
  it('retrouve les valeurs historiques du jeu', () => {
    expect(getRiveterHitChance(false)).toBe(31);
    expect(getRiveterHitChance(true)).toBe(56);
    expect(getOverwatchHitChance()).toBe(28);
    expect(getTorchKillChance()).toBe(83);
    // Assaut frontal contre le meilleur de 3D6 (égalité = indécis).
    expect(getMeleeWinChance({ meleeBonus: 0, guard: false })).toBe(17);
    expect(getMeleeWinChance({ meleeBonus: 1, guard: false })).toBe(34);
    // Garde : relance d'un dé quand le Ferrailleur allait mourir.
    expect(getMeleeWinChance({ meleeBonus: 0, guard: true })).toBe(25);
    expect(getMeleeWinChance({ meleeBonus: 0, guard: true })).toBeGreaterThan(17);
    expect(getMeleeWinChance({ meleeBonus: 1, guard: true })).toBeGreaterThan(34);
  });
});

describe('disponibilité des actions : une seule source pour le moteur et l’UI', () => {
  it("refuse de réarmer l'Alerte ou la Garde déjà active sans dépenser de PA", () => {
    const base = started();
    const lask = base.salvagers[0];
    const armed: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, i) =>
        i === 0 ? { ...m, overwatch: true, guard: true } : m,
      ),
    };
    expect(checkSalvagerAction(armed, armed.salvagers[0], 'OVERWATCH').ok).toBe(false);
    expect(checkSalvagerAction(armed, armed.salvagers[0], 'GUARD').ok).toBe(false);
    const ow = salvagerOverwatch(armed);
    expect(ow.state.salvagers[0].ap).toBe(lask.ap);
    expect(ow.toast).toContain('déjà');
    const guard = salvagerGuard(armed);
    expect(guard.state.salvagers[0].ap).toBe(lask.ap);
    expect(guard.toast).toContain('déjà');
  });

  it('le moteur refuse avec exactement la raison affichée par l’UI', () => {
    const base = started();
    const tired: GameState = {
      ...base,
      salvagers: base.salvagers.map((m, i) => (i === 0 ? { ...m, ap: 0 } : m)),
    };
    const check = checkSalvagerAction(tired, tired.salvagers[0], 'OVERWATCH');
    expect(check.ok).toBe(false);
    expect(salvagerOverwatch(tired).toast).toBe(check.ok ? null : check.reason);
    expect(checkFireButton(tired, tired.salvagers[0]).ok).toBe(false);
    expect(getActionCost('BACK')).toBe(RULES.salvagerCosts.back);
  });
});

describe('zone du Chalumeau Purgeur partagée entre tir et aperçu', () => {
  it('embrase toute la section visée, jamais au-delà d’une porte', () => {
    const base = started();
    // Salle 3×3 (5..7, 7..9) du Contrat I : toute la salle, rien du couloir de déploiement.
    const blast = getTorchBlastTiles(base, 6, 8);
    expect(blast).toHaveLength(9);
    expect(blast.some((t) => t.x === 4 && t.y === 8)).toBe(false);
    // Une porte ouverte ne fusionne pas deux sections.
    const d = getEdgeKey(4, 8, 5, 8);
    const opened = { ...base, doors: { ...base.doors, [d]: { ...base.doors[d], open: true } } };
    expect(getTorchBlastTiles(opened, 6, 8).some((t) => t.x === 4 && t.y === 8)).toBe(false);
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

  it('la défaite « équipe submergée » passe avant les règles de contrat', () => {
    const base = started();
    const wiped: GameState = {
      ...base,
      salvagers: base.salvagers.map((m) => ({ ...m, alive: false })),
    };
    const torch = base.salvagers.find((m) => m.isTorch)!;
    const ended = evaluateEndConditions(wiped, { type: 'SALVAGER_DEATH', salvager: torch });
    expect(ended.gameOver?.message).toContain('submergée');
  });
});
