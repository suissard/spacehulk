import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { REFERENCE_MISSIONS } from '../../game/__fixtures__/referenceMissions';
import { applyGameAction, createInitialState, startMission } from '../../game/engine';
import type { GameState } from '../../game/types';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { serializeGame } from '../../utils/savegame';
import { Hud } from '../Hud';
import { NoiseGauge } from '../NoiseGauge';

function renderHudForState(state: GameState): string {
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
      createElement(PwaProvider, null, createElement(GameProvider, null, createElement(Hud))),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Jauge de bruit dans le HUD', () => {
  it('affiche les 3 paliers qualitatifs (Calme, Bruyant, Assourdissant) avec code couleur distinct', () => {
    const calmHtml = renderToStaticMarkup(
      createElement(NoiseGauge, { noise: 12, creaturePool: { remaining: 16, total: 20 } }),
    );
    expect(calmHtml).toContain('data-noise-tier="CALM"');
    expect(calmHtml).toContain('Calme');
    expect(calmHtml).toContain('emerald');
    expect(calmHtml).toContain('12');

    const noisyHtml = renderToStaticMarkup(
      createElement(NoiseGauge, { noise: 45, creaturePool: { remaining: 10, total: 20 } }),
    );
    expect(noisyHtml).toContain('data-noise-tier="NOISY"');
    expect(noisyHtml).toContain('Bruyant');
    expect(noisyHtml).toContain('amber');
    expect(noisyHtml).toContain('45');

    const deafHtml = renderToStaticMarkup(
      createElement(NoiseGauge, { noise: 85, creaturePool: { remaining: 0, total: 20 } }),
    );
    expect(deafHtml).toContain('data-noise-tier="DEAFENING"');
    expect(deafHtml).toContain('Assourdissant');
    expect(deafHtml).toContain('rose');
    // Le vivier est retiré de l'interface : aucune mention ni attribut de vivier ne doit apparaître
    expect(deafHtml).not.toContain('Vivier');
    expect(deafHtml).not.toContain('data-pool-remaining');
    expect(calmHtml).not.toContain('Vivier');
    expect(noisyHtml).not.toContain('Vivier');
  });

  it('est visible dans le HUD en mission et réagit aux actions bruyantes', () => {
    const base = startMission(createInitialState(0, REFERENCE_MISSIONS[0]), 0, false, {
      rng: () => 0.5,
    }).state;
    const calmHud = renderHudForState(base);
    expect(calmHud).toContain('data-noise-gauge="true"');
    expect(calmHud).toContain('Calme');

    const noisyState = applyGameAction({ ...base, noise: 65 }, { type: 'OVERWATCH' }).state;
    const noisyHud = renderHudForState(noisyState);
    expect(noisyHud).toContain('data-noise-tier="NOISY"');
    expect(noisyHud).toContain('Bruyant');
  });
});
