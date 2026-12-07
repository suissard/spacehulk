/// <reference path="../pb_data/types.d.ts" />

/**
 * Axe 5a — Ajoute le motif `loot` au champ `ledger.reason` pour tracer
 * séparément les crédits de butin extraits par les survivants.
 */
const LEDGER_REASONS_BEFORE_LOOT = [
  'mission',
  'purchase',
  'booster',
  'booster_refund',
  'legacy_import',
  'kit_purchase',
  'armor_purchase',
  'admin_grant',
  'admin_reset',
];

migrate(
  (app) => {
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : LEDGER_REASONS_BEFORE_LOOT;
    if (!current.includes('loot')) {
      field.values = [...current, 'loot'];
      app.save(ledger);
    }
  },
  (app) => {
    app
      .db()
      .newQuery("UPDATE ledger SET reason = 'mission' WHERE reason = 'loot'")
      .execute();
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : LEDGER_REASONS_BEFORE_LOOT;
    field.values = current.filter((v) => v !== 'loot');
    app.save(ledger);
  },
);
