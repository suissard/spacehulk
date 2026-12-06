/**
 * Repli discret affiché pendant le chargement paresseux d'une page (`React.lazy` + `Suspense`)
 * pour éviter tout écran blanc lors de la navigation.
 */
export function RouteLoadingFallback() {
  return (
    <div
      role="status"
      aria-live="polite"
      data-route-fallback="true"
      className="flex min-h-[160px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-slate-900/45 px-4 py-8 text-xs font-orbitron tracking-wider text-[var(--text-muted)]"
    >
      <span>Chargement du secteur…</span>
    </div>
  );
}
