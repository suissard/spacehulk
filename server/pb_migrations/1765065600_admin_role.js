/// <reference path="../pb_data/types.d.ts" />

/**
 * Outils d'administration (équilibrage & cartes) — rôle admin et collections dédiées.
 *
 * - `users.role` : `player` (ou vide) / `admin`. Seul un superuser peut l'attribuer
 *   (tableau de bord PocketBase ou `scripts/grant-admin.sh`) : les règles `users`
 *   refusent tout corps de requête contenant `role`, et `pb_hooks/admin.pb.js`
 *   revérifie à la création comme à la mise à jour.
 * - `dev_maps`, `dev_segments`, `dev_sim_reports` : lecture et écriture réservées
 *   aux comptes dont le rôle est `admin` (règle évaluée par le serveur à chaque requête
 *   depuis l'enregistrement en base, donc une révocation est immédiate).
 *
 * Voir docs/outils-admin.md.
 */

const ADMIN_RULE = '@request.auth.collectionName = "users" && @request.auth.role = "admin"';
const ROLE_UNTOUCHED = '@request.body.role:isset = false';

const DEV_COLLECTIONS = [
  { name: 'dev_maps', dataMax: 512 * 1024, extra: [] },
  { name: 'dev_segments', dataMax: 128 * 1024, extra: [] },
  {
    name: 'dev_sim_reports',
    dataMax: 2 * 1024 * 1024,
    extra: [{ type: 'json', name: 'config', required: false, maxSize: 256 * 1024 }],
  },
];

migrate(
  (app) => {
    const users = app.findCollectionByNameOrId('users');
    users.fields.add(
      new SelectField({
        name: 'role',
        required: false,
        maxSelect: 1,
        values: ['player', 'admin'],
      }),
    );
    users.createRule = ROLE_UNTOUCHED;
    users.updateRule = `id = @request.auth.id && ${ROLE_UNTOUCHED}`;
    app.save(users);

    for (const def of DEV_COLLECTIONS) {
      const collection = new Collection({
        type: 'base',
        name: def.name,
        listRule: ADMIN_RULE,
        viewRule: ADMIN_RULE,
        createRule: `${ADMIN_RULE} && @request.body.author = @request.auth.id`,
        updateRule: `${ADMIN_RULE} && (@request.body.author:isset = false || @request.body.author = @request.auth.id)`,
        deleteRule: ADMIN_RULE,
        fields: [
          { type: 'text', name: 'name', required: true, min: 1, max: 80 },
          { type: 'text', name: 'description', required: false, max: 2000 },
          { type: 'json', name: 'data', required: true, maxSize: def.dataMax },
          ...def.extra,
          {
            type: 'relation',
            name: 'author',
            required: true,
            collectionId: users.id,
            maxSelect: 1,
            cascadeDelete: false,
          },
          { type: 'autodate', name: 'created', onCreate: true, onUpdate: false },
          { type: 'autodate', name: 'updated', onCreate: true, onUpdate: true },
        ],
        indexes: [`CREATE INDEX idx_${def.name}_updated ON ${def.name} (updated)`],
      });
      app.save(collection);
    }
  },
  (app) => {
    for (const def of DEV_COLLECTIONS) {
      try {
        app.delete(app.findCollectionByNameOrId(def.name));
      } catch {
        // collection déjà absente
      }
    }
    const users = app.findCollectionByNameOrId('users');
    users.fields.removeByName('role');
    users.createRule = '';
    users.updateRule = 'id = @request.auth.id';
    app.save(users);
  },
);
