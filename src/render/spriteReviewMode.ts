/**
 * Détecte le paramètre d'URL `?sprites=1` activant la planche de contrôle visuelle des sprites.
 * Sans effet dès que le paramètre est absent ou différent de `'1'`.
 */
export function isSpriteReviewEnabled(search?: string): boolean {
  const raw =
    search !== undefined
      ? search
      : typeof window !== 'undefined'
        ? window.location.search
        : '';
  if (!raw) return false;
  try {
    return new URLSearchParams(raw).get('sprites') === '1';
  } catch {
    return false;
  }
}

/** Retourne l'URL courante sans le paramètre `sprites` pour revenir au jeu. */
export function buildExitSpriteReviewHref(href?: string): string {
  const raw = href !== undefined ? href : typeof window !== 'undefined' ? window.location.href : '/';
  try {
    const url = new URL(raw, 'http://localhost');
    url.searchParams.delete('sprites');
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return '/';
  }
}
