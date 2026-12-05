import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { startServerStatusMonitoring } from './net/serverStatus';

// Suivi de la joignabilité du serveur PocketBase (indicateur + accès aux fonctions en ligne).
startServerStatusMonitoring();

// Un chunk haché a disparu du serveur (nouveau déploiement pendant que l'onglet
// était ouvert, ou cache périmé) : sans ce filet, le chargement paresseux d'une
// route échoue et la page reste blanche. On propose un rechargement immédiat.
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const message =
    'Une nouvelle version de l’application est disponible. Recharge la page pour continuer.';
  if (window.confirm(message)) {
    window.location.reload();
  }
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);
