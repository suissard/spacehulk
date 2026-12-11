import { hashString } from '../rng';
import type { MissionDef, WinType } from '../types';

export interface BaselineSeedFingerprint {
  seed: number;
  winType: WinType;
  cols: number;
  rows: number;
  hashMission: string;
  hashFull: string;
}

/** Empreinte complète de tous les champs sérialisables d'une `MissionDef` (détecte toute dérive). */
export function hashFullMission(mission: MissionDef): string {
  const payload = JSON.stringify(mission);
  const h1 = hashString(payload).toString(16).padStart(8, '0');
  const h2 = hashString(`full:${payload.length}:${payload}`).toString(16).padStart(8, '0');
  return `${h1}${h2}`;
}

/**
 * Empreintes de référence des contrats procéduraux 1..50 capturées avant l'introduction
 * de `LevelBlueprint` et de `GameLevelAdapter` (Jalon 2). Ne jamais ajuster ces empreintes :
 * toute divergence révèle une régression du générateur.
 */
export const PROCGEN_BASELINE_50: readonly BaselineSeedFingerprint[] = [
  { seed: 1, winType: 'PURGE_ROOM', cols: 21, rows: 14, hashMission: 'b9a5f289549e26ac', hashFull: '173ebb8e2b855d1b' },
  { seed: 2, winType: 'KILL_COUNT', cols: 21, rows: 14, hashMission: 'e149c77cbb1d304b', hashFull: 'dc4c25636b76da9e' },
  { seed: 3, winType: 'BOX_RETRIEVAL', cols: 21, rows: 14, hashMission: '532c0cee07e3af6c', hashFull: 'b0e27416628f6a11' },
  { seed: 4, winType: 'SURVIVE_TURNS', cols: 28, rows: 14, hashMission: 'c9e3b96f7f253681', hashFull: 'ac9b7754b3e8f505' },
  { seed: 5, winType: 'SURVIVE_TURNS', cols: 28, rows: 14, hashMission: 'ac956a001f031fbc', hashFull: 'bec5e570b2ddfbe5' },
  { seed: 6, winType: 'PURGE_ROOM', cols: 28, rows: 14, hashMission: 'b249c05c6af84555', hashFull: 'e6f26b61e1fbfc00' },
  { seed: 7, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: 'b266dc07db0e3171', hashFull: 'c72296dca4750ebd' },
  { seed: 8, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '93270305bc6fb297', hashFull: '2fbc970b868b6587' },
  { seed: 9, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '021b4f32d40b4c25', hashFull: '240ff22eb066f255' },
  { seed: 10, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: 'bf4cdfb764f2b6cc', hashFull: '019e5eda51107bb5' },
  { seed: 11, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: '5b3428833c8df3c3', hashFull: 'ec13f4a1694339bb' },
  { seed: 12, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: 'eb7cd31947d75fd1', hashFull: '9e2e17a3993771b7' },
  { seed: 13, winType: 'SURVIVE_TURNS', cols: 21, rows: 21, hashMission: '5830fdd920534079', hashFull: 'f13cf00bc6d61438' },
  { seed: 14, winType: 'SURVIVE_TURNS', cols: 21, rows: 21, hashMission: '4809d4540ed1f270', hashFull: '47c3ba3d4c68b12b' },
  { seed: 15, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '81fb55c99c78e2e8', hashFull: 'cecf3d12c0f01f87' },
  { seed: 16, winType: 'SURVIVE_TURNS', cols: 21, rows: 21, hashMission: 'aacd962b6b9e5b68', hashFull: 'cc108922ca853044' },
  { seed: 17, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '8cf21dc913c5ba4b', hashFull: 'a94748766003a491' },
  { seed: 18, winType: 'SURVIVE_TURNS', cols: 21, rows: 21, hashMission: '9e50a4305ad73bf1', hashFull: 'd4095519505889e8' },
  { seed: 19, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '9c2d9a532e207495', hashFull: '77b974d786b26b04' },
  { seed: 20, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: 'f6fa6bd81ce3e6c3', hashFull: '613e77c8d020493c' },
  { seed: 21, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'ad05087ef7a3ae81', hashFull: 'cdcf65bf717e17f0' },
  { seed: 22, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: 'bdf947472b742f81', hashFull: 'a52d5632f5ddea15' },
  { seed: 23, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: 'a92d70939ee47a74', hashFull: '1141f5bd60281f61' },
  { seed: 24, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '5e1e5778a6fdb3ae', hashFull: '37f12fb49d37004d' },
  { seed: 25, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'f5ad68e1cdf10578', hashFull: '136b99e16749567c' },
  { seed: 26, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '18883d4a8d07cb38', hashFull: 'd0d294be185f341d' },
  { seed: 27, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '894835ad3a53bb74', hashFull: '3f8e39d9f9a7e534' },
  { seed: 28, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '9d7b8620c46f5380', hashFull: 'dfdcafddd2b2d278' },
  { seed: 29, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '59e8d22ff960eda6', hashFull: 'cbb5d7e510a6410f' },
  { seed: 30, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'b95a3e2dd2a4fb55', hashFull: '1214dfd282fd9fa4' },
  { seed: 31, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '2cfa235c65dcba43', hashFull: '40a9ae28c2febb0e' },
  { seed: 32, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c7d1259e332a5530', hashFull: 'b216d5587bcfb883' },
  { seed: 33, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'e5b1b659c6a2397d', hashFull: '87d33238f2426651' },
  { seed: 34, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '81709f6623ce237e', hashFull: '62931a39a16c483f' },
  { seed: 35, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '49209998b3395f5e', hashFull: '0c880df8edb8f9ef' },
  { seed: 36, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '2561719aef66bbb2', hashFull: 'dac30d5b71c1149e' },
  { seed: 37, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '23d787777c1599ea', hashFull: 'ccdf68e7e9f402c1' },
  { seed: 38, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '81335ca26478a2de', hashFull: 'ef8be18525fa5ad5' },
  { seed: 39, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '93df98037747134a', hashFull: '0d9642969e2db07c' },
  { seed: 40, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '21e91f4c4c408d83', hashFull: 'daa5edc25be4d74c' },
  { seed: 41, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '674fb80dccf771f8', hashFull: 'd90f4ed476c0466d' },
  { seed: 42, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'efb8a0c0ffb9b953', hashFull: 'd00637338dd328b1' },
  { seed: 43, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '6f7de68a25ab3abd', hashFull: '7515d0d78b4a86c7' },
  { seed: 44, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '31d50ff5c0c108f1', hashFull: '0a581a5f9d11e1a0' },
  { seed: 45, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'b0a7127caf116aed', hashFull: 'cf5db1ca7be5f5e3' },
  { seed: 46, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: '24ab1cc6238a7005', hashFull: '4a7ceec043df930f' },
  { seed: 47, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '3daed6c8c24e1da0', hashFull: 'b1cfabd9f6c80b3b' },
  { seed: 48, winType: 'SURVIVE_TURNS', cols: 28, rows: 21, hashMission: 'b7b12331029a9862', hashFull: '67da35a22a72c0fc' },
  { seed: 49, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '21b3e578334f9845', hashFull: '4417582711090a77' },
  { seed: 50, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'd25df45b23f894fd', hashFull: 'e30480b3901ff186' },
];
