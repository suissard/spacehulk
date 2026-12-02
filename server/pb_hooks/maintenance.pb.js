/// <reference path="../pb_data/types.d.ts" />
/**
 * Maintenance planifiée de la base SQLite (cible 458 Mio RAM / 1 vCPU).
 * Purge chaque nuit les `mission_runs` abandonnés, rejetés ou restés en attente
 * (`pending`, donc expirés : TTL 3 h) de plus de 30 jours
 * via un DELETE SQL direct (sans charger les enregistrements en mémoire JS).
 */

cronAdd('terranullius_purge_stale_runs', '30 3 * * *', () => {
  const retentionMs = 30 * 24 * 60 * 60 * 1000;
  const cutoff = Date.now() - retentionMs;
  $app
    .db()
    .newQuery(
      "DELETE FROM mission_runs WHERE status IN ('abandoned', 'rejected', 'pending') AND startedAt < {:cutoff}",
    )
    .bind({ cutoff })
    .execute();
});
