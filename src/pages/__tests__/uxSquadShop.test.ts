import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActionButton } from '../../components/ActionButton';
import { ArmorArmory } from '../../components/ArmorArmory';
import { KitArmory } from '../../components/KitArmory';
import { ArmorDetailModal } from '../../components/ux/ArmorDetailModal';
import { CosmeticDetailModal } from '../../components/ux/CosmeticDetailModal';
import { WeaponDetailModal } from '../../components/ux/WeaponDetailModal';
import { evaluateArmorPurchase } from '../../economy/armors';
import { evaluateKitPurchase } from '../../economy/kits';
import { generateIndividual } from '../../game/individuals';
import { SHOP_CATALOG, createEmptyEconomy, getShopItemState } from '../../game/shop';
import { createEmptyProgression } from '../../domain/progression';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { WorkshopPage } from '../WorkshopPage';
import { SquadPage } from '../SquadPage';

function renderWithProviders(
  element: ReturnType<typeof createElement>,
  path = '/',
  options: { unlockAllUi?: boolean } = {},
) {
  if (options.unlockAllUi) {
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => (k === 'terranullius_unlock_all_ui_v1' ? '1' : null),
        setItem: () => {},
        removeItem: () => {},
      },
    });
  }
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [path] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Refonte UX mobile-first Escouade & Comptoir (étape 4)', () => {
  it('Escouade : parcours 1 colonne à 390 px, cartes armures/armes cliquables et zéro troncature critique', () => {
    const earlyHtml = renderWithProviders(createElement(SquadPage, { inModal: false }), '/escouade');
    expect(earlyHtml).toContain('1. L’équipe (5 emplacements)');
    expect(earlyHtml).toContain('data-weapon-card="FOREMAN_CUTTER"');
    expect(earlyHtml).not.toContain('data-armor-card="LIGHT"');

    const html = renderWithProviders(createElement(SquadPage, { inModal: false }), '/escouade', {
      unlockAllUi: true,
    });

    // Ordre de parcours : équipe (5 emplacements) -> vivier -> armurerie
    const idxTeam = html.indexOf('1. L’équipe (5 emplacements)');
    const idxPool = html.indexOf('2. Vivier de Ferrailleurs');
    const idxArmory = html.indexOf('3. Armurerie');
    expect(idxTeam).toBeGreaterThan(-1);
    expect(idxPool).toBeGreaterThan(idxTeam);
    expect(idxArmory).toBeGreaterThan(idxPool);

    // Cartes interactives pour ouvrir les modales d'armures et d'armes
    expect(html).toContain('data-armor-card="LIGHT"');
    expect(html).toContain('data-armor-card="HEAVY"');
    expect(html).toContain('data-weapon-card="FOREMAN_CUTTER"');
    expect(html).toContain('data-weapon-card="TORCH_PURGER"');

    // Aucun texte critique tronqué ni bouton sous 44 px
    expect(html).not.toContain('truncate');
    expect(html).not.toContain('line-clamp-');
    expect(html).not.toContain('min-h-[40px]');
  });

  it('WeaponDetailModal : affiche nom, statistiques complètes, affinités et bouton fermer', () => {
    const ind = generateIndividual(0x12345678, ['TORCH_PURGER']);
    const html = renderToStaticMarkup(
      createElement(WeaponDetailModal, {
        open: true,
        loadoutId: 'TORCH_PURGER',
        onClose: () => undefined,
        activeMember: { code: 'Z', name: 'Zora', individual: ind, armorId: 'HEAVY' },
        unlockInfo: { unlocked: true, requirementText: '' },
        stockInfo: { enforced: true, stock: 2, maxStock: 10, isConsumable: true, unitPrice: 15 },
        footer: createElement(ActionButton, { variant: 'valider', size: 'lg' }, 'Équiper sur Zora'),
      }),
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Chalumeau Purgeur');
    expect(html).toContain('Opérateur Thermique');
    expect(html).toContain('Tir de zone');
    expect(html).toContain('12 cases');
    expect(html).toContain('6 cartouches');
    expect(html).toContain('Cargo MK-IV');
    expect(html).toContain('Affinités d’équipage');
    expect(html).toContain('Équiper sur Zora');
    expect(html).toContain('Fermer le détail de Chalumeau Purgeur');
  });

  it('ArmorDetailModal : affiche nom, PA, servomoteurs, bonus, armes compatibles et bouton d’action', () => {
    const html = renderToStaticMarkup(
      createElement(ArmorDetailModal, {
        open: true,
        armorId: 'SUPER_HEAVY',
        onClose: () => undefined,
        stockInfo: { isFree: false, owned: 1, maxStock: 10 },
        priceInfo: { price: 40, requiredLevels: 2, completedLevels: 3 },
        footer: createElement(
          ActionButton,
          { variant: 'valider', size: 'lg' },
          '✓ Confirmer l’achat ×1 · 40 ¤',
        ),
      }),
    );

    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('Châssis de Démantèlement « Colosse »');
    expect(html).toContain('3 PA par tour');
    expect(html).toContain('Servos industriels (Niv. 3)');
    expect(html).toContain('140 intég.');
    expect(html).toContain('+30 Force');
    expect(html).toContain('Lance à Singularité');
    expect(html).toContain('✓ Confirmer l’achat ×1 · 40 ¤');
  });

  it('Atelier & Ravitaillement : solde toujours visible, zéro dépense directe sans modale et états achat explicites', () => {
    const pageHtml = renderWithProviders(createElement(WorkshopPage, { inModal: false }), '/atelier');
    const modalHtml = renderWithProviders(createElement(WorkshopPage, { inModal: true }), '/jeu/atelier');

    for (const html of [pageHtml, modalHtml]) {
      expect(html).toContain('Solde disponible');
      expect(html).toContain('data-juice="currency"');
      expect(html).not.toContain('data-kit-card=');
      expect(html).not.toContain('truncate');
      expect(html).not.toContain('line-clamp-');
    }

    // Les dotations et armures s'achètent dans l'Escouade (section Ravitaillement débloquée dès C#4)
    const squadHtml = renderWithProviders(createElement(SquadPage, { inModal: false }), '/escouade', {
      unlockAllUi: true,
    });
    expect(squadHtml).toContain('id="escouade-ravitaillement"');
    expect(squadHtml).toContain('Ravitaillement');
    expect(squadHtml).toContain('data-kit-card="TORCH_PURGER"');
    expect(squadHtml).toContain('data-juice="currency"');

    // ArmorArmory & KitArmory n'exposent plus de boutons d'achat direct sur les cartes de liste
    const armorHtml = renderWithProviders(
      createElement(ArmorArmory, { onFeedback: () => undefined }),
      '/escouade',
    );
    expect(armorHtml).toContain('data-armor-shop-card="HEAVY"');
    expect(armorHtml).not.toContain('×3 (75 ¤)');

    const kitHtml = renderWithProviders(
      createElement(KitArmory, { onFeedback: () => undefined }),
      '/escouade',
    );
    expect(kitHtml).toContain('data-kit-card="TORCH_PURGER"');
    expect(kitHtml).not.toContain('+3 · 45 ¤');
  });

  it('Modale Comptoir : vérifie les états achat confirmé vs désactivé avec raison explicite', () => {
    const prog = createEmptyProgression();
    const richEcon = { ...createEmptyEconomy(), balance: 200 };
    const poorEcon = { ...createEmptyEconomy(), balance: 10 };

    expect(SHOP_CATALOG.some((i) => (i.category as string) === 'roles')).toBe(false);
    const laitonItem = SHOP_CATALOG.find((i) => i.id === 'skin:laiton-lourd')!;
    expect(getShopItemState(laitonItem, richEcon, prog).canBuy).toBe(true);
    expect(getShopItemState(laitonItem, poorEcon, prog).status).toBe('insufficient_funds');
    expect(getShopItemState(laitonItem, poorEcon, prog).reason).toContain('Solde insuffisant');

    expect(evaluateArmorPurchase('HEAVY', 1, 200, {}, 0).ok).toBe(true);
    expect(evaluateArmorPurchase('SUPER_HEAVY', 1, 200, {}, 0).errorCode).toBe('LEVEL_LOCKED');
    expect(evaluateKitPurchase('TORCH_PURGER', 1, 10, {}, true).errorCode).toBe('INSUFFICIENT_FUNDS');

    const finishItem = SHOP_CATALOG.find((i) => i.id === 'weapon:cuivre-usine')!;
    const cosmeticHtml = renderToStaticMarkup(
      createElement(CosmeticDetailModal, {
        open: true,
        item: finishItem,
        onClose: () => undefined,
        statusReason: getShopItemState(finishItem, poorEcon, prog).reason,
        footer: createElement(
          ActionButton,
          { variant: 'neutre', size: 'lg', disabled: true },
          'Solde insuffisant (60 ¤)',
        ),
      }),
    );
    expect(cosmeticHtml).toContain('Cuivre Usiné');
    expect(cosmeticHtml).toContain('Solde insuffisant');
    expect(cosmeticHtml).toContain('disabled=""');
  });
});
