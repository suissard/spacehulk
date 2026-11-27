import type { Sequence } from 'tone';
import { computeAmbientParams, type AmbientParams } from './ambientTension';

type ToneModule = typeof import('tone');

const BASS_PATTERN: (string | null)[] = [
  'C2',
  null,
  'C2',
  'Db2',
  'C2',
  null,
  'G1',
  null,
  'Ab1',
  null,
  'G1',
  null,
  'F1',
  null,
  'G1',
  'Gb1',
];

const ARP_PATTERN: (string | null)[] = [
  'C4',
  'Eb4',
  'G4',
  'Db4',
  'C4',
  'Gb4',
  'Eb4',
  'B3',
  'C4',
  'Ab4',
  'G4',
  'Eb4',
  'Db4',
  'C4',
  'B3',
  'G3',
];

const PAD_CHORDS: string[][] = [
  ['C3', 'Db3', 'Gb3'],
  ['B2', 'C3', 'F3'],
];

const PULSE_PATTERN: (number | null)[] = [
  1,
  null,
  null,
  0.7,
  1,
  null,
  0.8,
  null,
  1,
  null,
  null,
  0.7,
  1,
  0.6,
  0.8,
  null,
];

/**
 * Moteur de boucle musicale 8-bit dark ambient piloté par Tone.js (chargé paresseusement).
 * Toutes les couches tournent en synchro sur Tone.Transport pour une boucle sans coupure
 * et des transitions douces (ramps de tempo, filtre et volumes).
 */
export class AmbientMusicEngine {
  private readonly Tone: ToneModule;
  private readonly masterGain: InstanceType<ToneModule['Gain']>;
  private readonly masterFilter: InstanceType<ToneModule['Filter']>;
  private readonly bassSynth: InstanceType<ToneModule['Synth']>;
  private readonly padSynth: InstanceType<ToneModule['PolySynth']>;
  private readonly arpSynth: InstanceType<ToneModule['Synth']>;
  private readonly pulseGain: InstanceType<ToneModule['Gain']>;
  private readonly pulseSynth: InstanceType<ToneModule['NoiseSynth']>;
  private readonly bassSeq: Sequence<string | null>;
  private readonly arpSeq: Sequence<string | null>;
  private readonly pulseSeq: Sequence<number | null>;
  private readonly padLoop: InstanceType<ToneModule['Loop']>;

  private started = false;
  private disposed = false;
  private muted = false;
  private chordIndex = 0;
  private currentParams: AmbientParams;

  constructor(Tone: ToneModule, initialStealers = 0, reducedMotion = false) {
    this.Tone = Tone;
    this.currentParams = computeAmbientParams(initialStealers, reducedMotion);

    this.masterGain = new Tone.Gain(0).toDestination();
    this.masterFilter = new Tone.Filter({
      type: 'lowpass',
      frequency: this.currentParams.filterCutoffHz,
      Q: 2.2,
    }).connect(this.masterGain);

    // 1. Basse pulsée 8-bit (onde carrée filtrée)
    this.bassSynth = new Tone.Synth({
      oscillator: { type: 'square' },
      envelope: { attack: 0.012, decay: 0.16, sustain: 0.28, release: 0.12 },
    }).connect(this.masterFilter);
    this.bassSynth.volume.value = this.currentParams.bassGainDb;

    // 2. Nappe dissonante (seconde mineure / triton)
    this.padSynth = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.85, decay: 0.4, sustain: 0.55, release: 1.5 },
    }).connect(this.masterFilter);
    this.padSynth.volume.value = this.currentParams.padGainDb;

    // 3. Arpège mineur horreur 8-bit (onde carrée courte)
    this.arpSynth = new Tone.Synth({
      oscillator: { type: 'square' },
      envelope: { attack: 0.005, decay: 0.1, sustain: 0.05, release: 0.08 },
    }).connect(this.masterFilter);
    this.arpSynth.volume.value = this.currentParams.arpGainDb;

    // 4. Pulsation bruitée 8-bit (palier ASSAULT uniquement)
    this.pulseGain = new Tone.Gain(0).connect(this.masterFilter);
    this.pulseSynth = new Tone.NoiseSynth({
      noise: { type: 'white' },
      envelope: { attack: 0.002, decay: 0.035, sustain: 0, release: 0.015 },
    }).connect(this.pulseGain);

    // Séquences synchronisées sur le Transport (boucle continue sans coupure)
    this.bassSeq = new Tone.Sequence(
      (time, note) => {
        if (note && !this.disposed) {
          this.bassSynth.triggerAttackRelease(note, '8n', time);
        }
      },
      BASS_PATTERN,
      '8n',
    );
    this.bassSeq.loop = true;

    this.arpSeq = new Tone.Sequence(
      (time, note) => {
        if (note && !this.disposed && this.currentParams.arpActive) {
          this.arpSynth.triggerAttackRelease(note, '16n', time);
        }
      },
      ARP_PATTERN,
      '16n',
    );
    this.arpSeq.loop = true;

    this.pulseSeq = new Tone.Sequence(
      (time, vel) => {
        if (vel && !this.disposed && this.currentParams.pulseActive) {
          this.pulseSynth.triggerAttackRelease('32n', time, vel * 0.55);
        }
      },
      PULSE_PATTERN,
      '16n',
    );
    this.pulseSeq.loop = true;

    this.padLoop = new Tone.Loop((time) => {
      if (this.disposed) return;
      const chord = PAD_CHORDS[this.chordIndex % PAD_CHORDS.length];
      this.chordIndex = (this.chordIndex + 1) % PAD_CHORDS.length;
      this.padSynth.triggerAttackRelease(chord, '1m', time);
    }, '2m');
  }

  public start(): void {
    if (this.disposed || this.started) return;
    this.started = true;
    const transport = this.Tone.getTransport();
    transport.bpm.value = this.currentParams.bpm;
    this.bassSeq.start(0);
    this.arpSeq.start(0);
    this.pulseSeq.start(0);
    this.padLoop.start(0);
    if (transport.state !== 'started') {
      transport.start();
    }
    this.applyParams(this.currentParams, 0.8);
    if (!this.muted) {
      this.masterGain.gain.rampTo(0.68, 0.9);
    }
  }

  public updateTension(visibleStealers: number, reducedMotion: boolean): void {
    if (this.disposed) return;
    const next = computeAmbientParams(visibleStealers, reducedMotion);
    this.currentParams = next;
    if (this.started) {
      this.applyParams(next, 1.5);
    }
  }

  private applyParams(params: AmbientParams, rampSec: number): void {
    const transport = this.Tone.getTransport();
    transport.bpm.rampTo(params.bpm, rampSec);
    this.masterFilter.frequency.rampTo(params.filterCutoffHz, rampSec);
    this.bassSynth.volume.rampTo(params.bassGainDb, rampSec);
    this.padSynth.volume.rampTo(params.padGainDb, rampSec);
    this.arpSynth.volume.rampTo(params.arpGainDb, rampSec);
    const targetPulseLinear = params.pulseActive ? this.Tone.dbToGain(params.pulseGainDb) : 0;
    this.pulseGain.gain.rampTo(targetPulseLinear, rampSec);
  }

  public setMuted(muted: boolean): void {
    if (this.disposed) return;
    this.muted = muted;
    this.masterGain.gain.rampTo(muted ? 0 : 0.68, 0.28);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.bassSeq.stop();
      this.arpSeq.stop();
      this.pulseSeq.stop();
      this.padLoop.stop();
      this.bassSeq.dispose();
      this.arpSeq.dispose();
      this.pulseSeq.dispose();
      this.padLoop.dispose();
      this.bassSynth.dispose();
      this.padSynth.dispose();
      this.arpSynth.dispose();
      this.pulseSynth.dispose();
      this.pulseGain.dispose();
      this.masterFilter.dispose();
      this.masterGain.dispose();
      const transport = this.Tone.getTransport();
      if (transport.state === 'started') {
        transport.stop();
      }
    } catch {
      // Ignore cleanup errors if AudioContext already closed
    }
  }
}
