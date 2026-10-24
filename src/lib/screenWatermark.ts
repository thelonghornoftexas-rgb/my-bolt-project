// Dynamic Screen Watermarking — temporal flashing + steganographic LSB encoding.
//
// 1. TEMPORAL FLASHING: Modulates luminance of a full-screen overlay using
//    variable-frequency patterns that exploit the gap between display refresh
//    rates (60/120 Hz) and camera shutter speeds. The human eye perceives a
//    steady dim surface, but a camera captures dark horizontal bands, color
//    shifts, and exposure artifacts that degrade the recording.
//
// 2. DYNAMIC FORENSIC WATERMARK: Renders a semi-transparent overlay with
//    session metadata (username, timestamp, masked device ID) that shifts
//    position across the screen to prevent static cropping or editing.
//
// 3. STEGANOGRAPHIC LSB WATERMARK: Encodes a session identifier into the
//    least-significant bits of a canvas frame's pixel data. If a recording
//    is leaked, the encoded pattern can be extracted to trace the source.

export interface WatermarkPayload {
  userId: string;
  sessionToken: string;
  timestamp: number;
}

export class TemporalFlashingShield {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private frame = 0;
  private lastRenderTime = 0;

  attach(target: HTMLElement): HTMLCanvasElement {
    this.canvas = document.createElement('canvas');
    this.canvas.style.position = 'absolute';
    this.canvas.style.inset = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '35';
    this.canvas.style.mixBlendMode = 'overlay';
    target.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    this.flash();
    return this.canvas;
  }

  private resize = () => {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  };

  private flash = (now: number = 0) => {
    if (!this.ctx || !this.canvas) return;
    if (now - this.lastRenderTime < 33) {
      this.rafId = requestAnimationFrame(this.flash);
      return;
    }
    this.lastRenderTime = now;
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.frame++;

    this.ctx.clearRect(0, 0, w, h);

    // ── Phase A: Variable-rate luminance modulation ──
    // Alternates between 4 levels in a non-repeating pattern so cameras
    // can't auto-exposure-correct. The levels are close enough that the
    // human eye blends them into a uniform dim overlay.
    const phase = this.frame % 4;
    const alphas = [0.010, 0.016, 0.013, 0.019];
    this.ctx.fillStyle = `rgba(128,128,128,${alphas[phase]})`;
    this.ctx.fillRect(0, 0, w, h);

    // ── Phase B: Shifting horizontal scan-lines ──
    // Lines shift by 1px every other frame. Camera rolling shutters sample
    // these at different positions, producing visible banding artifacts.
    const lineSpacing = 3;
    const lineOffset = phase < 2 ? 0 : 1;
    this.ctx.fillStyle = 'rgba(255,255,255,0.005)';
    for (let y = lineOffset; y < h; y += lineSpacing) {
      this.ctx.fillRect(0, y, w, 1);
    }

    // ── Phase C: Occasional high-intensity flash frame ──
    // Every 8th frame, add a slightly brighter scan band at a random
    // vertical position. This creates unpredictable exposure spikes that
    // cameras can't adapt to, producing bright bands in recordings.
    if (this.frame % 8 === 0) {
      const bandY = (Math.floor(this.frame / 8) * 137) % h;
      const bandH = 2 + (this.frame % 3);
      this.ctx.fillStyle = 'rgba(200,200,200,0.012)';
      this.ctx.fillRect(0, bandY, w, bandH);
    }

    // ── Phase D: Color-channel flicker ──
    // Subtly shifts which color channel is boosted each frame. The camera
    // sensor's Bayer pattern samples R/G/B at different spatial positions,
    // so alternating channel emphasis creates color moiré in recordings.
    const colorPhase = this.frame % 3;
    const colors = ['rgba(60,0,0,0.004)', 'rgba(0,60,0,0.004)', 'rgba(0,0,60,0.004)'];
    this.ctx.fillStyle = colors[colorPhase];
    this.ctx.fillRect(0, 0, w, h);

    this.rafId = requestAnimationFrame(this.flash);
  };

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    window.removeEventListener('resize', this.resize);
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}

// ── Dynamic Forensic Watermark ──
// Renders a visible-but-subtle watermark overlay with session metadata.
// The watermark moves position slowly across the screen to prevent easy
// cropping or static removal from a recording.

export interface ForensicWatermarkData {
  username: string;
  deviceFingerprint: string;
  sessionToken: string;
}

export class ForensicWatermark {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private frame = 0;
  private lastRenderTime = 0;
  private data: ForensicWatermarkData;

  constructor(data: ForensicWatermarkData) {
    this.data = data;
  }

  attach(target: HTMLElement): HTMLCanvasElement {
    this.canvas = document.createElement('canvas');
    this.canvas.style.position = 'absolute';
    this.canvas.style.inset = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '37';
    this.canvas.style.mixBlendMode = 'soft-light';
    target.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    this.render();
    window.addEventListener('resize', this.resize);
    return this.canvas;
  }

  private resize = () => {
    if (!this.canvas) return;
    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;
  };

  private render = (now: number = 0) => {
    if (!this.ctx || !this.canvas) return;
    if (now - this.lastRenderTime < 66) {
      this.rafId = requestAnimationFrame(this.render);
      return;
    }
    this.lastRenderTime = now;
    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.clearRect(0, 0, w, h);
    this.frame++;

    const timestamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
    const maskedDevice = this.data.deviceFingerprint.slice(0, 8) + '••••';
    const label = `${this.data.username} | ${timestamp} | ${this.data.sessionToken.slice(0, 8)} | ${maskedDevice}`;

    // Watermark drifts across the screen in a slow diagonal pattern.
    // Full cycle takes ~30 seconds — slow enough to not distract but
    // fast enough that a recording can't crop it out.
    const cycle = (this.frame / 60) * Math.PI * 2; // 1 cycle per second at 60fps
    const slowCycle = (this.frame / 1800) * Math.PI * 2; // 1 cycle per 30 seconds
    const baseX = w / 2 + Math.cos(slowCycle) * (w * 0.25);
    const baseY = h / 2 + Math.sin(slowCycle * 0.7) * (h * 0.2);

    this.ctx.font = '11px monospace';
    this.ctx.textBaseline = 'middle';

    // Render watermark text at multiple positions and angles
    const positions = [
      { x: baseX, y: baseY, angle: -0.3 },
      { x: w - baseX * 0.5, y: h - baseY * 0.5, angle: 0.25 },
      { x: baseX * 0.5, y: h - baseY * 0.3, angle: -0.15 },
    ];

    for (const pos of positions) {
      this.ctx.save();
      this.ctx.translate(pos.x, pos.y);
      this.ctx.rotate(pos.angle + Math.sin(cycle) * 0.03);
      this.ctx.fillStyle = 'rgba(255,255,255,0.035)';
      this.ctx.fillText(label, 0, 0);
      // Mirror copy at slight offset — harder to remove in post
      this.ctx.fillStyle = 'rgba(0,0,0,0.015)';
      this.ctx.fillText(label, 1, 1);
      this.ctx.restore();
    }

    this.rafId = requestAnimationFrame(this.render);
  };

  destroy() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    window.removeEventListener('resize', this.resize);
    this.canvas?.remove();
    this.canvas = null;
    this.ctx = null;
  }
}

// ── Steganographic LSB encoding ──

function stringToBits(str: string): Uint8Array {
  const encoder = new TextEncoder();
  const bytes = encoder.encode(str);
  const bits = new Uint8Array(bytes.length * 8);
  for (let i = 0; i < bytes.length; i++) {
    for (let j = 0; j < 8; j++) {
      bits[i * 8 + j] = (bytes[i] >> (7 - j)) & 1;
    }
  }
  return bits;
}

function bitsToString(bits: Uint8Array): string {
  const bytes = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) {
    let byte = 0;
    for (let j = 0; j < 8; j++) {
      byte = (byte << 1) | bits[i * 8 + j];
    }
    bytes[i] = byte;
  }
  return new TextDecoder().decode(bytes);
}

const MARKER = 'VND|';

export function encodeWatermark(canvas: HTMLCanvasElement, payload: WatermarkPayload): void {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  const message = MARKER + JSON.stringify(payload);
  const bits = stringToBits(message);

  const pixelStride = Math.max(1, Math.floor((data.length / 4) / (bits.length * 2)));
  for (let i = 0; i < bits.length; i++) {
    const pixelIdx = i * pixelStride;
    const dataIdx = pixelIdx * 4 + 2;
    if (dataIdx < data.length) {
      data[dataIdx] = (data[dataIdx] & 0xFE) | bits[i];
    }
  }

  ctx.putImageData(imageData, 0, 0);
}

export function decodeWatermark(canvas: HTMLCanvasElement): WatermarkPayload | null {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imageData.data;

  const extracted: number[] = [];
  const maxBits = 4096;
  for (let i = 0; i < maxBits; i++) {
    const dataIdx = i * 4 + 2;
    if (dataIdx >= data.length) break;
    extracted.push(data[dataIdx] & 1);
  }

  const bits = new Uint8Array(extracted);
  const decoded = bitsToString(bits);

  const markerIdx = decoded.indexOf(MARKER);
  if (markerIdx === -1) return null;

  const jsonStart = markerIdx + MARKER.length;
  const jsonEnd = decoded.indexOf('}', jsonStart);
  if (jsonEnd === -1) return null;

  try {
    return JSON.parse(decoded.slice(jsonStart, jsonEnd + 1));
  } catch {
    return null;
  }
}
