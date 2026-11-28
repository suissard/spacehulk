import { useCallback, useEffect, useRef, useState } from 'react';
import { AmbientMusicEngine } from '../audio/ambientEngine';
import type { SoundId } from '../game/types';

type ToneModule = typeof import('tone');

export function useAudio() {
  const [enabled, setEnabled] = useState(true);
  const enabledRef = useRef(true);
  const toneRef = useRef<ToneModule | null>(null);
  const loadingRef = useRef<Promise<ToneModule | null> | null>(null);
  const ambientRef = useRef<AmbientMusicEngine | null>(null);
  const tensionRef = useRef<{ stealers: number; reducedMotion: boolean }>({
    stealers: 0,
    reducedMotion: false,
  });

  const ensureAmbientStarted = useCallback((Tone: ToneModule) => {
    if (!ambientRef.current) {
      ambientRef.current = new AmbientMusicEngine(
        Tone,
        tensionRef.current.stealers,
        tensionRef.current.reducedMotion,
      );
      ambientRef.current.setMuted(!enabledRef.current);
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

  const updateAmbientTension = useCallback((stealers: number, reducedMotion: boolean) => {
    tensionRef.current = { stealers, reducedMotion };
    ambientRef.current?.updateTension(stealers, reducedMotion);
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
      void ensureTone().then((Tone) => {
        if (!Tone || !enabledRef.current) return;
        try {
          switch (sound) {
            case 'PING': {
              const synth = new Tone.Synth({
                oscillator: { type: 'sine' },
                envelope: { attack: 0.005, decay: 0.14, sustain: 0, release: 0.08 },
              }).toDestination();
              synth.volume.value = -14;
              synth.triggerAttackRelease('C6', '16n');
              window.setTimeout(() => synth.dispose(), 400);
              break;
            }
            case 'STEP': {
              const synth = new Tone.MembraneSynth({
                pitchDecay: 0.04,
                octaves: 2,
                envelope: { attack: 0.005, decay: 0.08, sustain: 0 },
              }).toDestination();
              synth.volume.value = -14;
              synth.triggerAttackRelease('C2', '32n');
              window.setTimeout(() => synth.dispose(), 300);
              break;
            }
            case 'DOOR': {
              const synth = new Tone.NoiseSynth({
                noise: { type: 'brown' },
                envelope: { attack: 0.02, decay: 0.22, sustain: 0 },
              }).toDestination();
              synth.volume.value = -12;
              synth.triggerAttackRelease('8n');
              window.setTimeout(() => synth.dispose(), 500);
              break;
            }
            case 'BOLTER': {
              const synth = new Tone.NoiseSynth({
                noise: { type: 'white' },
                envelope: { attack: 0.002, decay: 0.1, sustain: 0 },
              }).toDestination();
              synth.volume.value = -10;
              synth.triggerAttackRelease('16n');
              window.setTimeout(() => {
                try {
                  synth.triggerAttackRelease('16n');
                } catch {
                  // ignore si déjà libéré
                }
              }, 75);
              window.setTimeout(() => synth.dispose(), 450);
              break;
            }
            case 'FLAMER': {
              const synth = new Tone.NoiseSynth({
                noise: { type: 'pink' },
                envelope: { attack: 0.05, decay: 0.45, sustain: 0.1, release: 0.2 },
              }).toDestination();
              synth.volume.value = -10;
              synth.triggerAttackRelease('4n');
              window.setTimeout(() => synth.dispose(), 900);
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
              window.setTimeout(() => synth.dispose(), 400);
              break;
            }
            case 'MELEE': {
              const synth = new Tone.MetalSynth({
                envelope: { attack: 0.005, decay: 0.18, release: 0.08 },
              }).toDestination();
              synth.volume.value = -12;
              synth.triggerAttackRelease(180, '8n');
              window.setTimeout(() => synth.dispose(), 500);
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
              window.setTimeout(() => synth.dispose(), 600);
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
              window.setTimeout(() => {
                try {
                  synth.triggerAttackRelease(1620, '32n');
                } catch {
                  // ignore si déjà libéré
                }
              }, 70);
              window.setTimeout(() => synth.dispose(), 420);
              break;
            }
          }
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
      if (ambientRef.current) {
        ambientRef.current.setMuted(!next);
      } else if (next) {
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
