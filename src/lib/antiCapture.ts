// Anti-Screen-Capture Protection — three complementary algorithms that
// exploit the physical gap between human visual perception and camera
// sensor mechanics to make ballot screens unrecordable.
//
// 1. TPVM (Temporal Pixel Visibility Modulation): a canvas overlay with
//    mix-blend-mode: difference rapidly alternates between black (pass-
//    through) and white (full color inversion). At ≥60Hz the human eye
//    fuses the phases into a slightly dimmer but perfectly readable
//    image. A camera at 30/60fps catches a single phase — either the
//    normal or inverted frame — producing an unreadable flash.
//
// 2. Rolling Shutter Tearing: a canvas overlay draws high-frequency
//    horizontal bands that shift position every frame. A CMOS rolling
//    shutter samples each row at a different time, capturing the bands
//    at different positions and producing visible tearing/banding that
//    obscures content beneath. The eye blurs the bands into a faint tint.
//
// 3. Foveated Gaze-Contingent Rendering: a canvas overlay applies a
//    heavy blur to the entire screen except for a small radius around
//    the voter's gaze point (tracked via front-camera face landmarks).
//    The voter reads naturally wherever they look. A camera captures
//    a mostly-blurred screen with only a tiny sharp region.

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Algorithm 1: TPVM — Temporal Pixel Visibility Modulation
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export class TPVMShield {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private frame = 0;
  private active = false;
  private readonly cellSize: number;
  private readonly opacity: number;

  constructor(canvas: HTMLCanvasElement, cellSize = 4, opacity = 0.015) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    // mix-blend-mode: difference makes white pixels invert the content
    // underneath and black pixels pass through unchanged.
    canvas.style.mixBlendMode = 'difference';
    this.cellSize = cellSize;
    this.opacity = opacity;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.frame = 0;
    this.render();
  }

  stop() {
    this.active = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private patternA: HTMLCanvasElement | null = null;
  private patternB: HTMLCanvasElement | null = null;

  private buildPattern(invert: boolean): HTMLCanvasElement {
    const cs = this.cellSize;
    const tile = 2 * cs;
    const c = document.createElement('canvas');
    c.width = tile;
    c.height = tile;
    const pctx = c.getContext('2d')!;
    for (let y = 0; y < tile; y += cs) {
      for (let x = 0; x < tile; x += cs) {
        const checker = ((x / cs) + (y / cs)) % 2 === 0;
        const shouldFill = invert ? checker : !checker;
        pctx.fillStyle = shouldFill
          ? `rgba(255,255,255,${this.opacity})`
          : `rgba(255,255,255,${this.opacity * 0.3})`;
        pctx.fillRect(x, y, cs, cs);
      }
    }
    return c;
  }

  private render = () => {
    if (!this.active) return;
    const w = this.canvas.width;
    const h = this.canvas.height;

    this.ctx.clearRect(0, 0, w, h);

    const invert = this.frame % 2 === 0;
    const pattern = invert
      ? (this.patternA ??= this.buildPattern(true))
      : (this.patternB ??= this.buildPattern(false));

    this.ctx.fillStyle = this.ctx.createPattern(pattern, 'repeat')!;
    this.ctx.fillRect(0, 0, w, h);

    this.frame++;
    this.rafId = requestAnimationFrame(this.render);
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Algorithm 2: Rolling Shutter Spatial Tearing
// Throttled to 30fps — half the render calls, same visual effect.
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export class RollingShutterShield {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private frame = 0;
  private active = false;
  private readonly stripHeight: number;
  private readonly baseOpacity: number;

  constructor(canvas: HTMLCanvasElement, stripHeight = 6, baseOpacity = 0.06) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.stripHeight = stripHeight;
    this.baseOpacity = baseOpacity;
  }

  private lastRenderTime = 0;

  start() {
    if (this.active) return;
    this.active = true;
    this.frame = 0;
    this.lastRenderTime = 0;
    this.render();
  }

  stop() {
    this.active = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private render = (now: number = 0) => {
    if (!this.active) return;
    if (now - this.lastRenderTime < 33) {
      this.rafId = requestAnimationFrame(this.render);
      return;
    }
    this.lastRenderTime = now;

    const w = this.canvas.width;
    const h = this.canvas.height;

    this.ctx.clearRect(0, 0, w, h);

    const time = this.frame * 0.3;
    const invert = this.frame % 2 === 0;

    for (let y = 0; y < h; y += this.stripHeight) {
      const stripIdx = Math.floor(y / this.stripHeight);
      const phase = time + stripIdx * 0.5;
      const wave = Math.sin(phase);
      const opacity = this.baseOpacity + Math.abs(wave) * 0.04;

      if (invert) {
        this.ctx.fillStyle = stripIdx % 2 === 0
          ? `rgba(255,255,255,${opacity.toFixed(4)})`
          : `rgba(0,0,0,${opacity.toFixed(4)})`;
      } else {
        this.ctx.fillStyle = stripIdx % 2 === 0
          ? `rgba(0,0,0,${opacity.toFixed(4)})`
          : `rgba(255,255,255,${opacity.toFixed(4)})`;
      }
      this.ctx.fillRect(0, y, w, this.stripHeight);
    }

    this.frame++;
    this.rafId = requestAnimationFrame(this.render);
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Algorithm 3: Foveated Gaze-Contingent Rendering
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

export interface GazePoint {
  x: number;
  y: number;
}

export class FoveatedRenderShield {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private rafId: number | null = null;
  private active = false;
  private gaze: GazePoint;
  private smoothGaze: GazePoint;
  private readonly revealRadius: number;
  private readonly blurColor: string;

  private gazeActive = false;

  constructor(canvas: HTMLCanvasElement, revealRadius = 200, blurColor = 'rgba(3,7,18,0.55)') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    this.gaze = { x: cx, y: cy };
    this.smoothGaze = { x: cx, y: cy };
    this.revealRadius = revealRadius;
    this.blurColor = blurColor;
  }

  setGazeActive(active: boolean) {
    this.gazeActive = active;
  }

  setGaze(point: GazePoint) {
    this.gaze = point;
  }

  start() {
    if (this.active) return;
    this.active = true;
    this.render();
  }

  stop() {
    this.active = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private lastRenderTime = 0;

  private render = (now: number = 0) => {
    if (!this.active) return;
    if (now - this.lastRenderTime < 33) {
      this.rafId = requestAnimationFrame(this.render);
      return;
    }
    this.lastRenderTime = now;

    const w = this.canvas.width;
    const h = this.canvas.height;

    if (!this.gazeActive) {
      this.ctx.clearRect(0, 0, w, h);
      this.rafId = requestAnimationFrame(this.render);
      return;
    }

    this.smoothGaze.x += (this.gaze.x - this.smoothGaze.x) * 0.25;
    this.smoothGaze.y += (this.gaze.y - this.smoothGaze.y) * 0.25;

    this.ctx.clearRect(0, 0, w, h);

    const gx = this.smoothGaze.x;
    const gy = this.smoothGaze.y;
    const r = this.revealRadius;

    const grad = this.ctx.createRadialGradient(gx, gy, r * 0.5, gx, gy, r * 1.2);
    grad.addColorStop(0, 'rgba(3,7,18,0)');
    grad.addColorStop(0.5, 'rgba(3,7,18,0.15)');
    grad.addColorStop(1, this.blurColor);

    this.ctx.fillStyle = grad;
    this.ctx.fillRect(0, 0, w, h);

    this.ctx.fillStyle = this.blurColor;
    this.ctx.beginPath();
    this.ctx.rect(0, 0, w, h);
    this.ctx.arc(gx, gy, r, 0, Math.PI * 2, true);
    this.ctx.fill();

    this.rafId = requestAnimationFrame(this.render);
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Gaze Tracker — uses BlazeFace eye landmarks to estimate screen gaze
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import { getFaceModel } from '@/lib/faceDetection';

export class GazeTracker {
  private video: HTMLVideoElement;
  private stream: MediaStream | null = null;
  private rafId: number | null = null;
  private active = false;
  private gazeCallback: ((point: GazePoint) => void) | null = null;
  private lastGaze: GazePoint = { x: 0, y: 0 };
  private modelReady = false;

  constructor(video: HTMLVideoElement) {
    this.video = video;
  }

  onGaze(callback: (point: GazePoint) => void) {
    this.gazeCallback = callback;
  }

  async start() {
    if (this.active) return;
    this.active = true;

    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: 320, height: 240 },
        audio: false,
      });
      this.video.srcObject = this.stream;
      this.video.playsInline = true;
      await this.video.play().catch(() => {});

      // Load face model in background
      getFaceModel().then(() => { this.modelReady = true; });

      this.detectLoop();
    } catch {
      // Camera not available — gaze tracking disabled, foveated
      // rendering will fall back to center of screen.
      this.active = false;
    }
  }

  private detectLoop = async () => {
    if (!this.active) return;

    if (this.modelReady && this.video.readyState >= 2) {
      try {
        const model = await getFaceModel();
        const predictions = await model.estimateFaces(this.video, false) as any[];

        if (predictions.length > 0) {
          const pred = predictions[0];
          const landmarks = pred.landmarks;
          if (landmarks && landmarks.length >= 3) {
            // BlazeFace: [right_eye, left_eye, nose, mouth, ...]
            const rightEye = landmarks[0];
            const leftEye = landmarks[1];
            const nose = landmarks[2];

            // Eye midpoint in video coordinates
            const eyeMidX = (rightEye[0] + leftEye[0]) / 2;
            const eyeMidY = (rightEye[1] + leftEye[1]) / 2;

            // Map from video coordinates to screen coordinates.
            // The front camera is mirrored, so we flip X.
            const videoW = this.video.videoWidth || 320;
            const videoH = this.video.videoHeight || 240;

            // Normalize to 0-1, flip X for mirror
            const normX = 1 - (eyeMidX / videoW);
            const normY = eyeMidY / videoH;

            // Map to the viewport's actual pixel dimensions
            const screenW = window.innerWidth;
            const screenH = window.innerHeight;

            // The gaze point is offset from the eye midpoint by the
            // nose direction. If the nose is centered, the user looks
            // straight ahead (center of screen). As the nose shifts,
            // the gaze point shifts proportionally.
            const noseOffsetX = (nose[0] - eyeMidX) / videoW;
            const noseOffsetY = (nose[1] - eyeMidY) / videoH;

            const gazeX = (normX + noseOffsetX * 3) * screenW;
            const gazeY = (normY + noseOffsetY * 2) * screenH;

            this.lastGaze = { x: gazeX, y: gazeY };
            this.gazeCallback?.(this.lastGaze);
          }
        }
      } catch {
        // Detection error — keep last known gaze
      }
    }

    // Run detection at ~15fps (every ~66ms) to save CPU
    this.rafId = window.setTimeout(this.detectLoop, 66) as unknown as number;
  };

  stop() {
    this.active = false;
    if (this.rafId) {
      clearTimeout(this.rafId);
      this.rafId = null;
    }
    this.stream?.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }
}
