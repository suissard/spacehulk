import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ROUTES } from '../../domain/routes';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { createEmptyProgression } from '../../domain/progression';
import { listContractRecords } from '../../utils/progression';

async function renderRoute(route: string): Promise<string> {
  const tree = createElement(
    MemoryRouter,
    { initialEntries: [route] },
    createElement(PwaProvider, null, createElement(GameProvider, null, createElement(AppRouter))),
  );
  const stream = await renderToReadableStream(tree);
  await stream.allReady;
  return renderToStaticMarkup(tree);
}

describe('Archives : Carrière + Manuel, Encyclopédie, Chronologie en onglets', () => {
  it('la Carrière regroupe synthèse, vétérans, ressources et records', async () => {
    const html = await renderRoute(ROUTES.archives);
    expect(html).toContain('Sections des Archives');
    expect(html).toContain('Vétérans');
    expect(html).toContain('Ressources récupérées');
    expect(html).toContain('Légendaire');
    expect(html).toContain('Aucun contrat rempli');
  });

  it('chaque page d’archive affiche les quatre onglets et le fil Accueil › Archives', async () => {
    for (const route of [ROUTES.codex, ROUTES.encyclopedia, ROUTES.timeline]) {
      const html = await renderRoute(route);
      expect(html).toContain('Sections des Archives');
      for (const label of ['Carrière', 'Manuel', 'Encyclopédie', 'Chronologie'])
        expect(html).toContain(label);
      expect(html).toMatch(/href="\/archives"/);
    }
  });

  it('liste les records procéduraux du plus récent au plus ancien', () => {
    const progression = createEmptyProgression();
    const rec = (n: number, at: string) => ({
      missionKey: `proc:${n}`,
      bestTurns: 5,
      bestKills: 3,
      bestSalvagersAlive: 4,
      completions: 1,
      lastCompletedAt: at,
    });
    progression.completed['proc:2'] = rec(2, '2026-12-01T10:00:00Z');
    progression.completed['proc:7'] = rec(7, '2026-12-05T10:00:00Z');
    progression.completed['tuto:tuto1'] = {
      ...rec(0, '2026-12-06T10:00:00Z'),
      missionKey: 'tuto:tuto1',
    };
    expect(listContractRecords(progression).map((r) => r.missionNumber)).toEqual([7, 2]);
    expect(listContractRecords(progression, 1)).toHaveLength(1);
  });
});
