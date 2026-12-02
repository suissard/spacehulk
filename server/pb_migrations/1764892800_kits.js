/// <reference path="../pb_data/types.d.ts" />

/**
 * Dotations d'armes consommables (voir src/economy/kits.ts).
 *
 * - `wallets.kits` : stock par rôle, ex. {"TORCH_PURGER": 2} ;
 * - `mission_runs.kits` : dotations réservées au lancement (débitées du stock),
 *   rendues pour les survivants à la clôture, perdues sinon ;
 * - `ledger.reason` : nouveau motif `kit_purchase`.
 *
 * Écrits uniquement par les routes `pb_hooks` (les règles API de ces
 * collections interdisent déjà toute écriture client).
 */
const LEDGER_REASONS = ['mission', 'purchase', 'booster', 'booster_refund', 'legacy_import'];
const LEDGER_REASONS_WITH_KITS = [...LEDGER_REASONS, 'kit_purchase'];

migrate(
  (app) => {
    const wallets = app.findCollectionByNameOrId('wallets');
    wallets.fields.add(new JSONField({ name: 'kits', maxSize: 1024 }));
    app.save(wallets);

    const runs = app.findCollectionByNameOrId('mission_runs');
    runs.fields.add(new JSONField({ name: 'kits', maxSize: 512 }));
    app.save(runs);

    const ledger = app.findCollectionByNameOrId('ledger');
    ledger.fields.getByName('reason').values = LEDGER_REASONS_WITH_KITS;
    app.save(ledger);
  },
  (app) => {
    app
      .db()
      .newQuery("UPDATE ledger SET reason = 'purchase' WHERE reason = 'kit_purchase'")
      .execute();
    const ledger = app.findCollectionByNameOrId('ledger');
    ledger.fields.getByName('reason').values = LEDGER_REASONS;
    app.save(ledger);

    const wallets = app.findCollectionByNameOrId('wallets');
    wallets.fields.removeByName('kits');
    app.save(wallets);

    const runs = app.findCollectionByNameOrId('mission_runs');
    runs.fields.removeByName('kits');
    app.save(runs);
  },
);
