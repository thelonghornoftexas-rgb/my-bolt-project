// Gaze Tracking — detects when the voter turns their head away from the
// screen, which could indicate they're reading from a secondary phone
// positioned to the side.
//
// BlazeFace provides 6 landmarks: [right_eye, left_eye, nose, mouth,
// right_ear, left_ear]. We can't track pupil direction with just points,
// but we CAN detect head turn/tilt reliably using the geometric
// relationship between the nose and the two eyes:
//
//  - When looking straight: the nose is centered between the eyes and
//    the distances from nose-to-each-eye are roughly equal.
//  - When the head turns right: the nose shifts toward the left eye
//    (in image space) and the nose-to-eye distance ratio becomes
//    unbalanced.
//  - When the head tilts down: the nose moves up relative to the eyes
//    (we see more forehead) and the vertical nose-to-eye offset shrinks.
//  - When the head turns far enough: the inter-eye distance collapses
//    relative to face width — a strong "turned away" signal.

export interface GazeResult {
  lookingAway: boolean;
  direction: 'left' | 'right' | 'up' | 'down' | 'center';
  confidence: number;
  reason: string;
}

export function estimateGaze(prediction: {
  topLeft: number[];
  bottomRight: number[];
  landmarks?: number[][];
}): GazeResult {
  const tl = prediction.topLeft;
  const br = prediction.bottomRight;
  if (!tl || !br || tl.length < 2 || br.length < 2) {
    return { lookingAway: false, direction: 'center', confidence: 0, reason: 'No face box' };
  }

  const faceW = br[0] - tl[0];
  const faceH = br[1] - tl[1];
  if (faceW < 10 || faceH < 10) {
    return { lookingAway: false, direction: 'center', confidence: 0, reason: 'Face too small' };
  }

  const landmarks = prediction.landmarks;
  if (!landmarks || landmarks.length < 3) {
    return { lookingAway: false, direction: 'center', confidence: 0, reason: 'No landmarks' };
  }

  // BlazeFace: [right_eye, left_eye, nose, mouth, right_ear, left_ear]
  // In a non-mirrored image, rightEye is on the LEFT side, leftEye on the RIGHT.
  const rightEye = landmarks[0];
  const leftEye = landmarks[1];
  const nose = landmarks[2];

  if (!rightEye || !leftEye || !nose) {
    return { lookingAway: false, direction: 'center', confidence: 0, reason: 'Missing eye/nose landmarks' };
  }

  // Inter-eye vector and distance
  const eyeDx = leftEye[0] - rightEye[0];
  const eyeDy = leftEye[1] - rightEye[1];
  const interEyeDist = Math.sqrt(eyeDx * eyeDx + eyeDy * eyeDy);

  // If eyes are extremely close together, the head is turned very far away
  if (interEyeDist < 5) {
    return { lookingAway: true, direction: 'center', confidence: 95, reason: 'Face turned away — eyes not visible' };
  }

  // Unit vectors along the eye axis and its perpendicular
  const ux = eyeDx / interEyeDist;
  const uy = eyeDy / interEyeDist;
  // Perpendicular points "downward" in face space (from eyes toward nose)
  const px = -uy;
  const py = ux;

  // Nose position relative to eye midpoint
  const eyeMidX = (rightEye[0] + leftEye[0]) / 2;
  const eyeMidY = (rightEye[1] + leftEye[1]) / 2;
  const ndx = nose[0] - eyeMidX;
  const ndy = nose[1] - eyeMidY;

  // Project nose onto eye axis (horizontal in face space) and perpendicular (vertical)
  const noseHorizontal = (ndx * ux + ndy * uy) / interEyeDist;
  const noseVertical = (ndx * px + ndy * py) / interEyeDist;

  // Distance from nose to each eye — used for ratio imbalance detection
  const distNoseRight = Math.hypot(nose[0] - rightEye[0], nose[1] - rightEye[1]);
  const distNoseLeft = Math.hypot(nose[0] - leftEye[0], nose[1] - leftEye[1]);
  const noseEyeRatio = distNoseRight / Math.max(distNoseLeft, 0.01);
  // When straight: ratio ≈ 1.0. When turned: deviates significantly.
  const ratioImbalance = Math.max(noseEyeRatio, 1 / Math.max(noseEyeRatio, 0.01));

  // Inter-eye distance as fraction of face width.
  // Straight: ~0.42-0.55. Turned: shrinks as eyes compress together.
  const eyeFaceRatio = interEyeDist / faceW;

  // ── Score each axis ──
  // Horizontal: combine nose offset, ratio imbalance, and eye compression.
  // Thresholds are widened because phone front cameras (especially wide-angle)
  // distort face geometry — the nose appears closer to eyes, and distances
  // compress, which would cause false "looking away" detections with tighter
  // thresholds calibrated for desktop webcams.
  const hScore = Math.max(
    Math.abs(noseHorizontal) / 0.25,
    (ratioImbalance - 1) / 0.50,
    eyeFaceRatio < 0.25 ? (0.25 - eyeFaceRatio) / 0.10 : 0,
  );

  // Vertical: expected nose position is ~0.45 below eyes when straight.
  // Widened from 0.18 to 0.25 for phone camera distortion.
  const expectedVertical = 0.45;
  const vDeviation = noseVertical - expectedVertical;
  const vScore = Math.abs(vDeviation) / 0.25;

  let direction: GazeResult['direction'] = 'center';
  let lookingAway = false;
  let confidence = 0;

  if (hScore > 1 && hScore >= vScore) {
    // noseHorizontal > 0 → nose shifted toward leftEye (right side of image)
    // → person turned their head to their RIGHT
    direction = noseHorizontal > 0 ? 'right' : 'left';
    lookingAway = true;
    confidence = Math.min(100, hScore * 40);
  } else if (vScore > 1) {
    // vDeviation < 0 → nose moved up toward eyes → looking down
    // vDeviation > 0 → nose moved further below eyes → looking up
    direction = vDeviation < 0 ? 'down' : 'up';
    lookingAway = true;
    confidence = Math.min(100, vScore * 40);
  }

  return {
    lookingAway,
    direction,
    confidence,
    reason: lookingAway
      ? `Looking ${direction} (${confidence.toFixed(0)}%)`
      : 'Eyes on screen',
  };
}

// Accumulator that tracks sustained gaze-away over multiple frames.
// Tolerates brief 1-frame glances back to center without resetting,
// so momentary model jitter doesn't clear the counter.
export class GazeAccumulator {
  private awayCount = 0;
  private centerCount = 0;
  private readonly threshold: number;
  private readonly tolerance: number;

  constructor(threshold = 5, tolerance = 1) {
    this.threshold = threshold;
    this.tolerance = tolerance;
  }

  update(result: GazeResult): { sustained: boolean; count: number } {
    if (result.lookingAway) {
      this.awayCount++;
      this.centerCount = 0;
    } else {
      this.centerCount++;
      if (this.centerCount > this.tolerance) {
        this.awayCount = 0;
      }
    }
    return { sustained: this.awayCount >= this.threshold, count: this.awayCount };
  }

  reset() {
    this.awayCount = 0;
    this.centerCount = 0;
  }
}
