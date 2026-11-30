import { createElement } from 'react';
import type { RouteObject } from 'react-router-dom';
import { CampPage } from '../pages/CampPage';
import { CodexPage } from '../pages/CodexPage';
import { HomePage } from '../pages/HomePage';
import { LogPage } from '../pages/LogPage';
import { MissionsPage } from '../pages/MissionsPage';
import { NotFoundPage } from '../pages/NotFoundPage';
import { SettingsPage } from '../pages/SettingsPage';
import { ShopPage } from '../pages/ShopPage';
import { SquadPage } from '../pages/SquadPage';
import {
  AppGameLayout,
  AppModalLayout,
  AppPageLayout,
  AppRootLayout,
} from './AppLayouts';
import { ROUTES } from './routes';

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
            { path: 'parametres', element: createElement(SettingsPage) },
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
            { path: 'parametres', element: createElement(SettingsPage, { inModal: true }) },
            { path: 'journal', element: createElement(LogPage) },
          ],
        },
      ],
    },
  ];
}
