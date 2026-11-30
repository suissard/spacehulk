import PocketBase from 'pocketbase';

/**
 * Client PocketBase partagé. `null` quand `VITE_PB_URL` n'est pas défini :
 * le jeu tourne alors en mode 100 % local, sans compte ni synchronisation.
 */
function createClient(): PocketBase | null {
  const url = (import.meta.env.VITE_PB_URL as string | undefined)?.trim();
  if (!url || typeof window === 'undefined') return null;
  const client = new PocketBase(url);
  // Les composants React peuvent relancer la même requête : on désactive
  // l'annulation automatique du SDK pour éviter des erreurs « autocancelled ».
  client.autoCancellation(false);
  return client;
}

export const pb: PocketBase | null = createClient();

export function isBackendEnabled(): boolean {
  return pb !== null;
}
