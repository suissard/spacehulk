/**
 * Chargement tolérant aux pannes de `seed_catalog.json` côté navigateur.
 * Un fichier absent (404 / repli HTML SPA), corrompu ou périmé renvoie simplement `null`
 * (ou le JSON brut pour diagnostic de péremption), sans jamais bloquer le jeu.
 */
import type { SeedCatalog } from '../game/seedCatalog';

let cachedCatalogPromise: Promise<SeedCatalog | unknown | null> | null = null;

export function getDefaultSeedCatalogUrl(): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}seed_catalog.json`;
}

export async function fetchSeedCatalog(
  url: string = getDefaultSeedCatalogUrl(),
  fetchImpl: typeof fetch | undefined = typeof fetch === 'function' ? fetch : undefined,
): Promise<SeedCatalog | unknown | null> {
  if (!fetchImpl) return null;
  try {
    const res = await fetchImpl(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || text.trim().startsWith('<')) return null;
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

export function loadSeedCatalogCached(): Promise<SeedCatalog | unknown | null> {
  if (!cachedCatalogPromise) {
    cachedCatalogPromise = fetchSeedCatalog();
  }
  return cachedCatalogPromise;
}

export function resetSeedCatalogCacheForTests(): void {
  cachedCatalogPromise = null;
}
