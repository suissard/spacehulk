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

module.exports = { DEV_COLLECTIONS, isAdminRecord, isAdminNow, requireAdmin, bodyTouchesRole };
