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
 * générique objectif -> extraction et le retrait du champ `creaturePool` de `MissionDef`
 * (géométrie `hashMission` et `hashBlueprint` inchangées).
 * Toute modification accidentelle du générateur sur les graines 1..50 échoue immédiatement
 * dans `procgenBaseline50.test.ts` tant que la base de référence n'est pas volontairement mise à jour.
 */
export const PROCGEN_BASELINE_50: readonly BaselineSeedFingerprint[] = [
  { seed: 1, winType: 'PURGE_ROOM', cols: 21, rows: 14, hashMission: '663d3cd14af7efe2', hashFull: '564f60903a879838', hashBlueprint: '2afde6deda57a85d' },
  { seed: 2, winType: 'KILL_COUNT', cols: 21, rows: 14, hashMission: '3e1c2c66030b5bff', hashFull: '90f5103fc7a2da8f', hashBlueprint: '076e3014b3094f6d' },
  { seed: 3, winType: 'BOX_RETRIEVAL', cols: 21, rows: 14, hashMission: '3046c739f6b38e82', hashFull: '88567fb0e417438a', hashBlueprint: '48caf751c4e8618c' },
  { seed: 4, winType: 'DEFEND', cols: 28, rows: 14, hashMission: '547e7c5dcfffd2bf', hashFull: '5af6c03d4609d19f', hashBlueprint: '9e62432a46bed5fe' },
  { seed: 5, winType: 'ASSASSINATION', cols: 28, rows: 14, hashMission: '49249e441131a2f1', hashFull: '1126236a25492adb', hashBlueprint: '39fcbbbb8c8eb2ac' },
  { seed: 6, winType: 'PURGE_ROOM', cols: 28, rows: 14, hashMission: '150aa743833ef2b3', hashFull: 'ea665cf9c7f83d49', hashBlueprint: 'e2e34471beb46d94' },
  { seed: 7, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '697e2bf473beae41', hashFull: '7a79e23cf3fa4a78', hashBlueprint: '069b49a6dddbd57e' },
  { seed: 8, winType: 'BOX_RETRIEVAL', cols: 28, rows: 14, hashMission: '38ba1f62a588787a', hashFull: '3fe7c6051763b6b0', hashBlueprint: 'b791386933de157c' },
  { seed: 9, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: '8434034d50499c1d', hashFull: '7355d7d81a091383', hashBlueprint: 'f41818d3466ded70' },
  { seed: 10, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '4bb44da3fcf68bdd', hashFull: '3e1903f04b8daa35', hashBlueprint: '040d8dd73029a98f' },
  { seed: 11, winType: 'BOX_RETRIEVAL', cols: 21, rows: 21, hashMission: '2d219037fa81ce0c', hashFull: '517fa3553075ed14', hashBlueprint: '216cd20163af9226' },
  { seed: 12, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '325faf6e14a60283', hashFull: 'd726d16afeaaa3e6', hashBlueprint: '18b79947f26bf52a' },
  { seed: 13, winType: 'SECURE', cols: 21, rows: 21, hashMission: 'c29e543587b8352b', hashFull: '3065419978709a47', hashBlueprint: '61dc61490872642b' },
  { seed: 14, winType: 'SECURE', cols: 21, rows: 21, hashMission: '52fc4d84e584a7db', hashFull: '2ab2962963adb97e', hashBlueprint: '44ec5a677e9fd6a8' },
  { seed: 15, winType: 'PURGE_ROOM', cols: 21, rows: 21, hashMission: '38311b0932915921', hashFull: 'e4c0697c7ab5c8e0', hashBlueprint: '788974d9f057cbd7' },
  { seed: 16, winType: 'ASSASSINATION', cols: 21, rows: 21, hashMission: '8123b6030a54e39e', hashFull: '657748a9b50fa409', hashBlueprint: '29693a2b60cd4f28' },
  { seed: 17, winType: 'KILL_COUNT', cols: 21, rows: 21, hashMission: 'ac063692ab686f56', hashFull: '36e2af87cd962b9f', hashBlueprint: '242bd0a01ffe1ada' },
  { seed: 18, winType: 'SECURE', cols: 21, rows: 21, hashMission: '1ac986bd857241f5', hashFull: 'ab29487e2430c9cd', hashBlueprint: '6d4eae5972a0faff' },
  { seed: 19, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'b834ea897e5502cb', hashFull: '43ce23ff25c4368a', hashBlueprint: '8f9cb6937e8e10bd' },
  { seed: 20, winType: 'SECURE', cols: 28, rows: 21, hashMission: '9a1d8d6130048ea8', hashFull: 'd27a0c8c29a0feda', hashBlueprint: '09a6b5b2780f0be7' },
  { seed: 21, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '799e6b5b34f51df5', hashFull: 'ca511c3c945cd762', hashBlueprint: 'a5876486a3a7bfc8' },
  { seed: 22, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '7eb8425624e1d78f', hashFull: 'fd000b29d5886e5b', hashBlueprint: 'a60fdee61f576f02' },
  { seed: 23, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '56d90495aa4c41f4', hashFull: '0d368b74185ae9cc', hashBlueprint: '18a7ecd0fd3a2a27' },
  { seed: 24, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '9b05faeb80454602', hashFull: 'aa447c619fd7996d', hashBlueprint: '021d00fe33df205a' },
  { seed: 25, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'c32a2640f8c590f5', hashFull: '48c220a41a29a51e', hashBlueprint: '163e7ad0904c70f9' },
  { seed: 26, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '91d7afcd25e3535d', hashFull: 'd9434a764aa432a7', hashBlueprint: '38a95e7bdb306896' },
  { seed: 27, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: 'ae4a689cf067a5f8', hashFull: '872dd9d87182a7ba', hashBlueprint: '39e3b7fd065e56c0' },
  { seed: 28, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '4e1f6b03c01c74e0', hashFull: 'aea293c1d9611d24', hashBlueprint: 'bba356882932e712' },
  { seed: 29, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '06328856bc5e4c8c', hashFull: '001167fa4e0d9169', hashBlueprint: '795cfa8832421484' },
  { seed: 30, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '428d07ced1e3e62b', hashFull: 'b5e662dac808b6ca', hashBlueprint: 'ddf79374294df8c9' },
  { seed: 31, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '441952ed95d40645', hashFull: '5fcc4b2efdeaef1e', hashBlueprint: '5797859a220d6e30' },
  { seed: 32, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: '60a1db09de0d169a', hashFull: 'd8952ccb48967609', hashBlueprint: '8340e3ba4ae4e249' },
  { seed: 33, winType: 'DEFEND', cols: 28, rows: 21, hashMission: '95c52398885e1f89', hashFull: 'd9ef93dfde82fa9a', hashBlueprint: 'ff2aac879d46045c' },
  { seed: 34, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '490bb98769aedd09', hashFull: 'c8a18b27db1dd005', hashBlueprint: '908c65fb29b76da1' },
  { seed: 35, winType: 'SECURE', cols: 28, rows: 21, hashMission: '9d44346532345dd9', hashFull: '6c1366dd35303c7f', hashBlueprint: '492135f7c3b6ea24' },
  { seed: 36, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '5cbb7d84f3325de9', hashFull: '5771eef4424ba284', hashBlueprint: '5ad8d301fd9a2468' },
  { seed: 37, winType: 'SECURE', cols: 28, rows: 21, hashMission: '893544e4ee6aebee', hashFull: 'fec5851817500d17', hashBlueprint: 'd69f1efc4377ad39' },
  { seed: 38, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'ae6f57fbd39f1ffd', hashFull: 'abd5a23fd345746f', hashBlueprint: 'c02e5d1cd1d429fd' },
  { seed: 39, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '584c7a80c8b0734f', hashFull: '06020e0f1fdd79ca', hashBlueprint: 'deeed92e8695e913' },
  { seed: 40, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '633593823ee55a0a', hashFull: 'b4391333a61f2c84', hashBlueprint: '6cf67dd6ea95f7d4' },
  { seed: 41, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '7017202b53967dd7', hashFull: '967dd0d66b89d9e5', hashBlueprint: '3e845129d41fb34e' },
  { seed: 42, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '5b65233318ab884c', hashFull: '7f73ac940005e564', hashBlueprint: 'c5dc57403e2b8e84' },
  { seed: 43, winType: 'KILL_COUNT', cols: 28, rows: 21, hashMission: '3d02c66954ad1914', hashFull: '9ea42939e95a2d67', hashBlueprint: 'd99ccf2e943e889c' },
  { seed: 44, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '08ce8a7b24dc19dc', hashFull: '7576af98936ea9f7', hashBlueprint: '38027a8613d8adb4' },
  { seed: 45, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: 'dd9ca96ded4e290e', hashFull: '2e48036d8cd646d1', hashBlueprint: '22021409d91c1e8f' },
  { seed: 46, winType: 'SECURE', cols: 28, rows: 21, hashMission: 'b34f940f027c7b1c', hashFull: 'b2720c526d05e566', hashBlueprint: '43f96e9e7f47da77' },
  { seed: 47, winType: 'PURGE_ROOM', cols: 28, rows: 21, hashMission: 'c7b95e927f1afa88', hashFull: 'a4055a1d349e8e2e', hashBlueprint: '090b488cc5609f94' },
  { seed: 48, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '0dae6b16c101f920', hashFull: 'b783388380652929', hashBlueprint: '870fabeb69273644' },
  { seed: 49, winType: 'BOX_RETRIEVAL', cols: 28, rows: 21, hashMission: '477b6a870f7c139b', hashFull: '376026c3e6ed1e31', hashBlueprint: '13d3b831226c9a8f' },
  { seed: 50, winType: 'ASSASSINATION', cols: 28, rows: 21, hashMission: '8a2a419b5b0bfa07', hashFull: 'd3e87d4b169d5dd4', hashBlueprint: '4419cb0ab61186a5' },
];
