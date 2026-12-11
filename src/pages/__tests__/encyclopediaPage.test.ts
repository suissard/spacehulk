import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ARMOR_CATALOG, ARMOR_ORDER } from '../../game/armors';
import { D100_MELEE_WEAPONS } from '../../game/d100/catalogs';
import { ENEMY_PRESETS } from '../../game/enemyProfile';
import { RANGED_WEAPONS } from '../../game/weapons';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { ROUTES } from '../../router/routes';
import { EncyclopediaDetailModal } from '../../components/encyclopedia/EncyclopediaDetailModal';
import {
  buildEncyclopediaEntries,
  filterAndSortEncyclopediaEntries,
} from '../../components/encyclopedia/encyclopediaModel';
import { EncyclopediaPage } from '../EncyclopediaPage';

async function renderRoute(route: string): Promise<string> {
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

describe('EncyclopediaPage — rendu, complétude des catalogues et fiches', () => {
  it('monte /encyclopedie et /jeu/encyclopedie avec le lien de navigation et les 3 sections', async () => {
    const html = await renderRoute(ROUTES.encyclopedia);
    expect(html).toContain('data-layout="root"');
    expect(html).toContain('data-layout="page"');
    expect(html).toContain('ENCYCLOPÉDIE DU SECTEUR');
    expect(html).toContain('href="/encyclopedie"');
    expect(html).toContain('Armes (19)');
    expect(html).toContain('Armures (4)');
    expect(html).toContain('Monstres (6)');

    const modalHtml = await renderRoute(ROUTES.gameEncyclopedia);
    expect(modalHtml).toContain('data-layout="game"');
    expect(modalHtml).toContain('data-layout="modal"');
    expect(modalHtml).toContain('role="dialog"');
    expect(modalHtml).toContain('ENCYCLOPÉDIE DU SECTEUR');
  });

  it('rend exactement une carte et un sprite SVG pour chaque arme, armure et monstre du jeu', () => {
    const html = renderToStaticMarkup(createElement(EncyclopediaPage));
    const expectedWeapons =
      Object.keys(RANGED_WEAPONS).length + Object.keys(D100_MELEE_WEAPONS).length;
    const expectedArmors = ARMOR_ORDER.length;
    const expectedMonsters = ENEMY_PRESETS.length;

    const weaponCards = html.match(/data-category="weapon"/g) ?? [];
    const armorCards = html.match(/data-category="armor"/g) ?? [];
    const monsterCards = html.match(/data-category="monster"/g) ?? [];
    const spriteImgs = html.match(/<img src="data:image\/svg\+xml;charset=utf-8,/g) ?? [];

    expect(weaponCards).toHaveLength(expectedWeapons);
    expect(armorCards).toHaveLength(expectedArmors);
    expect(monsterCards).toHaveLength(expectedMonsters);
    expect(spriteImgs).toHaveLength(expectedWeapons + expectedArmors + expectedMonsters);

    for (const w of Object.values(RANGED_WEAPONS)) {
      expect(html).toContain(w.name);
    }
    for (const m of Object.values(D100_MELEE_WEAPONS)) {
      expect(html).toContain(m.name);
    }
    for (const a of ARMOR_ORDER) {
      expect(html).toContain(ARMOR_CATALOG[a].name);
    }
    for (const enemy of ENEMY_PRESETS) {
      expect(html).toContain(enemy.name);
    }
  });

  it('filtre réellement par recherche et trie sans perte', () => {
    const all = buildEncyclopediaEntries();
    const cryoOnly = filterAndSortEncyclopediaEntries(all, {
      category: 'all',
      query: 'cryo',
      sort: 'catalog',
    });
    expect(cryoOnly).toHaveLength(1);
    expect(cryoOnly[0].id).toBe('weapon:CRYO_FLECHETTE');

    const empty = filterAndSortEncyclopediaEntries(all, {
      category: 'all',
      query: 'introuvable-xyz',
      sort: 'catalog',
    });
    expect(empty).toHaveLength(0);
  });

  it('ouvre la fiche de détail avec les statistiques exactes du moteur (arme, armure, monstre)', () => {
    const all = buildEncyclopediaEntries();

    const riveter = all.find((e) => e.id === 'weapon:HEAVY_RIVETER')!;
    const riveterHtml = renderToStaticMarkup(
      createElement(EncyclopediaDetailModal, { entry: riveter, onClose: () => {} }),
    );
    expect(riveterHtml).toContain('role="dialog"');
    expect(riveterHtml).toContain('Rivetier Lourd');
    expect(riveterHtml).toContain('Règles tactiques');
    expect(riveterHtml).toContain('Lanceur d100');

    const colosse = all.find((e) => e.id === 'armor:SUPER_HEAVY')!;
    const colosseHtml = renderToStaticMarkup(
      createElement(EncyclopediaDetailModal, { entry: colosse, onClose: () => {} }),
    );
    expect(colosseHtml).toContain('Châssis de Démantèlement « Colosse »');
    expect(colosseHtml).toContain('4 PA/tour');
    expect(colosseHtml).toContain('40 ¤');
    expect(colosseHtml).toContain('Blindage &amp; Énergie d100');

    const mother = all.find((e) => e.id === 'monster:mycelium_mother')!;
    const motherHtml = renderToStaticMarkup(
      createElement(EncyclopediaDetailModal, { entry: mother, onClose: () => {} }),
    );
    expect(motherHtml).toContain('Mycète-Mère');
    expect(motherHtml).toContain('75');
    expect(motherHtml).toContain('Feu, Décharge CEM, Éclats');
    expect(motherHtml).toContain('Chitine Alpha');
  });

  it('respecte les contraintes mobile-first (390 px, cibles >= 44 px, titres non tronqués)', () => {
    const html = renderToStaticMarkup(createElement(EncyclopediaPage));
    expect(html).toContain('grid-cols-1');
    expect(html).toContain('min-w-0');
    expect(html).toContain('min-h-[44px]');
    expect(html).not.toMatch(/<h3[^>]*truncate/);
  });
});
