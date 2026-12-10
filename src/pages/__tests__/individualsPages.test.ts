import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { CampPage } from '../CampPage';
import { HomePage } from '../HomePage';
import { MissionsPage } from '../MissionsPage';
import { SquadPage } from '../SquadPage';

function renderWithProviders(
  element: ReturnType<typeof createElement>,
  path = '/',
  options: { unlockAllUi?: boolean } = {},
) {
  if (options.unlockAllUi) {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => (k === 'terranullius_unlock_all_ui_v1' ? '1' : null),
        setItem: () => {},
        removeItem: () => {},
      },
    });
  }
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('écrans Équipe, Contrats, Camp et Accueil avec individus', () => {
  it('affiche le vivier de Ferrailleurs, les affinités et la comparaison dans SquadPage', () => {
    const html = renderWithProviders(createElement(SquadPage, { inModal: false }), '/squad', {
      unlockAllUi: true,
    });
    expect(html).toContain('Vivier de Ferrailleurs');
    expect(html).toContain('Cycle #1');
    expect(html).toContain('Renouveler le vivier');
    expect(html).toContain('Titulaire actuel');
    expect(html).toContain('Recrue comparée');
  });

  it('rend MissionsPage, CampPage et HomePage sans erreur avec les individus', () => {
    const missionsHtml = renderWithProviders(createElement(MissionsPage), '/missions');
    expect(missionsHtml).toContain('équipements');

    const campHtml = renderWithProviders(createElement(CampPage), '/camp');
    expect(campHtml).toContain('Équipements &amp; Individus');

    const homeHtml = renderWithProviders(createElement(HomePage), '/');
    expect(homeHtml).toContain('Équipements');
  });
});
