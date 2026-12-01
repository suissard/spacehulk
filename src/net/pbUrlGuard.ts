/**
 * N6 — garde-fou de build (opt-in) : un build destiné à des joueurs distants ne doit
 * jamais embarquer une URL PocketBase locale (ex. `VITE_PB_URL=http://127.0.0.1:8091`
 * venu de `.env.local`). Chez eux, `localhost` désigne LEUR machine : comptes et
 * économie seraient silencieusement « hors ligne ».
 *
 * Utilisé par `vite.config.ts` (aucune dépendance navigateur).
 */

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1', '0.0.0.0']);

/** Vrai si l'URL vise la machine locale (localhost, 127.x, ::1, *.localhost). */
export function isLocalPbUrl(raw: string | undefined): boolean {
  const value = raw?.trim();
  if (!value) return false;
  // Pas de `URL` global ici : ce module est aussi typé pour Node sans lib DOM (vite.config.ts).
  const match = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?(\[[^\]]*\]|[^:/?#]+)/i.exec(value);
  if (!match) return false;
  const hostname = match[1].toLowerCase();
  return (
    LOCAL_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.localhost') ||
    /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(hostname)
  );
}

/** Vrai pour "1", "true" ou "yes" (insensible à la casse). */
export function isTruthyFlag(raw: string | undefined): boolean {
  return ['1', 'true', 'yes'].includes(
    String(raw ?? '')
      .trim()
      .toLowerCase(),
  );
}

/**
 * Message d'erreur si un build destiné à une mise en ligne publique vise un
 * PocketBase local, sinon `null`.
 *
 * Hébergement actuel 100 % local (front + PocketBase sur la même machine) :
 * `npm run build` accepte donc l'URL locale. Le contrôle n'est actif que si
 * `requirePublic` est vrai (`REQUIRE_PUBLIC_PB=1`, via `npm run build:public`).
 */
export function publicPbUrlError(
  pbUrl: string | undefined,
  requirePublic: string | undefined,
): string | null {
  if (!isTruthyFlag(requirePublic) || !isLocalPbUrl(pbUrl)) return null;
  return (
    `Build public refusé : VITE_PB_URL="${pbUrl}" vise la machine locale ` +
    `(probablement lu depuis .env.local). Chez un joueur distant, elle viserait sa ` +
    `propre machine. Définissez l'URL publique du serveur ` +
    `(VITE_PB_URL=https://… npm run build:public) ou videz-la pour un jeu sans compte.`
  );
}
