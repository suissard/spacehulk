/// <reference path="../../pb_data/types.d.ts" />
/**
 * Helpers serveur de l'économie (CommonJS, runtime goja de PocketBase).
 *
 * Chargé via `require(`${__hooks}/lib/server.cjs`)` DANS chaque handler : les
 * handlers PocketBase s'exécutent dans des runtimes isolés et ne voient pas les
 * variables du fichier .pb.js qui les déclare.
 *
 * Toutes les fonctions qui écrivent reçoivent `txApp` : elles doivent être
 * appelées depuis `$app.runInTransaction`, qui sérialise les écritures SQLite
 * (aucune double dépense possible entre deux requêtes concurrentes).
 */
const rules = require(`${__hooks}/lib/economy.cjs`);

const MAX_ROWS = 10000;

function userIdOf(e) {
  const auth = e.auth;
  if (!auth || auth.collection().name !== 'users') {
    throw new UnauthorizedError('Connexion requise.');
  }
  return auth.id;
}

function body(e) {
  const b = e.requestInfo().body;
  return b && typeof b === 'object' ? b : {};
}

function idempotencyKeyOf(b) {
  const k = b.idempotencyKey;
  if (typeof k !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(k)) {
    throw new BadRequestError('Clé d’idempotence invalide.');
  }
  return k;
}

function findOne(app, collection, filter, params) {
  try {
    return app.findFirstRecordByFilter(collection, filter, params);
  } catch (_) {
    return null;
  }
}

function ensureWallet(txApp, userId) {
  const existing = findOne(txApp, 'wallets', 'user = {:u}', { u: userId });
  if (existing) return existing;
  const wallet = new Record(txApp.findCollectionByNameOrId('wallets'));
  wallet.set('user', userId);
  wallet.set('balance', 0);
  wallet.set('totalEarned', 0);
  wallet.set('legacyImported', false);
  txApp.save(wallet);
  return wallet;
}

function ownedItemIds(app, userId) {
  return app
    .findRecordsByFilter('inventory', 'user = {:u}', 'created', MAX_ROWS, 0, { u: userId })
    .map((r) => r.getString('itemId'));
}

/** Clés de missions gagnées ET validées par le serveur. */
function validatedMissionKeys(app, userId) {
  const runs = app.findRecordsByFilter(
    'mission_runs',
    "user = {:u} && status = 'completed'",
    '',
    MAX_ROWS,
    0,
    { u: userId },
  );
  const keys = {};
  for (const r of runs) keys[r.getString('missionKey')] = true;
  return Object.keys(keys);
}

function addInventory(txApp, userId, itemId, source) {
  const rec = new Record(txApp.findCollectionByNameOrId('inventory'));
  rec.set('user', userId);
  rec.set('itemId', itemId);
  rec.set('source', source);
  txApp.save(rec);
}

/** Applique `delta` au portefeuille et journalise l'opération. */
function applyDelta(txApp, wallet, delta, entry) {
  const balance = wallet.getInt('balance') + delta;
  if (balance < 0) throw new BadRequestError('Solde insuffisant.');
  wallet.set('balance', balance);
  if (delta > 0 && entry.reason !== 'booster_refund') {
    wallet.set('totalEarned', wallet.getInt('totalEarned') + delta);
  }
  txApp.save(wallet);
  const row = new Record(txApp.findCollectionByNameOrId('ledger'));
  row.set('user', wallet.getString('user'));
  row.set('delta', delta);
  row.set('balanceAfter', balance);
  row.set('reason', entry.reason);
  row.set('refId', entry.refId || '');
  row.set('idempotencyKey', entry.idempotencyKey || '');
  if (entry.result) row.set('result', entry.result);
  txApp.save(row);
}

/** Résultat déjà produit pour cette clé d'idempotence (requête rejouée), sinon null. */
function previousResult(app, userId, idempotencyKey) {
  const row = findOne(app, 'ledger', 'user = {:u} && idempotencyKey = {:k}', {
    u: userId,
    k: idempotencyKey,
  });
  if (!row) return null;
  try {
    // Champ JSON stocké en octets bruts côté Go : getString() renvoie le texte JSON.
    return JSON.parse(row.getString('result'));
  } catch (_) {
    return null;
  }
}

function snapshot(app, userId) {
  const wallet = findOne(app, 'wallets', 'user = {:u}', { u: userId });
  return {
    balance: wallet ? wallet.getInt('balance') : 0,
    totalEarned: wallet ? wallet.getInt('totalEarned') : 0,
    legacyImported: wallet ? wallet.getBool('legacyImported') : false,
    inventory: ownedItemIds(app, userId),
    validatedMissions: validatedMissionKeys(app, userId),
  };
}

/** Flottant uniforme [0, 1) issu du générateur cryptographique de PocketBase. */
function secureRandom() {
  const digits = $security.randomStringWithAlphabet(15, '0123456789');
  return Number(digits) / 1e15;
}

module.exports = {
  rules,
  userIdOf,
  body,
  idempotencyKeyOf,
  findOne,
  ensureWallet,
  ownedItemIds,
  validatedMissionKeys,
  addInventory,
  applyDelta,
  previousResult,
  snapshot,
  secureRandom,
};
