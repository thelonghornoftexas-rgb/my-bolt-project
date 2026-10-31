// Sensor Anomaly Detection
//
// 1. AMBIENT LIGHT SENSOR: On supported browsers, reads the ambient light
//    sensor to detect micro-shadows or sudden light drops caused by a second
//    phone or hand being held near the screen bezel.
//
// 2. ULTRASONIC CHIRP: Emits high-frequency audio chirps via the speaker and
//    analyzes the microphone input for reflections. A nearby object (hand
//    holding a phone) will reflect the chirp, creating detectable echoes.
//    Falls back gracefully when AudioContext is unavailable.

export interface SensorAnomalyResult {
  lightAnomaly: boolean;
  lightLevel: number | null;
  ultrasonicAnomaly: boolean;
  echoStrength: number;
  reason: string;
}

export class SensorAnomalyDetector {
  private ambientLight: number | null = null;
  private baselineLight: number | null = null;
  private lightSamples = 0;
  private readingCallback: ((e: number) => void) | null = null;
  private sensor: { stop: () => void; addEventListener: (t: string, cb: (e: { illuminance: number }) => void) => void } | null = null;

  // Ultrasonic state
  private audioCtx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqData: Uint8Array | null = null;
  private micStream: MediaStream | null = null;
  private chirpInterval: ReturnType<typeof setInterval> | null = null;
  private echoSamples: number[] = [];

  async startLightSensor(): Promise<boolean> {
    try {
      const AmbientLightSensor = (window as unknown as { AmbientLightSensor?: new () => { stop: () => void; addEventListener: (t: string, cb: (e: { illuminance: number }) => void) => void; start: () => void } }).AmbientLightSensor;
      if (!AmbientLightSensor) return false;

      this.sensor = new AmbientLightSensor();
      this.sensor.addEventListener('reading', (e: { illuminance: number }) => {
        this.ambientLight = e.illuminance;
        if (this.lightSamples < 20) {
          this.baselineLight = this.baselineLight === null
            ? e.illuminance
            : this.baselineLight * 0.9 + e.illuminance * 0.1;
          this.lightSamples++;
        }
      });
      (this.sensor as unknown as { start: () => void }).start();
      return true;
    } catch {
      return false;
    }
  }

  checkLightAnomaly(): { anomaly: boolean; level: number | null; reason: string } {
    if (this.ambientLight === null || this.baselineLight === null) {
      return { anomaly: false, level: this.ambientLight, reason: 'No ambient light data' };
    }

    // If light drops more than 40% from baseline, flag as anomaly
    // (a phone or hand near the bezel casts a shadow)
    const ratio = this.ambientLight / this.baselineLight;
    if (ratio < 0.6 && this.lightSamples >= 20) {
      return {
        anomaly: true,
        level: this.ambientLight,
        reason: `Ambient light dropped to ${(ratio * 100).toFixed(0)}% of baseline — possible object near screen`,
      };
    }

    return { anomaly: false, level: this.ambientLight, reason: 'Normal' };
  }

  // ── Ultrasonic chirp echo detection ──
  // Emits a 20 kHz chirp through the speaker and listens for reflections
  // via the microphone. A nearby object reflects the chirp, creating a
  // detectable echo at the same frequency.
  async startUltrasonicDetection(): Promise<boolean> {
    try {
      this.audioCtx = new AudioContext();
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = this.audioCtx.createMediaStreamSource(this.micStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 1024;
      source.connect(this.analyser);
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);

      // Emit periodic chirps
      this.chirpInterval = setInterval(() => this.emitChirp(), 500);
      return true;
    } catch {
      return false;
    }
  }

  private emitChirp() {
    if (!this.audioCtx) return;
    const now = this.audioCtx.currentTime;
    const osc = this.audioCtx.createOscillator();
    const gain = this.audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(20000, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  checkUltrasonicEcho(): { anomaly: boolean; strength: number; reason: string } {
    if (!this.analyser || !this.freqData) {
      return { anomaly: false, strength: 0, reason: 'No ultrasonic analyzer' };
    }

    this.analyser.getByteFrequencyData(this.freqData);

    // Look for energy at ~20 kHz (the chirp frequency)
    const sampleRate = this.audioCtx?.sampleRate ?? 48000;
    const binHz = sampleRate / 2 / this.freqData.length;
    const targetBin = Math.floor(20000 / binHz);

    let echoSum = 0;
    let echoBins = 0;
    for (let i = targetBin - 2; i <= targetBin + 2 && i < this.freqData.length; i++) {
      echoSum += this.freqData[i];
      echoBins++;
    }
    const echoStrength = echoBins > 0 ? echoSum / echoBins / 255 : 0;

    this.echoSamples.push(echoStrength);
    if (this.echoSamples.length > 10) this.echoSamples.shift();

    // Average recent echo samples
    const avgEcho = this.echoSamples.reduce((a, b) => a + b, 0) / this.echoSamples.length;

    // If echo strength is consistently above threshold, an object is reflecting
    const anomaly = avgEcho > 0.15 && this.echoSamples.length >= 5;

    return {
      anomaly,
      strength: avgEcho,
      reason: anomaly
        ? `Strong ultrasonic echo (${(avgEcho * 100).toFixed(0)}%) — object detected near screen`
        : 'No significant echo',
    };
  }

  getCombinedResult(): SensorAnomalyResult {
    const light = this.checkLightAnomaly();
    const ultrasonic = this.checkUltrasonicEcho();

    return {
      lightAnomaly: light.anomaly,
      lightLevel: light.level,
      ultrasonicAnomaly: ultrasonic.anomaly,
      echoStrength: ultrasonic.strength,
      reason: light.anomaly ? light.reason : ultrasonic.anomaly ? ultrasonic.reason : 'Normal',
    };
  }

  destroy() {
    if (this.chirpInterval) clearInterval(this.chirpInterval);
    this.chirpInterval = null;
    this.oscillator?.stop();
    this.oscillator = null;
    this.micStream?.getTracks().forEach(t => t.stop());
    this.micStream = null;
    this.audioCtx?.close().catch(() => {});
    this.audioCtx = null;
    this.analyser = null;
    this.freqData = null;
    try { this.sensor?.stop(); } catch { /* ignore */ }
    this.sensor = null;
  }
}
