import { hashString } from '../rng';
import type { MissionDef, WinType } from '../types';

export interface BaselineSeedFingerprint {
  seed: number;
  winType: WinType;
  cols: number;
  rows: number;
  hashMission: string;
  hashFull: string;
  hashBlueprint: string;
}

/** Empreinte complète de tous les champs sérialisables d'une `MissionDef` (détecte toute dérive). */
export function hashFullMission(mission: MissionDef): string {
  const payload = JSON.stringify(mission);
  const h1 = hashString(payload).toString(16).padStart(8, '0');
  const h2 = hashString(`full:${payload.length}:${payload}`).toString(16).padStart(8, '0');
  return `${h1}${h2}`;
}

/**
 * Empreintes de référence des contrats procéduraux 1..50 capturées après le jalon 3b
 * (intégration de DEFEND et PURGE multi-secteurs sur la rotation pondérée des 6 types).
 * Toute modification accidentelle du générateur sur les graines 1..50 échoue immédiatement
 * dans `procgenBaseline50.test.ts` tant que la base de référence n'est pas volontairement mise à jour.
 */
export const PROCGEN_BASELINE_50: readonly BaselineSeedFingerprint[] = [
  { seed: 1, winType: 'PURGE_ROOM', cols: 21, rows: 14, hashMission: 'b9a5f289549e26ac', hashFull: '3cc44af7f830c808', hashBlueprint: '35dc3b8b9e1bd241' },
  { seed: 2, winType: 'KILL_COUNT', cols: 21, rows: 14, hashMission: 'e149c77cbb1d304b', hashFull: 'dc4c25636b76da9e', hashBlueprint: '462a4db376eea495' },
  { seed: 3, winType: 'BOX_RETRIEVAL', cols: 21, rows: 14, hashMission: '532c0cee07e3af6c', hashFull: 'b0e27416628f6a11', hashBlueprint: '49940ed82f26df2e' },
  { seed: 4, winType: 'DEFEND', cols: 28, rows: 14, hashMission: '9a15fb20fc81817b', hashFull: '1195662d5ee3d460', hashBlueprint: 'd68fc96ad45de2a5' },
  { seed: 5, winType: 'ASSASSINATION', cols: 28, rows: 14, hashMission: '0c6b187ba413de68', hashFull: 'aaba8654f832a30f', hashBlueprint: '51a789bbee108ca2' },
  { seed: 6, winType: 'PURGE_ROOM', cols: 28, rows: 14, hashMission: '1743df1887a756f7', hashFull: '52e22eafb16ecfbf', hashBlueprint: 'ddc1a0257abdaf7a' },
  { seed: 7, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: 'b266dc07db0e3171', hashFull: 'c72296dca4750ebd', hashBlueprint: '193e0cb2b1e0854a' },
  { seed: 8, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '93270305bc6fb297', hashFull: '2fbc970b868b6587', hashBlueprint: '7916d50224ccf42d' },
  { seed: 9, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '021b4f32d40b4c25', hashFull: '240ff22eb066f255', hashBlueprint: '8fc945a99df593b3' },
  { seed: 10, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '7095673086446a83', hashFull: '79e6a1e0fa02b846', hashBlueprint: '0ba3c4913fba973c' },
  { seed: 11, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: '5b3428833c8df3c3', hashFull: 'ec13f4a1694339bb', hashBlueprint: 'ef0ed04e8919787f' },
  { seed: 12, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: 'e472cbfed05a18d4', hashFull: 'b9598b4e3e8ce925', hashBlueprint: 'af27724218c454d6' },
  { seed: 13, winType: 'SECURE', cols: 21, rows: 21, hashMission: '60008a6dd952f90a', hashFull: 'ed1d18f6751110d4', hashBlueprint: 'ac3808d01ac61834' },
  { seed: 14, winType: 'SECURE', cols: 21, rows: 21, hashMission: 'b53a641764a2f850', hashFull: '20ab93c61eb4b5ba', hashBlueprint: 'caecf1633ab17941' },
  { seed: 15, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '935677d013b71e48', hashFull: 'f1dd01e7194e7006', hashBlueprint: '0be2e7e6a979d38c' },
  { seed: 16, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '503ab8d808e0c9d6', hashFull: '2adf250518749d40', hashBlueprint: 'd82e4b9dfbe2d6a0' },
  { seed: 17, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '8cf21dc913c5ba4b', hashFull: 'a94748766003a491', hashBlueprint: '7c24e1e32343a9d1' },
  { seed: 18, winType: 'SECURE', cols: 21, rows: 21, hashMission: '30a8daa660b59d80', hashFull: '1f54f1310a78898f', hashBlueprint: 'fbe43b37b2489bd9' },
  { seed: 19, winType: 'SECURE', cols: 28, rows: 21, hashMission: '7b9d96a5476f9809', hashFull: '77b9baeba5aefe77', hashBlueprint: '9b4f0a28b63e32a7' },
  { seed: 20, winType: 'SECURE', cols: 28, rows: 21, hashMission: '3bda930b803354e6', hashFull: '571ba9536d085d5a', hashBlueprint: '4597d94784adc816' },
  { seed: 21, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '605bcd5c288a1b34', hashFull: 'c85840a10efea7e3', hashBlueprint: '6d698c261d8cc7ae' },
  { seed: 22, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'f35720223df89740', hashFull: '6a9a72234f5f2c14', hashBlueprint: '937a8615815e803d' },
  { seed: 23, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'a84d4a795682f3be', hashFull: '51910b8e656d3044', hashBlueprint: 'f273dcd222c366c2' },
  { seed: 24, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '910240fdea79e9af', hashFull: 'e61bce2c6d9b2a45', hashBlueprint: 'e7f3db74944cfbc5' },
  { seed: 25, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'caf8d9698900e35f', hashFull: '05ca4598dab77193', hashBlueprint: '2039857b6c0360bb' },
  { seed: 26, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '18883d4a8d07cb38', hashFull: 'd0d294be185f341d', hashBlueprint: '9157af173f41745d' },
  { seed: 27, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '894835ad3a53bb74', hashFull: '3f8e39d9f9a7e534', hashBlueprint: '440b62512ed81f91' },
  { seed: 28, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '7344d060fc0d55d1', hashFull: 'fcc7aa5407309924', hashBlueprint: '93d5f44afcba2c1e' },
  { seed: 29, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'fba8a911a173ddf1', hashFull: '06b66c9b3b5a08fb', hashBlueprint: 'ac03127e46112180' },
  { seed: 30, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c30562f1ffdec9e5', hashFull: 'ce433d995ff2328d', hashBlueprint: 'dc8f225512a7ed83' },
  { seed: 31, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '2cfa235c65dcba43', hashFull: '40a9ae28c2febb0e', hashBlueprint: 'a1ee2a6490dcb372' },
  { seed: 32, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '9e7be9bcd05988a6', hashFull: '86aba4e2fe4cffc2', hashBlueprint: '52296e58abcae1e4' },
  { seed: 33, winType: 'DEFEND', cols: 28, rows: 21, hashMission: '2aefcd7fa8ee7f43', hashFull: '3d3c774703a1b44b', hashBlueprint: '111d2d045c553f2f' },
  { seed: 34, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '81709f6623ce237e', hashFull: '62931a39a16c483f', hashBlueprint: 'ab680371a23c81f6' },
  { seed: 35, winType: 'SECURE', cols: 28, rows: 21, hashMission: '613e12cec87991c9', hashFull: '05c3f3cbd84f2af0', hashBlueprint: '97b5afe34261c22c' },
  { seed: 36, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '41c35f91152da092', hashFull: '0dac0a683287b3d5', hashBlueprint: 'd95d9c39790dab50' },
  { seed: 37, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'c32275b1b4550750', hashFull: '9fefe7516e113095', hashBlueprint: 'ae7646741b1c143e' },
  { seed: 38, winType: 'SECURE', cols: 28, rows: 21, hashMission: '778ee96a323a6d85', hashFull: '6be248fbf8a7f283', hashBlueprint: '58b7a62be8541977' },
  { seed: 39, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'f8d46f0ff3bc9751', hashFull: '0c071e151a350b4e', hashBlueprint: 'c0444b2fc0939d4e' },
  { seed: 40, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '5311b02ec94c67bd', hashFull: '6842a0fbee01ec9a', hashBlueprint: 'cb4fff5aac39c221' },
  { seed: 41, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '5a0d261a60980571', hashFull: 'c903c7191a48cfbc', hashBlueprint: '8a5933039205fe16' },
  { seed: 42, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'efb8a0c0ffb9b953', hashFull: 'd00637338dd328b1', hashBlueprint: '331612e52126c6b7' },
  { seed: 43, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '6f7de68a25ab3abd', hashFull: '7515d0d78b4a86c7', hashBlueprint: 'ef058582e8a987ed' },
  { seed: 44, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'ae311335167ee044', hashFull: '34c1bcb565d591eb', hashBlueprint: '6f516e9561529a13' },
  { seed: 45, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '7db212e67f42591d', hashFull: '7a4d5ba307da69ea', hashBlueprint: '98b49ab09491c790' },
  { seed: 46, winType: 'SECURE', cols: 28, rows: 21, hashMission: '3b6f74aabc5e02c3', hashFull: '3641a2104f048e7e', hashBlueprint: 'f52ffe7fa22076f1' },
  { seed: 47, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '558f192ad2681117', hashFull: '4f03cdc819688ee9', hashBlueprint: '261f3a47b51aa1a3' },
  { seed: 48, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '344854ad738e23e8', hashFull: 'adb0cba7ce7deb7f', hashBlueprint: 'f4ab63a264b05bf6' },
  { seed: 49, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'f3f5b6fb7aea40ef', hashFull: 'b5c8c76dd02568e8', hashBlueprint: 'cee63940290c8efb' },
  { seed: 50, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'e1979cb64354a39b', hashFull: 'd029be20c3a00c8c', hashBlueprint: '5ddf574bd3ab47e8' },
];
