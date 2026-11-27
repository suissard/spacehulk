import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Le jeu est exposé sous https://<hôte>/spacehulk/ : les assets doivent être
  // demandés au même préfixe, sinon ils tombent sur l'application servie à la racine.
  base: '/spacehulk/',
  plugins: [react(), tailwindcss()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
