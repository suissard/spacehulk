/**
 * Éditeur de cartes et de tronçons (outils admin).
 * Contenu complet livré avec le lot « éditeur » (voir docs/outils-admin.md).
 */
export function MapEditorPage() {
  return (
    <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-panel)] p-5 space-y-2">
      <h2 className="font-orbitron text-sm font-bold text-[var(--amber-300)]">Éditeur d’épaves</h2>
      <p className="text-sm text-[var(--text-secondary)]">
        Accès administrateur confirmé par le serveur. L’éditeur arrive avec le générateur à
        tronçons.
      </p>
    </div>
  );
}
