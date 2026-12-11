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
 * Empreintes de référence des contrats procéduraux 1..50 capturées après le cycle
 * générique objectif -> extraction (extraction systématique hors tutoriels et tirage
 * des deux modes `isExtractionAtEntry` vrai/faux).
 * Toute modification accidentelle du générateur sur les graines 1..50 échoue immédiatement
 * dans `procgenBaseline50.test.ts` tant que la base de référence n'est pas volontairement mise à jour.
 */
export const PROCGEN_BASELINE_50: readonly BaselineSeedFingerprint[] = [
  { seed: 1, winType: 'PURGE_ROOM', cols: 21, rows: 14, hashMission: '19c57d308eca5254', hashFull: '39a074ad92d9f414', hashBlueprint: '94a6375d45ea6ad1' },
  { seed: 2, winType: 'KILL_COUNT', cols: 21, rows: 14, hashMission: 'e149c77cbb1d304b', hashFull: 'ab1dc68ab0e42d2a', hashBlueprint: 'fb488b5415318ac7' },
  { seed: 3, winType: 'BOX_RETRIEVAL', cols: 21, rows: 14, hashMission: '5c1920e454c129d1', hashFull: 'd92387929f46d328', hashBlueprint: 'ece156ea2b45ec3d' },
  { seed: 4, winType: 'DEFEND', cols: 28, rows: 14, hashMission: '7b347df2b4ccb623', hashFull: 'e77f5437690311e9', hashBlueprint: '59f2814524e7bd2f' },
  { seed: 5, winType: 'ASSASSINATION', cols: 28, rows: 14, hashMission: '0c6b187ba413de68', hashFull: 'ee71852171b1975b', hashBlueprint: 'eb18d5d47e9fd80d' },
  { seed: 6, winType: 'PURGE_ROOM', cols: 28, rows: 14, hashMission: '4fea6d33f4c3c9b4', hashFull: 'b6d4ca25aa051d72', hashBlueprint: '7c688dcb5a13086e' },
  { seed: 7, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '184fbc8776d967e8', hashFull: 'd28fc9d546cfc00d', hashBlueprint: '0246723dc19a7c92' },
  { seed: 8, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '93270305bc6fb297', hashFull: '4c1ba619d4cb6e83', hashBlueprint: '7916d50224ccf42d' },
  { seed: 9, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '021b4f32d40b4c25', hashFull: '78a2910bbbd08396', hashBlueprint: '6b645e2468311fdd' },
  { seed: 10, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '3f196dd0d807dad5', hashFull: 'e109651ae6c33d0f', hashBlueprint: 'c28398563290272b' },
  { seed: 11, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: '8cef18caafd24e06', hashFull: 'a3160cd2babb7790', hashBlueprint: '114bd940d1fc8164' },
  { seed: 12, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: 'c98cbe0380a339e5', hashFull: 'fe46307b0bd8e435', hashBlueprint: '50200ed8b008cd77' },
  { seed: 13, winType: 'SECURE', cols: 21, rows: 21, hashMission: '294c570eee00750b', hashFull: '9b4c74da87354954', hashBlueprint: '93f5bc9a8ab12f1f' },
  { seed: 14, winType: 'SECURE', cols: 21, rows: 21, hashMission: '879edeebe9bc34c4', hashFull: 'b625867a6b6fb883', hashBlueprint: '67f48d162f004775' },
  { seed: 15, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '976908168511581b', hashFull: '951ff0496eed35d1', hashBlueprint: 'ef824b0254b490ea' },
  { seed: 16, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '503ab8d808e0c9d6', hashFull: '1d26f03cc47e25e4', hashBlueprint: '536ca794199a79e6' },
  { seed: 17, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '811e09a91caaeabc', hashFull: 'dce77fdad4161331', hashBlueprint: '051d4bbd3bc5ff22' },
  { seed: 18, winType: 'SECURE', cols: 21, rows: 21, hashMission: '2fe4d2ba4830ec6c', hashFull: 'b0c12b56c615946d', hashBlueprint: 'db76df8e48eb2692' },
  { seed: 19, winType: 'SECURE', cols: 28, rows: 21, hashMission: '0583194280fbb11a', hashFull: 'b68e73d4cab4ff91', hashBlueprint: '91926f7225527920' },
  { seed: 20, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'fa7fc0563bae5fef', hashFull: '5678991328d4372b', hashBlueprint: 'd8052e8dde248ce9' },
  { seed: 21, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c1fdae9258711261', hashFull: '64b13350e3116a49', hashBlueprint: '7e6054ef698fcfe3' },
  { seed: 22, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '13f61cd86395fa9a', hashFull: '79ccd6b7066fb85b', hashBlueprint: 'b4f1b9ded5e71886' },
  { seed: 23, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'e9e928557e22c2a2', hashFull: '8f6b8aa894306f5c', hashBlueprint: 'fa567b3a2994cdd7' },
  { seed: 24, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c396de947cf4f194', hashFull: '68ec1823fa3c5916', hashBlueprint: '20c8714d57f18b65' },
  { seed: 25, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'cfb9a85f3497291b', hashFull: '9ee4a8a7735d4248', hashBlueprint: 'c5fc0ca7ba126789' },
  { seed: 26, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '18883d4a8d07cb38', hashFull: '7980595d32825ba9', hashBlueprint: 'f3a7ed74f767d800' },
  { seed: 27, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '894835ad3a53bb74', hashFull: 'abfa3b8a5c024fd6', hashBlueprint: '7363d13ed9ade6b1' },
  { seed: 28, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '7344d060fc0d55d1', hashFull: '0367872577105b58', hashBlueprint: '3b1f6f418daa563a' },
  { seed: 29, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'fba8a911a173ddf1', hashFull: 'e50b0ea42c9d70d8', hashBlueprint: 'd16251873ac81920' },
  { seed: 30, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '346b3c2313d56fe8', hashFull: 'c0c184eb7a696f45', hashBlueprint: '1fd7ce053431e7f6' },
  { seed: 31, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '2cfa235c65dcba43', hashFull: '0282bcb517756baa', hashBlueprint: '4984b6938c773cb8' },
  { seed: 32, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '16d50dfcd978fbc7', hashFull: 'd7c4444958f2117c', hashBlueprint: '5b026e290889d3a2' },
  { seed: 33, winType: 'DEFEND', cols: 28, rows: 21, hashMission: '2aefcd7fa8ee7f43', hashFull: '829e699bafd3412e', hashBlueprint: '111d2d045c553f2f' },
  { seed: 34, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '81709f6623ce237e', hashFull: '35e76c2e0e72a13f', hashBlueprint: '9806eb6e125dcaeb' },
  { seed: 35, winType: 'SECURE', cols: 28, rows: 21, hashMission: '5d7c6c86f4394c71', hashFull: '5df9602a7a18aa71', hashBlueprint: 'b9d95a7c9f8e1965' },
  { seed: 36, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '6cc1f39aa542ef41', hashFull: '6861ddac84a51423', hashBlueprint: 'ce6b1f41216946a5' },
  { seed: 37, winType: 'SECURE', cols: 28, rows: 21, hashMission: '80f92eab88e4c919', hashFull: '78d7520ec185846a', hashBlueprint: '647c622dbcb651cf' },
  { seed: 38, winType: 'SECURE', cols: 28, rows: 21, hashMission: '230cc57e545ae615', hashFull: '271871b1dc3e0275', hashBlueprint: 'df0ff19d128348cc' },
  { seed: 39, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'f8d46f0ff3bc9751', hashFull: '0292b86bea07b605', hashBlueprint: 'c0444b2fc0939d4e' },
  { seed: 40, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'c88e4ea75738eae9', hashFull: 'e3b314130f077e8e', hashBlueprint: '28c651cba1d999fd' },
  { seed: 41, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '427277544da89be5', hashFull: '153577a979c6cfef', hashBlueprint: 'd7266564f3de0dd1' },
  { seed: 42, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '7947d388ca2214a6', hashFull: '4012dcb50cd934c9', hashBlueprint: '4ad2fcd7b3ffd6db' },
  { seed: 43, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '6f7de68a25ab3abd', hashFull: 'ddc295945b1e7749', hashBlueprint: '7c1df515ff6518cd' },
  { seed: 44, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'ae311335167ee044', hashFull: '3a866722ea7bc3f8', hashBlueprint: 'ef2e737c7e51f615' },
  { seed: 45, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '7db212e67f42591d', hashFull: '076be3bdea563a40', hashBlueprint: '98b49ab09491c790' },
  { seed: 46, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'ebee78c461997f3e', hashFull: 'e86570ddaf5b4273', hashBlueprint: '9e2fc71db5054593' },
  { seed: 47, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'b177f06f6ad6036f', hashFull: '4b83b80b57b582a6', hashBlueprint: '4a4a3eab341b425d' },
  { seed: 48, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: 'bc5c229d7390315e', hashFull: 'a76a13482fe294e6', hashBlueprint: '170478803ec97ef8' },
  { seed: 49, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '91c8b95f0be607f1', hashFull: '1296df8d653bdb80', hashBlueprint: '62def10dcc001b84' },
  { seed: 50, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '8b94a9ea31a3da16', hashFull: 'af3c539681d5f1cf', hashBlueprint: '31a7cac9b92f6a1e' },
];
