import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groupTimelineMilestones } from '../../components/unlockTimelineRailLayout';
import { buildUnlockTimeline } from '../../economy/unlockTimeline';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';

async function renderRoute(
  route: string,
  options: { unlockAllUi?: boolean } = {},
): Promise<string> {
  if (options.unlockAllUi) {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => (k === 'terranullius_unlock_all_ui_v1' ? '1' : null),
        setItem: () => {},
        removeItem: () => {},
      },
    });
  }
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Intégration Chronologie compacte (Accueil, /chronologie, Équipe, Contrats)', () => {
  it('HomePage affiche la barre compacte sans panneau ni titre et le lien discret vers /chronologie', async () => {
    const grouped = groupTimelineMilestones(buildUnlockTimeline({ completedContracts: 0 }));
    let upcomingShown = 0;
    const expectedMilestones = grouped.filter((m) => {
      if (m.requiredContracts <= 0) return true;
      upcomingShown += 1;
      return upcomingShown <= 4;
    }).length;

    const earlyHtml = await renderRoute(ROUTES.home);
    expect(earlyHtml).not.toContain('aria-label="Chronologie des déblocages"');

    const html = await renderRoute(ROUTES.home, { unlockAllUi: true });
    expect(html).toContain('aria-label="Chronologie des déblocages"');
    expect(html).toContain(`href="${ROUTES.timeline}"`);
    expect(html).toContain('>Chronologie</a>');
    expect(html).not.toContain('Prochains déblocages');
    expect(html).not.toContain('Vous êtes ici');

    const section =
      html.split('aria-label="Chronologie des déblocages"')[1]?.split('</section>')[0] ?? '';
    const nodeButtons = section.match(/data-milestone-node="/g) ?? [];
    expect(nodeButtons).toHaveLength(expectedMilestones);
  });

  it('TimelinePage (/chronologie) affiche le rail en tête et la liste détaillée repliée', async () => {
    const allItems = buildUnlockTimeline({ completedContracts: 0 });
    const expectedMilestones = groupTimelineMilestones(allItems).length;
    expect(allItems).toHaveLength(65);
    expect(expectedMilestones).toBe(19);

    const html = await renderRoute(ROUTES.timeline);
    expect(html).toContain('CHRONOLOGIE DE DÉBLOCAGE');
    expect(html).toContain('aria-label="Chronologie de déblocage par paliers"');
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
    expect(html).toContain(`Liste détaillée (${expectedMilestones} paliers · ${allItems.length} éléments)`);
    expect(html).not.toContain('Filtrer par état');

    const railHtml = html.split('class="sh-timeline-rail')[1]?.split('</ul>')[0] ?? '';
    const nodeButtons = railHtml.match(/data-milestone-node="/g) ?? [];
    expect(nodeButtons).toHaveLength(expectedMilestones);
  });

  it('SquadPage et MissionsPage renvoient vers la chronologie sans dupliquer le texte Prochain rôle débloqué', async () => {
    const squadHtml = await renderRoute(ROUTES.squad);
    expect(squadHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(squadHtml).not.toContain('Prochain rôle débloqué');

    const missionsHtml = await renderRoute(ROUTES.missions);
    expect(missionsHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(missionsHtml).toContain('Chronologie des déblocages');
  });
});
