import { ARMOR_CATALOG, getMinArmorForLoadout } from '../../game/armors';
import { LOADOUTS } from '../../game/missions';
import { RULES } from '../../game/rules';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId, MeleeWeapon } from '../../game/types';
import { RANGED_WEAPONS, type JamRule } from '../../game/weapons';
import { DEFAULT_SALVAGE_PALETTE, type PaintPalette } from '../../paint/palette';
import { composeSalvagerSvg } from '../../paint/salvagerSvg';

export interface StatRow {
  label: string;
  value: string;
  highlight?: 'positive' | 'warn' | 'accent';
}

const JAM_LABELS: Record<JamRule, string> = {
  OVERWATCH_DOUBLE: 'S’enraye sur un double en Alerte',
  OVERWATCH_TRIPLE: 'S’enraye sur un triple en Alerte',
  ANY_DOUBLE: 'Surchauffe sur tout double (tir ou Alerte)',
};

const MELEE_LABELS: Record<MeleeWeapon, string> = {
  HYDRAULIC_CLAW: 'Pince Hydraulique (1D6)',
  PLASMA_CUTTER: 'Découpeur Plasma (+1 · Parade)',
  BREACH_SAW: 'Scie de Brèche (1D6 · sas auto 1 PA)',
  DUAL_SHEARS: 'Doubles Cisailles (2D6 +1 de face)',
  PNEUMATIC_RAM: 'Bélier Pneumatique (+1 · -1 dé ennemi)',
  CEM_PIKE: `Pique CEM (+1 · victoire auto ≤ ${RULES.cemPikeAutoMax} Én.)`,
};

const SHOWCASE_LOADOUT_BY_ARMOR: Readonly<Record<ArmorId, LoadoutId>> = {
  LIGHT: 'PULSE_CARBINE',
  MEDIUM: 'FOREMAN_CUTTER',
  HEAVY: 'ROTARY_AUTOCANNON',
  SUPER_HEAVY: 'SWARM_MISSILES',
};

const armorPreviewCache = new Map<string, string>();

/** Génère un aperçu SVG encodé en data-URI pour une armure donnée. */
export function getArmorPreviewUri(
  armorId: ArmorId,
  palette: Readonly<PaintPalette> = DEFAULT_SALVAGE_PALETTE,
): string {
  const key = `${armorId}:${palette.tronc}:${palette.casque}:${palette.bordureEpauliereGauche}`;
  const cached = armorPreviewCache.get(key);
  if (cached) return cached;
  const svg = composeSalvagerSvg(SHOWCASE_LOADOUT_BY_ARMOR[armorId], palette, armorId);
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  armorPreviewCache.set(key, uri);
  return uri;
}

/** Retourne les lignes de statistiques complètes d'un rôle / armement. */
export function getLoadoutStatRows(loadoutId: LoadoutId): StatRow[] {
  const loadout = LOADOUTS[loadoutId];
  const ranged = loadout.ranged ? RANGED_WEAPONS[loadout.ranged] : null;
  const minArmor = ARMOR_CATALOG[getMinArmorForLoadout(loadoutId)];

  let rangedValue = 'Aucune arme de tir (spécialiste contact)';
  let rangeValue = 'Corps-à-corps (1 case)';
  let ammoValue = 'Sans munitions';
  let overwatchValue = 'Indisponible';

  if (ranged) {
    if (ranged.mode === 'AREA') {
      rangedValue = `Tir de zone (${RULES.salvagerCosts.torch} PA · calcine sur ${ranged.areaKill}+)`;
      rangeValue = ranged.range === null ? 'Illimitée' : `${ranged.range} cases`;
      ammoValue =
        ranged.ammo === null
          ? 'Illimitées'
          : `${ranged.ammo} cartouche${ranged.ammo > 1 ? 's' : ''}`;
      overwatchValue = 'Indisponible (arme de zone)';
    } else {
      rangedValue = `${ranged.dice}D6 sur ${ranged.hit}+ (${ranged.sustainedHit}+ en Tir Soutenu) · ${RULES.salvagerCosts.shoot} PA`;
      rangeValue = ranged.range === null ? 'Illimitée (ligne de vue)' : `${ranged.range} cases`;
      if (ranged.ammo === null) {
        ammoValue = 'Illimitées';
      } else if (ranged.reloadAmmo !== null) {
        ammoValue = `${ranged.ammo} tirs + 1 recharge (+${ranged.reloadAmmo})`;
      } else {
        ammoValue = `${ranged.ammo} charges (non rechargeable)`;
      }
      if (ranged.overwatch) {
        overwatchValue = ranged.jam
          ? `Oui (${RULES.salvagerCosts.overwatch} PA) — ${JAM_LABELS[ranged.jam]}`
          : `Oui (${RULES.salvagerCosts.overwatch} PA) — sans enrayage`;
      } else {
        overwatchValue = ranged.jam ? `Non — ${JAM_LABELS[ranged.jam]}` : 'Indisponible';
      }
    }
  }

  const rows: StatRow[] = [
    { label: 'Tir', value: rangedValue },
    { label: 'Portée', value: rangeValue },
    { label: 'Munitions', value: ammoValue },
    { label: 'État d’Alerte', value: overwatchValue },
    { label: 'Corps-à-corps', value: MELEE_LABELS[loadout.melee] },
    {
      label: 'Armure minimale',
      value: `${minArmor.shortName} (${minArmor.servoLabel})`,
      highlight: minArmor.servoTier >= 2 ? 'warn' : undefined,
    },
  ];

  if (loadout.cemMax) {
    rows.push({
      label: 'Réserve CEM',
      value: `${loadout.cemMax} Énergie (Analyse 1 · Barrière 2 · Décharge 3)`,
      highlight: 'accent',
    });
  }

  return rows;
}

/** Retourne 2 à 3 puces statistiques courtes pour les cartes de liste (sans troncature). */
export function getLoadoutCardBadges(loadoutId: LoadoutId): string[] {
  const loadout = LOADOUTS[loadoutId];
  const ranged = loadout.ranged ? RANGED_WEAPONS[loadout.ranged] : null;
  const minArmor = ARMOR_CATALOG[getMinArmorForLoadout(loadoutId)];

  if (!ranged) {
    return [
      loadoutId === 'DUAL_SHEARS' ? 'Mêlée 2D6 (+1)' : 'Mêlée +1 · Bouclier',
      'Contact',
      `${minArmor.shortName} min.`,
    ];
  }
  if (ranged.mode === 'AREA') {
    return [
      `Zone ${ranged.areaKill}+`,
      `Portée ${ranged.range ?? '∞'}`,
      `${ranged.ammo ?? '∞'} charges`,
    ];
  }
  return [
    `${ranged.dice}D6 · ${ranged.hit}+`,
    ranged.range === null ? 'Portée ∞' : `Portée ${ranged.range}`,
    ranged.overwatch ? 'Alerte' : 'Sans Alerte',
  ];
}

/** Retourne les lignes de statistiques complètes d'une armure. */
export function getArmorStatRows(armorId: ArmorId): StatRow[] {
  const def = ARMOR_CATALOG[armorId];
  return [
    {
      label: 'Points d’Action',
      value: `${def.ap} PA par tour`,
      highlight: def.ap > RULES.salvagerAp ? 'positive' : def.ap < RULES.salvagerAp ? 'warn' : undefined,
    },
    { label: 'Servomoteurs', value: def.servoLabel },
    {
      label: 'Mêlée de face',
      value: def.meleeBonus > 0 ? `+${def.meleeBonus} au résultat` : 'Standard (+0)',
      highlight: def.meleeBonus > 0 ? 'positive' : undefined,
    },
    {
      label: 'Défense frontale',
      value: def.defenseDiceMod < 0 ? `${def.defenseDiceMod} dé d’attaque ennemi` : 'Standard (0)',
      highlight: def.defenseDiceMod < 0 ? 'accent' : undefined,
    },
  ];
}

/** Armes spécifiquement débloquées par ce palier d'armure (tier exact). */
export function getTierLoadoutsForArmor(armorId: ArmorId): LoadoutId[] {
  return LOADOUT_ORDER.filter((id) => getMinArmorForLoadout(id) === armorId);
}

/** Libellé d'arme court lisible pour une liste d'armures. */
export function getLoadoutShortDisplay(loadoutId: LoadoutId): string {
  return LOADOUT_CATALOG[loadoutId].weaponLabel;
}
