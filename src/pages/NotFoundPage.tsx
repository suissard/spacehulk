import { Link } from 'react-router-dom';
import { ROUTES } from '../domain/routes';

export function NotFoundPage() {
  return (
    <div className="rounded-2xl border border-[var(--rust-700)] bg-[var(--surface-panel)] p-6 text-center space-y-4 shadow-xl">
      <div className="font-orbitron text-4xl font-black text-[var(--rust-400)] sh-tabular">
        404
      </div>
      <div className="space-y-1">
        <h2 className="font-orbitron text-base font-bold text-[var(--text-primary)]">
          SECTEUR HORS CARTE TÉLÉMÉTRIQUE
        </h2>
        <p className="text-sm text-[var(--text-secondary)]">
          Cette coursive n&apos;existe pas dans ce secteur d&apos;épaves.
        </p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Link to={ROUTES.home} className="sh-btn sh-btn--valider sh-btn--md font-orbitron">
          🏠 Retour à l&apos;accueil
        </Link>
        <Link to={ROUTES.missions} className="sh-btn sh-btn--neutre sh-btn--md font-orbitron">
          🗺️ Voir les contrats
        </Link>
      </div>
    </div>
  );
}
