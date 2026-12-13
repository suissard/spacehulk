import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { groupTimelineMilestones } from '../../components/unlockTimelineRailLayout';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getProceduralProgressKey,
  getTutorialProgressKey,
  recordMissionVictory,
} from '../../domain/progression';
import { KIT_CATALOG } from '../../economy/kits';
import { buildUnlockTimeline, formatContractsLabel } from '../../economy/unlockTimeline';
import { ARMOR_ORDER } from '../../game/armors';
import { SHOP_CATALOG } from '../../game/shop';
import { ROLE_UNLOCK_SCHEDULE } from '../../game/unlocks';
import { MELEE_WEAPONS_CATALOG, RANGED_WEAPONS } from '../../game/weapons';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';
import { UNLOCK_ALL_UI_KEY } from '../../utils/preferences';

function stubStorage(entries: Record<string, string>) {
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => (key in entries ? entries[key] : null),
      setItem: (key: string, value: string) => {
        entries[key] = value;
      },
      removeItem: (key: string) => {
        delete entries[key];
      },
    },
  });
}

function makeProgressionJson(options: { contracts?: number; tutorials?: readonly string[] }): string {
  let prog = createEmptyProgression();
  for (const tutoId of options.tutorials ?? []) {
    prog = recordMissionVictory(prog, {
      missionKey: getTutorialProgressKey(tutoId),
      turns: 3,
      kills: 1,
      salvagersAlive: 2,
      completedAt: '2026-12-10T10:00:00Z',
    });
  }
  const contracts = options.contracts ?? 0;
  for (let i = 1; i <= contracts; i += 1) {
    prog = recordMissionVictory(prog, {
      missionKey: getProceduralProgressKey(i),
      missionNumber: i,
      turns: 5,
      kills: 4,
      salvagersAlive: 5,
      completedAt: '2026-12-10T10:00:00Z',
    });
  }
  return JSON.stringify(prog);
}

async function renderRoute(
  route: string,
  storageEntries?: Record<string, string>,
): Promise<string> {
  if (storageEntries) {
    stubStorage(storageEntries);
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

function escapeReactHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Intégration Chronologie compacte (Accueil, /chronologie, Équipe, Contrats)', () => {
  it('HomePage masque la frise et les ressources à progression nulle (état verrouillé)', async () => {
    const html = await renderRoute(ROUTES.home);
    expect(html).not.toContain('aria-label="Chronologie des déblocages"');
    expect(html).not.toContain('>Chronologie</a>');
    expect(html).not.toContain('aria-label="Ressources par rareté"');
    expect(html).toContain('🔒 Escouade');
    expect(html).not.toContain('Atelier');
  });

  it('HomePage affiche la barre compacte et la fenêtre glissante dès 1 formation ou 1 contrat', async () => {
    // Palier 1 : 1 module de formation débloque Escouade + frise d'accueil, sans débloquer Atelier
    const tutoHtml = await renderRoute(ROUTES.home, {
      [PROGRESSION_STORAGE_KEY]: makeProgressionJson({ tutorials: ['tuto1'] }),
    });
    expect(tutoHtml).toContain('aria-label="Chronologie des déblocages"');
    expect(tutoHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(tutoHtml).toContain('>Chronologie</a>');
    expect(tutoHtml).not.toContain('Prochains déblocages');
    expect(tutoHtml).not.toContain('Vous êtes ici');
    expect(tutoHtml).not.toContain('🔒 Escouade');
    expect(tutoHtml).not.toContain('Atelier');

    const tutoSection =
      tutoHtml.split('aria-label="Chronologie des déblocages"')[1]?.split('</section>')[0] ?? '';
    const tutoNodes = tutoSection.match(/data-milestone-node="/g) ?? [];
    // À 0 contrat : palier 0 (acquis) + 4 prochains paliers (1, 2, 3, 4) = 5 nœuds uniques
    expect(tutoNodes).toHaveLength(5);
    for (const threshold of [0, 1, 2, 3, 4]) {
      expect(tutoSection.match(new RegExp(`data-milestone-node="${threshold}"`, 'g'))).toHaveLength(1);
    }
    expect(tutoSection).not.toContain('data-milestone-node="5"');

    // À 1 contrat rempli : paliers 0 et 1 acquis + 4 prochains (2, 3, 4, 5), Atelier débloqué
    const contractHtml = await renderRoute(ROUTES.home, {
      [PROGRESSION_STORAGE_KEY]: makeProgressionJson({ contracts: 1 }),
    });
    expect(contractHtml).not.toContain('🔒 Atelier');
    const contractSection =
      contractHtml.split('aria-label="Chronologie des déblocages"')[1]?.split('</section>')[0] ?? '';
    expect(contractSection.match(/data-milestone-node="/g) ?? []).toHaveLength(6);
    for (const threshold of [0, 1, 2, 3, 4, 5]) {
      expect(contractSection.match(new RegExp(`data-milestone-node="${threshold}"`, 'g'))).toHaveLength(1);
    }
  });

  it('HomePage affiche frise, ressources et tuiles débloquées avec unlockAllUi malgré une progression nulle', async () => {
    const html = await renderRoute(ROUTES.home, { [UNLOCK_ALL_UI_KEY]: '1' });
    expect(html).toContain('aria-label="Chronologie des déblocages"');
    expect(html).toContain(`href="${ROUTES.timeline}"`);
    expect(html).toContain('>Chronologie</a>');
    expect(html).toContain('aria-label="Ressources par rareté"');
    expect(html).not.toContain('🔒 Escouade');
    expect(html).not.toContain('🔒 Atelier');

    const section =
      html.split('aria-label="Chronologie des déblocages"')[1]?.split('</section>')[0] ?? '';
    expect(section.match(/data-milestone-node="/g) ?? []).toHaveLength(5);
  });

  it('TimelinePage (/chronologie) rend exactement chaque palier calculé une seule fois sans doublon ni oubli', async () => {
    const allItems = buildUnlockTimeline({ completedContracts: 0 });
    const milestones = groupTimelineMilestones(allItems);

    const html = await renderRoute(ROUTES.timeline);
    expect(html).toContain('CHRONOLOGIE DE DÉBLOCAGE');
    expect(html).toContain('aria-label="Chronologie de déblocage par paliers"');
    expect(html).toContain('<details');
    expect(html).not.toContain('<details open');
    expect(html).toContain(`Liste détaillée (${milestones.length} paliers · ${allItems.length} éléments)`);
    expect(html).not.toContain('Filtrer par état');

    const railHtml = html.split('class="sh-timeline-rail')[1]?.split('</ul>')[0] ?? '';
    const nodeButtons = railHtml.match(/data-milestone-node="/g) ?? [];
    expect(nodeButtons).toHaveLength(milestones.length);

    for (const milestone of milestones) {
      const nodeMatches = railHtml.match(
        new RegExp(`data-milestone-node="${milestone.requiredContracts}"`, 'g'),
      );
      expect(nodeMatches).toHaveLength(1);
      expect(html).toContain(formatContractsLabel(milestone.requiredContracts));
      for (const item of milestone.items) {
        expect(html).toContain(escapeReactHtml(item.name));
      }
    }
  });

  it('TimelinePage (/chronologie) reflète les paliers conditionnés (Tuto IV anticipé vs contrats remplis)', async () => {
    // Cas 1 : Tuto IV terminé sans contrat -> Chalumeau acquis, mais le palier 1 garde des cosmétiques à 1 contrat donc reste "current"
    const tuto4Html = await renderRoute(ROUTES.timeline, {
      [PROGRESSION_STORAGE_KEY]: makeProgressionJson({ tutorials: ['tuto4'] }),
    });
    const tuto4Rail = tuto4Html.split('class="sh-timeline-rail')[1]?.split('</ul>')[0] ?? '';
    expect(tuto4Rail).toContain('data-milestone-node="0" data-milestone-state="acquired"');
    expect(tuto4Rail).toContain('data-milestone-node="1" data-milestone-state="current"');
    expect(tuto4Rail).toContain('data-milestone-node="2" data-milestone-state="future"');

    // Cas 2 : 5 contrats remplis -> paliers 0..5 acquis (y compris 3 et 5 de boutique), palier 6 courant, >= 8 futurs
    const c5Html = await renderRoute(ROUTES.timeline, {
      [PROGRESSION_STORAGE_KEY]: makeProgressionJson({ contracts: 5 }),
    });
    const c5Rail = c5Html.split('class="sh-timeline-rail')[1]?.split('</ul>')[0] ?? '';
    for (const req of [0, 1, 2, 3, 4, 5]) {
      expect(c5Rail).toContain(`data-milestone-node="${req}" data-milestone-state="acquired"`);
    }
    expect(c5Rail).toContain('data-milestone-node="6" data-milestone-state="current"');
    expect(c5Rail).toContain('data-milestone-node="8" data-milestone-state="future"');
    expect(c5Html).toContain('5 contrats · Acquis');
  });

  it('le calendrier complet agrège les 6 catalogues en 19 paliers distincts (17 rôles + 2 boutique)', () => {
    const allItems = buildUnlockTimeline({ completedContracts: 0 });
    const shopCosmeticsCount = SHOP_CATALOG.filter(
      (i) => i.category === 'armes' || i.category === 'apparences',
    ).length;
    const expectedTotalItems =
      ROLE_UNLOCK_SCHEDULE.length +
      Object.keys(RANGED_WEAPONS).length +
      MELEE_WEAPONS_CATALOG.length +
      ARMOR_ORDER.length +
      KIT_CATALOG.length +
      shopCosmeticsCount;
    expect(allItems).toHaveLength(expectedTotalItems);

    const roleThresholds = new Set(ROLE_UNLOCK_SCHEDULE.map((r) => r.minLevelsCompleted));
    const expectedThresholds = Array.from(new Set([...roleThresholds, 3, 5])).sort((a, b) => a - b);
    const milestones = groupTimelineMilestones(allItems);

    expect(roleThresholds.size).toBe(17);
    expect(milestones.map((m) => m.requiredContracts)).toEqual(expectedThresholds);
    expect(milestones).toHaveLength(19);
  });

  it('SquadPage et MissionsPage renvoient vers la chronologie sans dupliquer le texte Prochain rôle débloqué', async () => {
    const squadHtml = await renderRoute(ROUTES.squad);
    expect(squadHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(squadHtml).not.toContain('Prochain rôle débloqué');

    const missionsHtml = await renderRoute(ROUTES.missions);
    expect(missionsHtml).toContain(`href="${ROUTES.timeline}"`);
    expect(missionsHtml).toContain('Chronologie des récompenses à débloquer');
  });
});
