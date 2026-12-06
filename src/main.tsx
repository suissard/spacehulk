import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { AppErrorBoundary } from './components/AppErrorBoundary';
import { PreloadErrorDialog } from './components/PreloadErrorDialog';
import { startServerStatusMonitoring } from './net/serverStatus';
import { attachPreloadErrorListener } from './pwa/preloadErrorBus';

// Suivi de la joignabilité du serveur PocketBase (indicateur + accès aux fonctions en ligne).
startServerStatusMonitoring();

// Un chunk haché a disparu du serveur (nouveau déploiement pendant que l'onglet
// était ouvert, ou cache périmé) : sans ce filet, le chargement paresseux d'une
// route échoue et la page reste blanche. On propose un rechargement via modale.
attachPreloadErrorListener();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
      <PreloadErrorDialog />
    </>
  </StrictMode>,
);
