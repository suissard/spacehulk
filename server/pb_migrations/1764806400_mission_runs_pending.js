/// <reference path="../pb_data/types.d.ts" />

/**
 * N2/N7 — statut `pending` pour `mission_runs`.
 *
 * Une victoire déclarée trop tôt (`RUN_TOO_FAST`) ou au-delà du plafond horaire
 * (`HOURLY_LIMIT`) n'est plus laissée `active` : elle passe `pending` avec son
 * résultat figé. `/missions/start` n'abandonne que les runs `active`, donc lancer
 * la mission suivante ne détruit plus une récompense en attente de validation.
 */
const WITH_PENDING = ['active', 'pending', 'completed', 'abandoned', 'rejected'];
const WITHOUT_PENDING = ['active', 'completed', 'abandoned', 'rejected'];

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('mission_runs');
    collection.fields.getByName('status').values = WITH_PENDING;
    app.save(collection);
  },
  (app) => {
    app
      .db()
      .newQuery("UPDATE mission_runs SET status = 'abandoned' WHERE status = 'pending'")
      .execute();
    const collection = app.findCollectionByNameOrId('mission_runs');
    collection.fields.getByName('status').values = WITHOUT_PENDING;
    app.save(collection);
  },
);
