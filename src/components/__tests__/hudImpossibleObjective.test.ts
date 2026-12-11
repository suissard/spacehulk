import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { killSalvager } from '../../game/combat';
import { createInitialState, startMission } from '../../game/engine';
import type { GameState } from '../../game/types';
import { evaluateEndConditions } from '../../game/victory';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { serializeGame } from '../../utils/savegame';
import { getObjectiveSummary } from '../../utils/uxHelpers';
import { EndDialog } from '../EndDialog';
import { Hud } from '../Hud';

function renderWithSavedGame(state: GameState, component: typeof Hud | typeof EndDialog): string {
  const store = new Map<string, string>();
  store.set('terranullius_save_v2', serializeGame(state, 1000));
  vi.stubGlobal('window', {
    innerWidth: 1280,
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  });

  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: ['/game'] },
      createElement(PwaProvider, null, createElement(GameProvider, null, createElement(component))),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HUD — objectif impossible et repli de secours', () => {
  it('expose explicitement la perte du chalumeau et la possibilité de repli dans le HUD', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const zora = base.salvagers.find((u) => u.isTorch)!;
    const afterTorchDeath = killSalvager(base, zora.id, 'abattue au test').state;

    expect(afterTorchDeath.phase).toBe('SALVAGERS');
    expect(afterTorchDeath.objectiveImpossible).toBe(true);
    expect(afterTorchDeath.objectiveImpossibleReason).toBe('TORCH_LOST');

    const summary = getObjectiveSummary(afterTorchDeath);
    expect(summary).toContain('Mission perdue');
    expect(summary).toContain('Chalumeau perdu');
    expect(summary).toContain('extraction');

    const html = renderWithSavedGame(afterTorchDeath, Hud);
    expect(html).toContain('Repli survie');
    expect(html).toContain('Mission perdue');
    expect(html).toContain('Chalumeau perdu');
    expect(html).toContain('extraction');
  });

  it('distingue FAILED_EXTRACTED des victoires dans le HUD après extraction', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const zora = base.salvagers.find((u) => u.isTorch)!;
    const afterTorchDeath = killSalvager(base, zora.id, 'abattue au test').state;
    const extracted = evaluateEndConditions(afterTorchDeath, { type: 'MOVE' });

    expect(extracted.phase).toBe('GAMEOVER');
    expect(extracted.gameOver?.victory).toBe(false);
    expect(extracted.gameOver?.outcome).toBe('FAILED_EXTRACTED');
  });
});
