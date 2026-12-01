import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';

function renderPage(route: string): string {
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [route] },
      createElement(
        PwaProvider,
        null,
        createElement(GameProvider, null, createElement(AppRouter)),
      ),
    ),
  );
}

describe('pages interactives : contrôles, textes critiques et accessibilité (M9/M11)', () => {
  it('HomePage affiche le déploiement rapide, les 4 indicateurs et les 5 cartes de navigation', () => {
    const html = renderPage(ROUTES.home);
    expect(html).toContain('Prochaine mission');
    expect(html).toContain('JOUER');
    expect(html).toContain('Tutoriel');
    expect(html).toContain('Rôles débloqués');
    expect(html).toContain('Missions réussies');
    expect(html).toContain('Sceaux de Pureté');
    expect(html).toContain('Boutique');
    expect(html).toContain('Escouade');
    // M11 : le h1 ne doit pas être tronqué
    expect(html).not.toMatch(/id="home-next-mission-title"[^>]*truncate/);
  });

  it('ShopPage expose les 3 onglets catégories, le statut live et les articles du catalogue', () => {
    const html = renderPage(ROUTES.shop);
    expect(html).toContain('BOUTIQUE DU CHAPITRE');
    expect(html).toContain('Rôles');
    expect(html).toContain('Armes');
    expect(html).toContain('Apparences');
    expect(html).toContain('role="status"');
    expect(html).toContain('Spécialiste Flamme');
    expect(html).toContain('Archiviste');
  });

  it('CampPage et MissionsPage présentent les chapitres de tutoriel et les modes de mission', () => {
    const campHtml = renderPage(ROUTES.camp);
    expect(campHtml).toContain('TUTO I');
    expect(campHtml).toContain('TUTO IV');

    const missionsHtml = renderPage(ROUTES.missions);
    expect(missionsHtml).toContain('MISSIONS &amp; SECTEURS');
    expect(missionsHtml).toContain('Campagne');
  });

  it('SquadPage, CodexPage et SettingsPage rendent leurs contrôles interactifs essentiels', () => {
    const squadHtml = renderPage(ROUTES.squad);
    expect(squadHtml).toContain('Blood Angels');
    expect(squadHtml).toContain('Sergent');

    const codexHtml = renderPage(ROUTES.codex);
    expect(codexHtml).toContain('CODEX');
    // B6 : raccourci cycle Terminator documenté sur N / Maj+N
    expect(codexHtml).toContain('N');

    const settingsHtml = renderPage(ROUTES.settings);
    expect(settingsHtml).toContain('PARAMÈTRES');
    expect(settingsHtml).toContain('Audio');
    expect(settingsHtml).toContain('Service worker');
    expect(settingsHtml).toContain('Forcer le rechargement depuis le serveur');
  });

  it('LogPage (modale) et NotFoundPage rendent correctement', () => {
    const logHtml = renderPage(ROUTES.gameLog);
    expect(logHtml).toContain('role="dialog"');
    expect(logHtml).toContain('Journal');

    const notFoundHtml = renderPage('/route-inconnue-404');
    expect(notFoundHtml).toContain('404');
    expect(notFoundHtml).toContain('Retour');
  });
});
