/**
 * Dotations d'outils : équipement CONSOMMABLE des rôles spécialistes.
 *
 * Modèle (partagé front ⇄ serveur, bundlé dans `economy.cjs`, doit rester pur) :
 * - le RÔLE (qualification) reste permanent : il se débloque par les contrats ou au
 *   comptoir (`role:*`) et donne le droit d'acheter ses dotations ;
 * - la DOTATION est le matériel physique d'un Ferrailleur spécialiste. Il en faut une
 *   par spécialiste déployé dans un contrat rémunéré ;
 * - au lancement, le serveur RÉSERVE les dotations déployées (débit du stock) ;
 *   à la fin, celles des Ferrailleurs survivants reviennent au stock, celles des
 *   pertes sont PERDUES et doivent être rachetées ;
 * - rompre ou relancer un contrat perd toutes les dotations engagées
 *   (sinon on pourrait quitter une partie mal engagée sans rien risquer) ;
 * - l'équipement de base (Rivetier Lourd, Chef d'équipe) est illimité et gratuit :
 *   on peut toujours intervenir et gagner des Crédits, pas de spirale de faillite ;
 * - l'outil imposé par un contrat (Chalumeau Purgeur en Purge) est PRÊTÉ par le
 *   consortium pour le minimum requis : jamais facturé ni perdu.
 */
import type { LoadoutId } from '../game/types';

export const KIT_LIMITS = {
  /** Stock maximal par type de dotation (évite la thésaurisation illimitée). */
  maxStockPerKit: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 5,
  /** Taille maximale d'équipe déclarée au lancement. */
  maxDeployed: 5,
  /** Dotations offertes avec l'achat d'une qualification au comptoir. */
  licenceStarterKits: 1,
} as const;

export interface KitDef {
  loadoutId: LoadoutId;
  /** Nom de l'outil (affichage). */
  name: string;
  price: number;
}

/** Équipement de base : illimité, jamais facturé ni perdu. */
export const STANDARD_ISSUE_LOADOUTS: readonly LoadoutId[] = ['HEAVY_RIVETER', 'FOREMAN_CUTTER'];

/** Dotations consommables, par ordre de déblocage. */
export const KIT_CATALOG: readonly KitDef[] = [
  { loadoutId: 'TORCH_PURGER', name: 'Chalumeau Purgeur', price: 15 },
  { loadoutId: 'BREACH_SAW', name: 'Scie de Brèche', price: 15 },
  { loadoutId: 'ROTARY_AUTOCANNON', name: 'Autocanon Rotatif', price: 20 },
  { loadoutId: 'DUAL_SHEARS', name: 'Doubles Cisailles', price: 20 },
  { loadoutId: 'RAM_SHIELD', name: 'Bélier Pneumatique', price: 25 },
  { loadoutId: 'CEM_OPERATOR', name: 'Pique & Modules CEM', price: 30 },
  { loadoutId: 'PULSE_CARBINE', name: 'Carabine à Impulsions « Lyre »', price: 15 },
  { loadoutId: 'ARC_PROJECTOR', name: 'Projecteur à Arc « Voltigeur »', price: 20 },
  { loadoutId: 'CRYO_FLECHETTE', name: 'Fusil à Fléchettes Cryo', price: 20 },
  { loadoutId: 'COHERENT_BEAM', name: 'Faisceau Cohérent L-9', price: 20 },
  { loadoutId: 'SONIC_CANNON', name: 'Canon Sonique « Glas »', price: 20 },
  { loadoutId: 'HELIO_PLASMA', name: 'Torche Plasma Héliaque', price: 25 },
  { loadoutId: 'THERMAL_LANCE', name: 'Projecteur Thermique « Arc-Bleu »', price: 25 },
  { loadoutId: 'SWARM_MISSILES', name: 'Nuée de Micro-Missiles « Frelon »', price: 25 },
  { loadoutId: 'MAG_RAIL', name: 'Fusil Magnétique « Aiguillon »', price: 25 },
  { loadoutId: 'GRAVITY_LANCE', name: 'Lance à Singularité', price: 25 },
];

const KIT_BY_ID: ReadonlyMap<string, KitDef> = new Map(KIT_CATALOG.map((k) => [k.loadoutId, k]));

/** Stock de dotations par rôle (clés absentes = 0). */
export type KitStock = Partial<Record<LoadoutId, number>>;

export function getKitDef(id: unknown): KitDef | null {
  return typeof id === 'string' ? (KIT_BY_ID.get(id) ?? null) : null;
}

/** Vrai si ce rôle consomme une dotation (faux pour l'équipement de base). */
export function isConsumableKit(id: unknown): id is LoadoutId {
  return getKitDef(id) !== null;
}

export function kitCount(stock: KitStock | null | undefined, id: LoadoutId): number {
  const n = stock?.[id];
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Assainit un stock (JSON serveur ou cache client) : clés connues, entiers ≥ 0. */
export function sanitizeKitStock(raw: unknown): KitStock {
  const out: KitStock = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const kit of KIT_CATALOG) {
    const n = o[kit.loadoutId];
    if (typeof n === 'number' && Number.isFinite(n) && n > 0) {
      out[kit.loadoutId] = Math.floor(n);
    }
  }
  return out;
}

/** Liste de dotations déclarée par le client : seuls les rôles consommables, bornée. */
export function sanitizeKitList(raw: unknown, max: number = KIT_LIMITS.maxDeployed): LoadoutId[] {
  if (!Array.isArray(raw)) return [];
  const out: LoadoutId[] = [];
  for (const id of raw) {
    if (out.length >= max) break;
    if (isConsumableKit(id)) out.push(id);
  }
  return out;
}

function countList(list: readonly LoadoutId[]): Map<LoadoutId, number> {
  const counts = new Map<LoadoutId, number>();
  for (const id of list) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

/** Dotations manquantes pour déployer `list` (vide si le stock suffit). */
export function missingKits(stock: KitStock, list: readonly LoadoutId[]): LoadoutId[] {
  const missing: LoadoutId[] = [];
  for (const [id, need] of countList(list)) {
    const lack = need - kitCount(stock, id);
    for (let i = 0; i < lack; i += 1) missing.push(id);
  }
  return missing;
}

/** Retire `list` du stock (suppose `missingKits(...)` vide). */
export function withdrawKits(stock: KitStock, list: readonly LoadoutId[]): KitStock {
  const next: KitStock = { ...sanitizeKitStock(stock) };
  for (const [id, n] of countList(list)) {
    next[id] = Math.max(0, kitCount(next, id) - n);
  }
  return sanitizeKitStock(next);
}

/** Rend `list` au stock (pas de plafond : ces dotations appartenaient déjà au joueur). */
export function depositKits(stock: KitStock, list: readonly LoadoutId[]): KitStock {
  const next: KitStock = { ...sanitizeKitStock(stock) };
  for (const [id, n] of countList(list)) {
    next[id] = kitCount(next, id) + n;
  }
  return sanitizeKitStock(next);
}

export interface KitSettlement {
  returned: LoadoutId[];
  lost: LoadoutId[];
}

/**
 * Bilan de fin de contrat : seules les dotations réellement engagées peuvent
 * revenir, au plus une par Ferrailleur survivant ; le reste est perdu.
 */
export function settleKits(
  deployedRaw: unknown,
  survivorsRaw: unknown,
  salvagersAlive: number,
): KitSettlement {
  const deployed = sanitizeKitList(deployedRaw);
  const survivors = sanitizeKitList(survivorsRaw);
  const available = countList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(salvagersAlive) ? salvagersAlive : 0));
  const returned: LoadoutId[] = [];
  for (const id of survivors) {
    if (returned.length >= cap) break;
    const left = available.get(id) ?? 0;
    if (left <= 0) continue;
    available.set(id, left - 1);
    returned.push(id);
  }
  const lost: LoadoutId[] = [];
  for (const [id, n] of available) {
    for (let i = 0; i < n; i += 1) lost.push(id);
  }
  return { returned, lost };
}

export type KitPurchaseErrorCode =
  | 'UNKNOWN_KIT'
  | 'ROLE_LOCKED'
  | 'INVALID_QUANTITY'
  | 'STOCK_FULL'
  | 'INSUFFICIENT_FUNDS';

export interface KitPurchaseDecision {
  ok: boolean;
  kit: KitDef | null;
  quantity: number;
  price: number;
  errorCode?: KitPurchaseErrorCode;
  message: string;
}

/** Décide d'un achat de dotations (prix et plafonds recalculés, jamais reçus du client). */
export function evaluateKitPurchase(
  loadoutId: unknown,
  quantityRaw: unknown,
  balance: number,
  stock: KitStock,
  roleUnlocked: boolean,
): KitPurchaseDecision {
  const kit = getKitDef(loadoutId);
  const fail = (errorCode: KitPurchaseErrorCode, message: string, quantity = 0) => ({
    ok: false,
    kit,
    quantity,
    price: 0,
    errorCode,
    message,
  });
  if (!kit) return fail('UNKNOWN_KIT', 'Dotation inconnue.');
  const quantity = typeof quantityRaw === 'number' ? quantityRaw : Number.NaN;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > KIT_LIMITS.maxPerPurchase) {
    return fail('INVALID_QUANTITY', `Quantité invalide (1 à ${KIT_LIMITS.maxPerPurchase}).`);
  }
  if (!roleUnlocked) {
    return fail(
      'ROLE_LOCKED',
      `Qualification verrouillée : débloquez-la (contrats ou comptoir) avant d’acheter des ${kit.name}.`,
      quantity,
    );
  }
  const owned = kitCount(stock, kit.loadoutId);
  if (owned + quantity > KIT_LIMITS.maxStockPerKit) {
    return fail(
      'STOCK_FULL',
      `Armurerie pleine : ${owned}/${KIT_LIMITS.maxStockPerKit} ${kit.name}.`,
      quantity,
    );
  }
  const price = kit.price * quantity;
  if (balance < price) {
    return fail(
      'INSUFFICIENT_FUNDS',
      `Solde insuffisant : il manque ${price - balance} ¤ (${balance}/${price}).`,
      quantity,
    );
  }
  return {
    ok: true,
    kit,
    quantity,
    price,
    message: `${quantity} × ${kit.name} ajouté${quantity > 1 ? 's' : ''} à l’armurerie pour ${price} ¤.`,
  };
}

export interface KitBudgetResult {
  /** Composition finale (emplacements sans dotation repassés en équipement de base). */
  map: Record<string, LoadoutId>;
  /** Dotations du stock engagées (à réserver auprès du serveur). */
  deployed: LoadoutId[];
  /** Emplacements équipés par un prêt de contrat (gratuits). */
  lentCodes: string[];
  /** Emplacements rétrogradés faute de dotation. */
  downgradedCodes: string[];
}

/**
 * Applique le stock de dotations à une composition d'équipe, emplacement par
 * emplacement (dans l'ordre de `codes`) : prêt de contrat d'abord, puis stock,
 * sinon repli sur `fallback`.
 */
export function applyKitBudget(
  loadoutByCode: Readonly<Record<string, LoadoutId>>,
  codes: readonly string[],
  stock: KitStock,
  lent: KitStock = {},
  fallback: LoadoutId = 'HEAVY_RIVETER',
): KitBudgetResult {
  const map: Record<string, LoadoutId> = { ...loadoutByCode };
  const lentLeft = new Map<LoadoutId, number>();
  const stockLeft = new Map<LoadoutId, number>();
  for (const kit of KIT_CATALOG) {
    lentLeft.set(kit.loadoutId, kitCount(lent, kit.loadoutId));
    stockLeft.set(kit.loadoutId, kitCount(stock, kit.loadoutId));
  }
  const deployed: LoadoutId[] = [];
  const lentCodes: string[] = [];
  const downgradedCodes: string[] = [];
  for (const code of codes) {
    const id = map[code];
    if (!isConsumableKit(id)) continue;
    if ((lentLeft.get(id) ?? 0) > 0) {
      lentLeft.set(id, (lentLeft.get(id) ?? 0) - 1);
      lentCodes.push(code);
    } else if ((stockLeft.get(id) ?? 0) > 0) {
      stockLeft.set(id, (stockLeft.get(id) ?? 0) - 1);
      deployed.push(id);
    } else {
      map[code] = fallback;
      downgradedCodes.push(code);
    }
  }
  return { map, deployed, lentCodes, downgradedCodes };
}

/** Valeur en ¤ d'une liste de dotations (bilan affiché au joueur). */
export function kitsValue(list: readonly LoadoutId[]): number {
  return list.reduce((sum, id) => sum + (getKitDef(id)?.price ?? 0), 0);
}
