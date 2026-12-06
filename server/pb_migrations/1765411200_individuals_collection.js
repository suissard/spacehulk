/// <reference path="../pb_data/types.d.ts" />

/**
 * A4 — Collection de confort `individuals` (titulaires affectés, vivier de recrues,
 * cycle de renouvellement et graine de base) synchronisée multi-appareils par joueur.
 */

const DATA_MAX_SIZE = 256 * 1024;
const OWNER_RULE = '@request.auth.id != "" && user = @request.auth.id';

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const collection = new Collection({
      type: 'base',
      name: 'individuals',
      listRule: OWNER_RULE,
      viewRule: OWNER_RULE,
      createRule: '@request.auth.id != "" && @request.body.user = @request.auth.id',
      updateRule:
        OWNER_RULE +
        ' && (@request.body.user:isset = false || @request.body.user = @request.auth.id)',
      deleteRule: OWNER_RULE,
      fields: [
        {
          type: 'relation',
          name: 'user',
          required: true,
          collectionId: users.id,
          maxSelect: 1,
          cascadeDelete: true,
        },
        { type: 'json', name: 'data', required: true, maxSize: DATA_MAX_SIZE },
        { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
        { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_individuals_user ON individuals (user)'],
    });
    app.save(collection);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('individuals'));
    } catch {
      // collection déjà absente
    }
  },
);
