/// <reference path="../pb_data/types.d.ts" />

/**
 * Phase 1 — données de confort synchronisées (progression, dotations d'escouade, peinture).
 *
 * Un seul enregistrement par joueur et par collection (index unique sur `user`).
 * Le joueur ne peut lire/écrire que ses propres enregistrements et ne peut jamais
 * réattribuer un enregistrement à un autre compte.
 *
 * ⚠ Ces données sont modifiables par le client : rien d'économique (solde, inventaire,
 * prérequis d'achat) ne doit s'appuyer dessus. Voir docs/backend-pocketbase.md.
 */

const COMFORT_COLLECTIONS = ['progression', 'squad_loadout', 'paint'];

/** Taille max du JSON stocké (octets) : largement au-dessus des besoins réels. */
const DATA_MAX_SIZE = 256 * 1024;

const OWNER_RULE = '@request.auth.id != "" && user = @request.auth.id';

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');

    for (const name of COMFORT_COLLECTIONS) {
      const collection = new Collection({
        type: 'base',
        name,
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
        indexes: [`CREATE UNIQUE INDEX idx_${name}_user ON ${name} (user)`],
      });
      app.save(collection);
    }
  },
  (app) => {
    for (const name of COMFORT_COLLECTIONS) {
      try {
        app.delete(app.findCollectionByNameOrId(name));
      } catch {
        // collection déjà absente
      }
    }
  },
);
