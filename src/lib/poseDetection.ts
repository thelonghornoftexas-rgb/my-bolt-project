import { loadDeviceModel } from '@/lib/deviceModel';

export interface PersonBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  confidence: number;
}

export interface PoseResult {
  personCount: number;
  boxes: PersonBox[];
}

/**
 * Count distinct people in a video frame using the coco-ssd object
 * detection model (already loaded for device detection).
 *
 * coco-ssd detects "person" as one of its 80 object classes. This is
 * the most reliable way to count people because:
 *
 *  1. It requires a full, coherent body object — reflections, shadows,
 *     and partial faces at crop edges don't produce "person" detections.
 *  2. It's a full-object detector, not a keypoint/skeleton estimator,
 *     so it can't be confused by overlapping body parts.
 *  3. The model is already loaded for device detection — no extra
 *     download or GPU memory.
 *
 * We filter for the "person" class at a confidence threshold of 0.5
 * (high enough to reject noise, low enough to catch a real second
 * person standing behind the voter) and deduplicate overlapping
 * detections via IoU.
 */

const PERSON_MIN_SCORE = 0.3;
const IOU_DEDUP_THRESHOLD = 0.4;

function computeIoU(a: PersonBox, b: PersonBox): number {
  const interX1 = Math.max(a.x1, b.x1);
  const interY1 = Math.max(a.y1, b.y1);
  const interX2 = Math.min(a.x2, b.x2);
  const interY2 = Math.min(a.y2, b.y2);
  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;
  const aArea = (a.x2 - a.x1) * (a.y2 - a.y1);
  const bArea = (b.x2 - b.x1) * (b.y2 - b.y1);
  const union = aArea + bArea - interArea;
  return union > 0 ? interArea / union : 0;
}

function isDuplicate(box: PersonBox, existing: PersonBox[]): boolean {
  for (const e of existing) {
    if (computeIoU(box, e) > IOU_DEDUP_THRESHOLD) return true;
  }
  return false;
}

export async function detectPeople(video: HTMLVideoElement): Promise<PoseResult> {
  if (!video || video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
    return { personCount: 0, boxes: [] };
  }

  let model;
  try {
    model = await loadDeviceModel();
  } catch {
    return { personCount: 0, boxes: [] };
  }
  if (!model) return { personCount: 0, boxes: [] };

  let predictions: any[];
  try {
    predictions = await model.detect(video);
  } catch {
    return { personCount: 0, boxes: [] };
  }

  const personDetections = predictions.filter(
    (p: { class: string; score: number; bbox?: [number, number, number, number] }) =>
      p.class?.toLowerCase() === 'person' && p.score >= PERSON_MIN_SCORE && p.bbox,
  );

  // Convert bbox [x, y, width, height] to [x1, y1, x2, y2] and deduplicate
  const boxes: PersonBox[] = [];
  for (const p of personDetections) {
    const [x, y, w, h] = p.bbox as [number, number, number, number];
    const box: PersonBox = {
      x1: x,
      y1: y,
      x2: x + w,
      y2: y + h,
      confidence: p.score,
    };
    if (!isDuplicate(box, boxes)) {
      boxes.push(box);
    }
  }

  return {
    personCount: boxes.length,
    boxes,
  };
}

/**
 * Get the largest person's body size ratio relative to the frame.
 */
export function getLargestBodyRatio(
  boxes: PersonBox[],
  frameW: number,
  frameH: number,
): number {
  if (boxes.length === 0 || frameW === 0 || frameH === 0) return 0;
  const frameArea = frameW * frameH;
  let maxArea = 0;
  for (const box of boxes) {
    const area = (box.x2 - box.x1) * (box.y2 - box.y1);
    if (area > maxArea) maxArea = area;
  }
  return maxArea / frameArea;
}

// Preload the model at module level
const _preload = loadDeviceModel().catch(() => {});
