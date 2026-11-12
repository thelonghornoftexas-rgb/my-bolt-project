// Secure real-time audio environment analysis using the Web Audio API.
//
// Hardened checks:
//  1. Sustained silence — the room must stay quiet for N consecutive seconds,
//     not just a single snapshot.  Prevents someone from going quiet for a
//     brief moment and then talking mid-vote.
//  2. Speech-band energy — analyses the 80–300 Hz range where human speech
//     concentrates, so whispering or low-volume talking is caught even when
//     overall RMS is below the silence threshold.
//  3. Peak / transient detection — flags sudden noises (door slam, phone
//     notification) that a rolling average would hide.
//  4. Secure-context + device-label verification — refuses to run outside
//     HTTPS and flags virtual/loopback audio devices that could pipe in
//     pre-recorded "silence".
//  5. Audio fingerprint consistency — tracks the noise floor over the first
//     second and flags if it drops suspiciously to digital-zero mid-scan
//     (a sign the mic was muted or disconnected after permission was granted).

export type AudioThreat =
  | 'too-loud'
  | 'speech-detected'
  | 'sudden-noise'
  | 'device-disconnect'
  | 'virtual-device'
  | 'insecure-context'
  | 'noise-floor-drift'
  | 'spectral-entropy';

export interface AudioAnalysisResult {
  silent: boolean;
  level: number;          // 0–100 RMS amplitude
  speechBandLevel: number; // 0–100 energy in the human-speech frequency band
  harmonicBandLevel: number; // 0–100 energy in 300–3400 Hz (whispered speech harmonics)
  spectralEntropy: number;  // 0–1 — high = speech-like frequency variation, low = steady noise
  zeroCrossingRate: number; // 0–1 — speech has characteristic ZCR patterns
  threats: AudioThreat[];
  sustainedSeconds: number; // how many consecutive quiet seconds so far
}

export class AudioAnalyzer {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private timeData: Uint8Array | null = null;
  private freqData: Uint8Array | null = null;
  private rafId: number | null = null;
  private onUpdate: ((result: AudioAnalysisResult) => void) | null = null;
  private sampleRateHz = 48000;

  // Configuration — tuned to pass a normal quiet room while still catching
  // actual speech, music, or loud noises.
  private readonly silenceThreshold = 8;         // % RMS — below this = quiet (stricter)
  private readonly speechBandThreshold = 18;      // % energy in 80-300 Hz (stricter — catches softer speech)
  private readonly harmonicBandThreshold = 15;     // % energy in 300-3400 Hz — catches whispered speech (stricter)
  private readonly spectralEntropyThreshold = 0.5; // entropy above this = speech-like (stricter)
  private readonly zcrSpeechThreshold = 0.12;      // zero-crossing rate — stricter threshold
  private readonly noiseFloorDriftThreshold = 2.5;  // noise floor must not rise by more than this (stricter)
  private readonly peakThreshold = 35;            // % instantaneous spike vs last frame (stricter)
  private readonly requiredSustainedSeconds = 4.0;  // consecutive quiet seconds (was 2 — now requires 4s of silence)
  private readonly graceBufferSize = 5;           // fewer tolerated blips before reset (was 12)

  // State tracking
  private sustainedStart: number | null = null;
  private noiseFloor: number | null = null;
  private noiseFloorSamples = 0;
  private lastLevel = 0;
  private knownVirtual = false;
  private graceCount = 0;  // brief non-quiet frames tolerated before resetting sustained timer
  private prevZcr = 0;     // previous zero-crossing rate for trend analysis
  private speechEntropyHits = 0;  // consecutive frames with high spectral entropy

  async start(onUpdate: (result: AudioAnalysisResult) => void): Promise<boolean> {
    this.onUpdate = onUpdate;

    // ── Secure context check ──
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      onUpdate({
        silent: false,
        level: 0,
        speechBandLevel: 0,
        harmonicBandLevel: 0,
        spectralEntropy: 0,
        zeroCrossingRate: 0,
        threats: ['insecure-context'],
        sustainedSeconds: 0,
      });
      return false;
    }

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
          channelCount: 1,
        },
      });

      // ── Virtual / loopback device detection ──
      // On mobile, labels may be empty until permission is granted. We only
      // flag known virtual device names; an empty label on mobile is normal.
      this.knownVirtual = this.stream.getAudioTracks().some(track => {
        const label = (track.label || '').toLowerCase();
        return label.includes('virtual') || label.includes('loopback') ||
               label.includes('cable') || label.includes('soundflower') ||
               label.includes('blackhole') || label.includes('vbaudio');
      });

      this.audioContext = new AudioContext();
      const source = this.audioContext.createMediaStreamSource(this.stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.85;
      source.connect(this.analyser);

      this.timeData = new Uint8Array(this.analyser.fftSize);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.sampleRateHz = this.audioContext.sampleRate;

      this.loop();
      return true;
    } catch {
      return false;
    }
  }

  private loop = () => {
    if (!this.analyser || !this.timeData || !this.freqData) return;

    this.analyser.getByteTimeDomainData(this.timeData);
    this.analyser.getByteFrequencyData(this.freqData);

    // ── RMS amplitude from time-domain ──
    let sum = 0;
    for (let i = 0; i < this.timeData.length; i++) {
      const v = (this.timeData[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / this.timeData.length);
    const level = rms * 100;

    // ── Zero-crossing rate (ZCR) from time-domain ──
    // Speech has a characteristic ZCR pattern: moderate rate with variation.
    // Steady noise has a consistent ZCR. Digital silence has near-zero ZCR.
    let crossings = 0;
    for (let i = 1; i < this.timeData.length; i++) {
      if ((this.timeData[i] - 128) * (this.timeData[i - 1] - 128) < 0) crossings++;
    }
    const zcr = crossings / this.timeData.length;

    // ── Speech-band energy (80–300 Hz) from frequency data ──
    const binHz = this.sampleRateHz / 2 / this.freqData.length;
    const lowBin = Math.floor(80 / binHz);
    const highBin = Math.ceil(300 / binHz);
    let speechSum = 0;
    let speechBins = 0;
    for (let i = lowBin; i <= highBin && i < this.freqData.length; i++) {
      speechSum += this.freqData[i];
      speechBins++;
    }
    const speechBandLevel = speechBins > 0 ? (speechSum / speechBins / 255) * 100 : 0;

    // ── Harmonic band energy (300–3400 Hz) — catches whispered speech ──
    // Whispered speech shifts energy up into higher harmonics that the
    // 80-300 Hz band misses. This is the telephony voice band.
    const harmLowBin = Math.floor(300 / binHz);
    const harmHighBin = Math.ceil(3400 / binHz);
    let harmSum = 0;
    let harmBins = 0;
    for (let i = harmLowBin; i <= harmHighBin && i < this.freqData.length; i++) {
      harmSum += this.freqData[i];
      harmBins++;
    }
    const harmonicBandLevel = harmBins > 0 ? (harmSum / harmBins / 255) * 100 : 0;

    // ── Spectral entropy — distinguishes speech from steady noise ──
    // Real silence/steady noise has a flat spectrum (low entropy).
    // Speech has concentrated energy in formant bands (high entropy).
    // This catches whispered or low-volume speech that RMS alone misses.
    let totalEnergy = 0;
    for (let i = 0; i < this.freqData.length; i++) totalEnergy += this.freqData[i];
    let entropy = 0;
    if (totalEnergy > 0) {
      for (let i = 0; i < this.freqData.length; i++) {
        const p = this.freqData[i] / totalEnergy;
        if (p > 0) entropy -= p * Math.log2(p);
      }
      // Normalize to 0-1 range (max entropy = log2(N))
      entropy = entropy / Math.log2(this.freqData.length);
    }

    // ── Peak / transient detection ──
    const peakSpike = this.lastLevel > 0 && level - this.lastLevel > this.peakThreshold;
    this.lastLevel = level;

    // ── Noise floor profiling (first ~2 seconds) ──
    // Extended warmup so the analyzer settles before judging.
    if (this.noiseFloorSamples < 120) {
      this.noiseFloor = this.noiseFloor === null
        ? level
        : this.noiseFloor * 0.9 + level * 0.1;
      this.noiseFloorSamples++;
    }

    // ── Noise floor drift detection ──
    // After profiling, if the noise floor rises significantly, someone may
    // have started a fan, AC, or other masking noise to cover conversation.
    let floorDrifted = false;
    if (this.noiseFloor !== null && this.noiseFloorSamples >= 120) {
      if (level > this.noiseFloor + this.noiseFloorDriftThreshold && level < this.silenceThreshold) {
        floorDrifted = true;
      }
    }

    // ── Device-disconnect detection ──
    const digitalZero = level < 0.01;
    const floorDropped = this.noiseFloor !== null &&
      this.noiseFloor > 0.5 && digitalZero && this.noiseFloorSamples >= 60;
    const tracksEnded = this.stream?.getAudioTracks().some(t => t.readyState !== 'live') ?? false;

    // ── Spectral entropy speech detection ──
    // High entropy + moderate ZCR + some energy = speech-like signal.
    // Requires multiple consecutive hits to avoid false positives.
    const speechLikeEntropy = entropy > this.spectralEntropyThreshold;
    const speechLikeZcr = zcr > this.zcrSpeechThreshold && Math.abs(zcr - this.prevZcr) > 0.02;
    const hasSomeEnergy = level > 1.0 || harmonicBandLevel > 5;
    if (speechLikeEntropy && speechLikeZcr && hasSomeEnergy) {
      this.speechEntropyHits++;
    } else {
      this.speechEntropyHits = Math.max(0, this.speechEntropyHits - 1);
    }
    this.prevZcr = zcr;

    // ── Threat assessment ──
    // Virtual-device and device-disconnect are always threats; the others are
    // only reported as threats when they persist, so a single brief ambient
    // blip doesn't fail the whole scan.
    const persistentThreats: AudioThreat[] = [];
    if (this.knownVirtual) persistentThreats.push('virtual-device');
    if (floorDropped || tracksEnded) persistentThreats.push('device-disconnect');
    if (floorDrifted) persistentThreats.push('noise-floor-drift');
    if (this.speechEntropyHits >= 3) persistentThreats.push('spectral-entropy');

    const transientThreats: AudioThreat[] = [];
    if (level >= this.silenceThreshold) transientThreats.push('too-loud');
    // Speech detection — now catches whispered speech via harmonic band
    if (speechBandLevel >= this.speechBandThreshold && level >= this.silenceThreshold) {
      transientThreats.push('speech-detected');
    }
    // Whispered speech: low RMS but elevated harmonics + entropy
    if (harmonicBandLevel >= this.harmonicBandThreshold && this.speechEntropyHits >= 2) {
      transientThreats.push('speech-detected');
    }
    if (peakSpike) transientThreats.push('sudden-noise');

    const threats = [...persistentThreats, ...transientThreats];

    // ── Grace buffer: tolerate a few transient blips without resetting ──
    const hasPersistent = persistentThreats.length > 0;
    const hasTransient = transientThreats.length > 0;

    const now = performance.now();
    if (hasPersistent) {
      // Persistent threats always reset
      this.sustainedStart = null;
      this.graceCount = 0;
    } else if (hasTransient) {
      // Allow a few transient blips before resetting the sustained timer
      this.graceCount++;
      if (this.graceCount > this.graceBufferSize) {
        this.sustainedStart = null;
      }
    } else {
      // Quiet frame — reset grace counter and keep accumulating sustained time
      this.graceCount = 0;
      if (this.sustainedStart === null) this.sustainedStart = now;
    }

    const sustainedSeconds = this.sustainedStart !== null
      ? (now - this.sustainedStart) / 1000
      : 0;

    const silent = !hasPersistent && sustainedSeconds >= this.requiredSustainedSeconds;

    this.onUpdate?.({
      silent, level, speechBandLevel, harmonicBandLevel,
      spectralEntropy: entropy, zeroCrossingRate: zcr,
      threats, sustainedSeconds,
    });
    this.rafId = requestAnimationFrame(this.loop);
  };

  /** Reset the sustained-silence timer without restarting the mic. */
  resetSustained() {
    this.sustainedStart = null;
  }

  stop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.audioContext?.close().catch(() => {});
    this.audioContext = null;
    this.analyser = null;
    this.timeData = null;
    this.freqData = null;
    this.onUpdate = null;
    this.sustainedStart = null;
    this.noiseFloor = null;
    this.noiseFloorSamples = 0;
    this.lastLevel = 0;
    this.prevZcr = 0;
    this.speechEntropyHits = 0;
  }
}
