import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import { App } from './App';
import { startServerStatusMonitoring } from './net/serverStatus';

// Suivi de la joignabilité du serveur PocketBase (indicateur + accès aux fonctions en ligne).
startServerStatusMonitoring();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
