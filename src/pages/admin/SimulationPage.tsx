/**
 * Banc de simulation (outils admin) : parties IA contre IA en série et statistiques.
 * Contenu complet livré avec le lot « simulation » (voir docs/outils-admin.md).
 */
export function SimulationPage() {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-5 space-y-2">
      <h2 className="font-orbitron text-sm font-bold text-[var(--amber-300)]">Banc de simulation</h2>
      <p className="text-sm text-[var(--text-secondary)]">
        Accès administrateur confirmé par le serveur. Le lanceur de parties IA contre IA arrive
        avec l’IA des Ferrailleurs.
      </p>
    </div>
  );
}
