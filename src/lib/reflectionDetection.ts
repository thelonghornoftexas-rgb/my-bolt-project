// Reflection-Based Optical Analysis
//
// Uses the front-facing camera to capture live frames and analyze specular
// reflections in the user's eyes and eyeglasses. If a secondary device (phone,
// camera) is positioned off-center, its silhouette or lens glint will appear
// in the reflection layer.
//
// Algorithm:
//   1. Capture a frame from the user-facing camera.
//   2. Apply a high-pass filter to isolate bright specular highlights (the
//      reflection layer) from the diffuse transmission layer (the face).
//   3. Detect bright, compact blobs in the reflection layer that could be
//      a phone screen or camera lens glint.
//   4. If a persistent bright blob appears off-center (not aligned with the
//      screen's own reflection), flag it as a potential recording device.

export interface ReflectionResult {
  deviceDetected: boolean;
  confidence: number;
  blobCount: number;
  reason: string;
}

export class ReflectionAnalyzer {
  private video: HTMLVideoElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(video: HTMLVideoElement) {
    this.video = video;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 160;
    this.canvas.height = 120;
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true })!;
  }

  analyze(): ReflectionResult {
    if (this.video.readyState < 2) {
      return { deviceDetected: false, confidence: 0, blobCount: 0, reason: 'Video not ready' };
    }

    const w = this.canvas.width;
    const h = this.canvas.height;
    this.ctx.drawImage(this.video, 0, 0, w, h);
    const imageData = this.ctx.getImageData(0, 0, w, h);
    const data = imageData.data;

    // High-pass: isolate specular highlights (pixels brighter than local average)
    // Phone front cameras produce darker, noisier images than desktop webcams,
    // so the threshold is lowered from 200 to 170 to catch real reflections
    // on phones while still filtering out diffuse skin brightness.
    const brightPixels: Array<{ x: number; y: number; brightness: number }> = [];
    const threshold = 170;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const brightness = (r + g + b) / 3;

        if (brightness > threshold) {
          // Check that it's a compact highlight, not a large bright area
          // by comparing with neighbors
          let neighborAvg = 0;
          let count = 0;
          for (let dy = -2; dy <= 2; dy += 2) {
            for (let dx = -2; dx <= 2; dx += 2) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
                const nIdx = (ny * w + nx) * 4;
                neighborAvg += (data[nIdx] + data[nIdx + 1] + data[nIdx + 2]) / 3;
                count++;
              }
            }
          }
          neighborAvg /= count;

          // Specular highlight = much brighter than surroundings.
          // Lowered from 30 to 20 for phone cameras which have higher noise
          // floors and less dynamic range than desktop webcams.
          if (brightness - neighborAvg > 20) {
            brightPixels.push({ x, y, brightness });
          }
        }
      }
    }

    // Cluster bright pixels into blobs
    const blobs = this.cluster(brightPixels, 8);
    const blobCount = blobs.length;

    // Check for off-center blobs that could be a device reflection
    const centerX = w / 2;
    const centerY = h / 2;
    let offCenterBlobs = 0;
    for (const blob of blobs) {
      const dx = blob.cx - centerX;
      const dy = blob.cy - centerY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      // Blobs more than 40px from center and with > 3 pixels are suspicious
      if (dist > 40 && blob.pixels > 3) {
        offCenterBlobs++;
      }
    }

    const deviceDetected = offCenterBlobs >= 2;
    const confidence = Math.min(100, offCenterBlobs * 30);

    return {
      deviceDetected,
      confidence,
      blobCount,
      reason: deviceDetected
        ? `${offCenterBlobs} off-center specular highlights detected — possible device reflection`
        : blobCount > 0
          ? `${blobCount} highlights, all centered — likely screen reflection`
          : 'No specular highlights detected',
    };
  }

  private cluster(
    pixels: Array<{ x: number; y: number; brightness: number }>,
    radius: number
  ): Array<{ cx: number; cy: number; pixels: number }> {
    const visited = new Set<number>();
    const blobs: Array<{ cx: number; cy: number; pixels: number }> = [];

    for (let i = 0; i < pixels.length; i++) {
      if (visited.has(i)) continue;
      const queue = [i];
      visited.add(i);
      let sumX = 0;
      let sumY = 0;
      let count = 0;

      while (queue.length > 0) {
        const idx = queue.shift()!;
        sumX += pixels[idx].x;
        sumY += pixels[idx].y;
        count++;

        for (let j = 0; j < pixels.length; j++) {
          if (visited.has(j)) continue;
          const dx = pixels[j].x - pixels[idx].x;
          const dy = pixels[j].y - pixels[idx].y;
          if (dx * dx + dy * dy <= radius * radius) {
            visited.add(j);
            queue.push(j);
          }
        }
      }

      if (count > 0) {
        blobs.push({ cx: sumX / count, cy: sumY / count, pixels: count });
      }
    }

    return blobs;
  }
}
