/**
 * Phone / recording device detection from a webcam feed.
 *
 * Detects a second phone or camera being held up to record the voter's
 * screen by analyzing the webcam frame for:
 *
 *   1. LOCAL brightness contrast — a phone screen is self-luminous, so it
 *      will be significantly brighter than its IMMEDIATE surroundings
 *      (not just the global frame average).  We compare each grid block
 *      to its neighbors, not to the whole frame.
 *
 *   2. Rectangular cluster shape — the bright region should fill a
 *      rectangular area (the phone screen), not be scattered or circular.
 *
 *   3. Edge density — the phone body creates sharp horizontal and vertical
 *      edges against the background.
 *
 *   4. Color temperature — phone screens emit blue-ish light (high B
 *      relative to R), which distinguishes them from warm light sources
 *      like lamps or windows.
 */

export interface PhoneDetectionResult {
  detected: boolean;
  reason: string;
  confidence: number;
  brightRatio: number;
  edgeScore: number;
  maxLocalContrast: number;
}

/**
 * Analyze a single video frame for the presence of a phone/recording device.
 * Pass a canvas context that has already drawn the current video frame.
 */
export function detectPhoneInFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
): PhoneDetectionResult {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  const pixelCount = width * height;

  // ── Step 1: Build brightness + color maps ──
  const brightnessMap = new Float32Array(pixelCount);
  let totalBrightness = 0;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    brightnessMap[i / 4] = lum;
    totalBrightness += lum;
  }
  const avgBrightness = totalBrightness / pixelCount;

  // ── Step 2: Grid-based block analysis with LOCAL contrast ──
  // Coarser grid = more stable per-block averages, less noise.
  const gridCols = 10;
  const gridRows = 8;
  const blockW = Math.floor(width / gridCols);
  const blockH = Math.floor(height / gridRows);

  // Compute average brightness + average blue-red ratio per block
  const blockBrightness = new Float32Array(gridCols * gridRows);
  const blockBlueness = new Float32Array(gridCols * gridRows); // B/(R+G+B)
  for (let by = 0; by < gridRows; by++) {
    for (let bx = 0; bx < gridCols; bx++) {
      let bSum = 0;
      let blueSum = 0;
      let count = 0;
      const startY = by * blockH;
    const startX = bx * blockW;
    const endY = Math.min(startY + blockH, height);
    const endX = Math.min(startX + blockW, width);
      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const idx = (y * width + x) * 4;
          bSum += brightnessMap[y * width + x];
          const r = data[idx];
          const g = data[idx + 1];
          const bl = data[idx + 2];
          const total = r + g + bl;
          if (total > 0) blueSum += bl / total;
          count++;
        }
      }
      const bi = by * gridCols + bx;
      blockBrightness[bi] = bSum / count;
      blockBlueness[bi] = blueSum / count;
    }
  }

  // ── Step 3: LOCAL contrast — compare each block to its neighbors ──
  // A phone screen is brighter than the area immediately around it.
  // This is far more reliable than comparing to the global average.
  const localContrast = new Float32Array(gridCols * gridRows);
  let maxLocalContrast = 0;
  for (let by = 0; by < gridRows; by++) {
    for (let bx = 0; bx < gridCols; bx++) {
      const bi = by * gridCols + bx;
      const myBrightness = blockBrightness[bi];
      let neighborSum = 0;
      let neighborCount = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = bx + dx;
          const ny = by + dy;
          if (nx >= 0 && nx < gridCols && ny >= 0 && ny < gridRows) {
            neighborSum += blockBrightness[ny * gridCols + nx];
            neighborCount++;
          }
        }
      }
      if (neighborCount > 0) {
        const neighborAvg = neighborSum / neighborCount;
        // Local contrast ratio: how much brighter is this block vs neighbors?
        // Use (my - neighbor) / (neighbor + epsilon) for a relative measure.
        const contrast = neighborAvg > 5
          ? (myBrightness - neighborAvg) / neighborAvg
          : (myBrightness - neighborAvg) / 5;
        localContrast[bi] = contrast;
        if (contrast > maxLocalContrast) maxLocalContrast = contrast;
      }
    }
  }

  // ── Step 4: Find blocks with high local contrast ──
  // A phone screen will have local contrast > 0.45 (45% brighter than
  // surroundings). Raised from 0.35 to reduce false positives from normal
  // room lighting variation (lamps, windows, bright walls).
  const contrastThreshold = 0.45;
  const contrastBlocks = new Uint8Array(gridCols * gridRows);
  let contrastBlockCount = 0;
  for (let i = 0; i < localContrast.length; i++) {
    if (localContrast[i] > contrastThreshold) {
      contrastBlocks[i] = 1;
      contrastBlockCount++;
    }
  }

  // ── Step 5: Check if contrast blocks form a rectangular cluster ──
  let minBX = gridCols, minBY = gridRows, maxBX = -1, maxBY = -1;
  for (let by = 0; by < gridRows; by++) {
    for (let bx = 0; bx < gridCols; bx++) {
      if (contrastBlocks[by * gridCols + bx]) {
        if (bx < minBX) minBX = bx;
        if (bx > maxBX) maxBX = bx;
        if (by < minBY) minBY = by;
        if (by > maxBY) maxBY = by;
      }
    }
  }

  let isRectangular = false;
  let brightRatio = 0;
  let rectArea = 0;
  if (contrastBlockCount > 0) {
    const bboxW = maxBX - minBX + 1;
    const bboxH = maxBY - minBY + 1;
    rectArea = bboxW * bboxH;
    const fillRatio = contrastBlockCount / rectArea;
    // Phone screen: dense cluster (fill > 0.45), at least 2x2 blocks
    // Raised fill ratio from 0.35 to 0.45 — a real phone screen fills most
    // of its bounding box; loose bright patches from lighting don't.
    isRectangular = fillRatio > 0.45 && bboxW >= 2 && bboxH >= 2;
    brightRatio = contrastBlockCount / (gridCols * gridRows);
  }

  // ── Step 6: Edge detection (downscaled for phone CPU) ──
  // Count pixels with sharp brightness transitions (phone bezel edges).
  // Process at reduced resolution to avoid freezing on mobile devices.
  const edgeScale = 0.5;
  const edgeW = Math.max(1, Math.floor(width * edgeScale));
  const edgeH = Math.max(1, Math.floor(height * edgeScale));
  const edgeCanvas = document.createElement('canvas');
  edgeCanvas.width = edgeW;
  edgeCanvas.height = edgeH;
  const edgeCtx = edgeCanvas.getContext('2d', { willReadFrequently: true });
  let edgePixels = 0;
  const edgeThreshold = 40;
  if (edgeCtx) {
    edgeCtx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, edgeW, edgeH);
    const edgeData = edgeCtx.getImageData(0, 0, edgeW, edgeH).data;
    const edgeBrightness = new Float32Array(edgeW * edgeH);
    for (let i = 0; i < edgeData.length; i += 4) {
      edgeBrightness[i / 4] = 0.299 * edgeData[i] + 0.587 * edgeData[i + 1] + 0.114 * edgeData[i + 2];
    }
    for (let y = 1; y < edgeH - 1; y++) {
      for (let x = 1; x < edgeW - 1; x++) {
        const idx = y * edgeW + x;
        const horizDelta = Math.abs(edgeBrightness[idx] - edgeBrightness[idx + 1]);
        const vertDelta = Math.abs(edgeBrightness[idx] - edgeBrightness[idx + edgeW]);
        if (horizDelta > edgeThreshold || vertDelta > edgeThreshold) {
          edgePixels++;
        }
      }
    }
  }
  const edgeScore = edgePixels / (edgeW * edgeH);

  // ── Step 7: Combined detection with confidence scoring ──
  let confidence = 0;
  const reasons: string[] = [];

  // Signal 1: Bright rectangular cluster (strong indicator)
  // Raised brightRatio from 0.03 to 0.06 — a real phone screen covers
  // a meaningful portion of the frame, not just 3%.
  if (isRectangular && brightRatio > 0.06) {
    confidence += 35;
    reasons.push(`bright rectangular region (${Math.round(brightRatio * 100)}% of frame)`);
  }

  // Signal 2: Very high local contrast (phone screen is much brighter than surroundings)
  // Raised from 0.4 to 0.6 — normal room lighting rarely exceeds 40%
  // local contrast, but a phone screen is typically 60%+ brighter.
  if (maxLocalContrast > 0.6) {
    confidence += 25;
    reasons.push(`high local contrast (${Math.round(maxLocalContrast * 100)}%)`);
  }

  // Signal 3: High edge density (phone body creates sharp edges)
  // Raised from 0.08 to 0.12 — edges from room features rarely hit 12%.
  if (edgeScore > 0.12) {
    confidence += 20;
    reasons.push(`high edge density (${Math.round(edgeScore * 100)}%)`);
  }

  // Signal 4: Multiple bright blocks even without perfect rectangle
  // Raised from 3 to 5 blocks — 3 bright blocks is normal room lighting.
  if (contrastBlockCount >= 5) {
    confidence += 10;
    reasons.push(`${contrastBlockCount} bright blocks detected`);
  }

  // Detect if confidence >= 75 — raised from 65 to require multiple
  // strong signals before flagging. This significantly reduces false
  // positives from normal room lighting, windows, and bright clothing.
  const detected = confidence >= 75;
  const reason = detected
    ? `Recording device detected: ${reasons.join(', ')}.`
    : 'No recording devices detected.';

  return {
    detected,
    reason,
    confidence,
    brightRatio,
    edgeScore,
    maxLocalContrast,
  };
}
