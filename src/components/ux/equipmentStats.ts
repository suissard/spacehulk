import { ARMOR_CATALOG, getMinArmorForLoadout } from '../../game/armors';
import { D100_ARMORS, D100_LAUNCHERS, D100_MELEE_WEAPONS, getDefaultAmmoForLauncher } from '../../game/d100/catalogs';
import { LOADOUTS } from '../../game/missions';
import { RULES } from '../../game/rules';
import { LOADOUT_CATALOG, LOADOUT_ORDER } from '../../game/squad';
import type { ArmorId, LoadoutId, MeleeWeapon } from '../../game/types';
import { RANGED_WEAPONS, isAutoMoveFireWeapon, type JamRule } from '../../game/weapons';
import { DEFAULT_SALVAGE_PALETTE, type PaintPalette } from '../../paint/palette';
import { composeSalvagerSvg } from '../../paint/salvagerSvg';

export interface StatRow {
  label: string;
  value: string;
  highlight?: 'positive' | 'warn' | 'accent';
}

const JAM_LABELS: Record<JamRule, string> = {
  OVERWATCH_DOUBLE: 'S’enraye sur échec critique en Alerte',
  OVERWATCH_TRIPLE: 'S’enraye sur double échec critique en Alerte',
  ANY_DOUBLE: 'Surchauffe sur tout échec critique (tir ou Alerte)',
};

const MELEE_LABELS: Record<MeleeWeapon, string> = {
  HYDRAULIC_CLAW: `Pince Hydraulique (${D100_MELEE_WEAPONS.hydraulic_claw.minDamage}–${D100_MELEE_WEAPONS.hydraulic_claw.maxDamage} PV)`,
  PLASMA_CUTTER: `Découpeur Plasma (${D100_MELEE_WEAPONS.plasma_cutter.minDamage}–${D100_MELEE_WEAPONS.plasma_cutter.maxDamage} PV · Parade +${D100_MELEE_WEAPONS.plasma_cutter.parryBonus} %)`,
  BREACH_SAW: `Scie de Brèche (${D100_MELEE_WEAPONS.breach_saw.minDamage}–${D100_MELEE_WEAPONS.breach_saw.maxDamage} PV · sas auto 1 PA)`,
  DUAL_SHEARS: `Doubles Cisailles (${D100_MELEE_WEAPONS.dual_shears.minDamage}–${D100_MELEE_WEAPONS.dual_shears.maxDamage} PV · pénétration ${D100_MELEE_WEAPONS.dual_shears.armorPenetration} %)`,
  PNEUMATIC_RAM: `Bélier Pneumatique (${D100_MELEE_WEAPONS.pneumatic_ram.minDamage}–${D100_MELEE_WEAPONS.pneumatic_ram.maxDamage} PV · Parade +${D100_MELEE_WEAPONS.pneumatic_ram.parryBonus} %)`,
  CEM_PIKE: `Pique CEM (${D100_MELEE_WEAPONS.cem_pike.minDamage}–${D100_MELEE_WEAPONS.cem_pike.maxDamage} PV · Électrique)`,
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

  const launcher = ranged ? D100_LAUNCHERS[ranged.equipmentId] : null;
  const ammo = launcher ? getDefaultAmmoForLauncher(launcher) : null;

  if (ranged) {
    const dmgTxt = ammo
      ? `${Math.round(ammo.minDamage * (launcher?.damageMultiplier ?? 1))}–${Math.round(ammo.maxDamage * (launcher?.damageMultiplier ?? 1))} PV`
      : 'd100';
    if (ranged.mode === 'AREA') {
      rangedValue = `Tir de zone (${RULES.salvagerCosts.torch} PA · ${dmgTxt} · thermique)`;
      rangeValue = ranged.range === null ? 'Illimitée' : `${ranged.range} cases`;
      ammoValue =
        ranged.ammo === null
          ? 'Illimitées'
          : `${ranged.ammo} cartouche${ranged.ammo > 1 ? 's' : ''}`;
      overwatchValue = 'Indisponible (arme de zone)';
    } else {
      const burstTxt = launcher && launcher.burstCount > 1 ? ` ×${launcher.burstCount}` : '';
      const accMod = (launcher?.accuracyMod ?? 0) + (ammo?.accuracyMod ?? 0);
      const accSign = accMod >= 0 ? `+${accMod}` : `${accMod}`;
      rangedValue = `${dmgTxt}${burstTxt} (préc. ${accSign} %, +10 % Soutenu) · ${RULES.salvagerCosts.shoot} PA`;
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
    ...(ranged && isAutoMoveFireWeapon(ranged.id)
      ? [
          {
            label: 'Tir en avançant',
            value: `Automatique (arme lourde à munitions · 1 tir/case, 0 PA, -1 mun./tir, préc. ×${RULES.moveAndShoot.accuracyMultiplier})`,
            highlight: 'accent' as const,
          },
        ]
      : []),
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

  const launcher = ranged ? D100_LAUNCHERS[ranged.equipmentId] : null;
  const ammo = launcher ? getDefaultAmmoForLauncher(launcher) : null;

  if (!ranged) {
    const meleeD100 = D100_MELEE_WEAPONS[loadout.melee.toLowerCase()];
    return [
      loadoutId === 'DUAL_SHEARS'
        ? `${meleeD100.minDamage}–${meleeD100.maxDamage} PV · Pén. ${meleeD100.armorPenetration} %`
        : `Parade +${meleeD100.parryBonus} % · Bouclier`,
      'Contact',
      `${minArmor.shortName} min.`,
    ];
  }
  const dmgBadge = ammo
    ? `${Math.round(ammo.minDamage * (launcher?.damageMultiplier ?? 1))}–${Math.round(ammo.maxDamage * (launcher?.damageMultiplier ?? 1))} PV`
    : 'd100';
  if (ranged.mode === 'AREA') {
    return [
      `Zone · ${dmgBadge}`,
      `Portée ${ranged.range ?? '∞'}`,
      `${ranged.ammo ?? '∞'} charges`,
    ];
  }
  const burst = launcher && launcher.burstCount > 1 ? ` ×${launcher.burstCount}` : '';
  const badges = [
    `${dmgBadge}${burst}`,
    ranged.range === null ? 'Portée ∞' : `Portée ${ranged.range}`,
    ranged.overwatch ? 'Alerte' : 'Sans Alerte',
  ];
  if (isAutoMoveFireWeapon(ranged.id)) {
    badges.push('Lourde · Tir auto');
  }
  return badges;
}

/** Retourne les lignes de statistiques complètes d'une armure. */
export function getArmorStatRows(armorId: ArmorId): StatRow[] {
  const def = ARMOR_CATALOG[armorId];
  const d100 = D100_ARMORS[armorId];
  return [
    {
      label: 'Points d’Action',
      value: `${def.ap} PA par tour`,
      highlight: def.ap > RULES.salvagerAp ? 'positive' : def.ap < RULES.salvagerAp ? 'warn' : undefined,
    },
    { label: 'Servomoteurs', value: def.servoLabel },
    {
      label: 'Blindage',
      value: `${d100.maxIntegrity} intég. · -${d100.fixedReduction} fixe · ${d100.absorptionPercent} % abs.`,
      highlight: d100.maxIntegrity >= 70 ? 'positive' : undefined,
    },
    {
      label: 'Stabilisateurs',
      value: `+${def.stabilizerBonus} % précision — ${def.stabilizerReason}`,
      highlight: 'accent',
    },
    {
      label: 'Batterie & Bonus',
      value:
        d100.maxEnergy > 0
          ? `${d100.maxEnergy} ÉN · +${d100.servoStrengthBonus} Force`
          : 'Sans batterie (autonome)',
      highlight: d100.maxEnergy > 0 ? 'accent' : undefined,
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
