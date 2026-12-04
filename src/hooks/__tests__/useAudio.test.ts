import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoundId } from '../../game/types';
import {
  AUDIO_ENABLED_STORAGE_KEY,
  loadAudioEnabled,
  playToneSound,
  saveAudioEnabled,
  STEP_PROFILES,
} from '../useAudio';

const ALL_SOUNDS: SoundId[] = [
  'PING',
  'STEP',
  'STEP_LIGHT',
  'STEP_HEAVY',
  'STEP_SUPER_HEAVY',
  'DOOR',
  'RIVETER',
  'TORCH',
  'JAM',
  'MELEE',
  'SCREECH',
  'RICOCHET',
  'CANNON',
  'CEM',
  'EXPLOSION',
  'PURCHASE',
  'REWARD',
  'STREAK',
];

function createMockTone() {
  const triggered: string[] = [];
  const makeSynthClass = (kind: string) =>
    class MockSynth {
      volume = { value: 0 };
      frequency = { rampTo: vi.fn() };
      toDestination() {
        return this;
      }
      triggerAttackRelease() {
        triggered.push(kind);
      }
      dispose = vi.fn();
    };

  return {
    triggered,
    Tone: {
      Synth: makeSynthClass('Synth'),
      MembraneSynth: makeSynthClass('MembraneSynth'),
      NoiseSynth: makeSynthClass('NoiseSynth'),
      MetalSynth: makeSynthClass('MetalSynth'),
      FMSynth: makeSynthClass('FMSynth'),
    } as unknown as typeof import('tone'),
  };
}

describe('useAudio sound effects & persistence (M11)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('plays an audio synth for every SoundId including CANNON, EXPLOSION and CEM', () => {
    vi.useFakeTimers();
    for (const id of ALL_SOUNDS) {
      const { Tone, triggered } = createMockTone();
      playToneSound(Tone, id);
      expect(triggered.length, `sound ${id} should trigger at least one synth`).toBeGreaterThan(0);
    }
    vi.runAllTimers();
  });

  it('persists muted state in localStorage', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    });

    expect(loadAudioEnabled()).toBe(true);
    saveAudioEnabled(false);
    expect(store.get(AUDIO_ENABLED_STORAGE_KEY)).toBe('false');
    expect(loadAudioEnabled()).toBe(false);
    saveAudioEnabled(true);
    expect(loadAudioEnabled()).toBe(true);
  });
});

describe('bruits de pas selon la lourdeur de l’armure', () => {
  it('descend en hauteur et s’allonge de l’armure légère au châssis super-lourd', async () => {
    const { Frequency } = await import('tone');
    const order = ['STEP_LIGHT', 'STEP', 'STEP_HEAVY', 'STEP_SUPER_HEAVY'] as const;
    const hz = order.map((id) => Frequency(STEP_PROFILES[id].note).toFrequency());
    const decays = order.map((id) => STEP_PROFILES[id].decay);
    for (let i = 1; i < order.length; i++) {
      expect(hz[i]).toBeLessThan(hz[i - 1]);
      expect(decays[i]).toBeGreaterThan(decays[i - 1]);
    }
  });
});
