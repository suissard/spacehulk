import { describe, expect, it } from 'vitest';
import { isLocalPbUrl, publicPbUrlError } from '../pbUrlGuard';

describe('garde-fou VITE_PB_URL de production (N6)', () => {
  it('détecte les URL locales', () => {
    for (const url of [
      'http://127.0.0.1:8091',
      'http://localhost:8090',
      'https://LOCALHOST',
      'http://[::1]:8091',
      'http://127.0.1.5',
      'http://pb.localhost',
      'http://0.0.0.0:8091',
    ]) {
      expect(isLocalPbUrl(url), url).toBe(true);
    }
  });

  it('accepte les URL publiques, vides ou invalides', () => {
    for (const url of [
      'https://api.example.org',
      'https://example.org/pb',
      '',
      '   ',
      undefined,
      'pas une url',
    ]) {
      expect(isLocalPbUrl(url), String(url)).toBe(false);
    }
  });

  it('hébergement local par défaut : URL locale acceptée sans REQUIRE_PUBLIC_PB', () => {
    expect(publicPbUrlError('http://127.0.0.1:8091', undefined)).toBeNull();
    expect(publicPbUrlError('http://127.0.0.1:8091', '0')).toBeNull();
  });

  it('build public : URL locale refusée, URL publique ou vide acceptée', () => {
    expect(publicPbUrlError('http://127.0.0.1:8091', '1')).toContain('Build public refusé');
    expect(publicPbUrlError('http://localhost:8090', 'true')).not.toBeNull();
    expect(publicPbUrlError('https://api.example.org', '1')).toBeNull();
    expect(publicPbUrlError(undefined, '1')).toBeNull();
  });
});
