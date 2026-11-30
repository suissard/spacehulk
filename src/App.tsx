import { BrowserRouter } from 'react-router-dom';
import { ButtonTooltips } from './components/ButtonTooltips';
import { GameProvider } from './hooks/useGame';
import { PwaProvider } from './pwa/usePwa';
import { AppRouter } from './router/AppRouter';
import { normalizeRouterBasename } from './router/routes';

export function App() {
  const basename = normalizeRouterBasename(import.meta.env?.BASE_URL);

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
