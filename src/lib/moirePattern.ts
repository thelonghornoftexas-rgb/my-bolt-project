// Moiré Pattern Injection — Anti-Camera Screen Protection
//
// Overlays high-frequency sub-pixel interference patterns on sensitive content.
// When a smartphone camera records the screen, the camera's sensor Bayer grid
// interacts with the display's sub-pixel RGB layout and the overlaid pattern,
// producing visible moiré interference bands that degrade captured footage
// to near-unreadability.
//
// The pattern uses multiple layers at different frequencies and angles:
//  - Sub-pixel RGB offset lines (exploits Bayer sensor mismatch)
//  - Multi-angle diagonal interference (cross-moiré that can't be filtered)
//  - Temporal shifting (prevents de-interlacing / software correction)
//  - High-frequency sinusoidal modulation (defeats camera auto-exposure)

export class MoireShield {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId: number | null = null;
  private offset = 0;
  private slowOffset = 0;
  private frameCount = 0;
  private lastRenderTime = 0;

  attach(target: HTMLElement): HTMLCanvasElement {
    this.canvas = document.createElement('canvas');
    this.canvas.style.position = 'absolute';
    this.canvas.style.inset = '0';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.canvas.style.pointerEvents = 'none';
    this.canvas.style.zIndex = '36';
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

    this.frameCount++;
    this.offset = (this.offset + 0.6) % 3; // sub-pixel movement
    this.slowOffset = (this.slowOffset + 0.15) % 12; // slow drift for temporal moiré

    // ── Layer 1: Sub-pixel RGB offset lines ──
    // Draws R, G, B lines at 1px spacing with sub-pixel offsets. A camera
    // sensor's Bayer grid samples these differently than the human eye,
    // creating strong moiré interference in recordings.
    const subPixelSpacing = 3; // one R, one G, one B per 3px cycle
    for (let x = this.offset; x < w; x += subPixelSpacing) {
      this.ctx.fillStyle = 'rgba(255,0,0,0.018)';
      this.ctx.fillRect(x, 0, 1, h);
      this.ctx.fillStyle = 'rgba(0,255,0,0.018)';
      this.ctx.fillRect(x + 1, 0, 1, h);
      this.ctx.fillStyle = 'rgba(0,0,255,0.018)';
      this.ctx.fillRect(x + 2, 0, 1, h);
    }

    // ── Layer 2: Diagonal interference at 30° (cross-moiré) ──
    this.ctx.save();
    this.ctx.translate(w / 2, h / 2);
    this.ctx.rotate(Math.PI / 6);
    this.ctx.translate(-w / 2, -h / 2);
    this.ctx.fillStyle = 'rgba(0,0,0,0.014)';
    const diag = Math.ceil(Math.sqrt(w * w + h * h));
    const diagOffset = (this.slowOffset * 1.5) % 4;
    for (let x = diagOffset; x < diag; x += 4) {
      this.ctx.fillRect(x, 0, 1, diag);
    }
    this.ctx.restore();

    // ── Layer 3: Counter-diagonal at -60° (triple cross-moiré) ──
    this.ctx.save();
    this.ctx.translate(w / 2, h / 2);
    this.ctx.rotate(-Math.PI / 3);
    this.ctx.translate(-w / 2, -h / 2);
    this.ctx.fillStyle = 'rgba(255,255,255,0.010)';
    const diag2Offset = (this.slowOffset * 0.8) % 5;
    for (let x = diag2Offset; x < diag; x += 5) {
      this.ctx.fillRect(x, 0, 1, diag);
    }
    this.ctx.restore();

    // ── Layer 4: High-frequency sinusoidal wave ──
    // Shifts vertically each frame — forces camera rolling shutter to
    // capture misaligned bands that can't be corrected in post.
    const waveOffset = (this.offset * 5 + this.slowOffset * 3) % 6;
    this.ctx.fillStyle = 'rgba(128,128,128,0.009)';
    for (let y = 0; y < h; y += 2) {
      const wave = Math.sin((y + this.frameCount * 0.8) * 0.03) * 3;
      this.ctx.fillRect(wave, y, w, 1);
    }

    // ── Layer 5: Temporal phase-shifted dots ──
    // Small dots that shift position every frame. At 60fps the human eye
    // blends them, but a camera captures them at different positions per
    // frame, creating a noisy speckle pattern in recordings.
    if (this.frameCount % 2 === 0) {
      this.ctx.fillStyle = 'rgba(255,255,255,0.006)';
      const dotSpacing = 6;
      const dotOffset = (this.offset * 2) % dotSpacing;
      for (let y = dotOffset; y < h; y += dotSpacing) {
        for (let x = (dotOffset + y * 0.3) % dotSpacing; x < w; x += dotSpacing) {
          this.ctx.fillRect(x, y, 1, 1);
        }
      }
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
