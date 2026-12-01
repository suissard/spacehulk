/**
 * Dotations d'armes : équipement CONSOMMABLE des rôles spécialistes.
 *
 * Modèle (partagé front ⇄ serveur, bundlé dans `economy.cjs`, doit rester pur) :
 * - le RÔLE (licence) reste permanent : il se débloque par les victoires ou en
 *   boutique (`role:*`) et donne le droit d'acheter ses dotations ;
 * - la DOTATION est l'arme physique d'un Terminator spécialiste. Il en faut une
 *   par spécialiste déployé dans une mission récompensée ;
 * - au lancement, le serveur RÉSERVE les dotations déployées (débit du stock) ;
 *   à la fin, celles des Terminators survivants reviennent au stock, celles des
 *   morts sont PERDUES et doivent être rachetées ;
 * - abandonner ou relancer une mission perd toutes les dotations engagées
 *   (sinon on pourrait quitter une partie mal engagée sans rien risquer) ;
 * - l'équipement réglementaire (Fulgurant, Sergent) est illimité et gratuit :
 *   on peut toujours jouer et regagner des Sceaux, pas de spirale de ruine ;
 * - l'arme imposée par une mission (Lance-Flammes en Purge) est PRÊTÉE par le
 *   Chapitre pour le minimum requis : jamais facturée ni perdue.
 *
 * Équilibrage (voir docs/economie-dotations.md) : une dotation coûte 15 à 30 ⚜,
 * calibrée sur le palier où son rôle se débloque. Avec 2 spécialistes et ~25 %
 * de pertes par Terminator, la perte moyenne reste ≤ ⅓ d'une victoire rejouée
 * à ce palier (35 ⚜ au palier 1, 41 au 2, 50 au 3) ; une déroute totale avec
 * l'escouade la plus chère (110 ⚜) coûte environ une première victoire de palier 3.
 */
import type { LoadoutId } from '../game/types';

export const KIT_LIMITS = {
  /** Stock maximal par type de dotation (évite la thésaurisation illimitée). */
  maxStockPerKit: 10,
  /** Quantité maximale par achat. */
  maxPerPurchase: 5,
  /** Taille maximale d'escouade déclarée au lancement. */
  maxDeployed: 5,
  /** Dotations offertes avec l'achat d'une licence de rôle en boutique. */
  licenceStarterKits: 1,
} as const;

export interface KitDef {
  loadoutId: LoadoutId;
  /** Nom de l'arme (affichage). */
  name: string;
  price: number;
}

/** Équipement réglementaire : illimité, jamais facturé ni perdu. */
export const STANDARD_ISSUE_LOADOUTS: readonly LoadoutId[] = ['STORM_BOLTER', 'SERGEANT_SWORD'];

/** Dotations consommables, par ordre de déblocage. */
export const KIT_CATALOG: readonly KitDef[] = [
  { loadoutId: 'HEAVY_FLAMER', name: 'Lance-Flammes Lourd', price: 15 },
  { loadoutId: 'CHAINFIST', name: 'Poing Tronçonneur', price: 15 },
  { loadoutId: 'ASSAULT_CANNON', name: 'Canon d’Assaut', price: 20 },
  { loadoutId: 'LIGHTNING_CLAWS', name: 'Griffes Éclair', price: 20 },
  { loadoutId: 'THUNDER_HAMMER', name: 'Marteau Tonnerre', price: 25 },
  { loadoutId: 'LIBRARIAN', name: 'Hache de Force', price: 30 },
];

const KIT_BY_ID: ReadonlyMap<string, KitDef> = new Map(KIT_CATALOG.map((k) => [k.loadoutId, k]));

/** Stock de dotations par rôle (clés absentes = 0). */
export type KitStock = Partial<Record<LoadoutId, number>>;

export function getKitDef(id: unknown): KitDef | null {
  return typeof id === 'string' ? (KIT_BY_ID.get(id) ?? null) : null;
}

/** Vrai si ce rôle consomme une dotation (faux pour l'équipement réglementaire). */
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
 * Bilan de fin de mission : seules les dotations réellement engagées peuvent
 * revenir, au plus une par Terminator survivant ; le reste est perdu.
 */
export function settleKits(
  deployedRaw: unknown,
  survivorsRaw: unknown,
  marinesAlive: number,
): KitSettlement {
  const deployed = sanitizeKitList(deployedRaw);
  const survivors = sanitizeKitList(survivorsRaw);
  const available = countList(deployed);
  const cap = Math.max(0, Math.floor(Number.isFinite(marinesAlive) ? marinesAlive : 0));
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
      `Rôle verrouillé : débloquez-le (victoires ou boutique) avant d’acheter des ${kit.name}.`,
      quantity,
    );
  }
  const owned = kitCount(stock, kit.loadoutId);
  if (owned + quantity > KIT_LIMITS.maxStockPerKit) {
    return fail(
      'STOCK_FULL',
      `Arsenal plein : ${owned}/${KIT_LIMITS.maxStockPerKit} ${kit.name}.`,
      quantity,
    );
  }
  const price = kit.price * quantity;
  if (balance < price) {
    return fail(
      'INSUFFICIENT_FUNDS',
      `Solde insuffisant : il manque ${price - balance} ⚜ (${balance}/${price}).`,
      quantity,
    );
  }
  return {
    ok: true,
    kit,
    quantity,
    price,
    message: `${quantity} × ${kit.name} ajouté${quantity > 1 ? 's' : ''} à l’arsenal pour ${price} ⚜.`,
  };
}

export interface KitBudgetResult {
  /** Composition finale (emplacements sans dotation repassés en équipement réglementaire). */
  map: Record<string, LoadoutId>;
  /** Dotations du stock engagées (à réserver auprès du serveur). */
  deployed: LoadoutId[];
  /** Emplacements équipés par un prêt de mission (gratuits). */
  lentCodes: string[];
  /** Emplacements rétrogradés faute de dotation. */
  downgradedCodes: string[];
}

/**
 * Applique le stock de dotations à une composition d'escouade, emplacement par
 * emplacement (dans l'ordre de `codes`) : prêt de mission d'abord, puis stock,
 * sinon repli sur `fallback`.
 */
export function applyKitBudget(
  loadoutByCode: Readonly<Record<string, LoadoutId>>,
  codes: readonly string[],
  stock: KitStock,
  lent: KitStock = {},
  fallback: LoadoutId = 'STORM_BOLTER',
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

/** Valeur en ⚜ d'une liste de dotations (bilan affiché au joueur). */
export function kitsValue(list: readonly LoadoutId[]): number {
  return list.reduce((sum, id) => sum + (getKitDef(id)?.price ?? 0), 0);
}
