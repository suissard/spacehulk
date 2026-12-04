import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { CampPage } from '../CampPage';
import { HomePage } from '../HomePage';
import { MissionsPage } from '../MissionsPage';
import { SquadPage } from '../SquadPage';

function renderWithProviders(element: ReturnType<typeof createElement>, path = '/') {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

describe('écrans Équipe, Contrats, Camp et Accueil avec individus', () => {
  it('affiche le vivier de Ferrailleurs, les affinités et la comparaison dans SquadPage', () => {
    const html = renderWithProviders(createElement(SquadPage, { inModal: false }), '/squad');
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
