/// <reference path="../pb_data/types.d.ts" />
/**
 * Outils d'administration (simulation, éditeur de cartes) — contrôle d'accès serveur.
 *
 * Les règles d'API des collections `dev_*` imposent déjà `@request.auth.role = "admin"`
 * (migration `1765065600_admin_role.js`). Ces hooks ajoutent une seconde barrière
 * indépendante des règles (au cas où elles seraient assouplies par erreur depuis le
 * tableau de bord) et protègent le champ `users.role` contre l'auto-promotion.
 *
 * Voir docs/outils-admin.md.
 */

// Le client vérifie son statut auprès du serveur (le rôle est relu en base).
routerAdd(
  'GET',
  '/api/admin/whoami',
  (e) => {
    const a = require(`${__hooks}/lib/admin.cjs`);
    return e.json(200, { admin: a.isAdminNow(e.app, e.auth) });
  },
  $apis.requireAuth('users'),
);

// Personne d'autre qu'un superuser ne définit `role` (inscription comme mise à jour).
onRecordCreateRequest((e) => {
  const a = require(`${__hooks}/lib/admin.cjs`);
  if (!e.hasSuperuserAuth() && a.bodyTouchesRole(e)) {
    throw new ForbiddenError('Le rôle ne peut être attribué que par un superuser.');
  }
  e.next();
}, 'users');

onRecordUpdateRequest((e) => {
  const a = require(`${__hooks}/lib/admin.cjs`);
  if (!e.hasSuperuserAuth() && a.bodyTouchesRole(e)) {
    throw new ForbiddenError('Le rôle ne peut être attribué que par un superuser.');
  }
  e.next();
}, 'users');

// Toute lecture / écriture des collections d'outils revérifie le rôle en base.
onRecordsListRequest(
  (e) => {
    require(`${__hooks}/lib/admin.cjs`).requireAdmin(e);
    e.next();
  },
  'dev_maps',
  'dev_segments',
  'dev_sim_reports',
);

onRecordViewRequest(
  (e) => {
    require(`${__hooks}/lib/admin.cjs`).requireAdmin(e);
    e.next();
  },
  'dev_maps',
  'dev_segments',
  'dev_sim_reports',
);

onRecordCreateRequest(
  (e) => {
    require(`${__hooks}/lib/admin.cjs`).requireAdmin(e);
    e.next();
  },
  'dev_maps',
  'dev_segments',
  'dev_sim_reports',
);

onRecordUpdateRequest(
  (e) => {
    require(`${__hooks}/lib/admin.cjs`).requireAdmin(e);
    e.next();
  },
  'dev_maps',
  'dev_segments',
  'dev_sim_reports',
);

onRecordDeleteRequest(
  (e) => {
    require(`${__hooks}/lib/admin.cjs`).requireAdmin(e);
    e.next();
  },
  'dev_maps',
  'dev_segments',
  'dev_sim_reports',
);
