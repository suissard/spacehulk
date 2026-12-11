import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';

async function renderPage(route: string): Promise<string> {
  const tree = createElement(
    MemoryRouter,
    { initialEntries: [route] },
    createElement(
      PwaProvider,
      null,
      createElement(GameProvider, null, createElement(AppRouter)),
    ),
  );
  const stream = await renderToReadableStream(tree);
  await stream.allReady;
  return renderToStaticMarkup(tree);
}

describe('pages interactives : contrôles, textes critiques et accessibilité (M9/M11)', () => {
  it('HomePage affiche le déploiement rapide, les 4 indicateurs et les 5 cartes de navigation', async () => {
    const html = await renderPage(ROUTES.home);
    expect(html).toContain('Prochain contrat');
    expect(html).toContain('JOUER');
    expect(html).toContain('Formation');
    expect(html).toContain('Équipements');
    expect(html).toContain('Contrats remplis');
    expect(html).toContain('Crédits de Salvage');
    expect(html).toContain('Escouade');
    expect(html).toContain('Atelier');
    expect(html).not.toContain('Comptoir');
    // M11 : le h1 ne doit pas être tronqué
    expect(html).not.toMatch(/id="home-next-mission-title"[^>]*truncate/);
  });

  it('WorkshopPage (Atelier) ne propose que l’apparence : finitions et consortiums, sans armures ni dotations', async () => {
    const html = await renderPage(ROUTES.workshop);
    expect(html).toContain('ATELIER DES LIVRÉES');
    expect(html).toContain('Finitions');
    expect(html).toContain('Consortiums');
    expect(html).not.toContain('<span>Armures</span>');
    expect(html).not.toContain('<span>Dotations</span>');
    expect(html).not.toContain('data-kit-card=');
    expect(html).not.toContain('data-armor-shop-card=');
    expect(html).toContain('role="status"');
    expect(html).toContain('dans l’Escouade');
    expect(html).toContain('Livrée par Ferrailleur');
  });

  it('CampPage et MissionsPage présentent les chapitres de tutoriel et les modes de contrat', async () => {
    const campHtml = await renderPage(ROUTES.camp);
    expect(campHtml).toContain('TUTO I');
    expect(campHtml).toContain('TUTO IV');

    const missionsHtml = await renderPage(ROUTES.missions);
    expect(missionsHtml).toContain('CONTRATS &amp; ÉPAVES');
    expect(missionsHtml).toContain('Contrats');
  });

  it('SquadPage, CodexPage et SettingsPage rendent leurs contrôles interactifs essentiels', async () => {
    const squadHtml = await renderPage(ROUTES.squad);
    expect(squadHtml).toContain('Consortium Fer-Rouille');
    expect(squadHtml).toContain('Chef d&#x27;équipe');

    const codexHtml = await renderPage(ROUTES.codex);
    expect(codexHtml).toContain('MANUEL');
    // B6 : raccourci cycle Ferrailleur documenté sur N / Maj+N
    expect(codexHtml).toContain('N');

    const settingsHtml = await renderPage(ROUTES.settings);
    expect(settingsHtml).toContain('PARAMÈTRES');
    expect(settingsHtml).toContain('Audio');
    expect(settingsHtml).toContain('Cache hors-ligne');
    expect(settingsHtml).toContain('Forcer le rechargement depuis le serveur');
    expect(settingsHtml).toContain('Sélecteur calibré par catalogue de seeds');
  });

  it('LogPage (modale) et NotFoundPage rendent correctement', async () => {
    const logHtml = await renderPage(ROUTES.gameLog);
    expect(logHtml).toContain('role="dialog"');
    expect(logHtml).toContain('Journal');

    const notFoundHtml = await renderPage('/route-inconnue-404');
    expect(notFoundHtml).toContain('404');
    expect(notFoundHtml).toContain('Retour');
  });
});
