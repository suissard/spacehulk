import { useCallback, useEffect, useRef, useState } from 'react';
import { AmbientMusicEngine } from '../audio/ambientEngine';
import type { SoundId } from '../game/types';

type ToneModule = typeof import('tone');

export const AUDIO_ENABLED_STORAGE_KEY = 'terranullius_audio_enabled_v1';

export function loadAudioEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return true;
    const raw = window.localStorage.getItem(AUDIO_ENABLED_STORAGE_KEY);
    if (raw === 'false' || raw === '0') return false;
    return true;
  } catch {
    return true;
  }
}

export function saveAudioEnabled(enabled: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(AUDIO_ENABLED_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Stockage indisponible (navigation privée / quota)
  }
}

type StepSoundId = Extract<SoundId, 'STEP' | 'STEP_LIGHT' | 'STEP_HEAVY' | 'STEP_SUPER_HEAVY'>;

interface StepProfile {
  note: string;
  duration: string;
  pitchDecay: number;
  octaves: number;
  decay: number;
  volume: number;
  disposeMs: number;
  clank?: { freq: number; decay: number; resonance: number; volume: number };
}

/** Pas des Ferrailleurs : plus l'armure présumée est lourde, plus l'impact est grave et long. */
export const STEP_PROFILES: Readonly<Record<StepSoundId, StepProfile>> = {
  STEP_LIGHT: {
    note: 'G2',
    duration: '64n',
    pitchDecay: 0.03,
    octaves: 1.5,
    decay: 0.05,
    volume: -17,
    disposeMs: 250,
  },
  STEP: {
    note: 'C2',
    duration: '32n',
    pitchDecay: 0.04,
    octaves: 2,
    decay: 0.08,
    volume: -14,
    disposeMs: 300,
  },
  STEP_HEAVY: {
    note: 'F1',
    duration: '16n',
    pitchDecay: 0.06,
    octaves: 2.5,
    decay: 0.14,
    volume: -12,
    disposeMs: 450,
    clank: { freq: 140, decay: 0.08, resonance: 1800, volume: -26 },
  },
  STEP_SUPER_HEAVY: {
    note: 'B0',
    duration: '8n',
    pitchDecay: 0.09,
    octaves: 3,
    decay: 0.24,
    volume: -10,
    disposeMs: 650,
    clank: { freq: 95, decay: 0.12, resonance: 1200, volume: -23 },
  },
};

export function playToneSound(Tone: ToneModule, sound: SoundId): void {
  const schedule = (fn: () => void, ms: number) => {
    if (typeof window !== 'undefined') {
      window.setTimeout(fn, ms);
    } else {
      setTimeout(fn, ms);
    }
  };

  switch (sound) {
    case 'PING': {
      const synth = new Tone.Synth({
        oscillator: { type: 'sine' },
        envelope: { attack: 0.005, decay: 0.14, sustain: 0, release: 0.08 },
      }).toDestination();
      synth.volume.value = -14;
      synth.triggerAttackRelease('C6', '16n');
      schedule(() => synth.dispose(), 400);
      break;
    }
    case 'STEP':
    case 'STEP_LIGHT':
    case 'STEP_HEAVY':
    case 'STEP_SUPER_HEAVY': {
      const p = STEP_PROFILES[sound];
      const synth = new Tone.MembraneSynth({
        pitchDecay: p.pitchDecay,
        octaves: p.octaves,
        envelope: { attack: 0.005, decay: p.decay, sustain: 0 },
      }).toDestination();
      synth.volume.value = p.volume;
      synth.triggerAttackRelease(p.note, p.duration);
      // Châssis lourds : cliquetis métallique sourd des servomoteurs.
      let clank: InstanceType<ToneModule['MetalSynth']> | null = null;
      if (p.clank) {
        clank = new Tone.MetalSynth({
          envelope: { attack: 0.001, decay: p.clank.decay, release: 0.05 },
          harmonicity: 3.1,
          modulationIndex: 16,
          resonance: p.clank.resonance,
          octaves: 0.6,
        }).toDestination();
        clank.volume.value = p.clank.volume;
        clank.triggerAttackRelease(p.clank.freq, '32n');
      }
      schedule(() => {
        synth.dispose();
        clank?.dispose();
      }, p.disposeMs);
      break;
    }
    case 'DOOR': {
      const synth = new Tone.NoiseSynth({
        noise: { type: 'brown' },
        envelope: { attack: 0.02, decay: 0.22, sustain: 0 },
      }).toDestination();
      synth.volume.value = -12;
      synth.triggerAttackRelease('8n');
      schedule(() => synth.dispose(), 500);
      break;
    }
    case 'RIVETER': {
      const synth = new Tone.NoiseSynth({
        noise: { type: 'white' },
        envelope: { attack: 0.002, decay: 0.1, sustain: 0 },
      }).toDestination();
      synth.volume.value = -10;
      synth.triggerAttackRelease('16n');
      schedule(() => {
        try {
          synth.triggerAttackRelease('16n');
        } catch {
          // ignore si déjà libéré
        }
      }, 75);
      schedule(() => synth.dispose(), 450);
      break;
    }
    case 'CANNON': {
      const burst = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.002, decay: 0.09, sustain: 0 },
      }).toDestination();
      const thump = new Tone.MembraneSynth({
        pitchDecay: 0.05,
        octaves: 3,
        envelope: { attack: 0.002, decay: 0.11, sustain: 0 },
      }).toDestination();
      burst.volume.value = -9;
      thump.volume.value = -10;
      const fireShot = () => {
        try {
          burst.triggerAttackRelease('16n');
          thump.triggerAttackRelease('G1', '32n');
        } catch {
          // ignore si déjà libéré
        }
      };
      fireShot();
      schedule(fireShot, 65);
      schedule(fireShot, 130);
      schedule(() => {
        burst.dispose();
        thump.dispose();
      }, 600);
      break;
    }
    case 'EXPLOSION': {
      const boom = new Tone.MembraneSynth({
        pitchDecay: 0.18,
        octaves: 5,
        envelope: { attack: 0.005, decay: 0.48, sustain: 0.05, release: 0.25 },
      }).toDestination();
      const blast = new Tone.NoiseSynth({
        noise: { type: 'brown' },
        envelope: { attack: 0.008, decay: 0.55, sustain: 0.06, release: 0.25 },
      }).toDestination();
      boom.volume.value = -8;
      blast.volume.value = -8;
      boom.triggerAttackRelease('C1', '4n');
      blast.triggerAttackRelease('4n');
      schedule(() => {
        boom.dispose();
        blast.dispose();
      }, 1100);
      break;
    }
    case 'CEM': {
      const synth = new Tone.FMSynth({
        modulationIndex: 14,
        harmonicity: 3.5,
        oscillator: { type: 'sine' },
        envelope: { attack: 0.03, decay: 0.36, sustain: 0.1, release: 0.24 },
      }).toDestination();
      synth.volume.value = -12;
      synth.triggerAttackRelease('A4', '4n');
      synth.frequency.rampTo('E6', 0.35);
      schedule(() => synth.dispose(), 850);
      break;
    }
    case 'TORCH': {
      const synth = new Tone.NoiseSynth({
        noise: { type: 'pink' },
        envelope: { attack: 0.05, decay: 0.45, sustain: 0.1, release: 0.2 },
      }).toDestination();
      synth.volume.value = -10;
      synth.triggerAttackRelease('4n');
      schedule(() => synth.dispose(), 900);
      break;
    }
    case 'JAM': {
      const synth = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.12, release: 0.05 },
        harmonicity: 5.1,
        modulationIndex: 20,
      }).toDestination();
      synth.volume.value = -12;
      synth.triggerAttackRelease(240, '16n');
      schedule(() => synth.dispose(), 400);
      break;
    }
    case 'MELEE': {
      const synth = new Tone.MetalSynth({
        envelope: { attack: 0.005, decay: 0.18, release: 0.08 },
      }).toDestination();
      synth.volume.value = -12;
      synth.triggerAttackRelease(180, '8n');
      schedule(() => synth.dispose(), 500);
      break;
    }
    case 'SCREECH': {
      const synth = new Tone.FMSynth({
        modulationIndex: 18,
        harmonicity: 2.3,
        envelope: { attack: 0.01, decay: 0.34, sustain: 0.05, release: 0.14 },
      }).toDestination();
      synth.volume.value = -13;
      synth.triggerAttackRelease('C6', '8n');
      synth.frequency.rampTo('E5', 0.28);
      schedule(() => synth.dispose(), 600);
      break;
    }
    case 'RICOCHET': {
      const synth = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.09, release: 0.04 },
        harmonicity: 6.4,
        modulationIndex: 28,
        octaves: 1.4,
        resonance: 3400,
      }).toDestination();
      synth.volume.value = -15;
      synth.triggerAttackRelease(1220, '32n');
      schedule(() => {
        try {
          synth.triggerAttackRelease(1620, '32n');
        } catch {
          // ignore si déjà libéré
        }
      }, 70);
      schedule(() => synth.dispose(), 420);
      break;
    }
    case 'PURCHASE': {
      // Cascade de pièces : notes aiguës rapides + tintement métallique
      const synth = new Tone.Synth({
        oscillator: { type: 'triangle' },
        envelope: { attack: 0.002, decay: 0.12, sustain: 0, release: 0.1 },
      }).toDestination();
      const clink = new Tone.MetalSynth({
        envelope: { attack: 0.001, decay: 0.16, release: 0.06 },
        harmonicity: 8.5,
        modulationIndex: 12,
        resonance: 5200,
        octaves: 0.8,
      }).toDestination();
      synth.volume.value = -13;
      clink.volume.value = -24;
      const notes = ['E6', 'G6', 'B6', 'E7'];
      const playNote = (i: number) => {
        try {
          synth.triggerAttackRelease(notes[i], '32n');
          if (i % 2 === 0) clink.triggerAttackRelease(1800 + i * 400, '32n');
        } catch {
          // ignore si déjà libéré
        }
      };
      playNote(0);
      for (let i = 1; i < notes.length; i++) schedule(() => playNote(i), i * 55);
      schedule(() => {
        synth.dispose();
        clink.dispose();
      }, 700);
      break;
    }
    case 'REWARD': {
      // Signal industriel ascendant (do majeur) avec basse
      const lead = new Tone.Synth({
        oscillator: { type: 'square' },
        envelope: { attack: 0.01, decay: 0.18, sustain: 0.25, release: 0.3 },
      }).toDestination();
      const bass = new Tone.MembraneSynth({
        pitchDecay: 0.06,
        octaves: 2,
        envelope: { attack: 0.005, decay: 0.4, sustain: 0 },
      }).toDestination();
      lead.volume.value = -19;
      bass.volume.value = -14;
      const seq: [string, string, number][] = [
        ['C5', '16n', 0],
        ['E5', '16n', 110],
        ['G5', '16n', 220],
        ['C6', '4n', 340],
      ];
      bass.triggerAttackRelease('C2', '8n');
      for (const [note, dur, at] of seq) {
        schedule(() => {
          try {
            lead.triggerAttackRelease(note, dur);
          } catch {
            // ignore si déjà libéré
          }
        }, at);
      }
      schedule(() => {
        try {
          bass.triggerAttackRelease('G1', '8n');
        } catch {
          // ignore si déjà libéré
        }
      }, 340);
      schedule(() => {
        lead.dispose();
        bass.dispose();
      }, 1300);
      break;
    }
    case 'STREAK': {
      const synth = new Tone.FMSynth({
        modulationIndex: 6,
        harmonicity: 1.5,
        envelope: { attack: 0.005, decay: 0.25, sustain: 0.05, release: 0.2 },
      }).toDestination();
      const hit = new Tone.MembraneSynth({
        pitchDecay: 0.03,
        octaves: 4,
        envelope: { attack: 0.002, decay: 0.2, sustain: 0 },
      }).toDestination();
      synth.volume.value = -14;
      hit.volume.value = -10;
      hit.triggerAttackRelease('A1', '16n');
      synth.triggerAttackRelease('A4', '16n');
      schedule(() => {
        try {
          synth.triggerAttackRelease('E5', '8n');
        } catch {
          // ignore si déjà libéré
        }
      }, 90);
      schedule(() => {
        synth.dispose();
        hit.dispose();
      }, 700);
      break;
    }
    default: {
      const _exhaustive: never = sound;
      void _exhaustive;
    }
  }
}

export function useAudio() {
  const [enabled, setEnabled] = useState<boolean>(() => loadAudioEnabled());
  const enabledRef = useRef(enabled);
  const toneRef = useRef<ToneModule | null>(null);
  const loadingRef = useRef<Promise<ToneModule | null> | null>(null);
  const ambientRef = useRef<AmbientMusicEngine | null>(null);
  const tensionRef = useRef<{ spored: number; reducedMotion: boolean }>({
    spored: 0,
    reducedMotion: false,
  });

  const ensureAmbientStarted = useCallback((Tone: ToneModule) => {
    if (!ambientRef.current) {
      ambientRef.current = new AmbientMusicEngine(
        Tone,
        tensionRef.current.spored,
        tensionRef.current.reducedMotion,
      );
      const hidden = typeof document !== 'undefined' && document.hidden;
      ambientRef.current.setMuted(!enabledRef.current || hidden);
      ambientRef.current.start();
    }
  }, []);

  const ensureTone = useCallback(async (): Promise<ToneModule | null> => {
    if (toneRef.current) return toneRef.current;
    if (!loadingRef.current) {
      loadingRef.current = import('tone')
        .then(async (mod) => {
          toneRef.current = mod;
          try {
            await mod.start();
          } catch {
            // AudioContext peut rester suspendu avant geste utilisateur
          }
          return mod;
        })
        .catch(() => null);
    }
    return loadingRef.current;
  }, []);

  const initAudio = useCallback(() => {
    if (!enabledRef.current) return;
    if (typeof document !== 'undefined' && document.hidden) return;
    void ensureTone().then((Tone) => {
      if (Tone) {
        Tone.start()
          .then(() => {
            if (enabledRef.current) {
              ensureAmbientStarted(Tone);
            }
          })
          .catch(() => {});
      }
    });
  }, [ensureTone, ensureAmbientStarted]);

  const updateAmbientTension = useCallback((spored: number, reducedMotion: boolean) => {
    tensionRef.current = { spored, reducedMotion };
    ambientRef.current?.updateTension(spored, reducedMotion);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      if (!ambientRef.current) return;
      ambientRef.current.setMuted(!enabledRef.current || document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);

  useEffect(() => {
    return () => {
      ambientRef.current?.dispose();
      ambientRef.current = null;
    };
  }, []);

  const playSound = useCallback(
    (sound: SoundId) => {
      if (!enabledRef.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      void ensureTone().then((Tone) => {
        if (!Tone || !enabledRef.current) return;
        if (typeof document !== 'undefined' && document.hidden) return;
        try {
          playToneSound(Tone, sound);
        } catch {
          // Sécurité mobile / contexte audio non débloqué
        }
      });
    },
    [ensureTone],
  );

  const playSounds = useCallback(
    (sounds: SoundId[]) => {
      for (const s of sounds) {
        playSound(s);
      }
    },
    [playSound],
  );

  const toggleAudio = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      enabledRef.current = next;
      saveAudioEnabled(next);
      const hidden = typeof document !== 'undefined' && document.hidden;
      if (ambientRef.current) {
        ambientRef.current.setMuted(!next || hidden);
      } else if (next && !hidden) {
        void ensureTone().then((Tone) => {
          if (Tone && enabledRef.current) {
            Tone.start()
              .then(() => {
                if (enabledRef.current) {
                  ensureAmbientStarted(Tone);
                }
              })
              .catch(() => {});
          }
        });
      }
      return next;
    });
  }, [ensureTone, ensureAmbientStarted]);

  return {
    audioEnabled: enabled,
    initAudio,
    playSound,
    playSounds,
    toggleAudio,
    updateAmbientTension,
  };
}
