/// <reference path="../pb_data/types.d.ts" />

/**
 * Crédits d'administration : ajoute les motifs `admin_grant` (crédit de test par paquet)
 * et `admin_reset` (remise à zéro du solde) au champ `ledger.reason`.
 * Routes : `POST /api/admin/economy/grant` et `/reset` (`server/pb_hooks/admin.pb.js`).
 */
const ADMIN_REASONS = ['admin_grant', 'admin_reset'];

migrate(
  (app) => {
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : [];
    const missing = ADMIN_REASONS.filter((r) => !current.includes(r));
    if (missing.length > 0) {
      field.values = [...current, ...missing];
      app.save(ledger);
    }
  },
  (app) => {
    app
      .db()
      .newQuery("DELETE FROM ledger WHERE reason IN ('admin_grant', 'admin_reset')")
      .execute();
    const ledger = app.findCollectionByNameOrId('ledger');
    const field = ledger.fields.getByName('reason');
    const current = Array.isArray(field.values) ? field.values : [];
    field.values = current.filter((v) => !ADMIN_REASONS.includes(v));
    app.save(ledger);
  },
);
