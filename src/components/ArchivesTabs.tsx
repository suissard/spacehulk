import { NavLink, useInRouterContext } from 'react-router-dom';
import { ROUTES } from '../domain/routes';

const TABS = [
  { label: 'Carrière', icon: '🏅', page: ROUTES.archives, modal: ROUTES.gameArchives },
  { label: 'Manuel', icon: '📖', page: ROUTES.codex, modal: ROUTES.gameCodex },
  { label: 'Encyclopédie', icon: '📚', page: ROUTES.encyclopedia, modal: ROUTES.gameEncyclopedia },
  { label: 'Chronologie', icon: '📅', page: ROUTES.timeline, modal: ROUTES.gameTimeline },
] as const;

/** Onglets communs aux quatre pages de consultation regroupées sous « Archives ». */
export function ArchivesTabs({ inModal = false }: { inModal?: boolean }) {
  // Rendu isolé d'une page (tests, aperçus) : pas de routeur, donc pas d'onglets.
  if (!useInRouterContext()) return null;
  return (
    <nav
      aria-label="Sections des Archives"
      className="flex sm:grid sm:grid-cols-4 gap-1 p-1 rounded-xl bg-slate-950/90 border border-[var(--border-default)] overflow-x-auto"
    >
      {TABS.map((tab) => (
        <NavLink
          key={tab.page}
          to={inModal ? tab.modal : tab.page}
          end
          className={({ isActive }) =>
            `min-h-[44px] px-2.5 sm:px-2 shrink-0 rounded-lg font-orbitron text-[11px] sm:text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap transition ${
              isActive
                ? 'bg-amber-950/85 border border-amber-400/80 text-amber-100 shadow'
                : 'border border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`
          }
        >
          <span aria-hidden="true">{tab.icon}</span>
          <span>{tab.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
