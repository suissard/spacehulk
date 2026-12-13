import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getProceduralProgressKey,
  recordMissionVictory,
} from '../../domain/progression';
import { generateCampaignSequence } from '../../game/campaign';
import { getProceduralMission } from '../../game/missions';
import type { SeedCatalog } from '../../game/seedCatalog';
import { enforceMissionSquadRequirements, validateSquadLoadout } from '../../game/squad';
import { upsertSquadPreset, removeSquadPreset } from '../../game/squadPresets';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { UNLOCK_ALL_UI_KEY } from '../../utils/preferences';
import { MissionsPage } from '../MissionsPage';
import { SquadPage } from '../SquadPage';
import {
  DEFAULT_MISSION_FILTERS,
  filterCampaignCards,
  resolveContractsKeyboardAction,
} from '../missionsUx';
import {
  computeSquadLiveSummary,
  resolveDirectArmorEquip,
  resolveDirectWeaponEquip,
} from '../../components/ux/squadUx';

interface NodeProcessLike {
  cwd(): string;
  getBuiltinModule(name: string): unknown;
}
interface NodeFs {
  readFileSync(path: string, encoding: string): string;
}
interface NodePath {
  join(...paths: string[]): string;
}

const nodeProcess = (globalThis as unknown as { process: NodeProcessLike }).process;
const fs = nodeProcess.getBuiltinModule('node:fs') as NodeFs;
const path = nodeProcess.getBuiltinModule('node:path') as NodePath;

function loadRealCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  return JSON.parse(raw) as SeedCatalog;
}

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

function renderWithProviders(
  element: ReturnType<typeof createElement>,
  route: string,
  storageEntries?: Record<string, string>,
): string {
  if (storageEntries) {
    stubStorage(storageEntries);
  }
  return renderToStaticMarkup(
    createElement(
      MemoryRouter,
      { initialEntries: [route] },
      createElement(PwaProvider, null, createElement(GameProvider, null, element)),
    ),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('UX Page Contrats — décider en un écran', () => {
  it('rend 6+ cartes dans une grille responsive 1/2/3 colonnes sans hauteur fixe arbitraire, en-tête 1 ligne et déploiement 1 clic', () => {
    const catalog = loadRealCatalog();
    const html = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
    );

    // Au moins 6 cartes visibles (page de 20 cartes en grille 3 colonnes desktop)
    const cardMatches = html.match(/data-campaign-card="\d+"/g) ?? [];
    expect(cardMatches.length).toBeGreaterThanOrEqual(6);

    // Déploiement direct en 1 clic sur chaque carte
    const deployMatches = html.match(/data-deploy-card="\d+"/g) ?? [];
    expect(deployMatches.length).toBe(cardMatches.length);

    // Grille responsive 3 col desktop / 2 col tablette / 1 col mobile sans hauteur fixe arbitraire
    expect(html).toContain('grid-cols-1 md:grid-cols-2 lg:grid-cols-3');
    expect(html).not.toContain('min-h-[196px]');

    // En-tête compact sur 1 ligne sans réglages de courbe/échelle (lien discret vers Paramètres)
    expect(html).toContain('data-campaign-header="compact"');
    expect(html).toContain('Cartes 1-40 · Recrue');
    expect(html).toContain('prochaine hausse dans 40 cartes');
    expect(html).toContain('href="/parametres"');
    expect(html).not.toContain('Hausses : +1');
    expect(html).not.toContain('Cumul actif');

    // Reprise compacte en haut : une ligne, un bouton de déploiement
    expect(html).toContain('data-resume-bar="compact"');
    expect(html).toContain('▶ Déployer #1');

    // Barre de filtres collante (palier, type, seeds déjà jouées)
    expect(html).toContain('data-sticky-filters="true"');
    expect(html).toContain('sticky top-0');
    expect(html).toContain('id="missions-filter-tier"');
    expect(html).toContain('id="missions-filter-type"');
    expect(html).toContain('id="missions-filter-played"');
  });

  it('filtre correctement les contrats par palier, type et seeds déjà jouées', () => {
    const catalog = loadRealCatalog();
    const seq = generateCampaignSequence(catalog, 80);
    expect(seq.source).toBe('catalog');

    const firstSeed = seq.cards[0].seed;
    const secondSeed = seq.cards[1].seed;
    const prog = recordMissionVictory(createEmptyProgression(), {
      missionKey: getProceduralProgressKey(firstSeed),
      missionNumber: firstSeed,
      turns: 5,
      kills: 4,
      salvagersAlive: 5,
    });
    const playedSet = new Set<number>([secondSeed]);

    // Filtre par palier
    const tier2 = filterCampaignCards(
      seq.cards,
      { ...DEFAULT_MISSION_FILTERS, tier: 2 },
      prog,
      playedSet,
    );
    expect(tier2.length).toBeGreaterThan(0);
    expect(tier2.every((c) => c.tier === 2)).toBe(true);

    // Filtre par type
    const purges = filterCampaignCards(
      seq.cards,
      { ...DEFAULT_MISSION_FILTERS, type: 'PURGE_ROOM' },
      prog,
      playedSet,
    );
    expect(purges.length).toBeGreaterThan(0);
    expect(purges.every((c) => c.missionType === 'PURGE_ROOM')).toBe(true);

    // Filtre seeds déjà jouées / non jouées
    const onlyPlayed = filterCampaignCards(
      seq.cards,
      { ...DEFAULT_MISSION_FILTERS, played: 'played' },
      prog,
      playedSet,
    );
    expect(onlyPlayed.map((c) => c.seed).sort((a, b) => a - b)).toEqual(
      [firstSeed, secondSeed].sort((a, b) => a - b),
    );

    const onlyUnplayed = filterCampaignCards(
      seq.cards,
      { ...DEFAULT_MISSION_FILTERS, played: 'unplayed' },
      prog,
      playedSet,
    );
    expect(onlyUnplayed.some((c) => c.seed === firstSeed || c.seed === secondSeed)).toBe(false);
    expect(onlyUnplayed.length).toBe(seq.cards.length - 2);
  });

  it('gère la navigation clavier (flèches pour changer de page, haut/bas carte, Entrée pour déployer)', () => {
    expect(
      resolveContractsKeyboardAction({
        key: 'ArrowRight',
        isFormField: false,
        activeIndexInPage: 0,
        pageCount: 20,
        hasPrevPage: false,
        hasNextPage: true,
      }),
    ).toEqual({ type: 'next_page' });

    expect(
      resolveContractsKeyboardAction({
        key: 'ArrowLeft',
        isFormField: false,
        activeIndexInPage: 0,
        pageCount: 20,
        hasPrevPage: true,
        hasNextPage: true,
      }),
    ).toEqual({ type: 'prev_page' });

    expect(
      resolveContractsKeyboardAction({
        key: 'ArrowLeft',
        isFormField: false,
        activeIndexInPage: 0,
        pageCount: 20,
        hasPrevPage: false,
        hasNextPage: true,
      }),
    ).toBeNull();

    expect(
      resolveContractsKeyboardAction({
        key: 'ArrowDown',
        isFormField: false,
        activeIndexInPage: 2,
        pageCount: 20,
        hasPrevPage: false,
        hasNextPage: true,
      }),
    ).toEqual({ type: 'select_in_page', index: 3 });

    expect(
      resolveContractsKeyboardAction({
        key: 'Enter',
        isFormField: false,
        activeIndexInPage: 2,
        pageCount: 20,
        hasPrevPage: false,
        hasNextPage: true,
      }),
    ).toEqual({ type: 'deploy_selected' });

    // Ne capture jamais les touches dans un champ input/select
    expect(
      resolveContractsKeyboardAction({
        key: 'ArrowRight',
        isFormField: true,
        activeIndexInPage: 0,
        pageCount: 20,
        hasPrevPage: true,
        hasNextPage: true,
      }),
    ).toBeNull();
  });
});

describe('UX Page Escouade — deux colonnes, onglets, direct et coût en direct', () => {
  it('organise l’escouade en 2 colonnes avec sélection directe dans la liste, onglets et barre collante', () => {
    const html = renderWithProviders(createElement(SquadPage, { inModal: false }), '/escouade', {
      [UNLOCK_ALL_UI_KEY]: '1',
    });

    // Layout 2 colonnes + liste des 5 Ferrailleurs
    expect(html).toContain('data-squad-layout="two-column"');
    expect(html).toContain('data-squad-roster-list="true"');
    const slots = html.match(/data-salvager-slot="[A-Z]"/g) ?? [];
    expect(slots).toHaveLength(5);

    // Onglets pour les sections longues (Vivier, Modèles, Ravitaillement) non empilées
    expect(html).toContain('data-squad-tabs="true"');
    expect(html).toContain('id="squad-tab-equipement"');
    expect(html).toContain('id="squad-tab-vivier"');
    expect(html).toContain('id="squad-tab-modeles"');
    expect(html).toContain('id="squad-tab-ravitaillement"');
    // Panneaux secondaires masqués tant que l'onglet Équipement est actif
    expect(html).toMatch(/id="squad-panel-vivier"[^>]*hidden=""/);
    expect(html).toMatch(/id="squad-panel-modeles"[^>]*hidden=""/);
    expect(html).toMatch(/id="squad-panel-ravitaillement"[^>]*hidden=""/);

    // Équipement direct sans modale en cascade
    expect(html).toContain('data-direct-equip-armory="true"');
    expect(html).toContain('data-direct-equip="true"');

    // Barre d'action collante en bas avec coût en direct et validation
    expect(html).toContain('data-sticky-action-bar="true"');
    expect(html).toContain('sticky bottom-0');
    expect(html).toContain('data-live-cost="true"');
    expect(html).toContain('data-live-consequence="true"');
    expect(html).toContain('APPLIQUER L&#x27;ÉQUIPE');
  });

  it('calcule le coût en direct et les conséquences pendant l’édition (standard, engagé, manquant, invalide)', () => {
    const mission = getProceduralMission(1);
    const unlocked = [
      'FOREMAN_CUTTER',
      'HEAVY_RIVETER',
      'TORCH_PURGER',
      'ROTARY_AUTOCANNON',
      'BREACH_SAW',
    ] as const;
    const baseLoadouts = enforceMissionSquadRequirements(null, mission, unlocked);
    const baseArmors = {
      L: 'MEDIUM' as const,
      Z: 'MEDIUM' as const,
      G: 'MEDIUM' as const,
      D: 'MEDIUM' as const,
      N: 'MEDIUM' as const,
    };
    const validOk = validateSquadLoadout(baseLoadouts, mission, unlocked);

    // 1. Dotation standard sans consommable engagé -> 0 ¤
    const standardSummary = computeSquadLiveSummary({
      targetMission: mission,
      loadoutDraft: {
        L: 'FOREMAN_CUTTER',
        Z: 'HEAVY_RIVETER',
        G: 'HEAVY_RIVETER',
        D: 'HEAVY_RIVETER',
        N: 'HEAVY_RIVETER',
      },
      armorDraft: baseArmors,
      unlockedLoadouts: unlocked,
      kitStock: {},
      armorStock: {},
      balance: 100,
      validation: validOk,
    });
    expect(standardSummary.engagedTotalCost).toBe(0);
    expect(standardSummary.missingTotalCost).toBe(0);
    expect(standardSummary.tone).toBe('ok');

    // 2. Arme consommable non prêtée en stock + armure lourde en stock -> coût engagé affiché en direct
    const engagedSummary = computeSquadLiveSummary({
      targetMission: mission,
      loadoutDraft: {
        L: 'FOREMAN_CUTTER',
        Z: 'TORCH_PURGER',
        G: 'ROTARY_AUTOCANNON',
        D: 'BREACH_SAW',
        N: 'HEAVY_RIVETER',
      },
      armorDraft: { ...baseArmors, Z: 'HEAVY', G: 'HEAVY' },
      unlockedLoadouts: unlocked,
      kitStock: { TORCH_PURGER: 2, ROTARY_AUTOCANNON: 2, BREACH_SAW: 2 },
      armorStock: { HEAVY: 3 },
      balance: 100,
      validation: validOk,
    });
    expect(engagedSummary.engagedTotalCost).toBeGreaterThan(0);
    expect(engagedSummary.missingTotalCost).toBe(0);
    expect(engagedSummary.consequenceText).toContain('perdu');

    // 3. Stock insuffisant -> coût d'achat manquant et alerte de rétrogradation immédiate
    const missingSummary = computeSquadLiveSummary({
      targetMission: mission,
      loadoutDraft: {
        L: 'FOREMAN_CUTTER',
        Z: 'TORCH_PURGER',
        G: 'ROTARY_AUTOCANNON',
        D: 'BREACH_SAW',
        N: 'HEAVY_RIVETER',
      },
      armorDraft: { ...baseArmors, Z: 'HEAVY', G: 'HEAVY' },
      unlockedLoadouts: unlocked,
      kitStock: {},
      armorStock: {},
      balance: 10,
      validation: validOk,
    });
    expect(missingSummary.missingTotalCost).toBeGreaterThan(0);
    expect(missingSummary.canAffordMissing).toBe(false);
    expect(missingSummary.tone).toBe('warn');
    expect(missingSummary.consequenceText).toContain('manquant');

    // 4. Composition invalide -> ton erreur
    const invalidSummary = computeSquadLiveSummary({
      targetMission: mission,
      loadoutDraft: baseLoadouts,
      armorDraft: baseArmors,
      unlockedLoadouts: unlocked,
      kitStock: null,
      armorStock: null,
      balance: 100,
      validation: { valid: false, warnings: ['Un Opérateur CEM est requis.'] },
    });
    expect(invalidSummary.tone).toBe('error');
    expect(invalidSummary.consequenceText).toContain('Opérateur CEM');
  });

  it('équipe armures et armes sans modale tout en respectant verrous de déblocage, compatibilité et modèles', () => {
    // Arme verrouillée : refusée avec message explicite
    const lockedRes = resolveDirectWeaponEquip(
      'GRAVITY_LANCE',
      'SUPER_HEAVY',
      false,
      false,
      'Zora',
      '20 contrats requis',
    );
    expect(lockedRes.allowed).toBe(false);
    expect(lockedRes.notice).toContain('verrouillé');

    // Arme lourde débloquée sur armure moyenne : bascule automatiquement vers le châssis minimal requis
    const autoUpgradeRes = resolveDirectWeaponEquip(
      'TORCH_PURGER',
      'MEDIUM',
      true,
      false,
      'Zora',
      '',
    );
    expect(autoUpgradeRes.allowed).toBe(true);
    expect(autoUpgradeRes.overrideArmorId).toBe('HEAVY');
    expect(autoUpgradeRes.notice).toContain('Cargo MK-IV');

    // Armure plus légère incompatible avec arme lourde : signale le retour au Rivetier Lourd
    const downgradeArmorRes = resolveDirectArmorEquip('LIGHT', 'TORCH_PURGER', 'Zora');
    expect(downgradeArmorRes.resetWeaponToStandard).toBe(true);
    expect(downgradeArmorRes.notice).toContain('Rivetier Lourd');

    // Non-régression presets
    const created = upsertSquadPreset([], {
      name: 'Assaut',
      loadouts: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER' },
      armors: { L: 'MEDIUM', Z: 'HEAVY' },
    });
    expect('error' in created).toBe(false);
    if (!('error' in created)) {
      expect(created.presets).toHaveLength(1);
      expect(removeSquadPreset(created.presets, created.presets[0].id)).toHaveLength(0);
    }
  });
});

describe('Accessibilité — focus visible, labels associés et contrastes', () => {
  it('associe chaque contrôle à un label explicite, expose le focus visible et respecte les cibles tactiles >= 44px', () => {
    const catalog = loadRealCatalog();
    const missionsHtml = renderWithProviders(
      createElement(MissionsPage, { initialCatalog: catalog }),
      '/missions',
    );
    for (const id of ['missions-filter-tier', 'missions-filter-type', 'missions-filter-played']) {
      expect(missionsHtml).toContain(`for="${id}"`);
      expect(missionsHtml).toContain(`id="${id}"`);
    }
    expect(missionsHtml).toContain('focus-visible:outline-2');
    expect(missionsHtml).toContain('aria-label="Page précédente"');
    expect(missionsHtml).toContain('aria-label="Page suivante"');

    // Vérifie que la feuille CSS de base définit toujours :focus-visible avec --border-focus
    const baseCss = fs.readFileSync(
      path.join(nodeProcess.cwd(), 'src', 'styles', 'base.css'),
      'utf8',
    );
    expect(baseCss).toContain(':focus-visible');
    expect(baseCss).toContain('--border-focus');

    // Escouade : label explicite sur le champ nom + aucune cible sous 44px
    const squadHtml = renderWithProviders(createElement(SquadPage, { inModal: false }), '/escouade', {
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(
        recordMissionVictory(createEmptyProgression(), {
          missionKey: 'proc:1',
          missionNumber: 1,
          turns: 5,
          kills: 5,
          salvagersAlive: 5,
        }),
      ),
      [UNLOCK_ALL_UI_KEY]: '1',
    });
    expect(squadHtml).toContain('for="paint-salvager-name"');
    expect(squadHtml).toContain('id="paint-salvager-name"');
    expect(squadHtml).toContain('for="squad-preset-name"');
    expect(squadHtml).toContain('id="squad-preset-name"');
    expect(squadHtml).not.toContain('min-h-[40px]');
  });
});
