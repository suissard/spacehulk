import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getClassicProgressKey,
  recordMissionVictory,
} from '../../domain/progression';
import { progressionFromKeys } from '../../economy/rules';
import { SQUAD_ARMOR_STORAGE_KEY } from '../../game/armors';
import {
  INDIVIDUAL_ROSTER_STORAGE_KEY,
  assignPoolIndividualToSlot,
  createDefaultIndividualsState,
  rotateIndividualPool,
} from '../../game/individuals';
import { RESOURCE_STORAGE_KEY, addExtractedResources, createEmptyResourceState } from '../../game/resources';
import { ECONOMY_STORAGE_KEY, createEmptyEconomy } from '../../game/shop';
import { SQUAD_LOADOUT_STORAGE_KEY } from '../../game/squad';
import { SQUAD_PRESETS_STORAGE_KEY, upsertSquadPreset } from '../../game/squadPresets';
import * as economyContextModule from '../../hooks/useEconomyContext';
import { GameProvider } from '../../hooks/useGame';
import { LOCAL_ARMOR_STOCK_KEY } from '../../net/syncMerge';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';
import { HomePage } from '../HomePage';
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

function renderComponent(element: ReturnType<typeof createElement>, path = '/') {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

async function renderRoute(route: string, entries?: Record<string, string>): Promise<string> {
  if (entries) stubStorage(entries);
  const tree = createElement(
    MemoryRouter,
    { initialEntries: [route] },
    createElement(PwaProvider, null, createElement(GameProvider, null, createElement(AppRouter))),
  );
  const stream = await renderToReadableStream(tree);
  await stream.allReady;
  return renderToStaticMarkup(tree);
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Non-régression : aucun bloc existant inatteignable via un stockage alternatif', () => {
  it('reconnaît les anciens contrats classic:* pour Accueil et Escouade', () => {
    let prog = createEmptyProgression();
    for (let i = 1; i <= 6; i += 1) {
      prog = recordMissionVictory(prog, {
        missionKey: getClassicProgressKey(`legacy_${i}`),
        turns: 6,
        kills: 5,
        salvagersAlive: 5,
        completedAt: '2026-10-01T10:00:00Z',
      });
    }
    stubStorage({
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(prog),
      [ECONOMY_STORAGE_KEY]: JSON.stringify({ ...createEmptyEconomy(), balance: 100 }),
    });

    const homeHtml = renderComponent(createElement(HomePage), ROUTES.home);
    expect(homeHtml).toContain('aria-label="Chronologie des déblocages"');
    expect(homeHtml).not.toContain('🔒 Escouade');
    expect(homeHtml).not.toContain('🔒 Atelier');

    const squadHtml = renderComponent(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      ROUTES.squad,
    );
    expect(squadHtml).toContain('data-picker-armor="HEAVY"');
    expect(squadHtml).toContain('Vivier de Ferrailleurs');
    expect(squadHtml).toContain('Modèles d’équipement');
  });

  it('reconnaît les contrats validés côté économie serveur (shopProgression) même si la progression locale est vide', () => {
    stubStorage({});
    const realUseEconomy = economyContextModule.useEconomy;
    const serverProg = progressionFromKeys([
      'proc:1',
      'proc:2',
      'proc:3',
      'proc:4',
      'proc:5',
      'proc:6',
    ]);
    vi.spyOn(economyContextModule, 'useEconomy').mockImplementation(() => ({
      ...realUseEconomy(),
      economy: { ...createEmptyEconomy(), balance: 100 },
      economyMode: 'online',
      shopProgression: serverProg,
    }));

    const homeHtml = renderComponent(createElement(HomePage), ROUTES.home);
    expect(homeHtml).toContain('aria-label="Chronologie des déblocages"');
    expect(homeHtml).not.toContain('🔒 Escouade');
    expect(homeHtml).not.toContain('🔒 Atelier');

    const squadHtml = renderComponent(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      ROUTES.squad,
    );
    expect(squadHtml).toContain('data-picker-armor="HEAVY"');
    expect(squadHtml).toContain('Vivier de Ferrailleurs');
    expect(squadHtml).toContain('Modèles d’équipement');
  });

  it('conserve l’accès aux modèles d’équipement déjà enregistrés dans localStorage même à 0 contrat', () => {
    const presetRes = upsertSquadPreset([], {
      name: 'Purge Rapide',
      loadouts: { L: 'FOREMAN_CUTTER', Z: 'HEAVY_RIVETER' },
      armors: { L: 'MEDIUM', Z: 'MEDIUM' },
    });
    if ('error' in presetRes) throw new Error(presetRes.error);

    stubStorage({
      [SQUAD_PRESETS_STORAGE_KEY]: JSON.stringify(presetRes.presets),
    });

    const squadHtml = renderComponent(createElement(SquadPage, { inModal: false }), ROUTES.squad);
    expect(squadHtml).toContain('Modèles d’équipement');
    expect(squadHtml).toContain('Purge Rapide');

    const homeHtml = renderComponent(createElement(HomePage), ROUTES.home);
    expect(homeHtml).not.toContain('🔒 Escouade');
  });

  it('conserve l’accès aux armures et au ravitaillement si du stock ou des armures personnalisées existent', () => {
    stubStorage({
      [LOCAL_ARMOR_STOCK_KEY]: JSON.stringify({ HEAVY: 2 }),
      [SQUAD_ARMOR_STORAGE_KEY]: JSON.stringify({ L: 'MEDIUM' }),
    });

    const squadHtml = renderComponent(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      ROUTES.squad,
    );
    expect(squadHtml).toContain('data-picker-armor="MEDIUM"');
    expect(squadHtml).toContain('data-picker-armor="HEAVY"');
  });

  it('ne débloque pas prématurément l’armure SUPER_HEAVY (contrat 2) quand un rôle lourd utilise simplement son armure par défaut', () => {
    stubStorage({
      [SQUAD_LOADOUT_STORAGE_KEY]: JSON.stringify({ Z: 'TORCH_PURGER' }),
      [SQUAD_ARMOR_STORAGE_KEY]: JSON.stringify({ Z: 'HEAVY' }),
    });

    const squadHtml = renderComponent(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'armor' } }),
      ROUTES.squad,
    );
    // À 0 contrat : SUPER_HEAVY (contrat 2) reste verrouillée, tandis que MEDIUM est toujours disponible
    // et le bandeau de dévoilement progressif des systèmes avancés reste présent.
    expect(squadHtml).toContain('data-picker-armor="MEDIUM"');
    expect(squadHtml).not.toContain('data-picker-armor="SUPER_HEAVY"');
    expect(squadHtml).toContain('Armures avancées');
  });

  it('conserve l’accès au vivier de Ferrailleurs si le joueur a déjà renouvelé le vivier ou recruté un profil', () => {
    const rotated = rotateIndividualPool(createDefaultIndividualsState());
    stubStorage({ [INDIVIDUAL_ROSTER_STORAGE_KEY]: JSON.stringify(rotated) });

    const rotatedHtml = renderComponent(createElement(SquadPage, { inModal: false }), ROUTES.squad);
    expect(rotatedHtml).toContain('Vivier de Ferrailleurs');
    expect(rotatedHtml).toContain('Cycle #2');

    const base = createDefaultIndividualsState();
    const recruited = assignPoolIndividualToSlot(base, 'L', base.pool[0].id);
    stubStorage({ [INDIVIDUAL_ROSTER_STORAGE_KEY]: JSON.stringify(recruited) });

    const recruitedHtml = renderComponent(createElement(SquadPage, { inModal: false }), ROUTES.squad);
    expect(recruitedHtml).toContain('Vivier de Ferrailleurs');
    expect(recruitedHtml).toContain('Titulaire actuel');
    expect(recruitedHtml).toContain('Recrue comparée');
  });

  it('affiche les ressources et la chronologie sur Accueil dès qu’un stock de ressources ou une activité économique existe', () => {
    const resState = addExtractedResources(createEmptyResourceState(), [
      { kind: 'RELIC', rarity: 'RARE' },
    ]).next;
    stubStorage({ [RESOURCE_STORAGE_KEY]: JSON.stringify(resState) });

    const resHome = renderComponent(createElement(HomePage), ROUTES.home);
    expect(resHome).toContain('aria-label="Ressources par rareté"');
    expect(resHome).toContain('aria-label="Chronologie des déblocages"');

    const eco = { ...createEmptyEconomy(), balance: 40, totalEarned: 40 };
    stubStorage({ [ECONOMY_STORAGE_KEY]: JSON.stringify(eco) });

    const ecoHome = renderComponent(createElement(HomePage), ROUTES.home);
    expect(ecoHome).toContain('aria-label="Chronologie des déblocages"');
    expect(ecoHome).not.toContain('🔒 Escouade');
    expect(ecoHome).not.toContain('🔒 Atelier');
  });

  it('laisse toutes les pages avancées accessibles par URL directe même à progression nulle', async () => {
    const squadHtml = await renderRoute(ROUTES.squad, {});
    expect(squadHtml).toContain('Escouade (3 Ferrailleurs)');

    const workshopHtml = await renderRoute(ROUTES.workshop, {});
    expect(workshopHtml).toContain('ESCOUADE');

    const timelineHtml = await renderRoute(ROUTES.timeline, {});
    expect(timelineHtml).toContain('CHRONOLOGIE DE DÉBLOCAGE');

    const archivesHtml = await renderRoute(ROUTES.archives, {});
    expect(archivesHtml).toContain('Ressources récupérées');
  });
});
