import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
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

    expect(resolveRouteMeta('/boutique').pageId).toBe('ShopPage');
    expect(resolveRouteMeta('/boutique/').pageId).toBe('ShopPage');
    expect(resolveRouteMeta('/inexistant').pageId).toBe('NotFoundPage');
  });
});

describe('composable layouts mounted per route', () => {
  it('mounts RootLayout alone on / (HomePage)', () => {
    const html = renderRoute(ROUTES.home);
    expect(html).toContain('data-layout="root"');
    expect(html).not.toContain('data-layout="page"');
    expect(html).not.toContain('data-layout="game"');
    expect(html).toContain('Prochain contrat');
  });

  it('mounts RootLayout + PageLayout with breadcrumbs on content pages', () => {
    const cases = [
      { path: ROUTES.camp, marker: 'CHANTIER D’INSTRUCTION' },
      { path: ROUTES.missions, marker: 'CONTRATS &amp; ÉPAVES' },
      { path: ROUTES.shop, marker: 'COMPTOIR DU CONSORTIUM' },
      { path: ROUTES.squad, marker: 'ATELIER D&#x27;ÉQUIPAGE' },
      { path: ROUTES.codex, marker: 'MANUEL — RÈGLES STRICTES' },
      { path: ROUTES.settings, marker: 'PARAMÈTRES' },
    ];

    for (const { path, marker } of cases) {
      const html = renderRoute(path);
      expect(html).toContain('data-layout="root"');
      expect(html).toContain('data-layout="page"');
      expect(html).toContain("Fil d&#x27;Ariane");
      expect(html).toContain(marker);
      expect(html).not.toContain('data-layout="game"');
    }
  });

  it('mounts GameLayout on /jeu and adds ModalLayout overlay on /jeu/* modal routes', () => {
    const gameHtml = renderRoute(ROUTES.game);
    expect(gameHtml).toContain('data-layout="game"');
    expect(gameHtml).not.toContain('data-layout="root"');
    expect(gameHtml).not.toContain('data-layout="modal"');

    for (const modalRoute of [ROUTES.gameShop, ROUTES.gameSquad, ROUTES.gameLog]) {
      const html = renderRoute(modalRoute);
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
});
