/** Préfixe des caches Workbox appartenant à l'application Terra Nullius. */
export const APP_CACHE_PREFIX = 'terranullius';

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractPathname(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  // URL absolue : extraire le chemin après scheme://host
  const schemeMatch = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^/]+(\/[^?#]*)?/.exec(trimmed);
  if (schemeMatch) {
    return schemeMatch[1] ?? '/';
  }
  // Chemin relatif : retirer query / hash
  return trimmed.split(/[?#]/, 1)[0] ?? '';
}

/**
 * Construit la `navigateFallbackDenylist` Workbox à partir de `base` (ex. `/terra-nullius/`)
 * et de l'URL PocketBase optionnelle (`VITE_PB_URL`) afin qu'aucune route API ou admin
 * ne soit interceptée par `index.html`, y compris sous préfixe partagé.
 */
export function buildNavigateFallbackDenylist(base: string, pbUrl?: string): RegExp[] {
  const patterns: RegExp[] = [/^\/api\//, /^\/_\//];
  const seen = new Set(patterns.map((re) => re.source));

  const addPrefix = (prefix: string) => {
    const clean = prefix.replace(/^\/+|\/+$/g, '');
    if (!clean) return;
    const source = `^\\/${escapeRegExp(clean)}\\/`;
    if (!seen.has(source)) {
      seen.add(source);
      patterns.push(new RegExp(source));
    }
  };

  const cleanBase = base.trim().replace(/^\/+|\/+$/g, '');
  if (cleanBase) {
    addPrefix(`${cleanBase}/api`);
    addPrefix(`${cleanBase}/_`);
  }

  if (pbUrl && pbUrl.trim()) {
    const pathname = extractPathname(pbUrl);
    if (pathname && pathname !== '/') {
      addPrefix(pathname);
      addPrefix(`${pathname}/api`);
      addPrefix(`${pathname}/_`);
    }
  }

  return patterns;
}
