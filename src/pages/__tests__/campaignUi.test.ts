import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DifficultyLadderEditor } from '../../components/DifficultyLadderEditor';
import { computeBalanceHash } from '../../game/balanceHash';
import type { DifficultyLadderValidationResult } from '../../game/difficultyLadder';
import { GENERATOR_VERSION } from '../../game/generator';
import type { SeedCatalog } from '../../game/seedCatalog';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import {
  CAMPAIGN_CURVE_CONFIG_KEY,
  CAMPAIGN_INDEX_KEY,
  DIFFICULTY_LADDER_KEY,
  loadCampaignCurveConfig,
  loadCampaignIndex,
  loadDifficultyLadder,
  saveCampaignCurveConfig,
  saveCampaignIndex,
  saveDifficultyLadder,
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
  return {
    ...(JSON.parse(raw) as SeedCatalog),
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
  };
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
  it('remplace la grille standard par la chronologie dynamique avec récompenses, paliers, dangerosité et accessibilité', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
    );

    // En-tête de progression + chronologies récompenses & missions
    expect(html).toContain('Cartes 1-40 · Recrue');
    expect(html).toContain('hausse dans 40 cartes');
    expect(html).toContain('data-rewards-timeline="true"');
    expect(html).toContain('data-mission-timeline="true"');
    expect(html).toContain('▶ Jouer Carte 1');
    expect(html).toContain('Recrue');
    expect(html).toContain('D ');
  });

  it('préserve l’index de campagne stocké et centre la chronologie sur la carte sauvegardée', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
      {
        [CAMPAIGN_INDEX_KEY]: '20',
      },
    );

    // Centré sur la Carte 21 (index 20 : pic majeur cumulé, Recrue -> Critique)
    expect(html).toContain('Carte 21');
    expect(html).toContain('▶ Jouer Carte 21');
    expect(html).toContain('▲▲ CUMUL');
    expect(html).toContain('Pic de difficulté majeur cumulé');
    expect(html).toContain('Critique');
  });

  it('se rabat proprement sur la chronologie générateur si le catalogue est absent ou périmé', () => {
    const missingHtml = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: null }),
      '/missions',
    );
    expect(missingHtml).toContain('data-mission-timeline="true"');
    expect(missingHtml).toContain('Carte 1');
    expect(missingHtml).toContain('catalogue absent');

    const catalog = loadRealCatalog();
    const staleHtml = renderWithProviders(
      createElement(MissionsPage, {
        initialCatalog: { ...catalog, balanceHash: 'deadbeefcafebabe' },
      }),
      '/missions',
    );
    expect(staleHtml).toContain('data-mission-timeline="true"');
    expect(staleHtml).toContain('Carte 1');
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

  it('SettingsPage expose l’éditeur d’échelle avec comptage catalogue, durée de campagne et contrôles bloquants', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(SettingsPage, { initialCatalog: catalog }),
      '/settings',
    );

    expect(html).toContain('Échelle des paliers de difficulté');
    expect(html).toContain('Durée : 5 paliers × 40 = 200 cartes (160 avant le dernier)');
    expect(html).toContain('Catalogue : 2015 cartes analysées');
    expect(html).toContain('119 cartes');
    expect(html).toContain('283 cartes');
    expect(html).toContain('620 cartes');
    expect(html).toContain('987 cartes');
    expect(html).toContain('6 cartes');
    expect(html).toContain('Libellé du palier 1');
    expect(html).toContain('Borne basse (D)');
    expect(html).toContain('+ Ajouter un palier');
    expect(html).toContain('Enregistrer l&#x27;échelle');

    // État bloquant avec bornes non croissantes et libellé vide : annonce d'erreurs par texte et bouton désactivé
    const invalidHtml = renderToStaticMarkup(
      createElement(DifficultyLadderEditor, {
        ladder: [
          { key: 'a', label: '', minDanger: 15 },
          { key: 'b', label: 'Standard', minDanger: 45 },
          { key: 'c', label: 'Critique', minDanger: 40 },
        ],
        tierStepMaps: 40,
        catalog,
        onSave: (): DifficultyLadderValidationResult => ({
          valid: false,
          errors: ['Invalide'],
          codes: ['EMPTY_LABEL'],
          invalidIndices: [0],
          message: 'Invalide',
        }),
        onReset: () => {},
      }),
    );
    expect(invalidHtml).toContain('role="alert"');
    expect(invalidHtml).toContain('Enregistrement bloqué');
    expect(invalidHtml).toContain('le libellé ne peut pas être vide');
    expect(invalidHtml).toContain('doit être strictement supérieure');
  });

  it('MissionsPage applique une échelle à 7 paliers persistée et corrige une échelle corrompue', () => {
    const catalog = loadRealCatalog();
    const ladder7 = [
      { key: 'novice', label: 'Novice', minDanger: 15 },
      { key: 'recrue', label: 'Recrue', minDanger: 25 },
      { key: 'standard', label: 'Standard', minDanger: 35 },
      { key: 'veteran', label: 'Vétéran', minDanger: 45 },
      { key: 'critique', label: 'Critique', minDanger: 55 },
      { key: 'suicidaire', label: 'Suicidaire', minDanger: 65 },
      { key: 'abysse', label: 'Abysse', minDanger: 75 },
    ];

    const html7 = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
      {
        [DIFFICULTY_LADDER_KEY]: JSON.stringify(ladder7),
        [CAMPAIGN_INDEX_KEY]: '240',
      },
    );
    // À l'index 240 (Carte 241) sur 7 paliers × 40 = 280, on atteint le 7e palier ("Abysse")
    expect(html7).toContain('Cartes 241+ · Abysse');
    expect(html7).toContain('Carte 241');
    expect(html7).toContain('Palier maximal atteint');

    // Échelle corrompue en stockage -> repli propre sur l'échelle par défaut ("Recrue")
    const corruptedHtml = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
      {
        [DIFFICULTY_LADDER_KEY]: JSON.stringify([{ key: 'broken', label: '', minDanger: 10 }]),
      },
    );
    expect(corruptedHtml).toContain('Cartes 1-40 · Recrue');

    // Persistance bloquante dans preferences.ts
    const store: Record<string, string> = {};
    stubStorage(store);
    expect(saveDifficultyLadder(ladder7).valid).toBe(true);
    expect(loadDifficultyLadder()).toHaveLength(7);
    expect(
      saveDifficultyLadder([
        { key: 'x', label: 'X', minDanger: 40 },
        { key: 'y', label: 'Y', minDanger: 30 },
        { key: 'z', label: 'Z', minDanger: 50 },
      ]).valid,
    ).toBe(false);
    expect(loadDifficultyLadder()).toHaveLength(7);
  });
});
