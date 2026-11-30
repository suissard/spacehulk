import type { ReactNode } from 'react';
import { Outlet } from 'react-router-dom';

export interface GameLayoutProps {
  hud: ReactNode;
  board: ReactNode;
  sidebar: ReactNode;
  overlays?: ReactNode;
  children?: ReactNode;
}

/**
 * Gabarit de partie tactique en cours (HUD, plateau, barre d'escouade/contrôles,
 * surcouches de ciblage et slot `<Outlet />` pour les routes modales).
 */
export function GameLayout({ hud, board, sidebar, overlays, children }: GameLayoutProps) {
  return (
    <div
      data-layout="game"
      className="flex flex-col h-[100dvh] w-full overflow-hidden bg-[var(--surface-base)] text-[var(--text-primary)]"
    >
      {hud}

      <main className="sh-workspace">
        {board}

        <aside aria-label="Commandes tactiques" className="sh-sidebar safe-bottom">
          {sidebar}
        </aside>
      </main>

      {overlays}
      {children ?? <Outlet />}
    </div>
  );
}
