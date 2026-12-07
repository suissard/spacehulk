/// <reference path="../pb_data/types.d.ts" />

/**
 * Axe 5b — Collection de confort `veterans` (données de combat cumulées et niveau de base
 * des nouvelles recrues), synchronisée multi-appareils par joueur.
 *
 * Règles d'accès strictes : chaque utilisateur ne peut lire, créer, modifier et supprimer
 * que son propre enregistrement (`user = @request.auth.id`).
 */

const DATA_MAX_SIZE = 64 * 1024;
const OWNER_RULE = '@request.auth.id != "" && user = @request.auth.id';

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    const collection = new Collection({
      type: 'base',
      name: 'veterans',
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
      indexes: ['CREATE UNIQUE INDEX idx_veterans_user ON veterans (user)'],
    });
    app.save(collection);
  },
  (app) => {
    try {
      app.delete(app.findCollectionByNameOrId('veterans'));
    } catch {
      // collection déjà absente
    }
  },
);
