import { createElement, lazy } from 'react';
import type { RouteObject } from 'react-router-dom';
import { CampPage } from '../pages/CampPage';
import { CodexPage } from '../pages/CodexPage';
import { EncyclopediaPage } from '../pages/EncyclopediaPage';
import { HomePage } from '../pages/HomePage';
import { LogPage } from '../pages/LogPage';
import { MissionsPage } from '../pages/MissionsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { SettingsPage } from '../pages/SettingsPage';
import { ShopPage } from '../pages/ShopPage';
import { SquadPage } from '../pages/SquadPage';
import { TimelinePage } from '../pages/TimelinePage';
import { AdminGuard } from './AdminGuard';
import { AppGameLayout, AppModalLayout, AppPageLayout, AppRootLayout } from './AppLayouts';
import { ROUTES } from './routes';

// Outils d'administration chargés à la demande : absents du bundle des joueurs.
const LazySimulationPage = lazy(() =>
  import('../pages/admin/SimulationPage').then((m) => ({ default: m.SimulationPage })),
);
const LazyExperimentPage = lazy(() =>
  import('../pages/admin/ExperimentPage').then((m) => ({ default: m.ExperimentPage })),
);
const LazyMapEditorPage = lazy(() =>
  import('../pages/admin/MapEditorPage').then((m) => ({ default: m.MapEditorPage })),
);
const LazyDuelPage = lazy(() =>
  import('../pages/admin/DuelPage').then((m) => ({ default: m.DuelPage })),
);

/**
 * Arborescence déclarative des routes de l'application (routes imbriquées + layouts).
 * Partagée entre `<AppRouter />` et les tests unitaires de routage (`matchRoutes`).
 */
export function createAppRouteObjects(): RouteObject[] {
  return [
    {
      path: ROUTES.home,
      element: createElement(AppRootLayout),
      children: [
        {
          index: true,
          element: createElement(HomePage),
        },
        {
          element: createElement(AppPageLayout),
          children: [
            { path: 'camp', element: createElement(CampPage) },
            { path: 'missions', element: createElement(MissionsPage) },
            { path: 'boutique', element: createElement(ShopPage) },
            { path: 'escouade', element: createElement(SquadPage) },
            { path: 'codex', element: createElement(CodexPage) },
            { path: 'encyclopedie', element: createElement(EncyclopediaPage) },
            { path: 'chronologie', element: createElement(TimelinePage) },
            { path: 'parametres', element: createElement(SettingsPage) },
            {
              path: 'admin/simulation',
              element: createElement(AdminGuard, null, createElement(LazySimulationPage)),
            },
            {
              path: 'admin/hypotheses',
              element: createElement(AdminGuard, null, createElement(LazyExperimentPage)),
            },
            {
              path: 'admin/editeur',
              element: createElement(AdminGuard, null, createElement(LazyMapEditorPage)),
            },
            {
              path: 'admin/duel',
              element: createElement(AdminGuard, null, createElement(LazyDuelPage)),
            },
            { path: '*', element: createElement(NotFoundPage) },
          ],
        },
      ],
    },
    {
      path: ROUTES.game,
      element: createElement(AppGameLayout),
      children: [
        {
          index: true,
          element: null,
        },
        {
          element: createElement(AppModalLayout),
          children: [
            { path: 'camp', element: createElement(CampPage, { inModal: true }) },
            { path: 'missions', element: createElement(MissionsPage, { inModal: true }) },
            { path: 'boutique', element: createElement(ShopPage, { inModal: true }) },
            { path: 'escouade', element: createElement(SquadPage, { inModal: true }) },
            { path: 'codex', element: createElement(CodexPage, { inModal: true }) },
            { path: 'encyclopedie', element: createElement(EncyclopediaPage, { inModal: true }) },
            { path: 'chronologie', element: createElement(TimelinePage, { inModal: true }) },
            { path: 'parametres', element: createElement(SettingsPage, { inModal: true }) },
            { path: 'journal', element: createElement(LogPage) },
          ],
        },
      ],
    },
  ];
}
