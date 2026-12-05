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

/**
 * Préfixe la clé d'idempotence par son motif pour isoler les routes partageant
 * `ledger.idempotencyKey` (max 64 caractères, index unique `(user, idempotencyKey)`).
 * Hache en SHA-256 (`h:<62 hex>`) lorsque `<reason>:<key>` dépasse 64 caractères.
 */
function scopedIdempotencyKey(reason, key) {
  if (!key) return '';
  const raw = reason ? `${reason}:${key}` : key;
  if (raw.length <= 64) return raw;
  return `h:${$security.sha256(raw).slice(0, 62)}`;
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
  const rows = arrayOf(new DynamicModel({ itemId: '' }));
  app
    .db()
    .newQuery('SELECT itemId FROM inventory WHERE user = {:u} ORDER BY created ASC')
    .bind({ u: userId })
    .all(rows);
  return rows.map((r) => r.itemId);
}

/** Clés de missions gagnées ET validées par le serveur (SQL ciblé, sans chargement massif). */
function validatedMissionKeys(app, userId) {
  const rows = arrayOf(new DynamicModel({ missionKey: '' }));
  app
    .db()
    .newQuery(
      "SELECT DISTINCT missionKey FROM mission_runs WHERE user = {:u} AND status = 'completed'",
    )
    .bind({ u: userId })
    .all(rows);
  return rows.map((r) => r.missionKey);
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
  // Remboursements et crédits d'administration ne comptent pas comme gains de jeu.
  if (delta > 0 && entry.reason !== 'booster_refund' && entry.reason !== 'admin_grant') {
    wallet.set('totalEarned', wallet.getInt('totalEarned') + delta);
  }
  txApp.save(wallet);
  const row = new Record(txApp.findCollectionByNameOrId('ledger'));
  row.set('user', wallet.getString('user'));
  row.set('delta', delta);
  row.set('balanceAfter', balance);
  row.set('reason', entry.reason);
  row.set('refId', entry.refId || '');
  row.set(
    'idempotencyKey',
    entry.idempotencyKey ? scopedIdempotencyKey(entry.reason, entry.idempotencyKey) : '',
  );
  if (entry.result) row.set('result', entry.result);
  txApp.save(row);
}

/** Résultat déjà produit pour cette clé d'idempotence et ce motif (requête rejouée), sinon null. */
function previousResult(app, userId, idempotencyKey, reason) {
  const scoped = reason ? scopedIdempotencyKey(reason, idempotencyKey) : idempotencyKey;
  const row = reason
    ? findOne(
        app,
        'ledger',
        'user = {:u} && reason = {:r} && (idempotencyKey = {:s} || idempotencyKey = {:k})',
        { u: userId, r: reason, s: scoped, k: idempotencyKey },
      )
    : findOne(app, 'ledger', 'user = {:u} && idempotencyKey = {:k}', {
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

/** Lit un champ JSON d'enregistrement (stocké en octets bruts côté Go), sinon null. */
function jsonField(record, name) {
  try {
    const raw = record.getString(name);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

/** Stock de dotations du portefeuille (assaini). */
function kitStockOf(wallet) {
  return rules.sanitizeKitStock(wallet ? jsonField(wallet, 'kits') : null);
}

/** Stock d'armures consommables du portefeuille (stocké sous `armor:*` dans `wallet.kits`). */
function armorStockOf(wallet) {
  return rules.sanitizeArmorStock(wallet ? jsonField(wallet, 'kits') : null);
}

function saveKitStock(txApp, wallet, stock) {
  const merged = Object.assign(
    {},
    rules.sanitizeKitStock(stock),
    rules.armorStockToStorageEntries(armorStockOf(wallet)),
  );
  wallet.set('kits', merged);
  txApp.save(wallet);
}

function saveArmorStock(txApp, wallet, armors) {
  const merged = Object.assign(
    {},
    kitStockOf(wallet),
    rules.armorStockToStorageEntries(rules.sanitizeArmorStock(armors)),
  );
  wallet.set('kits', merged);
  txApp.save(wallet);
}

/**
 * Clôture les dotations d'un contrat : rend celles des survivants au stock,
 * les autres sont perdues. Renvoie le bilan `{ returned, lost }`.
 */
function settleRunKits(txApp, userId, run, survivors, salvagersAlive) {
  const settlement = rules.settleKits(jsonField(run, 'kits'), survivors, salvagersAlive);
  if (settlement.returned.length > 0) {
    const wallet = ensureWallet(txApp, userId);
    saveKitStock(txApp, wallet, rules.depositKits(kitStockOf(wallet), settlement.returned));
  }
  return settlement;
}

/**
 * Clôture les armures consommables d'un contrat : rend celles des survivants au stock,
 * les autres sont perdues.
 */
function settleRunArmors(txApp, userId, run, survivingArmors, salvagersAlive) {
  const settlement = rules.settleArmors(jsonField(run, 'kits'), survivingArmors, salvagersAlive);
  if (settlement.returned.length > 0) {
    const wallet = ensureWallet(txApp, userId);
    saveArmorStock(txApp, wallet, rules.depositArmors(armorStockOf(wallet), settlement.returned));
  }
  return settlement;
}

function snapshot(app, userId) {
  const wallet = findOne(app, 'wallets', 'user = {:u}', { u: userId });
  return {
    kits: kitStockOf(wallet),
    armors: armorStockOf(wallet),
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
  scopedIdempotencyKey,
  findOne,
  ensureWallet,
  ownedItemIds,
  validatedMissionKeys,
  addInventory,
  applyDelta,
  previousResult,
  jsonField,
  kitStockOf,
  armorStockOf,
  saveKitStock,
  saveArmorStock,
  settleRunKits,
  settleRunArmors,
  snapshot,
  secureRandom,
};
