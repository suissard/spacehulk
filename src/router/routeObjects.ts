import { Suspense, createElement, lazy, type ReactNode } from 'react';
import { Navigate, type RouteObject } from 'react-router-dom';
import { NotFoundPage } from '../pages/NotFoundPage';
import { AdminGuard } from './AdminGuard';
import { AppGameLayout, AppModalLayout, AppPageLayout, AppRootLayout } from './AppLayouts';
import { RouteLoadingFallback } from './RouteLoadingFallback';
import { ROUTES } from './routes';

// Pages joueurs chargées à la demande pour alléger le chunk initial (A15).
const LazyHomePage = lazy(() =>
  import('../pages/HomePage').then((m) => ({ default: m.HomePage })),
);
const LazyCampPage = lazy(() =>
  import('../pages/CampPage').then((m) => ({ default: m.CampPage })),
);
const LazyMissionsPage = lazy(() =>
  import('../pages/MissionsPage').then((m) => ({ default: m.MissionsPage })),
);
const LazyWorkshopPage = lazy(() =>
  import('../pages/WorkshopPage').then((m) => ({ default: m.WorkshopPage })),
);
const LazySquadPage = lazy(() =>
  import('../pages/SquadPage').then((m) => ({ default: m.SquadPage })),
);
const LazyCareerPage = lazy(() =>
  import('../pages/CareerPage').then((m) => ({ default: m.CareerPage })),
);
const LazyCodexPage = lazy(() =>
  import('../pages/CodexPage').then((m) => ({ default: m.CodexPage })),
);
const LazyEncyclopediaPage = lazy(() =>
  import('../pages/EncyclopediaPage').then((m) => ({ default: m.EncyclopediaPage })),
);
const LazyTimelinePage = lazy(() =>
  import('../pages/TimelinePage').then((m) => ({ default: m.TimelinePage })),
);
const LazySettingsPage = lazy(() =>
  import('../pages/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const LazyLogPage = lazy(() =>
  import('../pages/LogPage').then((m) => ({ default: m.LogPage })),
);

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

function withSuspense(node: ReactNode) {
  return createElement(Suspense, { fallback: createElement(RouteLoadingFallback) }, node);
}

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
          element: withSuspense(createElement(LazyHomePage)),
        },
        {
          element: createElement(AppPageLayout),
          children: [
            { path: 'camp', element: withSuspense(createElement(LazyCampPage)) },
            { path: 'missions', element: withSuspense(createElement(LazyMissionsPage)) },
            { path: 'atelier', element: withSuspense(createElement(LazyWorkshopPage)) },
            // Ancienne adresse du Comptoir (favoris, PWA installée) : redirigée vers l'Atelier.
            { path: 'boutique', element: createElement(Navigate, { to: ROUTES.workshop, replace: true }) },
            { path: 'escouade', element: withSuspense(createElement(LazySquadPage)) },
            { path: 'archives', element: withSuspense(createElement(LazyCareerPage)) },
            { path: 'codex', element: withSuspense(createElement(LazyCodexPage)) },
            { path: 'encyclopedie', element: withSuspense(createElement(LazyEncyclopediaPage)) },
            { path: 'chronologie', element: withSuspense(createElement(LazyTimelinePage)) },
            { path: 'parametres', element: withSuspense(createElement(LazySettingsPage)) },
            {
              path: 'admin/simulation',
              element: createElement(AdminGuard, null, withSuspense(createElement(LazySimulationPage))),
            },
            {
              path: 'admin/hypotheses',
              element: createElement(AdminGuard, null, withSuspense(createElement(LazyExperimentPage))),
            },
            {
              path: 'admin/editeur',
              element: createElement(AdminGuard, null, withSuspense(createElement(LazyMapEditorPage))),
            },
            {
              path: 'admin/duel',
              element: createElement(AdminGuard, null, withSuspense(createElement(LazyDuelPage))),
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
            { path: 'camp', element: withSuspense(createElement(LazyCampPage, { inModal: true })) },
            { path: 'missions', element: withSuspense(createElement(LazyMissionsPage, { inModal: true })) },
            { path: 'atelier', element: withSuspense(createElement(LazyWorkshopPage, { inModal: true })) },
            { path: 'boutique', element: createElement(Navigate, { to: ROUTES.gameWorkshop, replace: true }) },
            { path: 'escouade', element: withSuspense(createElement(LazySquadPage, { inModal: true })) },
            { path: 'archives', element: withSuspense(createElement(LazyCareerPage, { inModal: true })) },
            { path: 'codex', element: withSuspense(createElement(LazyCodexPage, { inModal: true })) },
            { path: 'encyclopedie', element: withSuspense(createElement(LazyEncyclopediaPage, { inModal: true })) },
            { path: 'chronologie', element: withSuspense(createElement(LazyTimelinePage, { inModal: true })) },
            { path: 'parametres', element: withSuspense(createElement(LazySettingsPage, { inModal: true })) },
            { path: 'journal', element: withSuspense(createElement(LazyLogPage)) },
          ],
        },
      ],
    },
  ];
}
