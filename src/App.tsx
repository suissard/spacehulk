import { Suspense, lazy } from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ButtonTooltips } from './components/ButtonTooltips';
import { GameProvider } from './hooks/useGame';
import { PwaProvider } from './pwa/usePwa';
import { isSpriteReviewEnabled } from './render/spriteReviewMode';
import { AppRouter } from './router/AppRouter';
import { normalizeRouterBasename } from './router/routes';

const LazySpriteReviewPage = lazy(() =>
  import('./pages/SpriteReviewPage').then((m) => ({ default: m.SpriteReviewPage })),
);

export function App() {
  const basename = normalizeRouterBasename(import.meta.env?.BASE_URL);

  if (isSpriteReviewEnabled()) {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#08090a] text-slate-300 p-6 font-mono text-sm">
            Chargement de la planche de contrôle des sprites…
          </div>
        }
      >
        <LazySpriteReviewPage />
      </Suspense>
    );
  }

  return (
    <BrowserRouter basename={basename}>
      <PwaProvider>
        <GameProvider>
          <AppRouter />
          <ButtonTooltips />
        </GameProvider>
      </PwaProvider>
    </BrowserRouter>
  );
}

export default App;
