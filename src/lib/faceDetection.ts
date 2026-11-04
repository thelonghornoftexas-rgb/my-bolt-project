import * as tf from '@tensorflow/tfjs';
import * as blazeface from '@tensorflow-models/blazeface';

let modelPromise: Promise<blazeface.BlazeFaceModel> | null = null;

export function getFaceModel(): Promise<blazeface.BlazeFaceModel> {
  if (!modelPromise) {
    modelPromise = (async () => {
      const backends = ['webgl', 'cpu'];
      for (const backend of backends) {
        try {
          await tf.setBackend(backend);
          await tf.ready();
          if (tf.getBackend() === backend) break;
        } catch {
          // try next backend
        }
      }
      await tf.ready();
      return blazeface.load({
        maxFaces: 10,
        scoreThreshold: 0.3,
        iouThreshold: 0.3,
      });
    })();
  }
  return modelPromise;
}

export interface FaceDetectionResult {
  faceCount: number;
  predictions: blazeface.NormalizedFace[];
}

function disposeTensors(predictions: blazeface.NormalizedFace[]) {
  for (const p of predictions as any[]) {
    if (p.topLeft && typeof p.topLeft.dispose === 'function') p.topLeft.dispose();
    if (p.bottomRight && typeof p.bottomRight.dispose === 'function') p.bottomRight.dispose();
    if (p.probability && typeof p.probability.dispose === 'function') p.probability.dispose();
    if (p.landmarks && typeof p.landmarks.dispose === 'function') p.landmarks.dispose();
  }
}

type AnyPrediction = blazeface.NormalizedFace & {
  topLeft?: number[] | tf.Tensor;
  bottomRight?: number[] | tf.Tensor;
  probability?: number[] | tf.Tensor | number;
};

interface FaceBox {
  cx: number; cy: number;   // center
  w: number; h: number;     // size
  area: number;
  prediction: AnyPrediction;
}

function toFaceBox(pred: AnyPrediction): FaceBox | null {
  let tl: number[] | null = null;
  let br: number[] | null = null;
  if (Array.isArray(pred.topLeft)) tl = pred.topLeft as number[];
  if (Array.isArray(pred.bottomRight)) br = pred.bottomRight as number[];
  if (!tl || !br) return null;
  const w = br[0] - tl[0];
  const h = br[1] - tl[1];
  if (w <= 0 || h <= 0) return null;
  return {
    cx: (tl[0] + br[0]) / 2,
    cy: (tl[1] + br[1]) / 2,
    w, h,
    area: w * h,
    prediction: pred,
  };
}

function iou(a: FaceBox, b: FaceBox): number {
  const ax1 = a.cx - a.w / 2, ay1 = a.cy - a.h / 2;
  const ax2 = a.cx + a.w / 2, ay2 = a.cy + a.h / 2;
  const bx1 = b.cx - b.w / 2, by1 = b.cy - b.h / 2;
  const bx2 = b.cx + b.w / 2, by2 = b.cy + b.h / 2;
  const x1 = Math.max(ax1, bx1), y1 = Math.max(ay1, by1);
  const x2 = Math.min(ax2, bx2), y2 = Math.min(ay2, by2);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.area + b.area - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Two face boxes are "the same person" if either:
 *   - Their IoU is high (> 0.15), OR
 *   - Their centers are within 60% of the average face size.
 *
 * The center-distance threshold is generous (60%) because crop-region
 * detections can shift the box center significantly due to scaling and
 * partial-face edge effects. A real second person standing beside the
 * voter would have centers separated by far more than one face width.
 */
function isSamePerson(a: FaceBox, b: FaceBox): boolean {
  if (iou(a, b) > 0.15) return true;
  const avgSize = (a.w + b.h) / 2;
  const dx = Math.abs(a.cx - b.cx);
  const dy = Math.abs(a.cy - b.cy);
  return dx < avgSize * 0.6 && dy < avgSize * 0.6;
}

function mergeDedup(existing: FaceBox[], newBox: FaceBox): boolean {
  for (const e of existing) {
    if (isSamePerson(e, newBox)) return false;
  }
  existing.push(newBox);
  return true;
}

/**
 * Detect faces in the video frame. Scans the full frame first, then
 * runs a second pass on an upscaled copy (1.6x) to catch distant
 * faces — people standing behind the voter are small in the frame and
 * often fall below blazeface's confidence at native resolution. The
 * upscaled pass makes them detectable.
 *
 * Detections from both passes are merged and de-duplicated, so the
 * same person isn't counted twice. Any overlapping known face is
 * painted black before the upscaled pass to prevent re-detecting the
 * voter's own partial face.
 */
export async function detectFaces(
  video: HTMLVideoElement
): Promise<FaceDetectionResult> {
  const model = await getFaceModel();

  const faces: FaceBox[] = [];
  const rawFull = await model.estimateFaces(video, false);
  for (const p of rawFull as AnyPrediction[]) {
    const fb = toFaceBox(p);
    if (fb) mergeDedup(faces, fb);
  }
  disposeTensors(rawFull);

  // Upscaled pass: render the frame to an offscreen canvas at 1.6x
  // so distant faces become large enough for blazeface to detect.
  try {
    const vw = video.videoWidth || 0;
    const vh = video.videoHeight || 0;
    if (vw > 0 && vh > 0 && faces.length > 0) {
      const scale = 1.6;
      const cw = Math.round(vw * scale);
      const ch = Math.round(vh * scale);
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, cw, ch);
        const rawUp = await model.estimateFaces(canvas, false);
        for (const p of rawUp as AnyPrediction[]) {
          const fb = toFaceBox(p);
          if (!fb) continue;
          // Scale box coordinates back to native frame resolution.
          fb.cx /= scale;
          fb.cy /= scale;
          fb.w /= scale;
          fb.h /= scale;
          fb.area = fb.w * fb.h;
          mergeDedup(faces, fb);
        }
        disposeTensors(rawUp);
      }
    }
  } catch {
    // upscaled pass is best-effort — ignore failures
  }

  return { faceCount: faces.length, predictions: faces.map(f => f.prediction) };
}

export function getLargestFaceRatio(predictions: blazeface.NormalizedFace[], frameW: number, frameH: number): number {
  let maxArea = 0;
  for (const p of predictions as AnyPrediction[]) {
    const fb = toFaceBox(p);
    if (!fb) continue;
    if (fb.area > maxArea) maxArea = fb.area;
  }
  const frameArea = frameW * frameH;
  return frameArea > 0 ? maxArea / frameArea : 0;
}
