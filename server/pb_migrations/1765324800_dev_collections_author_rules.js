/// <reference path="../pb_data/types.d.ts" />

/**
 * Durcissement A19 : un administrateur ne peut modifier ni supprimer les
 * enregistrements `dev_*` d'un autre administrateur (`author = @request.auth.id`),
 * ni s'approprier ceux d'autrui lors d'une mise à jour.
 */
const ADMIN_RULE = '@request.auth.collectionName = "users" && @request.auth.role = "admin"';
const DEV_COLLECTIONS = ['dev_maps', 'dev_segments', 'dev_sim_reports'];

migrate(
  (app) => {
    for (const name of DEV_COLLECTIONS) {
      const col = app.findCollectionByNameOrId(name);
      col.updateRule = `${ADMIN_RULE} && author = @request.auth.id && (@request.body.author:isset = false || @request.body.author = @request.auth.id)`;
      col.deleteRule = `${ADMIN_RULE} && author = @request.auth.id`;
      app.save(col);
    }
  },
  (app) => {
    for (const name of DEV_COLLECTIONS) {
      const col = app.findCollectionByNameOrId(name);
      col.updateRule = `${ADMIN_RULE} && (@request.body.author:isset = false || @request.body.author = @request.auth.id)`;
      col.deleteRule = ADMIN_RULE;
      app.save(col);
    }
  },
);
