import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SeedCatalog } from '../../game/seedCatalog';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import {
  CAMPAIGN_CURVE_CONFIG_KEY,
  CAMPAIGN_INDEX_KEY,
  loadCampaignCurveConfig,
  loadCampaignIndex,
  saveCampaignCurveConfig,
  saveCampaignIndex,
} from '../../utils/preferences';
import { MissionsPage } from '../MissionsPage';
import { SettingsPage } from '../SettingsPage';

interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}
interface NodeFs {
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  join(...paths: string[]): string;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

function loadRealCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  return JSON.parse(raw) as SeedCatalog;
}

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

function renderWithProviders(
  element: ReturnType<typeof createElement>,
  route = '/missions',
  storageEntries?: Record<string, string>,
): string {
  if (storageEntries) {
    stubStorage(storageEntries);
  }
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [route] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UI Campagne & Paramètres de courbe', () => {
  it('remplace la grille standard par la campagne dynamique avec en-tête, paliers, dangerosité, pics et accessibilité', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
    );

    // En-tête de progression
    expect(html).toContain('Cartes 1-40 · Recrue');
    expect(html).toContain('prochaine hausse dans 40 cartes');
    expect(html).toContain('aria-label="Contrats de la campagne"');
    expect(html).not.toContain('aria-label="Grille des contrats procéduraux"');

    // Marqueurs visibles et accessibles des pics (carte 11 = index 10 pic mineur)
    expect(html).toContain('▲ PIC');
    expect(html).toContain('Pic de difficulté mineur');
    expect(html).toContain('Recrue');
    expect(html).toContain('Standard');
    expect(html).toContain('D ');
  });

  it('préserve l’index de campagne stocké et reprend à la carte sauvegardée', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
      {
        [CAMPAIGN_INDEX_KEY]: '20',
      },
    );

    // Page contenant la carte #21 (index 20 : pic majeur cumulé, Recrue -> Critique)
    expect(html).toContain('Cartes #21 – #40');
    expect(html).toContain('CARTE #21');
    expect(html).toContain('▲▲ CUMUL');
    expect(html).toContain('Pic de difficulté majeur cumulé');
    expect(html).toContain('Critique');
  });

  it('se rabat proprement sur la grille standard si le catalogue est absent ou périmé', () => {
    const missingHtml = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: null }),
      '/missions',
    );
    expect(missingHtml).toContain('Contrats #1 – #20');
    expect(missingHtml).toContain('catalogue absent');

    const catalog = loadRealCatalog();
    const staleHtml = renderWithProviders(
      createElement(MissionsPage, {
        initialCatalog: { ...catalog, balanceHash: 'deadbeefcafebabe' },
      }),
      '/missions',
    );
    expect(staleHtml).toContain('Contrats #1 – #20');
    expect(staleHtml).toContain('catalogue périmé');
  });

  it('SettingsPage expose les 6 paramètres de la courbe et preferences.ts les persiste', () => {
    const html = renderWithProviders(createElement(SettingsPage), '/settings');
    expect(html).toContain('Courbe de difficulté de la campagne');
    expect(html).toContain('Cartes avant hausse de palier');
    expect(html).toContain('Fréquence des pics mineurs');
    expect(html).toContain('Écart du pic mineur (paliers)');
    expect(html).toContain('Fréquence des pics majeurs');
    expect(html).toContain('Écart du pic majeur (paliers)');
    expect(html).toContain('Cumul des pics');

    const store: Record<string, string> = {};
    stubStorage(store);
    saveCampaignCurveConfig({
      tierStepMaps: 10,
      spikeEveryMaps: 5,
      spikeTierDelta: 1,
      bigSpikeEveryMaps: 15,
      bigSpikeTierDelta: 2,
      spikeCumulative: false,
    });
    expect(JSON.parse(store[CAMPAIGN_CURVE_CONFIG_KEY])).toMatchObject({
      tierStepMaps: 10,
      spikeCumulative: false,
    });
    expect(loadCampaignCurveConfig()).toEqual({
      tierStepMaps: 10,
      spikeEveryMaps: 5,
      spikeTierDelta: 1,
      bigSpikeEveryMaps: 15,
      bigSpikeTierDelta: 2,
      spikeCumulative: false,
    });

    saveCampaignIndex(42);
    expect(loadCampaignIndex()).toBe(42);
  });
});
