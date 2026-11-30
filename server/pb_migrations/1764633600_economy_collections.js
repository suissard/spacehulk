/// <reference path="../pb_data/types.d.ts" />

/**
 * Phases 2 à 4 — économie autoritaire serveur.
 *
 * Toutes ces collections sont en LECTURE SEULE pour les joueurs (et seulement
 * leurs propres lignes). Aucune règle create/update/delete : seules les routes
 * de `pb_hooks/economy.pb.js` (et les superusers) peuvent écrire.
 */

const OWNER_READ = '@request.auth.id != "" && user = @request.auth.id';

function userRelation(users) {
  return {
    type: 'relation',
    name: 'user',
    required: true,
    collectionId: users.id,
    maxSelect: 1,
    cascadeDelete: true,
  };
}

const timestamps = [
  { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
  { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
];

function readOnly(name) {
  return {
    type: 'base',
    name,
    listRule: OWNER_READ,
    viewRule: OWNER_READ,
    createRule: null,
    updateRule: null,
    deleteRule: null,
  };
}

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');

    app.save(
      new Collection({
        ...readOnly('wallets'),
        fields: [
          userRelation(users),
          { type: 'number', name: 'balance', min: 0, onlyInt: true },
          { type: 'number', name: 'totalEarned', min: 0, onlyInt: true },
          { type: 'bool', name: 'legacyImported' },
          ...timestamps,
        ],
        indexes: ['CREATE UNIQUE INDEX idx_wallets_user ON wallets (user)'],
      }),
    );

    app.save(
      new Collection({
        ...readOnly('inventory'),
        fields: [
          userRelation(users),
          { type: 'text', name: 'itemId', required: true, max: 64 },
          {
            type: 'select',
            name: 'source',
            required: true,
            maxSelect: 1,
            values: ['purchase', 'booster', 'legacy'],
          },
          ...timestamps,
        ],
        indexes: ['CREATE UNIQUE INDEX idx_inventory_user_item ON inventory (user, itemId)'],
      }),
    );

    app.save(
      new Collection({
        ...readOnly('ledger'),
        fields: [
          userRelation(users),
          { type: 'number', name: 'delta', onlyInt: true },
          { type: 'number', name: 'balanceAfter', min: 0, onlyInt: true },
          {
            type: 'select',
            name: 'reason',
            required: true,
            maxSelect: 1,
            values: ['mission', 'purchase', 'booster', 'booster_refund', 'legacy_import'],
          },
          { type: 'text', name: 'refId', max: 64 },
          { type: 'text', name: 'idempotencyKey', max: 64 },
          { type: 'json', name: 'result', maxSize: 4096 },
          ...timestamps,
        ],
        indexes: [
          "CREATE UNIQUE INDEX idx_ledger_idem ON ledger (user, idempotencyKey) WHERE idempotencyKey != ''",
          'CREATE INDEX idx_ledger_user ON ledger (user, created)',
        ],
      }),
    );

    app.save(
      new Collection({
        ...readOnly('mission_runs'),
        fields: [
          userRelation(users),
          { type: 'text', name: 'missionKey', required: true, max: 64 },
          { type: 'text', name: 'token', required: true, min: 24, max: 64 },
          {
            type: 'select',
            name: 'status',
            required: true,
            maxSelect: 1,
            values: ['active', 'completed', 'abandoned', 'rejected'],
          },
          { type: 'number', name: 'startedAt', onlyInt: true },
          { type: 'number', name: 'completedAt', onlyInt: true },
          { type: 'number', name: 'reward', min: 0, onlyInt: true },
          { type: 'bool', name: 'firstClear' },
          { type: 'json', name: 'outcome', maxSize: 2048 },
          ...timestamps,
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_mission_runs_token ON mission_runs (token)',
          'CREATE INDEX idx_mission_runs_user ON mission_runs (user, status, completedAt)',
        ],
      }),
    );

    // Limiteur de débit intégré : routes économiques + authentification.
    const settings = app.settings();
    settings.rateLimits.enabled = true;
    const rules = settings.rateLimits.rules.filter(
      (r) => !String(r.label).startsWith('/api/economy/'),
    );
    rules.push(
      { label: '/api/economy/', audience: '@auth', duration: 10, maxRequests: 20 },
      { label: '/api/economy/', audience: '@guest', duration: 10, maxRequests: 5 },
    );
    settings.rateLimits.rules = rules;
    app.save(settings);
  },
  (app) => {
    for (const name of ['mission_runs', 'ledger', 'inventory', 'wallets']) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        // déjà absente
      }
    }
  },
);
