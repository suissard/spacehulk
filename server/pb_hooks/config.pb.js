/// <reference path="../pb_data/types.d.ts" />
/**
 * B4 — Configuration runtime au démarrage via variables d'environnement :
 *
 * - Reverse proxy (rate limiting fiable) :
 *     PB_TRUSTED_PROXY_HEADERS   Liste séparée par virgules (ex. "X-Forwarded-For",
 *                                "CF-Connecting-IP"). Vide/absente => désactivé ([])
 *                                pour ne pas accepter un en-tête usurpable en direct.
 *     PB_TRUSTED_PROXY_LEFTMOST  "1" ou "true" (défaut : false).
 *
 * - Métadonnées applicatives (surcharges optionnelles des valeurs de migration) :
 *     PB_APP_NAME, PB_APP_URL, PB_SENDER_NAME, PB_SENDER_ADDRESS
 *
 * - SMTP (désactivé par défaut ; identifiants fournis par le propriétaire) :
 *     PB_SMTP_ENABLED ("1"/"true" ou "0"/"false"), PB_SMTP_HOST, PB_SMTP_PORT,
 *     PB_SMTP_USERNAME, PB_SMTP_PASSWORD, PB_SMTP_AUTH_METHOD, PB_SMTP_TLS,
 *     PB_SMTP_LOCAL_NAME
 *
 * Voir docs/backend-pocketbase.md.
 */
$app.onServe().bindFunc((e) => {
  const isTrue = (v) => {
    const s = String(v || '')
      .trim()
      .toLowerCase();
    return s === '1' || s === 'true' || s === 'yes';
  };
  const isFalse = (v) => {
    const s = String(v || '')
      .trim()
      .toLowerCase();
    return s === '0' || s === 'false' || s === 'no';
  };
  const arraysEqual = (a, b) => {
    const la = Array.isArray(a) ? a : [];
    const lb = Array.isArray(b) ? b : [];
    if (la.length !== lb.length) return false;
    for (let i = 0; i < la.length; i += 1) {
      if (la[i] !== lb[i]) return false;
    }
    return true;
  };

  const settings = e.app.settings();
  let dirty = false;

  // 1. TrustedProxy : désactivé par défaut ([]), activé uniquement si PB_TRUSTED_PROXY_HEADERS est défini.
  const rawHeaders = String($os.getenv('PB_TRUSTED_PROXY_HEADERS') || '');
  const desiredHeaders = rawHeaders
    .split(',')
    .map((h) => h.trim())
    .filter((h) => h.length > 0);
  const desiredLeftmost = desiredHeaders.length > 0 && isTrue($os.getenv('PB_TRUSTED_PROXY_LEFTMOST'));

  if (!arraysEqual(settings.trustedProxy.headers, desiredHeaders)) {
    settings.trustedProxy.headers = desiredHeaders;
    dirty = true;
  }
  if (Boolean(settings.trustedProxy.useLeftmostIP) !== desiredLeftmost) {
    settings.trustedProxy.useLeftmostIP = desiredLeftmost;
    dirty = true;
  }

  // 2. Métadonnées applicatives (surcharges explicites si fournies).
  const metaOverrides = [
    ['appName', 'PB_APP_NAME'],
    ['appURL', 'PB_APP_URL'],
    ['senderName', 'PB_SENDER_NAME'],
    ['senderAddress', 'PB_SENDER_ADDRESS'],
  ];
  for (const [field, envName] of metaOverrides) {
    const val = String($os.getenv(envName) || '').trim();
    if (val && settings.meta[field] !== val) {
      settings.meta[field] = val;
      dirty = true;
    }
  }

  // 3. SMTP : configurable par variables d'environnement (jamais activé sans hôte).
  const rawSmtpEnabled = String($os.getenv('PB_SMTP_ENABLED') || '').trim();
  if (isTrue(rawSmtpEnabled)) {
    const host = String($os.getenv('PB_SMTP_HOST') || '').trim();
    if (!host) {
      e.app
        .logger()
        .warn('PB_SMTP_ENABLED est actif mais PB_SMTP_HOST est vide : SMTP reste désactivé.');
    } else {
      const portRaw = parseInt(String($os.getenv('PB_SMTP_PORT') || '587'), 10);
      const port = Number.isFinite(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 587;
      const username = String($os.getenv('PB_SMTP_USERNAME') || '');
      const password = String($os.getenv('PB_SMTP_PASSWORD') || '');
      const authMethod = String($os.getenv('PB_SMTP_AUTH_METHOD') || 'PLAIN').trim() || 'PLAIN';
      const tls = isTrue($os.getenv('PB_SMTP_TLS'));
      const localName = String($os.getenv('PB_SMTP_LOCAL_NAME') || '').trim();

      if (
        !settings.smtp.enabled ||
        settings.smtp.host !== host ||
        settings.smtp.port !== port ||
        settings.smtp.username !== username ||
        settings.smtp.password !== password ||
        settings.smtp.authMethod !== authMethod ||
        Boolean(settings.smtp.tls) !== tls ||
        settings.smtp.localName !== localName
      ) {
        settings.smtp.enabled = true;
        settings.smtp.host = host;
        settings.smtp.port = port;
        settings.smtp.username = username;
        settings.smtp.password = password;
        settings.smtp.authMethod = authMethod;
        settings.smtp.tls = tls;
        settings.smtp.localName = localName;
        dirty = true;
      }
    }
  } else if (isFalse(rawSmtpEnabled) && settings.smtp.enabled) {
    settings.smtp.enabled = false;
    dirty = true;
  }

  if (dirty) {
    e.app.save(settings);
  }

  return e.next();
});
