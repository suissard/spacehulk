/// <reference path="../pb_data/types.d.ts" />

/**
 * Ajoute le motif `armor_purchase` au champ `ledger.reason` utilisé par
 * `POST /api/economy/armors/buy` (`server/pb_hooks/economy.pb.js`).
 */
const LEDGER_REASONS_BASE = [
  'mission',
  'purchase',
  'booster',
  'booster_refund',
  'legacy_import',
  'kit_purchase',
];
const LEDGER_REASONS_WITH_ARMORS = [...LEDGER_REASONS_BASE, 'armor_purchase'];

migrate(
  (app) => {
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : LEDGER_REASONS_BASE;
    if (!current.includes('armor_purchase')) {
      field.values = [...current, 'armor_purchase'];
      app.save(ledger);
    }
  },
  (app) => {
    app
      .db()
      .newQuery("UPDATE ledger SET reason = 'purchase' WHERE reason = 'armor_purchase'")
      .execute();
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : LEDGER_REASONS_WITH_ARMORS;
    field.values = current.filter((v) => v !== 'armor_purchase');
    app.save(ledger);
  },
);
