import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SquadRosterSection } from '../../components/ux/SquadRosterSection';
import { createDefaultSquadPaintConfig } from '../../paint/storage';
import { createEmptyProgression } from '../../utils/progression';
import { getEdgeKey } from '../board';
import { fireRiveterAt, resolveCloseAssault } from '../combat';
import { buildSalvagerSnapshot } from '../d100';
import { applyGameAction, createInitialState, startMission } from '../engine';
import {
  assignPoolIndividualToSlot,
  buildAffinitiesByCode,
  createDefaultIndividualsState,
  generateIndividual,
  rotateIndividualPool,
} from '../individuals';
import { TUTORIAL_MISSIONS } from '../tutorial';
import type { LoadoutId } from '../types';
import {
  MAX_COMBAT_DATA_PER_MISSION,
  MAX_COMBAT_DATA_PER_SALVAGER,
  MAX_RECRUIT_SKILL_BONUS,
  MAX_VETERAN_LEVEL,
  VETERAN_LEVEL_THRESHOLDS,
  computeMissionCombatData,
  computeSalvagerCombatData,
  computeVeteranLevel,
  createEmptyVeteranState,
  describeVeteranBonus,
  parseVeteranState,
  recordCombatData,
} from '../veterans';
import { REFERENCE_MISSIONS } from '../__fixtures__/referenceMissions';

describe('Axe 5b — données de combat et progression des vétérans', () => {
  it('calcule les données de combat par survivant selon dégâts, abattages et tours, et 0 pour les morts', () => {
    const aliveLow = {
      alive: true,
      combatStats: { damageDealt: 0, kills: 0, turnsSurvived: 3 },
    };
    const aliveMed = {
      alive: true,
      combatStats: { damageDealt: 30, kills: 1, turnsSurvived: 5 },
    };
    const aliveHighKills = {
      alive: true,
      combatStats: { damageDealt: 30, kills: 4, turnsSurvived: 5 },
    };
    const aliveOverCap = {
      alive: true,
      combatStats: { damageDealt: 999, kills: 20, turnsSurvived: 50 },
    };
    const deadHero = {
      alive: false,
      combatStats: { damageDealt: 250, kills: 8, turnsSurvived: 10 },
    };

    expect(computeSalvagerCombatData(deadHero, 10)).toBe(0);
    expect(computeSalvagerCombatData(aliveLow, 3)).toBe(3); // 0 + 0 + 3
    expect(computeSalvagerCombatData(aliveMed, 5)).toBe(12); // 3 + 4 + 5
    expect(computeSalvagerCombatData(aliveHighKills, 5)).toBe(24); // 3 + 16 + 5 > 12
    expect(computeSalvagerCombatData(aliveHighKills, 5)).toBeGreaterThan(
      computeSalvagerCombatData(aliveMed, 5),
    );
    expect(computeSalvagerCombatData(aliveOverCap, 50)).toBe(MAX_COMBAT_DATA_PER_SALVAGER);
  });

  it('enregistre dégâts et abattages réels en combat et n’accorde des données que sur contrat réussi hors tutoriel', () => {
    const base = applyGameAction(createInitialState(0, REFERENCE_MISSIONS[0]), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission: REFERENCE_MISSIONS[0],
      timerEnabled: false,
      seed: 123,
    }).state;
    const d1 = getEdgeKey(4, 8, 5, 8);
    const armed = {
      ...base,
      doors: { ...base.doors, [d1]: { ...base.doors[d1], open: true } },
      spored: [{ id: 's1', x: 6, y: 8, dir: 3 as const, ap: 6, actedThisTurn: false, alive: true }],
    };

    // Tir critique -> touche / élimine s1 et met à jour combatStats du tireur
    const shot = fireRiveterAt(armed, armed.salvagers[0].id, 's1', false, { rng: () => 0.01 });
    const shooterStats = shot.state.salvagers[0].combatStats;
    expect(shooterStats?.damageDealt ?? 0).toBeGreaterThan(0);

    // Assaut mêlée offensif sur un autre Sporulé
    const meleeArena = {
      ...shot.state,
      spored: [
        {
          id: 's2',
          x: armed.salvagers[0].x + 1,
          y: armed.salvagers[0].y,
          dir: 3 as const,
          ap: 6,
          actedThisTurn: false,
          alive: true,
        },
      ],
    };
    const melee = resolveCloseAssault(meleeArena, armed.salvagers[0].id, 's2', true, {
      rng: () => 0.01,
    });
    expect(melee.state.salvagers[0].combatStats!.damageDealt).toBeGreaterThanOrEqual(
      shooterStats!.damageDealt,
    );

    // Sur défaite -> 0 donnée rapportée
    const defeatReport = computeMissionCombatData({
      ...melee.state,
      gameOver: { victory: false, message: 'Échec' },
    });
    expect(defeatReport.totalData).toBe(0);

    // Sur tutoriel réussi -> 0 donnée rapportée
    const tutoState = startMission(
      createInitialState(0, TUTORIAL_MISSIONS[0]),
      0,
      false,
      { rng: () => 0.5 },
      TUTORIAL_MISSIONS[0],
    ).state;
    expect(
      computeMissionCombatData({
        ...tutoState,
        gameOver: { victory: true, message: 'Tuto OK' },
      }).totalData,
    ).toBe(0);

    // Sur contrat réussi avec 1 mort et 4 survivants -> le mort donne 0, les survivants donnent > 0 et <= 200
    const wonReport = computeMissionCombatData({
      ...melee.state,
      turn: 4,
      salvagers: melee.state.salvagers.map((u, idx) =>
        idx === 4
          ? { ...u, alive: false, combatStats: { damageDealt: 100, kills: 5, turnsSurvived: 4 } }
          : u,
      ),
      gameOver: { victory: true, message: 'Victoire' },
    });
    expect(wonReport.entries[4].dataEarned).toBe(0);
    expect(wonReport.totalData).toBeGreaterThan(0);
    expect(wonReport.totalData).toBeLessThanOrEqual(MAX_COMBAT_DATA_PER_MISSION);
  });

  it('améliore durablement les nouvelles recrues sans modifier les existantes et respecte le plafond d100', () => {
    // 1. Avant progression (niveau 0)
    const roster0 = createDefaultIndividualsState(2026);
    const existingLeader = roster0.assignedByCode.L;
    const existingPoolIds = roster0.pool.map((p) => p.id);
    const recruitLv0 = generateIndividual(9001, undefined, 0);
    expect(recruitLv0.rangedSkillBonus ?? 0).toBe(0);
    expect(recruitLv0.meleeSkillBonus ?? 0).toBe(0);

    // 2. Progression jusqu'au niveau 2 (120 données) -> +4 Tir / +4 Mêlée
    let vet = createEmptyVeteranState();
    vet = recordCombatData(vet, 120).next;
    expect(vet.baseLevel).toBe(2);

    const recruitLv2 = generateIndividual(9001, undefined, vet.baseLevel);
    expect(recruitLv2.id).toBe(recruitLv0.id); // identité stable par graine
    expect(recruitLv2.veteranLevel).toBe(2);
    expect(recruitLv2.rangedSkillBonus).toBe(4);
    expect(recruitLv2.meleeSkillBonus).toBe(4);

    // Renouvellement du vivier : les nouvelles recrues sont meilleures, le titulaire existant reste inchangé
    const rotated = rotateIndividualPool(roster0, 6, vet.baseLevel);
    expect(rotated.assignedByCode.L).toEqual(existingLeader);
    expect(rotated.assignedByCode.L.rangedSkillBonus ?? 0).toBe(0);
    expect(rotated.pool[0].rangedSkillBonus).toBe(4);
    expect(rotated.pool.map((p) => p.id)).not.toEqual(existingPoolIds);

    // 3. Plafond strict : même avec 10 000 données, baseLevel <= MAX_VETERAN_LEVEL (4) et bonus <= +8
    vet = recordCombatData(vet, 200).next;
    vet = recordCombatData(vet, 200).next;
    vet = recordCombatData(vet, 200).next;
    expect(computeVeteranLevel(10_000)).toBe(MAX_VETERAN_LEVEL);
    expect(vet.baseLevel).toBe(MAX_VETERAN_LEVEL);

    const recruitCapped = generateIndividual(9001, undefined, 99);
    expect(recruitCapped.veteranLevel).toBe(MAX_VETERAN_LEVEL);
    expect(recruitCapped.rangedSkillBonus).toBe(MAX_RECRUIT_SKILL_BONUS);
    expect(recruitCapped.meleeSkillBonus).toBe(MAX_RECRUIT_SKILL_BONUS);

    // Vérification sur le moteur d100 : une recrue plafonnée progresse par rapport au niveau 0 et reste dans [5, 95]
    const stateLv0 = rotateIndividualPool(roster0, 6, 0);
    const stateCapped = rotateIndividualPool(roster0, 6, vet.baseLevel);
    const recruit0 = stateLv0.pool[0];
    const recruitMax = stateCapped.pool[0];
    const withRecruitLv0 = assignPoolIndividualToSlot(stateLv0, 'L', recruit0.id);
    const withRecruitCapped = assignPoolIndividualToSlot(stateCapped, 'L', recruitMax.id);
    const mission = { ...REFERENCE_MISSIONS[0], squad: { L: recruitMax.preferredLoadoutId } };
    const gameLv0 = applyGameAction(createInitialState(0, mission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      customAffinities: buildAffinitiesByCode(withRecruitLv0, {
        L: recruit0.preferredLoadoutId,
      }),
      seed: 10,
    }).state;
    const gameCapped = applyGameAction(createInitialState(0, mission), {
      type: 'START_MISSION',
      missionIndex: 0,
      mission,
      timerEnabled: false,
      customAffinities: buildAffinitiesByCode(withRecruitCapped, {
        L: recruitMax.preferredLoadoutId,
      }),
      seed: 10,
    }).state;
    const snapLv0 = buildSalvagerSnapshot(gameLv0.salvagers[0]);
    const snapCapped = buildSalvagerSnapshot(gameCapped.salvagers[0]);
    expect(snapCapped.body.rangedSkill).toBeGreaterThan(snapLv0.body.rangedSkill);
    expect(snapCapped.body.meleeSkill).toBeGreaterThan(snapLv0.body.meleeSkill);
    expect(snapCapped.body.rangedSkill).toBeLessThanOrEqual(95);
    expect(snapCapped.body.meleeSkill).toBeLessThanOrEqual(95);
  });

  it('affiche le niveau, les données cumulées et l’effet concret dans le panneau Atelier', () => {
    const vet = parseVeteranState({
      version: 1,
      totalData: VETERAN_LEVEL_THRESHOLDS[1] + 20,
      baseLevel: 99, // doit être recalculé de façon autoritaire depuis totalData
      missionsRecorded: 2,
    });
    expect(vet.baseLevel).toBe(1);
    expect(describeVeteranBonus(vet.baseLevel)).toContain('+2 Tir');

    const roster = rotateIndividualPool(createDefaultIndividualsState(77), 6, vet.baseLevel);
    const html = renderToStaticMarkup(
      createElement(SquadRosterSection, {
        paintDraft: createDefaultSquadPaintConfig(),
        loadoutDraft: {
          L: 'FOREMAN_CUTTER',
          Z: 'TORCH_PURGER',
          G: 'ROTARY_AUTOCANNON',
          D: 'BREACH_SAW',
          N: 'HEAVY_RIVETER',
        },
        armorDraft: {
          L: 'MEDIUM',
          Z: 'MEDIUM',
          G: 'HEAVY',
          D: 'MEDIUM',
          N: 'MEDIUM',
        },
        activeCode: 'L',
        nameInput: 'Chef Lask',
        previewDir: 2,
        displayedPreviewSrc: '',
        activeConsortium: null,
        individualsState: roster,
        veteranState: vet,
        comparedRecruit: roster.pool[0],
        mandatoryIds: new Set<LoadoutId>(),
        progression: createEmptyProgression(),
        purchasedLoadouts: [],
        catalogComposition: { ok: true, body: { shortName: 'Bastion' } },
        onSelectSalvager: () => undefined,
        onRotatePreview: () => undefined,
        onNameChange: () => undefined,
        onSelectRecruit: () => undefined,
        onRotatePool: () => undefined,
        onAssignRecruit: () => undefined,
      }),
    );

    expect(html).toContain('Données de combat &amp; Vétérans');
    expect(html).toContain('1/4');
    expect(html).toContain('60 / 120 données');
    expect(html).toContain('+2 Tir · +2 Mêlée sur les nouvelles recrues');
  });
});
