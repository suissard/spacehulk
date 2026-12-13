import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getProceduralProgressKey,
  recordMissionVictory,
} from '../../domain/progression';
import { ECONOMY_STORAGE_KEY, createEmptyEconomy } from '../../game/shop';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { UNLOCK_ALL_UI_KEY } from '../../utils/preferences';
import { CampPage } from '../CampPage';
import { HomePage } from '../HomePage';
import { MissionsPage } from '../MissionsPage';
import { SquadPage } from '../SquadPage';

function stubStorage(entries: Record<string, string>) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => (key in entries ? entries[key] : null),
      setItem: (key: string, value: string) => {
        entries[key] = value;
      },
      removeItem: (key: string) => {
        delete entries[key];
      },
    },
  });
}

function makeContractsProgressionJson(contractCount: number): string {
  let prog = createEmptyProgression();
  for (let i = 1; i <= contractCount; i += 1) {
    prog = recordMissionVictory(prog, {
      missionKey: getProceduralProgressKey(i),
      missionNumber: i,
      turns: 5,
      kills: 4,
      salvagersAlive: 5,
      completedAt: '2026-12-10T10:00:00Z',
    });
  }
  return JSON.stringify(prog);
}

function renderWithProviders(
  element: ReturnType<typeof createElement>,
  path = '/',
  storageEntries?: Record<string, string>,
) {
  if (storageEntries) {
    stubStorage(storageEntries);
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
  it('masque le vivier de Ferrailleurs, les armures et les modèles tant que les paliers ne sont pas atteints', () => {
    const html = renderWithProviders(createElement(SquadPage, { inModal: false }), '/squad');
    expect(html).toContain('Escouade (3 Ferrailleurs)');
    expect(html).toContain('data-member-weapon-btn="L"');
    expect(html).toContain('Armures avancées');
    expect(html).not.toContain('Vivier de Ferrailleurs');
    expect(html).not.toContain('Cycle #1');
    expect(html).not.toContain('Renouveler le vivier');
    expect(html).not.toContain('Titulaire actuel');
    expect(html).not.toContain('Recrue comparée');
    expect(html).not.toContain('Modèles d’équipement');
  });

  it('affiche le vivier de Ferrailleurs, les affinités, la comparaison et les armures au contrat #5', () => {
    const html = renderWithProviders(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      '/squad',
      {
        [PROGRESSION_STORAGE_KEY]: makeContractsProgressionJson(5),
        [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: 100 }),
      },
    );
    expect(html).toContain('Vivier de Ferrailleurs');
    expect(html).toContain('Cycle #1');
    expect(html).toContain('Renouveler le vivier');
    expect(html).toContain('Titulaire actuel');
    expect(html).toContain('Recrue comparée');
    expect(html).toContain('data-veteran-panel="true"');
    expect(html).toContain('data-picker-armor="HEAVY"');
    // Palier #6 non encore atteint : les modèles restent masqués
    expect(html).not.toContain('Modèles d’équipement');
  });

  it('affiche toutes les sections d’Escouade avec unlockAllUi même à progression nulle', () => {
    const html = renderWithProviders(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      '/squad',
      {
        [UNLOCK_ALL_UI_KEY]: '1',
        [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: 100 }),
      },
    );
    expect(html).toContain('Vivier de Ferrailleurs');
    expect(html).toContain('Cycle #1');
    expect(html).toContain('Renouveler le vivier');
    expect(html).toContain('Titulaire actuel');
    expect(html).toContain('Recrue comparée');
    expect(html).toContain('data-picker-armor="HEAVY"');
    expect(html).toContain('Modèles d’équipement');
    expect(html).not.toContain('Armures avancées');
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
