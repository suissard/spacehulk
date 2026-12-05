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

// Crédits d'administration (tests d'équilibrage) : +10 000 ¤ par paquet sur son propre
// portefeuille, ou remise du solde à zéro. Tracés dans `ledger` (admin_grant / admin_reset),
// idempotents comme les achats.
routerAdd(
  'POST',
  '/api/admin/economy/grant',
  (e) => {
    const a = require(`${__hooks}/lib/admin.cjs`);
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = a.requireAdminPlayer(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);
    const packs = a.grantPacksOf(b);
    let state = null;
    e.app.runInTransaction((txApp) => {
      if (!s.previousResult(txApp, userId, idem, 'admin_grant')) {
        const wallet = s.ensureWallet(txApp, userId);
        const amount = packs * a.ADMIN_GRANT_AMOUNT;
        s.applyDelta(txApp, wallet, amount, {
          reason: 'admin_grant',
          refId: String(packs),
          idempotencyKey: idem,
          result: { amount },
        });
      }
      state = s.snapshot(txApp, userId);
    });
    return e.json(200, { state });
  },
  $apis.requireAuth('users'),
);

routerAdd(
  'POST',
  '/api/admin/economy/reset',
  (e) => {
    const a = require(`${__hooks}/lib/admin.cjs`);
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = a.requireAdminPlayer(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);
    let state = null;
    e.app.runInTransaction((txApp) => {
      if (!s.previousResult(txApp, userId, idem, 'admin_reset')) {
        const wallet = s.ensureWallet(txApp, userId);
        const balance = wallet.getInt('balance');
        if (balance !== 0) {
          s.applyDelta(txApp, wallet, -balance, {
            reason: 'admin_reset',
            idempotencyKey: idem,
            result: { amount: -balance },
          });
        }
      }
      state = s.snapshot(txApp, userId);
    });
    return e.json(200, { state });
  },
  $apis.requireAuth('users'),
);
