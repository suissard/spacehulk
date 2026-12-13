/// <reference path="../pb_data/types.d.ts" />
/**
 * Routes de l'économie (Crédits de Salvage ¤). Le serveur fait foi :
 * - prix, prérequis, barème et tirages viennent de `lib/economy.cjs`
 *   (bundle de `src/economy/rules.ts`, régénéré par `npm run build:hooks`) ;
 * - toute écriture passe par `$app.runInTransaction` (sérialisée) ;
 * - achats et ouvertures de conteneurs scellés sont idempotents (`idempotencyKey`).
 *
 * Voir docs/backend-pocketbase.md.
 */

// État économique du joueur connecté.
routerAdd(
  'GET',
  '/api/economy/state',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    return e.json(200, s.snapshot(e.app, s.userIdOf(e)));
  },
  $apis.requireAuth('users'),
);

// Démarrage de mission : délivre un jeton à usage unique (abandonne les précédents).
routerAdd(
  'POST',
  '/api/economy/missions/start',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const mission = s.rules.parseMissionKey(b.missionKey);
    if (!mission) throw new BadRequestError('Mission inconnue.');
    // Dotations & armures engagées (hors prêts de mission) ; jamais en tutoriel.
    const kits = mission.kind === 'tutorial' ? [] : s.rules.sanitizeKitList(b.kits);
    const armors = mission.kind === 'tutorial' ? [] : s.rules.sanitizeArmorList(b.armors);

    let out = null;
    e.app.runInTransaction((txApp) => {
      // Vérifier l'éligibilité AVANT d'abandonner une mission active (évite d'écraser
      // un jeton valide lorsqu'un autre onglet ou un appel invalide échoue).
      const eligibility = s.rules.checkMissionEligibility(
        mission,
        s.validatedMissionKeys(txApp, userId),
      );
      if (!eligibility.ok) {
        out = { token: null, rewardable: false, reason: eligibility.reason };
        return;
      }
      const wallet = s.ensureWallet(txApp, userId);
      const stock = s.kitStockOf(wallet);
      const armorStock = s.armorStockOf(wallet);
      const missing = s.rules.missingKits(stock, kits);
      const missingArmors = s.rules.missingArmors(armorStock, armors);
      if (missing.length > 0 || missingArmors.length > 0) {
        out = {
          token: null,
          rewardable: false,
          code: missing.length > 0 ? 'KITS_MISSING' : 'ARMORS_MISSING',
          missing,
          missingArmors,
          reason:
            missing.length > 0
              ? `Dotations insuffisantes (${missing.length} manquante${missing.length > 1 ? 's' : ''}) : mission non récompensée.`
              : `Armures insuffisantes (${missingArmors.length} manquante${missingArmors.length > 1 ? 's' : ''}) : mission non récompensée.`,
        };
        return;
      }

      const active = txApp.findRecordsByFilter(
        'mission_runs',
        "user = {:u} && status = 'active'",
        '',
        100,
        0,
        { u: userId },
      );
      // Abandon = dotations engagées perdues (sinon on quitterait sans risque une partie mal engagée).
      for (const run of active) {
        run.set('status', 'abandoned');
        txApp.save(run);
      }
      if (kits.length > 0) s.saveKitStock(txApp, wallet, s.rules.withdrawKits(stock, kits));
      if (armors.length > 0) s.saveArmorStock(txApp, wallet, s.rules.withdrawArmors(armorStock, armors));

      const now = Date.now();
      const token = $security.randomString(40);
      const run = new Record(txApp.findCollectionByNameOrId('mission_runs'));
      run.set('user', userId);
      run.set('missionKey', mission.key);
      run.set('token', token);
      run.set('status', 'active');
      run.set('startedAt', now);
      run.set('kits', kits.concat(armors.map((a) => `armor:${a}`)));
      txApp.save(run);
      out = {
        token,
        rewardable: true,
        expiresAt: now + s.rules.ECONOMY_LIMITS.runTtlMs,
        minDurationMs: s.rules.minRunDurationMs(mission),
        kits,
        armors,
      };
    });
    return e.json(200, out);
  },
  $apis.requireAuth('users'),
);

// Fin de mission victorieuse : vérifie le jeton, recalcule et crédite la récompense.
routerAdd(
  'POST',
  '/api/economy/missions/complete',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    if (typeof b.token !== 'string' || b.token.length < 24 || b.token.length > 64) {
      throw new BadRequestError('Jeton de mission invalide.');
    }

    let status = 200;
    let out = null;
    e.app.runInTransaction((txApp) => {
      const run = s.findOne(txApp, 'mission_runs', 'user = {:u} && token = {:t}', {
        u: userId,
        t: b.token,
      });
      if (!run) {
        status = 404;
        out = { message: 'Jeton de mission inconnu.' };
        return;
      }
      const runStatus = run.getString('status');
      if (runStatus !== 'active' && runStatus !== 'pending') {
        status = 409;
        out = { message: 'Cette mission a déjà été clôturée ou remplacée par une autre.' };
        return;
      }
      const mission = s.rules.parseMissionKey(run.getString('missionKey'));
      const now = Date.now();
      const elapsed = now - run.getInt('startedAt');
      const reject = (code, message) => {
        run.set('status', 'rejected');
        run.set('completedAt', now);
        txApp.save(run);
        status = code;
        out = { message };
      };
      if (!mission) return reject(400, 'Mission inconnue.');
      if (elapsed > s.rules.ECONOMY_LIMITS.runTtlMs) {
        return reject(410, 'Jeton expiré : mission non récompensée.');
      }
      // Une victoire mise en attente garde le résultat déclaré à la première tentative.
      const rawOutcome = runStatus === 'pending' ? s.jsonField(run, 'outcome') : b.outcome;
      const outcome = s.rules.sanitizeOutcome(rawOutcome, mission);
      const survivingKits = s.rules.sanitizeKitList(
        rawOutcome && typeof rawOutcome === 'object' ? rawOutcome.survivingKits : null,
      );
      const survivingArmors = s.rules.sanitizeArmorList(
        rawOutcome && typeof rawOutcome === 'object' ? rawOutcome.survivingArmors : null,
      );
      const loot = s.rules.sanitizeLootOutcome(rawOutcome, mission, outcome.salvagersAlive);
      const storedOutcome = Object.assign({}, outcome, {
        survivingKits,
        survivingArmors,
        loot,
      });
      // Non destructif : la victoire passe `pending` (résultat figé). `/missions/start`
      // n'abandonne que les runs `active`, donc lancer la mission suivante ne la perd pas.
      const defer = (code, extra) => {
        if (runStatus !== 'pending') {
          run.set('status', 'pending');
          run.set('outcome', storedOutcome);
          txApp.save(run);
        }
        status = code;
        out = Object.assign({ retryable: true }, extra);
      };
      const minDurationMs = s.rules.minRunDurationMs(mission);
      if (elapsed < minDurationMs) {
        const remainingMs = Math.max(0, minDurationMs - elapsed);
        const remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
        return defer(422, {
          code: 'RUN_TOO_FAST',
          minDurationMs,
          remainingMs,
          retryAfterMs: remainingMs,
          message: `Mission terminée trop rapidement : validation automatique dans ${remainingSec} s (victoire conservée).`,
        });
      }
      const windowMs = 3600 * 1000;
      const recent = txApp.findRecordsByFilter(
        'mission_runs',
        "user = {:u} && status = 'completed' && completedAt > {:since}",
        '+completedAt',
        s.rules.ECONOMY_LIMITS.maxRewardedRunsPerHour + 1,
        0,
        { u: userId, since: now - windowMs },
      );
      if (recent.length >= s.rules.ECONOMY_LIMITS.maxRewardedRunsPerHour) {
        const retryAfterMs = Math.max(1000, recent[0].getInt('completedAt') + windowMs - now);
        return defer(429, {
          code: 'HOURLY_LIMIT',
          retryAfterMs,
          message: `Limite horaire de missions récompensées atteinte : victoire conservée, validation dans ${Math.ceil(retryAfterMs / 60000)} min.`,
        });
      }

      const previousWins = txApp.findRecordsByFilter(
        'mission_runs',
        "user = {:u} && status = 'completed' && missionKey = {:k}",
        '',
        1,
        0,
        { u: userId, k: mission.key },
      );
      const firstClear = previousWins.length === 0;
      const reward = s.rules.computeServerReward(mission, firstClear, outcome);
      const lootCredits = s.rules.computeLootCredits(loot);
      const lootSummary = { items: loot, total: lootCredits };

      run.set('status', 'completed');
      run.set('completedAt', now);
      run.set('reward', reward.total);
      run.set('firstClear', firstClear);
      run.set('outcome', storedOutcome);
      txApp.save(run);
      const kits = s.settleRunKits(txApp, userId, run, survivingKits, outcome.salvagersAlive);
      const armors = s.settleRunArmors(txApp, userId, run, survivingArmors, outcome.salvagersAlive);

      const wallet = s.ensureWallet(txApp, userId);
      s.applyDelta(txApp, wallet, reward.total, {
        reason: 'mission',
        refId: run.id,
      });
      if (lootCredits > 0) {
        s.applyDelta(txApp, wallet, lootCredits, {
          reason: 'loot',
          refId: run.id,
          result: lootSummary,
        });
      }
      out = { reward, loot: lootSummary, kits, armors, state: s.snapshot(txApp, userId) };
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, out);
  },
  $apis.requireAuth('users'),
);

// Fin de mission perdue : rend les dotations des survivants, aucune récompense.
routerAdd(
  'POST',
  '/api/economy/missions/fail',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    if (typeof b.token !== 'string' || b.token.length < 24 || b.token.length > 64) {
      throw new BadRequestError('Jeton de mission invalide.');
    }
    let status = 200;
    let out = null;
    e.app.runInTransaction((txApp) => {
      const run = s.findOne(txApp, 'mission_runs', 'user = {:u} && token = {:t}', {
        u: userId,
        t: b.token,
      });
      if (!run) {
        status = 404;
        out = { message: 'Jeton de mission inconnu.' };
        return;
      }
      if (run.getString('status') !== 'active') {
        status = 409;
        out = { message: 'Cette mission a déjà été clôturée ou remplacée par une autre.' };
        return;
      }
      const mission = s.rules.parseMissionKey(run.getString('missionKey'));
      const outcome = s.rules.sanitizeOutcome(b.outcome, mission || undefined);
      const survivingKits = s.rules.sanitizeKitList(
        b.outcome && typeof b.outcome === 'object' ? b.outcome.survivingKits : null,
      );
      const survivingArmors = s.rules.sanitizeArmorList(
        b.outcome && typeof b.outcome === 'object' ? b.outcome.survivingArmors : null,
      );
      const now = Date.now();
      const expired = now - run.getInt('startedAt') > s.rules.ECONOMY_LIMITS.runTtlMs;
      run.set('status', 'abandoned');
      run.set('completedAt', now);
      run.set(
        'outcome',
        Object.assign({ defeat: true }, outcome, { survivingKits, survivingArmors }),
      );
      txApp.save(run);
      out = {
        kits: expired
          ? { returned: [], lost: s.rules.sanitizeKitList(s.jsonField(run, 'kits')) }
          : s.settleRunKits(txApp, userId, run, survivingKits, outcome.salvagersAlive),
        armors: expired
          ? { returned: [], lost: s.rules.sanitizeArmorList(s.jsonField(run, 'kits')) }
          : s.settleRunArmors(txApp, userId, run, survivingArmors, outcome.salvagersAlive),
        state: s.snapshot(txApp, userId),
      };
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, out);
  },
  $apis.requireAuth('users'),
);

// Achat de dotations d'armes (consommables, perdues à la mort du porteur).
routerAdd(
  'POST',
  '/api/economy/kits/buy',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);

    let status = 200;
    let out = null;
    let state = null;
    e.app.runInTransaction((txApp) => {
      const prev = s.previousResult(txApp, userId, idem, 'kit_purchase');
      if (prev) {
        out = prev;
        state = s.snapshot(txApp, userId);
        return;
      }
      const wallet = s.ensureWallet(txApp, userId);
      const stock = s.kitStockOf(wallet);
      const kit = s.rules.getKitDef(b.loadoutId);
      const unlocked =
        kit !== null &&
        s.rules.isRoleUnlockedForKits(
          kit.loadoutId,
          s.ownedItemIds(txApp, userId),
          s.validatedMissionKeys(txApp, userId),
        );
      const decision = s.rules.evaluateKitPurchase(
        b.loadoutId,
        b.quantity,
        wallet.getInt('balance'),
        stock,
        unlocked,
      );
      if (!decision.ok) {
        status = 400;
        out = { message: decision.message, code: decision.errorCode };
        return;
      }
      const added = [];
      for (let i = 0; i < decision.quantity; i += 1) added.push(decision.kit.loadoutId);
      out = {
        loadoutId: decision.kit.loadoutId,
        quantity: decision.quantity,
        message: decision.message,
      };
      s.saveKitStock(txApp, wallet, s.rules.depositKits(stock, added));
      s.applyDelta(txApp, wallet, -decision.price, {
        reason: 'kit_purchase',
        refId: decision.kit.loadoutId,
        idempotencyKey: idem,
        result: out,
      });
      state = s.snapshot(txApp, userId);
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, { purchase: out, state });
  },
  $apis.requireAuth('users'),
);

// Achat d'armures consommables (perdues à la mort du porteur).
routerAdd(
  'POST',
  '/api/economy/armors/buy',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);

    let status = 200;
    let out = null;
    let state = null;
    e.app.runInTransaction((txApp) => {
      const prev = s.previousResult(txApp, userId, idem, 'armor_purchase');
      if (prev) {
        out = prev;
        state = s.snapshot(txApp, userId);
        return;
      }
      const wallet = s.ensureWallet(txApp, userId);
      const stock = s.armorStockOf(wallet);
      const completedLevels = s.rules.countCompletedContracts(
        s.validatedMissionKeys(txApp, userId),
      );
      const decision = s.rules.evaluateArmorPurchase(
        b.armorId,
        b.quantity,
        wallet.getInt('balance'),
        stock,
        completedLevels,
      );
      if (!decision.ok) {
        status = 400;
        out = { message: decision.message, code: decision.errorCode };
        return;
      }
      const added = [];
      for (let i = 0; i < decision.quantity; i += 1) added.push(decision.armor.armorId);
      out = {
        armorId: decision.armor.armorId,
        quantity: decision.quantity,
        message: decision.message,
      };
      s.saveArmorStock(txApp, wallet, s.rules.depositArmors(stock, added));
      s.applyDelta(txApp, wallet, -decision.price, {
        reason: 'armor_purchase',
        refId: decision.armor.armorId,
        idempotencyKey: idem,
        result: out,
      });
      state = s.snapshot(txApp, userId);
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, { purchase: out, state });
  },
  $apis.requireAuth('users'),
);

// Achat d'un objet de la boutique.
routerAdd(
  'POST',
  '/api/economy/shop/buy',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);

    let status = 200;
    let out = null;
    let state = null;
    e.app.runInTransaction((txApp) => {
      const prev = s.previousResult(txApp, userId, idem, 'purchase');
      if (prev) {
        out = prev;
        state = s.snapshot(txApp, userId);
        return;
      }
      const wallet = s.ensureWallet(txApp, userId);
      const decision = s.rules.evaluatePurchase(
        b.itemId,
        wallet.getInt('balance'),
        s.ownedItemIds(txApp, userId),
        s.validatedMissionKeys(txApp, userId),
      );
      if (!decision.ok) {
        status = 400;
        out = { message: decision.message, code: decision.errorCode };
        return;
      }
      out = { itemId: decision.item.id, message: decision.message };
      s.addInventory(txApp, userId, decision.item.id, 'purchase');
      s.applyDelta(txApp, wallet, -decision.price, {
        reason: 'purchase',
        refId: decision.item.id,
        idempotencyKey: idem,
        result: out,
      });
      state = s.snapshot(txApp, userId);
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, { purchase: out, state });
  },
  $apis.requireAuth('users'),
);

// Ouverture d'un conteneur scellé : tirage côté serveur uniquement.
routerAdd(
  'POST',
  '/api/economy/boosters/open',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const idem = s.idempotencyKeyOf(b);
    const booster = s.rules.getBoosterById(b.boosterId);
    if (!booster) throw new BadRequestError('Conteneur scellé inconnu.');

    let status = 200;
    let out = null;
    let state = null;
    e.app.runInTransaction((txApp) => {
      const prev = s.previousResult(txApp, userId, idem, 'booster');
      if (prev) {
        out = prev;
        state = s.snapshot(txApp, userId);
        return;
      }
      const wallet = s.ensureWallet(txApp, userId);
      if (wallet.getInt('balance') < booster.price) {
        status = 400;
        out = { message: 'Solde insuffisant pour ce conteneur scellé.', code: 'INSUFFICIENT_FUNDS' };
        return;
      }
      const roll = s.rules.rollBooster(
        booster,
        s.ownedItemIds(txApp, userId),
        s.secureRandom,
        s.validatedMissionKeys(txApp, userId),
      );
      out = { boosterId: booster.id, itemId: roll.itemId, duplicate: roll.duplicate, refund: roll.refund };
      s.applyDelta(txApp, wallet, -booster.price, {
        reason: 'booster',
        refId: booster.id,
        idempotencyKey: idem,
        result: out,
      });
      if (roll.duplicate) {
        if (roll.refund > 0) {
          s.applyDelta(txApp, wallet, roll.refund, { reason: 'booster_refund', refId: roll.itemId });
        }
      } else {
        s.addInventory(txApp, userId, roll.itemId, 'booster');
      }
      state = s.snapshot(txApp, userId);
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, { booster: out, state });
  },
  $apis.requireAuth('users'),
);

// Import unique et plafonné de l'ancienne économie locale (désactivé par défaut).
// Activation uniquement côté serveur via LEGACY_IMPORT_ENABLED=1 + LEGACY_IMPORT_UNTIL (ISO-8601).
routerAdd(
  'POST',
  '/api/economy/legacy-import',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const availability = s.rules.evaluateLegacyImportAvailability({
      enabled: $os.getenv('LEGACY_IMPORT_ENABLED'),
      until: $os.getenv('LEGACY_IMPORT_UNTIL'),
    });
    if (!availability.ok) {
      return e.json(availability.status, {
        code: availability.code,
        message: availability.message,
      });
    }

    const userId = s.userIdOf(e);
    const b = s.body(e);

    let status = 200;
    let out = null;
    let state = null;
    e.app.runInTransaction((txApp) => {
      const wallet = s.ensureWallet(txApp, userId);
      if (wallet.getBool('legacyImported')) {
        status = 409;
        out = {
          code: 'LEGACY_ALREADY_IMPORTED',
          message: 'Vos anciens Crédits ont déjà été importés sur ce compte.',
        };
        return;
      }
      const owned = s.ownedItemIds(txApp, userId);
      const validated = s.validatedMissionKeys(txApp, userId);
      const imported = s.rules.computeLegacyImport(b.economy, validated, owned);
      for (const itemId of imported.itemIds) {
        if (owned.indexOf(itemId) === -1) s.addInventory(txApp, userId, itemId, 'legacy');
      }
      wallet.set('legacyImported', true);
      txApp.save(wallet);
      if (imported.balance > 0) {
        s.applyDelta(txApp, wallet, imported.balance, { reason: 'legacy_import' });
      }
      out = imported;
      state = s.snapshot(txApp, userId);
    });
    if (status !== 200) return e.json(status, out);
    return e.json(200, { imported: out, state });
  },
  $apis.requireAuth('users'),
);

// Remise à zéro granulaire côté serveur (garantit que les données effacées ne ressuscitent pas au pull).
// Domaines acceptés : 'progression' | 'economy' | 'squad' | 'stats'.
routerAdd(
  'POST',
  '/api/economy/reset',
  (e) => {
    const s = require(`${__hooks}/lib/server.cjs`);
    const userId = s.userIdOf(e);
    const b = s.body(e);
    const rawDomains = Array.isArray(b.domains) ? b.domains : [];
    const allowed = ['progression', 'economy', 'squad', 'stats'];
    const domains = [];
    for (let i = 0; i < rawDomains.length; i += 1) {
      const d = rawDomains[i];
      if (typeof d === 'string' && allowed.indexOf(d) !== -1 && domains.indexOf(d) === -1) {
        domains.push(d);
      }
    }
    if (domains.length === 0) {
      throw new BadRequestError('Aucun domaine de remise à zéro sélectionné.');
    }

    const resetEconomy = domains.indexOf('economy') !== -1;
    const resetProgression = domains.indexOf('progression') !== -1;
    const resetStats = domains.indexOf('stats') !== -1;

    let state = null;
    e.app.runInTransaction((txApp) => {
      if (resetEconomy) {
        const wallet = s.findOne(txApp, 'wallets', 'user = {:u}', { u: userId });
        if (wallet) {
          wallet.set('balance', 0);
          wallet.set('totalEarned', 0);
          wallet.set('kits', {});
          txApp.save(wallet);
        }
        txApp.db().newQuery('DELETE FROM inventory WHERE user = {:u}').bind({ u: userId }).execute();
        txApp.db().newQuery('DELETE FROM ledger WHERE user = {:u}').bind({ u: userId }).execute();
      } else if (resetStats) {
        const wallet = s.findOne(txApp, 'wallets', 'user = {:u}', { u: userId });
        if (wallet) {
          wallet.set('totalEarned', 0);
          txApp.save(wallet);
        }
      }

      if (resetProgression) {
        txApp
          .db()
          .newQuery('DELETE FROM mission_runs WHERE user = {:u}')
          .bind({ u: userId })
          .execute();
      } else if (resetStats) {
        // Efface les compteurs/scores des runs tout en conservant `missionKey` et `status = 'completed'`
        // pour ne pas révoquer les déblocages liés à la progression.
        txApp
          .db()
          .newQuery('UPDATE mission_runs SET outcome = NULL, reward = 0 WHERE user = {:u}')
          .bind({ u: userId })
          .execute();
      }

      state = s.snapshot(txApp, userId);
    });

    return e.json(200, { resetDomains: domains, state });
  },
  $apis.requireAuth('users'),
);
