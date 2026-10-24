import * as tf from '@tensorflow/tfjs';
import '@tensorflow-models/coco-ssd/dist/coco-ssd.es2017.esm.min.js';
import '@tensorflow/tfjs-backend-webgl';

let modelPromise: Promise<any> | null = null;
let loadedModel: any = null;
let loadError: string | null = null;

export async function loadDeviceModel(): Promise<any> {
  if (loadedModel) return loadedModel;
  if (loadError && modelPromise === null) {
    // Allow retry: clear the cached error if we're starting a fresh attempt
    loadError = null;
  }
  if (loadError) throw new Error(loadError);
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        // Try WebGL first (fastest), then WASM, then CPU as last resort.
        // Mobile browsers may have WebGL but with limited texture size,
        // or may lack WebGL entirely — WASM is the reliable fallback.
        const backends = ['webgl', 'cpu'];
        let backendReady = false;
        for (const backend of backends) {
          try {
            await tf.setBackend(backend);
            await tf.ready();
            if (tf.getBackend() === backend) {
              backendReady = true;
              break;
            }
          } catch {
            // try next backend
          }
        }
        if (!backendReady) {
          await tf.ready();
        }
        const cocoSsd = await import('@tensorflow-models/coco-ssd/dist/coco-ssd.es2017.esm.min.js');
        loadedModel = await cocoSsd.load({ base: 'lite_mobilenet_v2' });

        // Warm up the model with a canvas image so the first real
        // detection doesn't pay the JIT/compilation cost. Using a canvas
        // instead of a raw tensor is more compatible across browsers.
        try {
          const warmupCanvas = document.createElement('canvas');
          warmupCanvas.width = 224;
          warmupCanvas.height = 224;
          const wctx = warmupCanvas.getContext('2d');
          if (wctx) {
            wctx.fillStyle = '#808080';
            wctx.fillRect(0, 0, 224, 224);
            await loadedModel.detect(warmupCanvas);
          }
        } catch {
          // warmup failure is non-fatal
        }

        return loadedModel;
      } catch (err) {
        loadError = 'Failed to load detection model';
        throw err;
      }
    })();
  }
  return modelPromise;
}

export function getDeviceModel(): any {
  return loadedModel;
}

export function isModelLoaded(): boolean {
  return loadedModel !== null;
}

const PHONE_CLASSES = ['cell phone', 'mobile phone', 'phone'];
const TABLET_CLASSES = ['tablet', 'ipad'];
const CAMERA_CLASSES = ['camera'];
const LAPTOP_CLASSES = ['laptop', 'notebook'];
const TV_CLASSES = ['tv', 'monitor'];
const REMOTE_CLASSES = ['remote', 'remote control'];

const MIN_DEVICE_SCORE = 0.28;

export const ALL_DEVICE_CLASSES = [
  ...PHONE_CLASSES,
  ...TABLET_CLASSES,
  ...CAMERA_CLASSES,
  ...LAPTOP_CLASSES,
  ...TV_CLASSES,
  ...REMOTE_CLASSES,
];

export const RECORDING_DEVICE_CLASSES = [
  ...PHONE_CLASSES,
  ...TABLET_CLASSES,
  ...CAMERA_CLASSES,
  ...LAPTOP_CLASSES,
  ...TV_CLASSES,
];

export interface DeviceDetectionResult {
  detected: boolean;
  devices: string[];
  confidence: number;
  allPredictions: Array<{ class: string; score: number; bbox?: [number, number, number, number] }>;
}

let msCanvas: HTMLCanvasElement | null = null;
let msCtx: CanvasRenderingContext2D | null = null;

/**
 * Multi-scale device detection. Runs the full frame first, then crops
 * regions to catch phones held at the edge of the frame. Stops early if
 * a recording device is found.
 *
 * On mobile, we skip the center-zoom crops and only run the full frame +
 * side strips — running 5 model detections per frame on a phone causes
 * severe lag and freezes the UI.
 */
async function detectMultiScale(model: any, video: HTMLVideoElement) {
  const fullPredictions = await model.detect(video);

  const hasRecordingHit = (preds: any[]) =>
    preds.some((p: { class: string; score: number }) =>
      RECORDING_DEVICE_CLASSES.includes(p.class?.toLowerCase() ?? '') && p.score >= MIN_DEVICE_SCORE
    );

  if (hasRecordingHit(fullPredictions)) return fullPredictions;

  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw === 0 || vh === 0) return fullPredictions;

  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  const canvas = msCanvas ??= document.createElement('canvas');
  canvas.width = vw;
  canvas.height = vh;
  const ctx = msCtx ??= canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return fullPredictions;

  const merged = [...fullPredictions];

  const runCrop = async (sx: number, sy: number, sw: number, sh: number) => {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, vw, vh);
    let predictions: any[] = [];
    try {
      const tensor = tf.browser.fromPixels(canvas);
      predictions = await model.detect(tensor);
      tensor.dispose();
    } catch {
      // skip
    }
    for (const p of predictions) {
      const cls = p.class?.toLowerCase() ?? '';
      if (RECORDING_DEVICE_CLASSES.includes(cls) && p.score >= MIN_DEVICE_SCORE) {
        const already = merged.some(
          (fp: { class: string; score: number }) =>
            fp.class.toLowerCase() === cls && fp.score >= p.score * 0.6
        );
        if (!already) merged.push(p);
      }
    }
  };

  // Center zoom crops — catch small phones held in the center of frame.
  // Previously skipped on mobile, but a phone held up by the voter is often
  // small and central — the zoom crops are essential for detection.
  // On mobile we run only one zoom level to keep performance acceptable.
  const zoomFactors = isMobile ? [0.55] : [0.65, 0.40];
  for (const zoomFactor of zoomFactors) {
    const cw = Math.floor(vw * zoomFactor);
    const ch = Math.floor(vh * zoomFactor);
    await runCrop(Math.floor((vw - cw) / 2), Math.floor((vh - ch) / 2), cw, ch);
    if (hasRecordingHit(merged)) return merged;
  }

  // Side strip crops — catch phones held at the left/right edge of frame.
  // Skipped on mobile to avoid 3 extra inference passes per frame which
  // causes UI freezes. The full-frame + single zoom crop is sufficient;
  // the bright-rectangle heuristic covers edge cases.
  if (!isMobile) {
    const sideW = Math.floor(vw * 0.4);
    const sideH = vh;
    await runCrop(0, 0, sideW, sideH);
    if (hasRecordingHit(merged)) return merged;
    await runCrop(vw - sideW, 0, sideW, sideH);
  }

  return merged;
}

export async function detectDevicesInVideo(
  video: HTMLVideoElement,
): Promise<DeviceDetectionResult> {
  const model = await loadDeviceModel();
  if (!model || video.readyState < 2) {
    return { detected: false, devices: [], confidence: 0, allPredictions: [] };
  }

  const predictions = await detectMultiScale(model, video);

  const found = predictions.filter(
    (p: { class: string; score: number }) =>
      p.score >= MIN_DEVICE_SCORE && ALL_DEVICE_CLASSES.includes(p.class.toLowerCase())
  );

  const recordingFound = found.filter((p: { class: string; score: number }) =>
    RECORDING_DEVICE_CLASSES.includes(p.class.toLowerCase()) && p.score >= 0.30
  );
  const otherFound = found.filter(
    (p: { class: string; score: number }) =>
      !RECORDING_DEVICE_CLASSES.includes(p.class.toLowerCase()) && p.score >= 0.35
  );

  const significant = recordingFound.length > 0 ? recordingFound : otherFound;

  // Bright-rectangle heuristic — complementary signal. If the AI model
  // didn't find a device but the frame contains a bright rectangular region
  // (a phone screen), flag it as a likely device. This catches phones the
  // AI model misses, especially at low resolution or unusual angles.
  if (significant.length === 0) {
    const heuristic = detectBrightRectangleHeuristic(video);
    if (heuristic) {
      return {
        detected: true,
        devices: ['phone (heuristic)'],
        confidence: 55,
        allPredictions: predictions,
      };
    }
    return { detected: false, devices: [], confidence: 0, allPredictions: predictions };
  }



  const devices = [...new Set(significant.map((d: { class: string }) => d.class))] as string[];
  const maxScore = Math.max(...significant.map((d: { score: number }) => d.score));
  return {
    detected: true,
    devices,
    confidence: Math.round(maxScore * 100),
    allPredictions: predictions,
  };
}

// ── Heuristic: detect a bright rectangular region (phone screen) ──
let hCanvas: HTMLCanvasElement | null = null;
let hCtx: CanvasRenderingContext2D | null = null;

function detectBrightRectangleHeuristic(video: HTMLVideoElement): boolean {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (vw === 0 || vh === 0) return false;

  const gridCols = 12;
  const gridRows = 9;
  const sw = Math.min(vw, 240);
  const sh = Math.floor(sw * (vh / vw));

  const canvas = hCanvas ??= document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const ctx = hCtx ??= canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(video, 0, 0, sw, sh);

  let imageData: ImageData;
  try {
    imageData = ctx.getImageData(0, 0, sw, sh);
  } catch {
    return false;
  }
  const data = imageData.data;

  const blockW = Math.floor(sw / gridCols);
  const blockH = Math.floor(sh / gridRows);
  const blockBrightness = new Float32Array(gridCols * gridRows);
  for (let by = 0; by < gridRows; by++) {
    for (let bx = 0; bx < gridCols; bx++) {
      let sum = 0;
      let count = 0;
      const startY = by * blockH;
      const startX = bx * blockW;
      const endY = Math.min(startY + blockH, sh);
      const endX = Math.min(startX + blockW, sw);
      for (let y = startY; y < endY; y++) {
        for (let x = startX; x < endX; x++) {
          const idx = (y * sw + x) * 4;
          sum += 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
          count++;
        }
      }
      blockBrightness[by * gridCols + bx] = sum / count;
    }
  }

  const localContrast = new Float32Array(gridCols * gridRows);
  let maxLocalContrast = 0;
  let contrastBlockCount = 0;
  let minBX = gridCols, minBY = gridRows, maxBX = -1, maxBY = -1;
  for (let by = 0; by < gridRows; by++) {
    for (let bx = 0; bx < gridCols; bx++) {
      const bi = by * gridCols + bx;
      const my = blockBrightness[bi];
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
        const contrast = neighborAvg > 5 ? (my - neighborAvg) / neighborAvg : (my - neighborAvg) / 5;
        localContrast[bi] = contrast;
        if (contrast > maxLocalContrast) maxLocalContrast = contrast;
        if (contrast > 0.30) {
          contrastBlockCount++;
          if (bx < minBX) minBX = bx;
          if (bx > maxBX) maxBX = bx;
          if (by < minBY) minBY = by;
          if (by > maxBY) maxBY = by;
        }
      }
    }
  }

  if (contrastBlockCount === 0) return false;

  const bboxW = maxBX - minBX + 1;
  const bboxH = maxBY - minBY + 1;
  const rectArea = bboxW * bboxH;
  const fillRatio = contrastBlockCount / rectArea;
  const isRectangular = fillRatio > 0.40 && bboxW >= 2 && bboxH >= 2;
  const brightRatio = contrastBlockCount / (gridCols * gridRows);

  // A phone screen: bright, rectangular, covers at least 4% of the frame,
  // and has high local contrast against its surroundings.
  return isRectangular && brightRatio > 0.04 && maxLocalContrast > 0.40;
}
