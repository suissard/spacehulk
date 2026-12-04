/**
 * Helpers des outils d'administration (requis depuis chaque handler de `admin.pb.js`,
 * le runtime goja isolant chaque handler).
 */

/** Collections réservées aux administrateurs du jeu. */
const DEV_COLLECTIONS = ['dev_maps', 'dev_segments', 'dev_sim_reports'];

/** Vrai si l'enregistrement d'authentification est un compte joueur au rôle admin. */
function isAdminRecord(auth) {
  if (!auth) return false;
  try {
    if (auth.collection().name !== 'users') return false;
  } catch {
    return false;
  }
  return String(auth.get('role') || '') === 'admin';
}

/**
 * Relit le rôle en base (et non depuis le jeton) : une révocation prend effet
 * immédiatement, même avec un jeton encore valide.
 */
function isAdminNow(app, auth) {
  if (!auth) return false;
  try {
    const fresh = app.findRecordById('users', auth.id);
    return isAdminRecord(fresh);
  } catch {
    return false;
  }
}

/** Lève une erreur 403 si la requête ne vient ni d'un superuser ni d'un admin. */
function requireAdmin(e) {
  if (e.hasSuperuserAuth()) return;
  if (!isAdminNow(e.app, e.auth)) {
    throw new ForbiddenError('Réservé aux administrateurs du jeu.');
  }
}

/** Vrai si le corps de la requête tente de définir le rôle. */
function bodyTouchesRole(e) {
  const b = e.requestInfo().body;
  return Boolean(b && typeof b === 'object' && Object.prototype.hasOwnProperty.call(b, 'role'));
}

/** Montant d'un paquet de crédits d'administration. */
const ADMIN_GRANT_AMOUNT = 10000;
/** Nombre maximal de paquets par requête. */
const ADMIN_GRANT_MAX_PACKS = 10;

/** Nombre de paquets demandé (entier borné, 1 par défaut). */
function grantPacksOf(body) {
  const n = Math.floor(Number(body && body.packs));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(ADMIN_GRANT_MAX_PACKS, n);
}

/**
 * Crédits d'administration : réservés à un compte joueur au rôle admin, toujours sur son
 * propre portefeuille (jamais celui d'un autre joueur).
 */
function requireAdminPlayer(e) {
  if (!e.auth || !isAdminNow(e.app, e.auth)) {
    throw new ForbiddenError('Réservé aux administrateurs du jeu.');
  }
  return e.auth.id;
}

module.exports = {
  DEV_COLLECTIONS,
  ADMIN_GRANT_AMOUNT,
  ADMIN_GRANT_MAX_PACKS,
  isAdminRecord,
  isAdminNow,
  requireAdmin,
  requireAdminPlayer,
  grantPacksOf,
  bodyTouchesRole,
};
