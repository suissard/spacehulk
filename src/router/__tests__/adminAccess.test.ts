import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, matchRoutes } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { isAdminRecord, resolveAdminAccess } from '../../net/adminAccess';
import { PwaProvider } from '../../pwa/usePwa';
import { AdminGuardView } from '../AdminGuard';
import { AppRouter } from '../AppRouter';
import { createAppRouteObjects } from '../routeObjects';
import {
  ADMIN_NAV_ITEMS,
  PAGE_LAYOUT_MATRIX,
  ROUTES,
  isAdminRoutePath,
  resolveRouteMeta,
  withAdminNavItems,
} from '../routes';

const MIGRATIONS = import.meta.glob('/server/pb_migrations/*_admin_role.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

const HOOKS = import.meta.glob('/server/pb_hooks/admin.pb.js', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

function renderRoute(path: string): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, createElement(AppRouter))),
    ),
  );
}

describe('rôle admin côté client', () => {
  it('reconnaît uniquement role === "admin"', () => {
    expect(isAdminRecord({ id: 'u1', role: 'admin' })).toBe(true);
    for (const r of [
      null,
      undefined,
      {},
      { role: 'player' },
      { role: '' },
      { role: 'ADMIN' },
      'admin',
    ]) {
      expect(isAdminRecord(r)).toBe(false);
    }
  });

  it('refuse sans backend, sans session ou sans rôle, sans attendre le serveur', () => {
    const admin = { id: 'u1', role: 'admin' };
    expect(
      resolveAdminAccess({
        backendEnabled: false,
        authValid: true,
        record: admin,
        serverVerdict: true,
      }),
    ).toBe('denied');
    expect(
      resolveAdminAccess({
        backendEnabled: true,
        authValid: false,
        record: admin,
        serverVerdict: true,
      }),
    ).toBe('denied');
    expect(
      resolveAdminAccess({
        backendEnabled: true,
        authValid: true,
        record: { role: 'player' },
        serverVerdict: true,
      }),
    ).toBe('denied');
  });

  it('attend le verdict du serveur pour un rôle admin local, et suit ce verdict', () => {
    const base = { backendEnabled: true, authValid: true, record: { id: 'u1', role: 'admin' } };
    expect(resolveAdminAccess({ ...base, serverVerdict: null })).toBe('checking');
    expect(resolveAdminAccess({ ...base, serverVerdict: true })).toBe('granted');
    // Rôle révoqué en base : le jeton local dit encore « admin », le serveur dit non.
    expect(resolveAdminAccess({ ...base, serverVerdict: false })).toBe('denied');
  });
});

describe('routes et liens des outils admin', () => {
  it('déclare les pages admin comme adminOnly et les monte dans l’arbre de routes', () => {
    const adminMetas = PAGE_LAYOUT_MATRIX.filter((m) => m.adminOnly);
    expect(adminMetas.map((m) => m.path).sort()).toEqual(
      [ROUTES.adminEditor, ROUTES.adminSimulation, ROUTES.adminExperiments, ROUTES.adminDuel].sort(),
    );
    const routes = createAppRouteObjects();
    for (const meta of adminMetas) {
      expect(isAdminRoutePath(meta.path)).toBe(true);
      const matched = matchRoutes(routes, meta.path);
      expect(matched?.at(-1)?.route.path).not.toBe('*');
    }
    expect(isAdminRoutePath(ROUTES.workshop)).toBe(false);
    expect(isAdminRoutePath('/administration')).toBe(false);
  });

  it('ne révèle les métadonnées (titre, fil d’Ariane) qu’à un admin', () => {
    expect(resolveRouteMeta(ROUTES.adminSimulation).pageId).toBe('NotFoundPage');
    expect(resolveRouteMeta(ROUTES.adminEditor, { isAdmin: false }).pageId).toBe('NotFoundPage');
    expect(resolveRouteMeta(ROUTES.adminSimulation, { isAdmin: true }).pageId).toBe(
      'SimulationPage',
    );
    expect(resolveRouteMeta(`${ROUTES.adminEditor}/`, { isAdmin: true }).pageId).toBe(
      'MapEditorPage',
    );
  });

  it('n’ajoute les liens admin à la navigation que si l’accès est accordé', () => {
    const base = [{ to: ROUTES.home }, { to: ROUTES.workshop }];
    expect(withAdminNavItems(base, false, (a) => ({ to: a.to }))).toEqual(base);
    const withAdmin = withAdminNavItems(base, true, (a) => ({ to: a.to }));
    expect(withAdmin.map((i) => i.to)).toEqual([
      ...base.map((i) => i.to),
      ...ADMIN_NAV_ITEMS.map((a) => a.to),
    ]);
  });
});

describe('garde de route des pages admin', () => {
  const child = createElement('p', null, 'CONTENU-ADMIN');
  const guard = (access: 'checking' | 'granted' | 'denied') =>
    renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(AdminGuardView, { access }, child)),
    );

  it('affiche la 404 standard à un non-admin, sans monter la page', () => {
    const html = guard('denied');
    expect(html).toContain('404');
    expect(html).not.toContain('CONTENU-ADMIN');
  });

  it('affiche une attente pendant la vérification serveur', () => {
    const html = guard('checking');
    expect(html).toContain('Vérification');
    expect(html).not.toContain('CONTENU-ADMIN');
  });

  it('monte la page quand le serveur a confirmé le rôle', () => {
    const html = guard('granted');
    expect(html).toContain('CONTENU-ADMIN');
  });

  it('sans backend (tests), les URL admin rendent une 404 sans titre ni lien admin', () => {
    for (const path of [
      ROUTES.adminSimulation,
      ROUTES.adminEditor,
      ROUTES.adminExperiments,
      ROUTES.adminDuel,
    ]) {
      const html = renderRoute(path);
      expect(html).toContain('404');
      expect(html).not.toContain('BANC DE SIMULATION');
      expect(html).not.toContain('ÉDITEUR D’ÉPAVES');
      expect(html).not.toContain('PLAN D’EXPÉRIENCE');
      expect(html).not.toContain('DUEL EN COULOIR');
      for (const item of ADMIN_NAV_ITEMS) expect(html).not.toContain(`href="${item.to}"`);
    }
  });
});

describe('contrôle d’accès côté serveur (migration et hooks)', () => {
  const migration = Object.values(MIGRATIONS)[0] ?? '';
  const hooks = Object.values(HOOKS)[0] ?? '';

  it('ajoute users.role et interdit de le définir via l’API publique', () => {
    expect(migration).toContain("name: 'role'");
    expect(migration).toContain("values: ['player', 'admin']");
    expect(migration).toMatch(/users\.createRule = ROLE_UNTOUCHED/);
    expect(migration).toMatch(
      /users\.updateRule = `id = @request\.auth\.id && \$\{ROLE_UNTOUCHED\}`/,
    );
    expect(migration).toContain("'@request.body.role:isset = false'");
  });

  it('réserve chaque règle des collections dev_* au rôle admin', () => {
    expect(migration).toContain('@request.auth.role = "admin"');
    for (const name of ['dev_maps', 'dev_segments', 'dev_sim_reports']) {
      expect(migration).toContain(`name: '${name}'`);
    }
    for (const rule of ['listRule', 'viewRule', 'createRule', 'updateRule', 'deleteRule']) {
      expect(migration).toMatch(new RegExp(`${rule}: (\`\\$\\{)?ADMIN_RULE`));
    }
  });

  it('revérifie le rôle dans les hooks pour toute opération sur dev_* et protège users.role', () => {
    for (const hook of [
      'onRecordsListRequest',
      'onRecordViewRequest',
      'onRecordCreateRequest',
      'onRecordUpdateRequest',
      'onRecordDeleteRequest',
    ]) {
      expect(hooks).toContain(hook);
    }
    expect(hooks.match(/requireAdmin\(e\)/g)?.length).toBe(5);
    expect(hooks).toContain("'/api/admin/whoami'");
    expect(hooks.match(/bodyTouchesRole\(e\)/g)?.length).toBe(2);
  });
});
