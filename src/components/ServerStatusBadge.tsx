import { Link } from 'react-router-dom';
import { ROUTES } from '../domain/routes';
import {
  serverStatus as defaultStore,
  useServerStatus,
  type ServerStatus,
  type ServerStatusStore,
} from '../net/serverStatus';

interface StatusMeta {
  label: string;
  /** Phrase complète pour lecteurs d'écran et infobulle. */
  description: string;
  dotClass: string;
  textClass: string;
}

const SERVER_STATUS_META: Record<Exclude<ServerStatus, 'disabled'>, StatusMeta> = {
  checking: {
    label: 'Connexion…',
    description: 'Vérification de la connexion au serveur en cours.',
    dotClass: 'bg-slate-400 animate-pulse motion-reduce:animate-none',
    textClass: 'text-slate-300',
  },
  online: {
    label: 'En ligne',
    description: 'Serveur connecté : compte, boutique et récompenses de mission disponibles.',
    dotClass: 'bg-emerald-400',
    textClass: 'text-emerald-200',
  },
  offline: {
    label: 'Hors ligne',
    description:
      'Serveur injoignable : connexion, création de compte, achats et récompenses indisponibles. Le jeu reste jouable.',
    dotClass: 'bg-red-400',
    textClass: 'text-red-200',
  },
};

/** Pastille d'état du serveur ; `null` quand aucun serveur n'est configuré. */
export function ServerStatusBadge({
  variant = 'header',
  store = defaultStore,
}: {
  variant?: 'header' | 'inline';
  store?: ServerStatusStore;
}) {
  const { status } = useServerStatus(store);
  if (status === 'disabled') return null;
  const meta = SERVER_STATUS_META[status];

  const content = (
    <>
      <span aria-hidden="true" className={`w-2.5 h-2.5 rounded-full shrink-0 ${meta.dotClass}`} />
      <span className={variant === 'header' ? 'hidden sm:inline' : undefined}>{meta.label}</span>
    </>
  );

  if (variant === 'inline') {
    return (
      <span
        role="status"
        aria-label={meta.description}
        className={`inline-flex items-center gap-1.5 whitespace-nowrap px-2 py-0.5 rounded-full border border-[var(--border-default)] bg-slate-900 text-[11px] font-semibold ${meta.textClass}`}
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      to={ROUTES.settings}
      role="status"
      aria-label={`${meta.description} Ouvrir les paramètres du compte.`}
      data-tooltip={meta.description}
      className={`min-h-[44px] min-w-[44px] px-2.5 rounded-lg bg-slate-900/90 border border-[var(--border-default)] flex items-center justify-center gap-1.5 text-xs font-semibold ${meta.textClass}`}
    >
      {content}
    </Link>
  );
}
