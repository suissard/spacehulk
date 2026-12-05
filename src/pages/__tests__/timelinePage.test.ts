import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { buildUnlockTimeline } from '../../economy/unlockTimeline';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';

function renderRoute(route: string): string {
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

describe('Intégration Chronologie (Accueil, /chronologie, Équipe, Contrats)', () => {
  it('HomePage affiche la section compacte de 6 prochains déblocages et le lien vers /chronologie', () => {
    const html = renderRoute(ROUTES.home);
    expect(html).toContain('Prochains déblocages');
    expect(html).toContain('Voir toute la chronologie');
    expect(html).toContain(`href="${ROUTES.timeline}"`);
    const timelineSection = html.split('id="home-timeline-title"')[1]?.split('</section>')[0] ?? '';
    const cardButtons = timelineSection.match(/<button\b/g) ?? [];
    expect(cardButtons).toHaveLength(6);
  });

  it('TimelinePage (/chronologie) affiche les 65 objets du catalogue, les filtres et le compteur', () => {
    const expectedCount = buildUnlockTimeline({ completedContracts: 0 }).length;
    expect(expectedCount).toBe(65);

    const html = renderRoute(ROUTES.timeline);
    expect(html).toContain('CHRONOLOGIE DE DÉBLOCAGE');
    expect(html).toContain('Contrats remplis');
    expect(html).toContain(`Frise du matériel (${expectedCount})`);
    expect(html).toContain('aria-label="Chronologie de déblocage du matériel"');
    expect(html).toContain('Filtrer par état');
    expect(html).toContain('Filtrer par catégorie');

    const railHtml = html.split('class="sh-timeline-rail')[1]?.split('</ul>')[0] ?? '';
    const cardButtons = railHtml.match(/<button\b/g) ?? [];
    expect(cardButtons).toHaveLength(expectedCount);
  });

  it('SquadPage et MissionsPage renvoient vers la chronologie sans dupliquer le texte Prochain rôle débloqué', () => {
    const squadHtml = renderRoute(ROUTES.squad);
    expect(squadHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(squadHtml).not.toContain('Prochain rôle débloqué');

    const missionsHtml = renderRoute(ROUTES.missions);
    expect(missionsHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(missionsHtml).toContain('Chronologie des déblocages');
  });
});
