import { createElement } from 'react';
import { renderToReadableStream, renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, matchRoutes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getFilteredMemberArmors,
  getFilteredMemberWeapons,
} from '../../components/ux/memberEquipmentFilter';
import {
  PROGRESSION_STORAGE_KEY,
  createEmptyProgression,
  getProceduralProgressKey,
  getTutorialProgressKey,
  recordMissionVictory,
} from '../../domain/progression';
import { ROUTES } from '../../domain/routes';
import { ARMOR_LIMITS, evaluateArmorPurchase } from '../../economy/armors';
import { KIT_LIMITS, evaluateKitPurchase } from '../../economy/kits';
import { ECONOMY_LIMITS } from '../../economy/rules';
import { computeBalanceHash } from '../../game/balanceHash';
import {
  formatCampaignCardLabel,
  formatSeedLabel,
  generateCampaignSequence,
  resolveCampaignCardMission,
} from '../../game/campaign';
import { GENERATOR_VERSION } from '../../game/generator';
import { DEFAULT_SLOT_CODES, generateInitialSquadIndividuals } from '../../game/individuals';
import { DEFAULT_SQUAD_LOADOUT, SQUAD_SLOTS, getProceduralMission } from '../../game/missions';
import { validateSeedCatalog, type SeedCatalog } from '../../game/seedCatalog';
import { enforceMissionSquadRequirements } from '../../game/squad';
import { upsertSquadPreset } from '../../game/squadPresets';
import { TUTORIAL_MISSIONS } from '../../game/tutorial';
import { GameProvider } from '../../hooks/useGame';
import { PwaProvider } from '../../pwa/usePwa';
import { AppRouter } from '../../router/AppRouter';
import { createAppRouteObjects } from '../../router/routeObjects';
import { parseGameSeedParams, resolveUrlSeedMission } from '../../utils/gameUrlSeed';
import { CAMPAIGN_INDEX_KEY, UNLOCK_ALL_UI_KEY } from '../../utils/preferences';
import { HomePage } from '../HomePage';
import { MissionsPage } from '../MissionsPage';
import { SquadPage } from '../SquadPage';
import {
  TIMELINE_MAX_VISIBLE_CARDS,
  TIMELINE_UPCOMING_COUNT,
  buildMissionTimelineWindow,
  resolveTimelineKeyboardAction,
} from '../missionsTimeline';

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

function loadRawDiskCatalog(): SeedCatalog {
  const raw = fs.readFileSync(path.join(nodeProcess.cwd(), 'public', 'seed_catalog.json'), 'utf8');
  return JSON.parse(raw) as SeedCatalog;
}

function loadUpToDateCatalog(): SeedCatalog {
  return {
    ...loadRawDiskCatalog(),
    generatorVersion: GENERATOR_VERSION,
    balanceHash: computeBalanceHash(),
  };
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

async function renderRouteAsync(
  route: string,
  storageEntries?: Record<string, string>,
): Promise<string> {
  if (storageEntries) stubStorage(storageEntries);
  const tree = createElement(
    MemoryRouter,
    { initialEntries: [route] },
    createElement(PwaProvider, null, createElement(GameProvider, null, createElement(AppRouter))),
  );
  const stream = await renderToReadableStream(tree);
  await stream.allReady;
  return renderToStaticMarkup(tree);
}

function renderComponent(
  element: ReturnType<typeof createElement>,
  route = '/',
  storageEntries?: Record<string, string>,
): string {
  if (storageEntries) stubStorage(storageEntries);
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

describe('Refonte nav & UX — 1. Suppression des encarts retour accueil', () => {
  it('ne rend aucun bloc retour accueil ni fil d’Ariane redondant sur les pages principales', async () => {
    const mainRoutes = [
      ROUTES.missions,
      ROUTES.squad,
      ROUTES.archives,
      ROUTES.settings,
      ROUTES.camp,
    ];
    for (const route of mainRoutes) {
      const html = await renderRouteAsync(route, { [UNLOCK_ALL_UI_KEY]: '1' });
      expect(html, `Route ${route} ne doit pas contenir ← Accueil`).not.toContain('← Accueil');
      expect(html, `Route ${route} ne doit pas contenir Retour à l'accueil`).not.toContain(
        'Retour à l&#x27;accueil',
      );
      expect(html, `Route ${route} ne doit pas afficher un fil d'Ariane redondant`).not.toContain(
        "Fil d&#x27;Ariane",
      );
      expect(html, `Route ${route} ne doit pas afficher le gros bandeau en-tête PageLayout`).not.toContain(
        'from-amber-950/70 via-stone-900/95',
      );
    }
  });

  it('conserve le fil d’Ariane utile sur les sous-pages (Archives / Manuel, Encyclopédie, Chronologie)', async () => {
    for (const route of [ROUTES.codex, ROUTES.encyclopedia, ROUTES.timeline]) {
      const html = await renderRouteAsync(route);
      expect(html).toContain("Fil d&#x27;Ariane");
      expect(html).toContain('Archives');
      expect(html).not.toContain('← Accueil');
    }
  });
});

describe('Refonte nav & UX — 2. Numérotation Carte N (index 1-based) vs seed', () => {
  it('les 20 premiers libellés d’une campagne générée sont exactement Carte 1 … Carte 20 quelles que soient les seeds', () => {
    const catalog = loadUpToDateCatalog();
    const seq = generateCampaignSequence(catalog, 40);
    expect(seq.source).toBe('catalog');

    const first20 = seq.cards.slice(0, 20);
    // Vérifie que les seeds réelles diffèrent bien de 1..20 (ex. 2602, 662, …)
    expect(first20.some((c) => c.seed !== c.cardNumber)).toBe(true);
    expect(first20.map((c) => c.label)).toEqual(
      Array.from({ length: 20 }, (_, i) => `Carte ${i + 1}`),
    );

    // La MissionDef construite pour chaque carte porte Carte N comme code, jamais la seed
    for (const card of first20) {
      const mission = resolveCampaignCardMission(card);
      expect(mission.code).toBe(`Carte ${card.cardNumber}`);
      expect(mission.campaignCardNumber).toBe(card.cardNumber);
      expect(mission.seed).toBe(card.seed);
      if (card.seed !== card.cardNumber) {
        expect(mission.code).not.toContain(String(card.seed));
      }
    }
  });

  it('étiquette explicitement la seed comme "seed 1234" en mode URL/débogage', () => {
    expect(formatCampaignCardLabel(12)).toBe('Carte 12');
    expect(formatSeedLabel(1234)).toBe('seed 1234');

    const parsed = parseGameSeedParams('?seed=1234&type=DEFEND&level=3');
    expect(parsed).not.toBeNull();
    const resolved = resolveUrlSeedMission(parsed!);
    expect(resolved.mission.code).toBe('seed 1234');
    expect(resolved.mission.code).not.toContain('Carte');
  });

  it('n’affiche jamais la seed comme numéro de carte sur HomePage ni sur MissionsPage', () => {
    const catalog = loadUpToDateCatalog();
    const seq = generateCampaignSequence(catalog, 20);
    const firstCard = seq.cards[0];
    expect(firstCard.seed).not.toBe(1);

    const missionsHtml = renderComponent(
      createElement(MissionsPage, { initialCatalog: catalog }),
      ROUTES.missions,
    );
    expect(missionsHtml).toContain('Carte 1');
    expect(missionsHtml).not.toContain(`Carte ${firstCard.seed}`);
    expect(missionsHtml).not.toContain(`CONTRAT #${firstCard.seed}`);

    const homeHtml = renderComponent(createElement(HomePage), ROUTES.home);
    expect(homeHtml).toContain('Carte 1');
  });
});

describe('Refonte nav & UX — 3. Escouade ramenée à 3 Ferrailleurs & péremption catalogue', () => {
  it('fixe maxSquad = 3, 3 emplacements par défaut, individus, presets et limites d’achat cohérents', () => {
    expect(ECONOMY_LIMITS.maxSquad).toBe(3);
    expect(KIT_LIMITS.maxDeployed).toBe(3);
    expect(ARMOR_LIMITS.maxDeployed).toBe(3);
    expect(SQUAD_SLOTS).toHaveLength(3);
    expect(SQUAD_SLOTS.map((s) => s.code)).toEqual(['L', 'Z', 'G']);
    expect(Object.keys(DEFAULT_SQUAD_LOADOUT)).toEqual(['L', 'Z', 'G']);
    expect(DEFAULT_SLOT_CODES).toEqual(['L', 'Z', 'G']);
    expect(generateInitialSquadIndividuals(2026)).toHaveLength(3);

    const mission = getProceduralMission(1, { cardNumber: 1 });
    expect(mission.salvagers).toHaveLength(3);

    const enforced = enforceMissionSquadRequirements(null, mission);
    expect(Object.keys(enforced)).toEqual(['L', 'Z', 'G']);

    const presetRes = upsertSquadPreset([], {
      name: 'Trio Purge',
      loadouts: { L: 'FOREMAN_CUTTER', Z: 'TORCH_PURGER', G: 'ROTARY_AUTOCANNON' },
      armors: { L: 'MEDIUM', Z: 'HEAVY', G: 'HEAVY' },
    });
    expect('error' in presetRes).toBe(false);
    if (!('error' in presetRes)) {
      expect(Object.keys(presetRes.presets[0].loadouts)).toEqual(['L', 'Z', 'G']);
    }

    // Achats cohérents avec plafond maxPerPurchase = 3
    expect(evaluateKitPurchase('TORCH_PURGER', 3, 100, {}, true).ok).toBe(true);
    expect(evaluateKitPurchase('TORCH_PURGER', 4, 200, {}, true).errorCode).toBe('INVALID_QUANTITY');
    expect(evaluateArmorPurchase('HEAVY', 3, 200, {}, 0).ok).toBe(true);
    expect(evaluateArmorPurchase('HEAVY', 4, 200, {}, 0).errorCode).toBe('INVALID_QUANTITY');
  });

  it('détecte le catalogue existant (v1.0.0 / 5 Ferrailleurs) comme périmé et bascule proprement sur le générateur', () => {
    const rawDiskCatalog = loadRawDiskCatalog();
    expect(GENERATOR_VERSION).not.toBe('1.0.0');
    const validation = validateSeedCatalog(rawDiskCatalog);
    expect(validation.valid).toBe(false);
    expect(validation.stale).toBe(true);

    const seq = generateCampaignSequence(rawDiskCatalog, 40);
    expect(seq.source).toBe('fallback');
    expect(seq.validation.stale).toBe(true);

    // L'UI Contrats bascule sans erreur sur la chronologie en mode générateur et annonce la péremption
    const html = renderComponent(
      createElement(MissionsPage, { initialCatalog: rawDiskCatalog }),
      ROUTES.missions,
    );
    expect(html).toContain('catalogue périmé');
    expect(html).toContain('data-mission-timeline="true"');
    expect(html).toContain('Carte 1');
  });
});

describe('Refonte nav & UX — 4. Page Contrats : chronologie, brouillard futur et clavier', () => {
  it('centre la carte en cours, permet de rejouer l’historique, limite le futur à la difficulté seule et verrouille au-delà', () => {
    const catalog = loadUpToDateCatalog();
    const seq = generateCampaignSequence(catalog, 220);
    expect(seq.source).toBe('catalog');

    // Simule 5 cartes complétées -> Carte 6 (index 5) en cours
    let prog = createEmptyProgression();
    for (let i = 0; i < 5; i += 1) {
      prog = recordMissionVictory(prog, {
        missionKey: getProceduralProgressKey(seq.cards[i].seed),
        missionNumber: seq.cards[i].seed,
        turns: 6,
        kills: 4,
        salvagersAlive: 3,
      });
    }

    const window = buildMissionTimelineWindow({
      campaignCards: seq.cards,
      totalCards: 220,
      currentIndex: 5,
      progression: prog,
      difficultyLadder: seq.ladder,
    });

    // Jamais 200+ pastilles : fenêtre glissante bornée
    expect(window.nodes.length).toBeLessThanOrEqual(TIMELINE_MAX_VISIBLE_CARDS);
    expect(window.currentCardNumber).toBe(6);
    expect(window.hasOlderHistory).toBe(true);

    const pastNodes = window.nodes.filter((n) => n.state === 'past');
    const currentNodes = window.nodes.filter((n) => n.state === 'current');
    const upcomingNodes = window.nodes.filter((n) => n.state === 'upcoming');
    const lockedNodes = window.nodes.filter((n) => n.state === 'locked');

    expect(pastNodes.length).toBeGreaterThan(0);
    expect(currentNodes).toHaveLength(1);
    expect(currentNodes[0].cardNumber).toBe(6);
    expect(upcomingNodes).toHaveLength(TIMELINE_UPCOMING_COUNT);
    expect(lockedNodes.length).toBeGreaterThan(0);

    // Vérification stricte anti-fuite sur les cartes à venir (pas de type, pas de nom)
    for (const u of upcomingNodes) {
      expect('missionType' in u).toBe(false);
      expect('title' in u).toBe(false);
      expect('shortObj' in u).toBe(false);
      expect(typeof u.dangerScore).toBe('number');
      expect(u.tierLabel.length).toBeGreaterThan(0);
    }

    // Vérification stricte anti-fuite sur les cartes verrouillées (pas même la difficulté)
    for (const l of lockedNodes) {
      expect('dangerScore' in l).toBe(false);
      expect('tier' in l).toBe(false);
      expect('tierLabel' in l).toBe(false);
      expect('missionType' in l).toBe(false);
    }

    // Rendu HTML complet : récompenses en haut, action 1 clic, pas de grille #1-#20 ni Reprendre
    const html = renderComponent(
      createElement(MissionsPage, { initialCatalog: catalog }),
      ROUTES.missions,
      {
        [PROGRESSION_STORAGE_KEY]: JSON.stringify(prog),
        [CAMPAIGN_INDEX_KEY]: '5',
      },
    );
    expect(html).toContain('data-rewards-timeline="true"');
    expect(html).toContain('data-mission-timeline="true"');
    expect(html).toContain('data-primary-play="true"');
    expect(html).toContain('▶ Jouer Carte 6');
    expect(html).toContain('↺ Rejouer');
    expect(html).toContain('data-timeline-state="current"');
    expect(html).toContain('data-timeline-state="upcoming"');
    expect(html).toContain('data-timeline-state="locked"');
    expect(html).toContain('🔒');
    expect(html).not.toContain('data-resume-bar="compact"');
    expect(html).not.toContain('Cartes #1 – #20');
    expect(html).not.toContain('id="missions-filter-tier"');

    // Aucune carte upcoming dans le HTML ne révèle de nom ou type de mission
    const upcomingArticles = html.match(/<article[^>]*data-timeline-state="upcoming"[\s\S]*?<\/article>/g) ?? [];
    expect(upcomingArticles).toHaveLength(TIMELINE_UPCOMING_COUNT);
    for (const art of upcomingArticles) {
      expect(art).toContain('D ');
      expect(art).not.toContain('Purge');
      expect(art).not.toContain('Élimination');
      expect(art).not.toContain('Extraction');
      expect(art).not.toContain('Défense');
      expect(art).not.toContain('Assassinat');
      expect(art).not.toContain('Sécurisation');
      expect(art).not.toContain('▶ Jouer');
    }

    // Aucune carte verrouillée dans le HTML ne révèle de difficulté
    const lockedArticles = html.match(/<article[^>]*data-timeline-state="locked"[\s\S]*?<\/article>/g) ?? [];
    expect(lockedArticles.length).toBeGreaterThan(0);
    for (const art of lockedArticles) {
      expect(art).toContain('🔒');
      expect(art).toContain('Verrouillée');
      expect(art).not.toMatch(/D \d+\.\d/);
    }
  });

  it('gère le parcours clavier de la chronologie et bloque le lancement sur les cartes à venir / verrouillées', () => {
    const catalog = loadUpToDateCatalog();
    const seq = generateCampaignSequence(catalog, 40);
    const window = buildMissionTimelineWindow({
      campaignCards: seq.cards,
      totalCards: 40,
      currentIndex: 4,
      progression: createEmptyProgression(),
      difficultyLadder: seq.ladder,
    });

    // Flèche gauche recule vers Carte 4 (index 3)
    expect(
      resolveTimelineKeyboardAction({
        key: 'ArrowLeft',
        isFormField: false,
        focusedIndex: 4,
        currentIndex: 4,
        visibleNodes: window.nodes,
      }),
    ).toEqual({ type: 'focus_index', index: 3 });

    // Entrée sur Carte 4 (historique) déploie ; Entrée sur Carte 6 (upcoming, index 5) est bloquée
    expect(
      resolveTimelineKeyboardAction({
        key: 'Enter',
        isFormField: false,
        focusedIndex: 3,
        currentIndex: 4,
        visibleNodes: window.nodes,
      }),
    ).toEqual({ type: 'deploy_index', index: 3 });

    expect(
      resolveTimelineKeyboardAction({
        key: 'Enter',
        isFormField: false,
        focusedIndex: 5,
        currentIndex: 4,
        visibleNodes: window.nodes,
      }),
    ).toBeNull();

    // Début / Fin sautent vers Carte 1 et la carte en cours
    expect(
      resolveTimelineKeyboardAction({
        key: 'Home',
        isFormField: false,
        focusedIndex: 4,
        currentIndex: 4,
        visibleNodes: window.nodes,
      }),
    ).toEqual({ type: 'focus_index', index: 0, shiftWindowCenter: 0 });

    expect(
      resolveTimelineKeyboardAction({
        key: 'End',
        isFormField: false,
        focusedIndex: 1,
        currentIndex: 4,
        visibleNodes: window.nodes,
      }),
    ).toEqual({ type: 'focus_index', index: 4, shiftWindowCenter: 4 });
  });
});

describe('Refonte nav & UX — 5. Formation sortie de la barre du bas et intégrée dans Contrats', () => {
  it('retire Formation et Atelier de la barre de navigation (desktop + mobile) tout en gardant le dévoilement d’Escouade', async () => {
    const earlyHtml = await renderRouteAsync(ROUTES.missions, {});
    // Extraire les deux barres de navigation principale et mobile
    const desktopNav = earlyHtml.match(/<nav aria-label="Navigation principale"[\s\S]*?<\/nav>/)?.[0] ?? '';
    const mobileNav = earlyHtml.match(/<nav aria-label="Navigation mobile"[\s\S]*?<\/nav>/)?.[0] ?? '';

    for (const nav of [desktopNav, mobileNav]) {
      expect(nav).toContain('Accueil');
      expect(nav).toContain('Contrats');
      expect(nav).not.toContain('Formation');
      expect(nav).not.toContain('Atelier');
      // Dévoilement progressif conservé : Escouade encore masquée à 0 tuto / 0 contrat
      expect(nav).not.toContain('Escouade');
    }

    // Une fois un tutoriel complété, Escouade apparaît dans la nav (toujours sans Formation ni Atelier)
    const prog1Tuto = recordMissionVictory(createEmptyProgression(), {
      missionKey: getTutorialProgressKey('tuto1'),
      turns: 4,
      kills: 0,
      salvagersAlive: 1,
    });
    const unlockedHtml = await renderRouteAsync(ROUTES.missions, {
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(prog1Tuto),
    });
    const mobileNavAfter =
      unlockedHtml.match(/<nav aria-label="Navigation mobile"[\s\S]*?<\/nav>/)?.[0] ?? '';
    expect(mobileNavAfter).toContain('Escouade');
    expect(mobileNavAfter).not.toContain('Formation');
    expect(mobileNavAfter).not.toContain('Atelier');
  });

  it('propose la Formation dans Contrats tant qu’inachevée, puis la fait disparaître totalement après les 5 manœuvres', () => {
    const partialHtml = renderComponent(createElement(MissionsPage), ROUTES.missions, {});
    expect(partialHtml).toContain('data-training-invite="true"');
    expect(partialHtml).toContain('Formation tactique');

    let allTutos = createEmptyProgression();
    for (const tuto of TUTORIAL_MISSIONS) {
      allTutos = recordMissionVictory(allTutos, {
        missionKey: getTutorialProgressKey(tuto.id),
        turns: 4,
        kills: 1,
        salvagersAlive: 1,
      });
    }
    const doneHtml = renderComponent(createElement(MissionsPage), ROUTES.missions, {
      [PROGRESSION_STORAGE_KEY]: JSON.stringify(allTutos),
    });
    expect(doneHtml).not.toContain('data-training-invite="true"');
    expect(doneHtml).not.toContain('Formation tactique');
  });
});

describe('Refonte nav & UX — 6. Atelier remplacé par boutons Arme / Armure filtrés par Ferrailleur', () => {
  it('redirige /atelier et /jeu/atelier vers l’Escouade sans 404', () => {
    const routes = createAppRouteObjects();
    const atelierMatch = matchRoutes(routes, ROUTES.workshop);
    const gameAtelierMatch = matchRoutes(routes, ROUTES.gameWorkshop);
    expect(atelierMatch?.at(-1)?.route.path).toBe('atelier');
    expect(gameAtelierMatch?.at(-1)?.route.path).toBe('atelier');
    // Le composant monté est Navigate vers ROUTES.squad / ROUTES.gameSquad
    const el1 = atelierMatch?.at(-1)?.route.element as { props?: { to?: string } };
    const el2 = gameAtelierMatch?.at(-1)?.route.element as { props?: { to?: string } };
    expect(el1?.props?.to).toBe(ROUTES.squad);
    expect(el2?.props?.to).toBe(ROUTES.gameSquad);
  });

  it('affiche les 3 Ferrailleurs chacun avec ses deux boutons Arme et Armure sans liste géante mélangée', () => {
    const html = renderComponent(createElement(SquadPage, { inModal: false }), ROUTES.squad, {
      [UNLOCK_ALL_UI_KEY]: '1',
    });
    const weaponBtns = html.match(/data-member-weapon-btn="[A-Z]"/g) ?? [];
    const armorBtns = html.match(/data-member-armor-btn="[A-Z]"/g) ?? [];
    expect(weaponBtns).toHaveLength(3);
    expect(armorBtns).toHaveLength(3);
    expect(html).not.toContain('data-direct-equip-armory="true"');
    expect(html).not.toContain('id="escouade-ravitaillement"');
  });

  it('filtre les armes par compatibilité châssis, déblocage et budget pour un Ferrailleur précis', () => {
    const baseProg = createEmptyProgression();
    // Progression avec 10 contrats remplis -> plusieurs armes débloquées (dont TORCH_PURGER et ROTARY_AUTOCANNON qui exigent HEAVY)
    let richProg = baseProg;
    for (let i = 1; i <= 10; i += 1) {
      richProg = recordMissionVictory(richProg, {
        missionKey: getProceduralProgressKey(i),
        missionNumber: i,
        turns: 5,
        kills: 4,
        salvagersAlive: 3,
      });
    }

    // Ferrailleur en armure LIGHT avec petit budget (10 ¤) -> exclut les armes lourdes (incompatibles) et consommables > 10 ¤ (hors budget)
    const lightLowBudget = getFilteredMemberWeapons({
      memberArmorId: 'LIGHT',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: richProg,
      purchasedLoadouts: [],
      mandatoryIds: new Set(),
      kitStock: {},
      kitsEnforced: true,
      balance: 10,
      canTransact: true,
    });
    expect(lightLowBudget.items.some((i) => i.loadoutId === 'HEAVY_RIVETER')).toBe(true);
    expect(lightLowBudget.items.some((i) => i.loadoutId === 'ROTARY_AUTOCANNON')).toBe(false);
    expect(lightLowBudget.hiddenIncompatibleCount).toBeGreaterThan(0);
    expect(lightLowBudget.hiddenUnaffordableCount).toBeGreaterThan(0);

    // Ferrailleur en armure HEAVY avec budget 30 ¤ -> voit l'Autocanon (20 ¤) achetable, mais pas les armes verrouillées
    const heavyMidBudget = getFilteredMemberWeapons({
      memberArmorId: 'HEAVY',
      currentLoadoutId: 'HEAVY_RIVETER',
      individual: null,
      progression: richProg,
      purchasedLoadouts: [],
      mandatoryIds: new Set(),
      kitStock: {},
      kitsEnforced: true,
      balance: 30,
      canTransact: true,
    });
    const cannon = heavyMidBudget.items.find((i) => i.loadoutId === 'ROTARY_AUTOCANNON');
    expect(cannon).toBeDefined();
    expect(cannon?.needsPurchase).toBe(true);
    expect(cannon?.canBuyNow).toBe(true);
    expect(cannon?.unitPrice).toBe(20);
    expect(heavyMidBudget.items.some((i) => i.loadoutId === 'GRAVITY_LANCE')).toBe(false);
    expect(heavyMidBudget.hiddenLockedCount).toBeGreaterThan(0);
  });

  it('filtre les armures par compatibilité arme, déblocage et budget, et rend le sélecteur ciblé', () => {
    // Ferrailleur équipé d'une arme lourde (ROTARY_AUTOCANNON) : LIGHT et MEDIUM sont incompatibles et masquées
    const heavyWeaponArmors = getFilteredMemberArmors({
      memberLoadoutId: 'ROTARY_AUTOCANNON',
      currentArmorId: 'HEAVY',
      completedLevels: 6,
      armorStock: { HEAVY: 1 },
      armorsEnforced: true,
      armorsSystemUnlocked: true,
      balance: 50,
      canTransact: true,
    });
    expect(heavyWeaponArmors.items.map((a) => a.armorId)).toEqual(['HEAVY', 'SUPER_HEAVY']);
    expect(heavyWeaponArmors.hiddenIncompatibleCount).toBe(2);
    const superHeavy = heavyWeaponArmors.items.find((a) => a.armorId === 'SUPER_HEAVY');
    expect(superHeavy?.needsPurchase).toBe(true);
    expect(superHeavy?.canBuyNow).toBe(true);
    expect(superHeavy?.unitPrice).toBe(40);

    // Si le budget tombe à 10 ¤, SUPER_HEAVY (40 ¤) disparaît du sélecteur
    const lowBudgetArmors = getFilteredMemberArmors({
      memberLoadoutId: 'ROTARY_AUTOCANNON',
      currentArmorId: 'HEAVY',
      completedLevels: 6,
      armorStock: { HEAVY: 1 },
      armorsEnforced: true,
      armorsSystemUnlocked: true,
      balance: 10,
      canTransact: true,
    });
    expect(lowBudgetArmors.items.map((a) => a.armorId)).toEqual(['HEAVY']);
    expect(lowBudgetArmors.hiddenUnaffordableCount).toBe(1);

    // Rendu de la modale sélecteur sur Chef Lask (Arme)
    const pickerHtml = renderComponent(
      createElement(SquadPage, { inModal: false, initialPicker: { code: 'L', mode: 'weapon' } }),
      ROUTES.squad,
      { [UNLOCK_ALL_UI_KEY]: '1' },
    );
    expect(pickerHtml).toContain('data-equipment-picker="weapon"');
    expect(pickerHtml).toContain('data-picker-member="L"');
    expect(pickerHtml).toContain('Coût :');
  });
});
