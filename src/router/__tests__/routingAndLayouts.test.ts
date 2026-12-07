import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, matchRoutes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../AppRouter';
import { createAppRouteObjects } from '../routeObjects';
import {
  PAGE_LAYOUT_MATRIX,
  ROUTES,
  normalizeRouterBasename,
  resolveRouteMeta,
} from '../routes';

function renderRoute(initialEntry: string): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [initialEntry] },
      createElement(
        PwaProvider,
        null,
        createElement(GameProvider, null, createElement(AppRouter)),
      ),
    ),
  );
}

async function renderRouteAsync(initialEntry: string): Promise<string> {
  const tree = createElement(
    MemoryRouter,
    { initialEntries: [initialEntry] },
    createElement(
      PwaProvider,
      null,
      createElement(GameProvider, null, createElement(AppRouter)),
    ),
  );
  const stream = await renderToReadableStream(tree);
  await stream.allReady;
  return renderToStaticMarkup(tree);
}

describe('router basename & route resolution', () => {
  it('normalizes BASE_URL for BrowserRouter basename (/terra-nullius/ -> /terra-nullius)', () => {
    expect(normalizeRouterBasename('/terra-nullius/')).toBe('/terra-nullius');
    expect(normalizeRouterBasename('/terra-nullius')).toBe('/terra-nullius');
    expect(normalizeRouterBasename('/')).toBe('/');
    expect(normalizeRouterBasename('')).toBe('/');
    expect(normalizeRouterBasename(undefined)).toBe('/');
  });

  it('matches every documented page and modal route to a distinct route branch, and unknown routes to 404', () => {
    const routes = createAppRouteObjects();
    for (const meta of PAGE_LAYOUT_MATRIX) {
      const matched = matchRoutes(routes, meta.path);
      expect(matched, `Expected route match for ${meta.path}`).not.toBeNull();
      expect(matched!.length).toBeGreaterThanOrEqual(2);
    }

    const unknownMatch = matchRoutes(routes, '/secteur-inconnu');
    expect(unknownMatch).not.toBeNull();
    expect(unknownMatch!.at(-1)?.route.path).toBe('*');

    expect(resolveRouteMeta('/atelier').pageId).toBe('WorkshopPage');
    expect(resolveRouteMeta('/atelier/').pageId).toBe('WorkshopPage');
    // L'ancienne adresse du Comptoir reste routée (redirection vers l'Atelier).
    expect(matchRoutes(routes, '/boutique')?.at(-1)?.route.path).toBe('boutique');
    expect(matchRoutes(routes, '/jeu/boutique')?.at(-1)?.route.path).toBe('boutique');
    expect(resolveRouteMeta('/inexistant').pageId).toBe('NotFoundPage');
  });
});

describe('composable layouts mounted per route', () => {
  it('mounts RootLayout alone on / (HomePage)', async () => {
    const html = await renderRouteAsync(ROUTES.home);
    expect(html).toContain('data-layout="root"');
    expect(html).not.toContain('data-layout="page"');
    expect(html).not.toContain('data-layout="game"');
    expect(html).toContain('Prochain contrat');
  });

  it('mounts RootLayout + PageLayout with breadcrumbs on content pages', async () => {
    const cases = [
      { path: ROUTES.camp, marker: 'FORMATION' },
      { path: ROUTES.missions, marker: 'CONTRATS &amp; ÉPAVES' },
      { path: ROUTES.workshop, marker: 'ATELIER DES LIVRÉES' },
      { path: ROUTES.squad, marker: 'ESCOUADE' },
      { path: ROUTES.archives, marker: 'ARCHIVES — CARRIÈRE' },
      { path: ROUTES.encyclopedia, marker: 'ENCYCLOPÉDIE DU SECTEUR' },
      { path: ROUTES.timeline, marker: 'CHRONOLOGIE DE DÉBLOCAGE' },
      { path: ROUTES.codex, marker: 'MANUEL — RÈGLES STRICTES' },
      { path: ROUTES.settings, marker: 'PARAMÈTRES' },
    ];

    for (const { path, marker } of cases) {
      const html = await renderRouteAsync(path);
      expect(html).toContain('data-layout="root"');
      expect(html).toContain('data-layout="page"');
      expect(html).toContain("Fil d&#x27;Ariane");
      expect(html).toContain(marker);
      expect(html).not.toContain('data-layout="game"');
    }
  });

  it('mounts GameLayout on /jeu and adds ModalLayout overlay on /jeu/* modal routes', async () => {
    const gameHtml = await renderRouteAsync(ROUTES.game);
    expect(gameHtml).toContain('data-layout="game"');
    expect(gameHtml).not.toContain('data-layout="root"');
    expect(gameHtml).not.toContain('data-layout="modal"');

    for (const modalRoute of [ROUTES.gameWorkshop, ROUTES.gameSquad, ROUTES.gameLog]) {
      const html = await renderRouteAsync(modalRoute);
      expect(html).toContain('data-layout="game"');
      expect(html).toContain('data-layout="modal"');
      expect(html).toContain('role="dialog"');
      expect(html).toContain('aria-modal="true"');
    }
  });

  it('renders 404 NotFoundPage inside RootLayout + PageLayout for unknown routes', () => {
    const html = renderRoute('/unknown/deep-link');
    expect(html).toContain('data-layout="root"');
    expect(html).toContain('data-layout="page"');
    expect(html).toContain('404');
    expect(html).toContain('SECTEUR HORS CARTE TÉLÉMÉTRIQUE');
  });

  it('charge toutes les pages joueurs en React.lazy avec un repli Suspense discret (A15)', async () => {
    const rawRouteObjects = import.meta.glob<string>('/src/router/routeObjects.ts', {
      query: '?raw',
      import: 'default',
      eager: true,
    })['/src/router/routeObjects.ts'];
    for (const page of [
      'HomePage',
      'CampPage',
      'MissionsPage',
      'WorkshopPage',
      'SquadPage',
      'EncyclopediaPage',
      'TimelinePage',
      'CodexPage',
      'SettingsPage',
    ]) {
      expect(rawRouteObjects).not.toMatch(new RegExp(`import\\s*\\{\\s*${page}\\s*\\}`));
      expect(rawRouteObjects).toContain(`import('../pages/${page}')`);
    }

    vi.resetModules();
    vi.doMock('../../pages/WorkshopPage', () => new Promise(() => {}));
    const { AppRouter: FreshRouter } = await import('../AppRouter');
    const { GameProvider: FreshGameProvider } = await import('../../hooks/useGame');
    const { PwaProvider: FreshPwaProvider } = await import('../../pwa/usePwa');
    const fallbackHtml = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: [ROUTES.workshop] },
        createElement(
          FreshPwaProvider,
          null,
          createElement(FreshGameProvider, null, createElement(FreshRouter)),
        ),
      ),
    );
    vi.doUnmock('../../pages/WorkshopPage');
    vi.resetModules();

    expect(fallbackHtml).toContain('data-route-fallback="true"');
    expect(fallbackHtml).toContain('Chargement du secteur');
  });
});
