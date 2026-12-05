import {
  ARMOR_CATALOG,
  ARMOR_ORDER,
  getMinArmorForLoadout,
  isLoadoutCompatibleWithArmor,
} from '../../game/armors';
import { BODY_CATALOG } from '../../game/catalog/bodies';
import { getEquipmentDef } from '../../game/catalog/equipment';
import type { UnitSpec } from '../../game/catalog/types';
import { ENEMY_PRESETS, enemyCompositionOf, getEnemyProfileOf } from '../../game/enemyProfile';
import { ENEMY_ROSTER_WEIGHTS } from '../../game/generator/difficulty';
import { RULES } from '../../game/rules';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId, MeleeWeapon, RangedWeaponId } from '../../game/types';
import {
  RANGED_WEAPONS,
  describeWeaponRules,
  describeWeaponSummary,
  type JamRule,
  type RangedWeaponDef,
  type WeaponSpecial,
} from '../../game/weapons';
import {
  D100_AMMUNITIONS,
  D100_ARMORS,
  D100_BODIES,
  D100_ENEMY_ARMORS,
  D100_ENEMY_MELEE_WEAPONS,
  D100_LAUNCHERS,
  D100_MELEE_WEAPONS,
  getDefaultAmmoForLauncher,
  isAmmoCompatible,
} from '../../game/d100/catalogs';
import type { DamageType, StatusEffectType } from '../../game/d100/types';
import { getKitDef, STANDARD_ISSUE_LOADOUTS } from '../../economy/kits';
import { CURRENCY_SYMBOL, SHOP_CATALOG_META } from '../../economy/catalogMeta';

export type EncyclopediaCategory = 'weapon' | 'armor' | 'monster';
export type EncyclopediaFilterCategory = 'all' | EncyclopediaCategory;
export type EncyclopediaSortMode = 'catalog' | 'name' | 'cost';

export interface EncyclopediaStat {
  label: string;
  value: string;
  unit?: string;
}

export interface EncyclopediaSectionStats {
  title: string;
  stats: readonly EncyclopediaStat[];
}

export type EncyclopediaSpriteRef =
  | {
      kind: 'salvager-loadout';
      loadoutId: LoadoutId;
      armorId?: ArmorId;
    }
  | {
      kind: 'unit-spec';
      spec: UnitSpec;
      isSalvage: boolean;
    };

export interface EncyclopediaEntry {
  id: string;
  name: string;
  shortName?: string;
  category: EncyclopediaCategory;
  categoryLabel: string;
  subCategory?: 'ranged' | 'melee' | ArmorId | 'fungal';
  summary: string;
  description: string;
  priceCredits: number | null;
  priceLabel: string;
  sortOrder: number;
  sprite: EncyclopediaSpriteRef;
  primaryStats: readonly EncyclopediaStat[];
  detailSections: readonly EncyclopediaSectionStats[];
  affinities: readonly string[];
}

const DAMAGE_TYPE_LABELS: Readonly<Record<DamageType, string>> = {
  KINETIC: 'Cinétique',
  FIRE: 'Thermique',
  ELECTRIC: 'Électrique',
  PLASMA: 'Plasma',
  ANTIMATTER: 'Antimatière',
};

const STATUS_LABELS: Readonly<Record<StatusEffectType, string>> = {
  BLEED: 'Saignement',
  BURN: 'Brûlure',
  SEVERE_BURN: 'Brûlure sévère',
  STUN: 'Étourdissement',
  SERVO_LOCK: 'Verrouillage servo',
  KNOCKBACK: 'Projection',
  ANNIHILATION: 'Annihilation',
};

const JAM_LABELS: Readonly<Record<JamRule, string>> = {
  OVERWATCH_DOUBLE: 'Échec critique en Alerte',
  OVERWATCH_TRIPLE: 'Double échec critique en Alerte',
  ANY_DOUBLE: 'Tout échec critique',
};

const SPECIAL_LABELS: Readonly<Record<WeaponSpecial, string>> = {
  CHAIN: 'Arc en chaîne',
  PIERCE: 'Perforant',
  REPEL: 'Onde de choc (repousse)',
  BLAST: 'Explosion (8 cases)',
  ANTI_ALPHA: 'Anti-Alpha (haute pénétration)',
};

const RANGED_TO_LOADOUT: Readonly<Record<RangedWeaponId, LoadoutId>> = {
  HEAVY_RIVETER: 'HEAVY_RIVETER',
  ROTARY_AUTOCANNON: 'ROTARY_AUTOCANNON',
  TORCH_PURGER: 'TORCH_PURGER',
  PULSE_CARBINE: 'PULSE_CARBINE',
  ARC_PROJECTOR: 'ARC_PROJECTOR',
  CRYO_FLECHETTE: 'CRYO_FLECHETTE',
  COHERENT_BEAM: 'COHERENT_BEAM',
  SONIC_CANNON: 'SONIC_CANNON',
  HELIO_PLASMA: 'HELIO_PLASMA',
  THERMAL_LANCE: 'THERMAL_LANCE',
  SWARM_MISSILES: 'SWARM_MISSILES',
  MAG_RAIL: 'MAG_RAIL',
  GRAVITY_LANCE: 'GRAVITY_LANCE',
};

interface MeleeCatalogMeta {
  id: MeleeWeapon;
  equipmentId: string;
  loadoutId: LoadoutId;
  name: string;
  shortName: string;
  dice: number;
  frontBonus: number;
  parry: boolean;
  doorBonus: boolean;
  shieldFrontDefense: boolean;
  cemMax?: number;
}

const MELEE_WEAPONS_META: readonly MeleeCatalogMeta[] = [
  {
    id: 'HYDRAULIC_CLAW',
    equipmentId: 'hydraulic_claw',
    loadoutId: 'HEAVY_RIVETER',
    name: 'Pince Hydraulique',
    shortName: 'Pince',
    dice: 1,
    frontBonus: 0,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'PLASMA_CUTTER',
    equipmentId: 'plasma_cutter',
    loadoutId: 'FOREMAN_CUTTER',
    name: 'Découpeur Plasma',
    shortName: 'Découpeur',
    dice: 1,
    frontBonus: 1,
    parry: true,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'BREACH_SAW',
    equipmentId: 'breach_saw',
    loadoutId: 'BREACH_SAW',
    name: 'Scie de Brèche',
    shortName: 'Scie',
    dice: 1,
    frontBonus: 0,
    parry: false,
    doorBonus: true,
    shieldFrontDefense: false,
  },
  {
    id: 'DUAL_SHEARS',
    equipmentId: 'dual_shear_right',
    loadoutId: 'DUAL_SHEARS',
    name: 'Doubles Cisailles',
    shortName: 'Cisailles',
    dice: 2,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
  },
  {
    id: 'PNEUMATIC_RAM',
    equipmentId: 'pneumatic_ram',
    loadoutId: 'RAM_SHIELD',
    name: 'Bélier Pneumatique & Bouclier',
    shortName: 'Bélier',
    dice: 1,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: true,
  },
  {
    id: 'CEM_PIKE',
    equipmentId: 'cem_pike',
    loadoutId: 'CEM_OPERATOR',
    name: 'Pique CEM',
    shortName: 'Pique CEM',
    dice: 1,
    frontBonus: 1,
    parry: false,
    doorBonus: false,
    shieldFrontDefense: false,
    cemMax: RULES.cemOpEnergy,
  },
];

const SHOWCASE_LOADOUT_BY_ARMOR: Readonly<Record<ArmorId, LoadoutId>> = {
  LIGHT: 'PULSE_CARBINE',
  MEDIUM: 'FOREMAN_CUTTER',
  HEAVY: 'ROTARY_AUTOCANNON',
  SUPER_HEAVY: 'SWARM_MISSILES',
};

const ENEMY_D100_MELEE_KEY: Readonly<Record<string, string>> = {
  spored_host: 'fungal_claws',
  spored_creeper: 'fungal_creeper_claws',
  spored_brute: 'fungal_thorn_spurs',
  mycelium_mother: 'fungal_scythes',
};

function formatLoadoutPrice(loadoutId: LoadoutId): { priceCredits: number | null; priceLabel: string } {
  if (STANDARD_ISSUE_LOADOUTS.includes(loadoutId)) {
    return { priceCredits: 0, priceLabel: 'Gratuit (dotation standard)' };
  }
  const kit = getKitDef(loadoutId);
  if (!kit) return { priceCredits: null, priceLabel: '—' };
  return { priceCredits: kit.price, priceLabel: `${kit.price} ${CURRENCY_SYMBOL}` };
}

function getLicenseInfo(loadoutId: LoadoutId): string | null {
  const meta = SHOP_CATALOG_META.find((item) => item.loadoutId === loadoutId);
  if (!meta) return null;
  const req = (meta.requiredLevels ?? 0) > 0 ? `, ${meta.requiredLevels} contrat(s) requis` : '';
  return `Qualification « ${meta.name} » : ${meta.price} ${CURRENCY_SYMBOL}${req}`;
}

function buildRangedWeaponEntry(def: RangedWeaponDef, sortOrder: number): EncyclopediaEntry {
  const loadoutId = RANGED_TO_LOADOUT[def.id];
  const minArmorId = getMinArmorForLoadout(loadoutId);
  const minArmor = ARMOR_CATALOG[minArmorId];
  const { priceCredits, priceLabel } = formatLoadoutPrice(loadoutId);
  const apCost = def.mode === 'AREA' ? RULES.salvagerCosts.torch : RULES.salvagerCosts.shoot;
  const rangeStr = def.range === null ? 'Illimitée (LdV)' : `${def.range}`;
  const ammoStr = def.ammo === null ? 'Illimitées' : `${def.ammo}`;
  const equipDef = getEquipmentDef(def.equipmentId);

  const launcher = D100_LAUNCHERS[def.equipmentId];
  const defaultAmmo = launcher ? getDefaultAmmoForLauncher(launcher) : null;
  const dmgValue = defaultAmmo
    ? `${Math.round(defaultAmmo.minDamage * (launcher?.damageMultiplier ?? 1))}–${Math.round(defaultAmmo.maxDamage * (launcher?.damageMultiplier ?? 1))}`
    : '—';

  const primaryStats: EncyclopediaStat[] = [
    { label: 'Mode', value: def.mode === 'AREA' ? 'Tir de zone (section)' : 'Tir direct' },
    { label: 'Coût', value: `${apCost}`, unit: 'PA' },
    { label: 'Portée', value: rangeStr, unit: def.range === null ? undefined : 'cases' },
    {
      label: 'Dégâts',
      value: dmgValue,
      unit: launcher && launcher.burstCount > 1 ? `PV ×${launcher.burstCount}` : 'PV',
    },
    { label: 'Munitions', value: ammoStr, unit: def.ammo === null ? undefined : 'charges' },
    { label: 'État d’Alerte', value: def.overwatch ? 'Autorisé' : 'Interdit' },
  ];

  const tacticalStats: EncyclopediaStat[] = [...primaryStats];
  if (def.reloadAmmo !== null) {
    tacticalStats.push({
      label: 'Rechargement',
      value: `+${def.reloadAmmo} charges (${RULES.salvagerCosts.reload} PA)`,
    });
  }
  if (def.jam) {
    tacticalStats.push({ label: 'Enrayage / Surchauffe', value: JAM_LABELS[def.jam] });
  }
  if (def.explodesOnReloadedTriple) {
    tacticalStats.push({
      label: 'Surcharge après recharge',
      value: 'Double échec critique → explosion',
    });
  }
  if (def.special) {
    tacticalStats.push({
      label: 'Capacité spéciale',
      value: SPECIAL_LABELS[def.special],
    });
  }
  if (def.mode === 'AREA') {
    tacticalStats.push({
      label: 'Feu persistant',
      value: def.persistentFire === false ? 'Non (arc froid)' : 'Oui (fin du tour)',
    });
  }

  const detailSections: EncyclopediaSectionStats[] = [{ title: 'Règles tactiques', stats: tacticalStats }];

  if (launcher) {
    detailSections.push({
      title: 'Lanceur d100',
      stats: [
        { label: 'Précision (mod.)', value: `${launcher.accuracyMod >= 0 ? '+' : ''}${launcher.accuracyMod}` },
        { label: 'Portée optimale / max', value: `${launcher.optimalRange} / ${launcher.maxRange}`, unit: 'cases' },
        { label: 'Perte par case', value: `-${launcher.rangeFalloffPerTile}`, unit: '%/case' },
        { label: 'Rafale', value: `${launcher.burstCount}`, unit: 'tirs' },
        { label: 'Chargeur', value: `${launcher.magazineSize}`, unit: 'coups' },
        { label: 'Rechargement', value: `${launcher.reloadApCost}`, unit: 'PA' },
        { label: 'Multiplicateur dégâts', value: `×${launcher.damageMultiplier}` },
        { label: 'Bonus critique', value: `+${launcher.critBonus}`, unit: '%' },
      ],
    });

    const compatibleAmmos = Object.values(D100_AMMUNITIONS).filter((a) => isAmmoCompatible(launcher, a));
    for (const ammo of compatibleAmmos) {
      const ammoStats: EncyclopediaStat[] = [
        { label: 'Type de dégâts', value: DAMAGE_TYPE_LABELS[ammo.damageType] },
        { label: 'Dégâts', value: `${ammo.minDamage}–${ammo.maxDamage}` },
        { label: 'Pénétration armure', value: `${ammo.armorPenetration}`, unit: '%' },
        { label: 'Usure armure', value: `×${ammo.armorWearMultiplier}` },
        { label: 'Critique', value: `${ammo.critChance}`, unit: '%' },
      ];
      if (ammo.energyDrainMultiplier > 0) {
        ammoStats.push({ label: 'Drain énergie', value: `×${ammo.energyDrainMultiplier}` });
      }
      if (ammo.statusEffect) {
        ammoStats.push({
          label: 'Effet de statut',
          value: `${STATUS_LABELS[ammo.statusEffect.type]} (${ammo.statusEffect.applyChance}%)`,
        });
      }
      detailSections.push({
        title: `Munition d100 — ${ammo.name}`,
        stats: ammoStats,
      });
    }
  }

  const affinities: string[] = [
    `Armure minimale : ${minArmor.categoryLabel} (${minArmor.shortName})`,
    ...describeWeaponRules(def),
  ];
  const license = getLicenseInfo(loadoutId);
  if (license) affinities.push(license);
  if (equipDef?.description) affinities.push(equipDef.description);

  return {
    id: `weapon:${def.id}`,
    name: def.name,
    shortName: def.shortName,
    category: 'weapon',
    categoryLabel: 'Arme à distance',
    subCategory: 'ranged',
    summary: `${describeWeaponSummary(def)} · ${priceLabel}`,
    description: LOADOUT_CATALOG[loadoutId]?.mechanicSummary ?? describeWeaponSummary(def),
    priceCredits,
    priceLabel,
    sortOrder,
    sprite: {
      kind: 'salvager-loadout',
      loadoutId,
      armorId: minArmorId,
    },
    primaryStats,
    detailSections,
    affinities,
  };
}

function buildMeleeWeaponEntry(meta: MeleeCatalogMeta, sortOrder: number): EncyclopediaEntry {
  const minArmorId = getMinArmorForLoadout(meta.loadoutId);
  const minArmor = ARMOR_CATALOG[minArmorId];
  const { priceCredits, priceLabel } = formatLoadoutPrice(meta.loadoutId);
  const loadoutMeta = LOADOUT_CATALOG[meta.loadoutId];
  const d100Melee = D100_MELEE_WEAPONS[meta.id.toLowerCase()];

  const primaryStats: EncyclopediaStat[] = [
    { label: 'Portée', value: 'Contact (adjacent)' },
    { label: 'Coût', value: `${d100Melee?.apCost ?? RULES.salvagerCosts.melee}`, unit: 'PA' },
    {
      label: 'Dégâts',
      value: d100Melee ? `${d100Melee.minDamage}–${d100Melee.maxDamage}` : '—',
      unit: 'PV',
    },
    {
      label: 'Bonus parade',
      value: d100Melee ? `+${d100Melee.parryBonus}` : '0',
      unit: '%',
    },
  ];

  const tacticalStats: EncyclopediaStat[] = [...primaryStats];
  if (meta.parry) {
    tacticalStats.push({ label: 'Parade', value: 'Parade renforcée (de face)' });
  }
  if (meta.doorBonus) {
    tacticalStats.push({ label: 'Ouverture de sas', value: 'Brèche automatique sur les sas' });
  }
  if (meta.shieldFrontDefense) {
    tacticalStats.push({ label: 'Bouclier de Coque', value: 'Protection frontale en défense' });
  }
  if (meta.cemMax !== undefined) {
    tacticalStats.push({
      label: 'Charges CEM',
      value: `Réserve ${meta.cemMax} énergie (décharge électrique)`,
    });
  }

  const detailSections: EncyclopediaSectionStats[] = [{ title: 'Règles tactiques', stats: tacticalStats }];

  if (d100Melee) {
    const d100Stats: EncyclopediaStat[] = [
      { label: 'Type de dégâts', value: DAMAGE_TYPE_LABELS[d100Melee.damageType] },
      { label: 'Dégâts', value: `${d100Melee.minDamage}–${d100Melee.maxDamage}` },
      { label: 'Pénétration armure', value: `${d100Melee.armorPenetration}`, unit: '%' },
      { label: 'Bonus parade', value: `+${d100Melee.parryBonus}`, unit: '%' },
      { label: 'Critique', value: `${d100Melee.critChance}`, unit: '%' },
      { label: 'Coût', value: `${d100Melee.apCost}`, unit: 'PA' },
    ];
    if ((d100Melee.energyCostPerSwing ?? 0) > 0) {
      d100Stats.push({ label: 'Coût énergie', value: `${d100Melee.energyCostPerSwing}` });
    }
    if (d100Melee.statusEffect) {
      d100Stats.push({
        label: 'Effet de statut',
        value: `${STATUS_LABELS[d100Melee.statusEffect.type]} (${d100Melee.statusEffect.applyChance}%)`,
      });
    }
    detailSections.push({ title: 'Caractéristiques d100 — Mêlée', stats: d100Stats });
  }

  const affinities: string[] = [
    `Armure minimale : ${minArmor.categoryLabel} (${minArmor.shortName})`,
    ...(loadoutMeta?.mechanics ?? []),
  ];
  const license = getLicenseInfo(meta.loadoutId);
  if (license) affinities.push(license);

  const dmgText = d100Melee ? `${d100Melee.minDamage}–${d100Melee.maxDamage} PV` : 'Contact';
  return {
    id: `weapon:${meta.id}`,
    name: meta.name,
    shortName: meta.shortName,
    category: 'weapon',
    categoryLabel: 'Arme de mêlée',
    subCategory: 'melee',
    summary: `Mêlée ${dmgText} · Contact · ${priceLabel}`,
    description: loadoutMeta?.mechanicSummary ?? `Arme de corps-à-corps (${dmgText}).`,
    priceCredits,
    priceLabel,
    sortOrder,
    sprite: {
      kind: 'salvager-loadout',
      loadoutId: meta.loadoutId,
      armorId: minArmorId,
    },
    primaryStats,
    detailSections,
    affinities,
  };
}

function buildArmorEntry(armorId: ArmorId, sortOrder: number): EncyclopediaEntry {
  const def = ARMOR_CATALOG[armorId];
  const priceLabel = def.price === 0 ? 'Gratuit (dotation standard)' : `${def.price} ${CURRENCY_SYMBOL}`;
  const compatibleLoadouts = LOADOUT_ORDER.filter((l) => isLoadoutCompatibleWithArmor(l, armorId)).map(
    (l) => LOADOUT_CATALOG[l].weaponLabel,
  );

  const d100Armor = D100_ARMORS[armorId];

  const primaryStats: EncyclopediaStat[] = [
    { label: 'Points d’Action', value: `${def.ap}`, unit: 'PA/tour' },
    { label: 'Servomoteurs', value: def.servoLabel },
    { label: 'Intégrité max', value: `${d100Armor?.maxIntegrity ?? 40}` },
    {
      label: 'Réduction / Absorption',
      value: `${d100Armor?.fixedReduction ?? 0} / ${d100Armor?.absorptionPercent ?? 0} %`,
    },
    { label: 'Contrats requis', value: `${def.requiredLevels}` },
    { label: 'Prix', value: priceLabel },
  ];

  const detailSections: EncyclopediaSectionStats[] = [
    { title: 'Règles tactiques', stats: primaryStats },
  ];

  if (d100Armor) {
    detailSections.push({
      title: 'Blindage & Énergie d100',
      stats: [
        { label: 'Intégrité max', value: `${d100Armor.maxIntegrity}` },
        { label: 'Réduction fixe', value: `${d100Armor.fixedReduction}` },
        { label: 'Absorption', value: `${d100Armor.absorptionPercent}`, unit: '%' },
        { label: 'Énergie max', value: `${d100Armor.maxEnergy}` },
        { label: 'Drain / tour', value: `${d100Armor.energyDrainPerTurn}` },
        { label: 'Bonus Force servo', value: `+${d100Armor.servoStrengthBonus}` },
        {
          label: 'Bonus Esquive servo',
          value: `${d100Armor.servoDodgeBonus >= 0 ? '+' : ''}${d100Armor.servoDodgeBonus}`,
        },
        ...(Object.entries(d100Armor.typeResistances) as [DamageType, number][]).map(([type, val]) => ({
          label: `Résistance ${DAMAGE_TYPE_LABELS[type]}`,
          value: `${val >= 0 ? '+' : ''}${val}`,
          unit: '%',
        })),
      ],
    });
  }

  const affinities: string[] = [
    ...def.mechanics,
    `Armements compatibles (${compatibleLoadouts.length}) : ${compatibleLoadouts.join(', ')}`,
  ];

  return {
    id: `armor:${armorId}`,
    name: def.name,
    shortName: def.shortName,
    category: 'armor',
    categoryLabel: def.categoryLabel,
    subCategory: armorId,
    summary: `${def.ap} PA · ${def.servoLabel} · ${priceLabel}`,
    description: def.description,
    priceCredits: def.price,
    priceLabel,
    sortOrder,
    sprite: {
      kind: 'salvager-loadout',
      loadoutId: SHOWCASE_LOADOUT_BY_ARMOR[armorId],
      armorId,
    },
    primaryStats,
    detailSections,
    affinities,
  };
}

function tiersOfPreset(presetId: string): number[] {
  return Object.entries(ENEMY_ROSTER_WEIGHTS)
    .filter(([, weights]) => (weights[presetId] ?? 0) > 0)
    .map(([tier]) => Number(tier));
}

function buildMonsterEntry(presetId: string, sortOrder: number): EncyclopediaEntry {
  const preset = ENEMY_PRESETS.find((p) => p.id === presetId)!;
  const profile = getEnemyProfileOf(enemyCompositionOf(preset.id));
  const body = BODY_CATALOG[preset.bodyId];
  const tiers = tiersOfPreset(preset.id);

  const d100Body = D100_BODIES[preset.bodyId];
  const d100Armor = D100_ENEMY_ARMORS[preset.bodyId];
  const d100MeleeKey = ENEMY_D100_MELEE_KEY[preset.bodyId];
  const d100Melee = d100MeleeKey ? D100_ENEMY_MELEE_WEAPONS[d100MeleeKey] : undefined;

  const primaryStats: EncyclopediaStat[] = [
    { label: 'Points d’Action', value: `${profile.ap}`, unit: 'PA/tour' },
    { label: 'PV max', value: `${d100Body?.maxHP ?? 28}`, unit: 'PV' },
    { label: 'Mêlée', value: `${d100Body?.meleeSkill ?? 78}`, unit: '%' },
    { label: 'Coût de recul', value: `${profile.backCost}`, unit: 'PA' },
  ];
  if (profile.sporeVeilRange !== null) {
    primaryStats.push({ label: 'Voile de spores', value: `≤ ${profile.sporeVeilRange}`, unit: 'cases' });
  }

  const traitStats: EncyclopediaStat[] = [];
  if (profile.grapple) {
    traitStats.push({ label: 'Saisie', value: 'Bloque le recul du Ferrailleur au contact' });
  }
  const immunities: string[] = [];
  if (profile.immuneFire) immunities.push('Feu');
  if (profile.immuneCem) immunities.push('Décharge CEM');
  if (profile.immuneBlast) immunities.push('Éclats');
  if (immunities.length > 0) {
    traitStats.push({ label: 'Immunités', value: immunities.join(', ') });
  }

  const detailSections: EncyclopediaSectionStats[] =
    traitStats.length > 0 ? [{ title: 'Particularités tactiques', stats: traitStats }] : [];

  if (d100Body) {
    const bodyStats: EncyclopediaStat[] = [
      { label: 'PV max', value: `${d100Body.maxHP}` },
      { label: 'Mêlée (compétence)', value: `${d100Body.meleeSkill}`, unit: '%' },
      { label: 'Esquive de base', value: `${d100Body.baseDodge}`, unit: '%' },
      { label: 'Force', value: `${d100Body.baseStrength}` },
      { label: 'Initiative', value: `${d100Body.initiative}` },
    ];
    for (const [status, val] of Object.entries(d100Body.statusResistances)) {
      if (val !== undefined) {
        bodyStats.push({
          label: `Résistance ${STATUS_LABELS[status as StatusEffectType]}`,
          value: `${val}`,
          unit: '%',
        });
      }
    }
    detailSections.push({ title: 'Modèle d100 — Organisme', stats: bodyStats });
  }

  if (d100Armor) {
    detailSections.push({
      title: `Modèle d100 — ${d100Armor.name}`,
      stats: [
        { label: 'Intégrité carapace', value: `${d100Armor.maxIntegrity}` },
        { label: 'Réduction fixe', value: `${d100Armor.fixedReduction}` },
        { label: 'Absorption', value: `${d100Armor.absorptionPercent}`, unit: '%' },
        ...(Object.entries(d100Armor.typeResistances) as [DamageType, number][]).map(([type, val]) => ({
          label: `Résistance ${DAMAGE_TYPE_LABELS[type]}`,
          value: `${val >= 0 ? '+' : ''}${val}`,
          unit: '%',
        })),
      ],
    });
  }

  if (d100Melee) {
    detailSections.push({
      title: `Modèle d100 — ${d100Melee.name}`,
      stats: [
        { label: 'Dégâts', value: `${d100Melee.minDamage}–${d100Melee.maxDamage}` },
        { label: 'Pénétration armure', value: `${d100Melee.armorPenetration}`, unit: '%' },
        { label: 'Critique', value: `${d100Melee.critChance}`, unit: '%' },
        ...(d100Melee.statusEffect
          ? [
              {
                label: 'Effet de statut',
                value: `${STATUS_LABELS[d100Melee.statusEffect.type]} (${d100Melee.statusEffect.applyChance}%)`,
              },
            ]
          : []),
      ],
    });
  }

  const affinities: string[] = [];
  if (preset.isMyceliumMother) {
    affinities.push('Apparition : Premier Écho de valeur 3 des contrats Mycète-Mère');
  } else if (tiers.length > 0) {
    affinities.push(`Apparition : contrats de palier ${tiers.join(', ')}`);
  }
  if (body?.description) affinities.push(body.description);

  const armorSummary = d100Armor
    ? `${d100Armor.name} (${d100Body?.maxHP ?? '?'} PV)`
    : `${d100Body?.maxHP ?? '?'} PV`;
  return {
    id: `monster:${preset.id}`,
    name: preset.name,
    shortName: body?.shortName,
    category: 'monster',
    categoryLabel: preset.isMyceliumMother ? 'Hôte Alpha' : 'Monstre',
    subCategory: 'fungal',
    summary: `${profile.ap} PA · Mêlée ${d100Body?.meleeSkill ?? 78}% · ${armorSummary}`,
    description: preset.description ?? body?.description ?? '',
    priceCredits: null,
    priceLabel: '—',
    sortOrder,
    sprite: {
      kind: 'unit-spec',
      spec: {
        bodyId: preset.bodyId,
        equipment: preset.equipment,
        roleId: preset.roleId,
      },
      isSalvage: false,
    },
    primaryStats,
    detailSections,
    affinities,
  };
}

/**
 * Transforme les catalogues réels du jeu en entrées d'encyclopédie normalisées.
 * Fonction pure, déterministe et sans dépendance DOM.
 */
export function buildEncyclopediaEntries(): readonly EncyclopediaEntry[] {
  const entries: EncyclopediaEntry[] = [];
  let order = 0;

  for (const weaponDef of Object.values(RANGED_WEAPONS)) {
    entries.push(buildRangedWeaponEntry(weaponDef, order++));
  }
  for (const meleeMeta of MELEE_WEAPONS_META) {
    entries.push(buildMeleeWeaponEntry(meleeMeta, order++));
  }
  for (const armorId of ARMOR_ORDER) {
    entries.push(buildArmorEntry(armorId, order++));
  }
  for (const preset of ENEMY_PRESETS) {
    entries.push(buildMonsterEntry(preset.id, order++));
  }

  return entries;
}

function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterAndSortEncyclopediaEntries(
  entries: readonly EncyclopediaEntry[],
  options: {
    category: EncyclopediaFilterCategory;
    query: string;
    sort: EncyclopediaSortMode;
  },
): readonly EncyclopediaEntry[] {
  const q = normalizeSearch(options.query);
  const filtered = entries.filter((entry) => {
    if (options.category !== 'all' && entry.category !== options.category) return false;
    if (!q) return true;
    const haystack = normalizeSearch(
      `${entry.name} ${entry.shortName ?? ''} ${entry.categoryLabel} ${entry.summary} ${entry.description}`,
    );
    return haystack.includes(q);
  });

  if (options.sort === 'name') {
    return [...filtered].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }
  if (options.sort === 'cost') {
    return [...filtered].sort((a, b) => {
      const ca = a.priceCredits ?? Number.MAX_SAFE_INTEGER;
      const cb = b.priceCredits ?? Number.MAX_SAFE_INTEGER;
      if (ca !== cb) return ca - cb;
      return a.sortOrder - b.sortOrder;
    });
  }
  return filtered;
}
