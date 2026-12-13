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
  { seed: 1, winType: 'PURGE_ROOM', cols: 21, rows: 14, hashMission: '663d3cd14af7efe2', hashFull: '4ba96b543edd643e', hashBlueprint: '2afde6deda57a85d' },
  { seed: 2, winType: 'KILL_COUNT', cols: 21, rows: 14, hashMission: '3e1c2c66030b5bff', hashFull: 'cd257c03c8467061', hashBlueprint: '076e3014b3094f6d' },
  { seed: 3, winType: 'BOX_RETRIEVAL', cols: 21, rows: 14, hashMission: '3046c739f6b38e82', hashFull: '0a62b4528a3f9716', hashBlueprint: '48caf751c4e8618c' },
  { seed: 4, winType: 'DEFEND', cols: 28, rows: 14, hashMission: '547e7c5dcfffd2bf', hashFull: '6c26102ae4597d02', hashBlueprint: '9e62432a46bed5fe' },
  { seed: 5, winType: 'ASSASSINATION', cols: 28, rows: 14, hashMission: '49249e441131a2f1', hashFull: '3515cc9820add899', hashBlueprint: '39fcbbbb8c8eb2ac' },
  { seed: 6, winType: 'PURGE_ROOM', cols: 28, rows: 14, hashMission: '150aa743833ef2b3', hashFull: '5a17da01736af01b', hashBlueprint: 'e2e34471beb46d94' },
  { seed: 7, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '697e2bf473beae41', hashFull: '9e9b2a2d4057e103', hashBlueprint: '069b49a6dddbd57e' },
  { seed: 8, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '38ba1f62a588787a', hashFull: 'cca651ad220bf710', hashBlueprint: 'b791386933de157c' },
  { seed: 9, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '8434034d50499c1d', hashFull: 'ed27a7e27888de5c', hashBlueprint: 'f41818d3466ded70' },
  { seed: 10, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '4bb44da3fcf68bdd', hashFull: '73991233a94aa39f', hashBlueprint: '040d8dd73029a98f' },
  { seed: 11, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: '2d219037fa81ce0c', hashFull: '17aff96b2bf62b8f', hashBlueprint: '216cd20163af9226' },
  { seed: 12, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '325faf6e14a60283', hashFull: 'e70220b75b1c8902', hashBlueprint: '18b79947f26bf52a' },
  { seed: 13, winType: 'SECURE', cols: 21, rows: 21, hashMission: 'c29e543587b8352b', hashFull: 'e55e992edb395830', hashBlueprint: '61dc61490872642b' },
  { seed: 14, winType: 'SECURE', cols: 21, rows: 21, hashMission: '52fc4d84e584a7db', hashFull: '2bce5977135d3b1e', hashBlueprint: '44ec5a677e9fd6a8' },
  { seed: 15, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '38311b0932915921', hashFull: '55a66af44b5b5cd6', hashBlueprint: '788974d9f057cbd7' },
  { seed: 16, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '8123b6030a54e39e', hashFull: 'e43a0601c018f283', hashBlueprint: '29693a2b60cd4f28' },
  { seed: 17, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: 'ac063692ab686f56', hashFull: 'a3332b441098abdb', hashBlueprint: '242bd0a01ffe1ada' },
  { seed: 18, winType: 'SECURE', cols: 21, rows: 21, hashMission: '1ac986bd857241f5', hashFull: '7bb6ff2ec544463e', hashBlueprint: '6d4eae5972a0faff' },
  { seed: 19, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'b834ea897e5502cb', hashFull: '2fa0a5416e800a19', hashBlueprint: '8f9cb6937e8e10bd' },
  { seed: 20, winType: 'SECURE', cols: 28, rows: 21, hashMission: '9a1d8d6130048ea8', hashFull: 'd595883a3fb1e4df', hashBlueprint: '09a6b5b2780f0be7' },
  { seed: 21, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '799e6b5b34f51df5', hashFull: 'ff3c8cbf80e9caae', hashBlueprint: 'a5876486a3a7bfc8' },
  { seed: 22, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '7eb8425624e1d78f', hashFull: 'f1fb3646d5f57f24', hashBlueprint: 'a60fdee61f576f02' },
  { seed: 23, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '56d90495aa4c41f4', hashFull: '23f9ead93383a9b8', hashBlueprint: '18a7ecd0fd3a2a27' },
  { seed: 24, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '9b05faeb80454602', hashFull: '84e4d83cfc2437d3', hashBlueprint: '021d00fe33df205a' },
  { seed: 25, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'c32a2640f8c590f5', hashFull: 'e95d4206929152bc', hashBlueprint: '163e7ad0904c70f9' },
  { seed: 26, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '91d7afcd25e3535d', hashFull: '3fd773f2434e88a4', hashBlueprint: '38a95e7bdb306896' },
  { seed: 27, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'ae4a689cf067a5f8', hashFull: '5a94416a6063f229', hashBlueprint: '39e3b7fd065e56c0' },
  { seed: 28, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '4e1f6b03c01c74e0', hashFull: '5b95397fbcc897a2', hashBlueprint: 'bba356882932e712' },
  { seed: 29, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '06328856bc5e4c8c', hashFull: 'b9a8fa07fb44a94b', hashBlueprint: '795cfa8832421484' },
  { seed: 30, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '428d07ced1e3e62b', hashFull: 'b7557d1e093bc7dc', hashBlueprint: 'ddf79374294df8c9' },
  { seed: 31, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '441952ed95d40645', hashFull: '859edf40d694cee9', hashBlueprint: '5797859a220d6e30' },
  { seed: 32, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '60a1db09de0d169a', hashFull: 'de774b53887fa102', hashBlueprint: '8340e3ba4ae4e249' },
  { seed: 33, winType: 'DEFEND', cols: 28, rows: 21, hashMission: '95c52398885e1f89', hashFull: 'e3ea0d2dd3be809e', hashBlueprint: 'ff2aac879d46045c' },
  { seed: 34, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '490bb98769aedd09', hashFull: 'e5507745b9088c30', hashBlueprint: '908c65fb29b76da1' },
  { seed: 35, winType: 'SECURE', cols: 28, rows: 21, hashMission: '9d44346532345dd9', hashFull: '08b22511623275aa', hashBlueprint: '492135f7c3b6ea24' },
  { seed: 36, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '5cbb7d84f3325de9', hashFull: '3b214f641213196d', hashBlueprint: '5ad8d301fd9a2468' },
  { seed: 37, winType: 'SECURE', cols: 28, rows: 21, hashMission: '893544e4ee6aebee', hashFull: '5c9197e63991a63d', hashBlueprint: 'd69f1efc4377ad39' },
  { seed: 38, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'ae6f57fbd39f1ffd', hashFull: '02bdc3b98258bafb', hashBlueprint: 'c02e5d1cd1d429fd' },
  { seed: 39, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '584c7a80c8b0734f', hashFull: '83aca80af24fc1db', hashBlueprint: 'deeed92e8695e913' },
  { seed: 40, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '633593823ee55a0a', hashFull: '7d8d7d4045198873', hashBlueprint: '6cf67dd6ea95f7d4' },
  { seed: 41, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '7017202b53967dd7', hashFull: '75173596224cedc1', hashBlueprint: '3e845129d41fb34e' },
  { seed: 42, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '5b65233318ab884c', hashFull: '575b2f65406315ea', hashBlueprint: 'c5dc57403e2b8e84' },
  { seed: 43, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '3d02c66954ad1914', hashFull: 'e8b5dbbc5ed74296', hashBlueprint: 'd99ccf2e943e889c' },
  { seed: 44, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '08ce8a7b24dc19dc', hashFull: '55f3dd68ac33b7c8', hashBlueprint: '38027a8613d8adb4' },
  { seed: 45, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'dd9ca96ded4e290e', hashFull: '01e2f7e612c33649', hashBlueprint: '22021409d91c1e8f' },
  { seed: 46, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'b34f940f027c7b1c', hashFull: '3db40da499e8be83', hashBlueprint: '43f96e9e7f47da77' },
  { seed: 47, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c7b95e927f1afa88', hashFull: 'b6b593796411e427', hashBlueprint: '090b488cc5609f94' },
  { seed: 48, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '0dae6b16c101f920', hashFull: 'a20f0712866edd62', hashBlueprint: '870fabeb69273644' },
  { seed: 49, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '477b6a870f7c139b', hashFull: '034504cdb7b9453b', hashBlueprint: '13d3b831226c9a8f' },
  { seed: 50, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '8a2a419b5b0bfa07', hashFull: '5c15956bc100ed4f', hashBlueprint: '4419cb0ab61186a5' },
];
