import { Link } from 'react-router-dom';
import { ADMIN_NAV_ITEMS } from '../domain/routes';
import { useAdminAccess } from '../hooks/useAdminAccess';
import { AdminCreditsPanel } from './AdminCreditsPanel';

/** Liens vers les outils d'administration, rendus uniquement pour un admin confirmé par le serveur. */
export function AdminToolsLinks() {
  if (useAdminAccess() !== 'granted') return null;
  return (
    <section aria-labelledby="settings-admin-heading" className="space-y-2">
      <h3
        id="settings-admin-heading"
        className="font-orbitron text-xs font-bold uppercase tracking-wider text-[var(--amber-200)]"
      >
        Outils d’administration
      </h3>
      <div className="flex flex-wrap gap-2">
        {ADMIN_NAV_ITEMS.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="sh-btn sh-btn--special sh-btn--sm font-orbitron"
          >
            <span aria-hidden="true">{item.icon}</span> {item.label}
          </Link>
        ))}
      </div>
      <AdminCreditsPanel />
    </section>
  );
}
