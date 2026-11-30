import { useMemo } from 'react';
import { useRoutes } from 'react-router-dom';
import { createAppRouteObjects } from './routeObjects';

export function AppRouter() {
  const routes = useMemo(() => createAppRouteObjects(), []);
  return useRoutes(routes);
}
