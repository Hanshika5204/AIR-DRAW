// One Euro Filter — the gold standard for real-time signal smoothing.
// Reduces jitter when still, stays responsive when moving fast.
// Paper: https://cristal.univ-lille.fr/~casiez/1euro/

class LowPassFilter {
  constructor(alpha) {
    this.alpha = alpha;
    this.initialized = false;
    this.hatPrev = 0;
  }

  filter(value) {
    if (!this.initialized) {
      this.initialized = true;
      this.hatPrev = value;
      return value;
    }
    const hatCurr = this.alpha * value + (1 - this.alpha) * this.hatPrev;
    this.hatPrev = hatCurr;
    return hatCurr;
  }

  setAlpha(alpha) {
    this.alpha = Math.max(0, Math.min(1, alpha));
  }

  reset() {
    this.initialized = false;
  }
}

export class OneEuroFilter {
  /**
   * @param {number} freq    - Data frequency (Hz), e.g. 30 for 30fps
   * @param {number} minCutoff - Minimum cutoff frequency (lower = more smoothing when slow)
   * @param {number} beta      - Speed coefficient (higher = less lag when moving fast)
   * @param {number} dCutoff   - Derivative cutoff frequency
   */
  constructor(freq = 30, minCutoff = 1.0, beta = 0.007, dCutoff = 1.0) {
    this.freq = freq;
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xFilter = new LowPassFilter(this._alpha(this.minCutoff));
    this.dxFilter = new LowPassFilter(this._alpha(this.dCutoff));
    this.lastTime = null;
    this.prevFiltered = null;
  }

  _alpha(cutoff) {
    const te = 1.0 / this.freq;
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / te);
  }

  filter(value, timestamp) {
    // Update frequency estimate from real timestamps
    if (this.lastTime !== null && timestamp !== undefined) {
      const dt = (timestamp - this.lastTime) / 1000; // ms → s
      if (dt > 0) {
        this.freq = 1.0 / dt;
      }
    }
    this.lastTime = timestamp;

    // Compute derivative
    const dx = this.prevFiltered !== null
      ? (value - this.prevFiltered) * this.freq
      : 0;
    this.dxFilter.setAlpha(this._alpha(this.dCutoff));
    const edx = this.dxFilter.filter(dx);

    // Adaptive cutoff based on speed
    const cutoff = this.minCutoff + this.beta * Math.abs(edx);
    this.xFilter.setAlpha(this._alpha(cutoff));
    const filtered = this.xFilter.filter(value);

    this.prevFiltered = filtered;
    return filtered;
  }

  reset() {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
    this.prevFiltered = null;
  }
}

/**
 * Create a pair of filters for (x, y) coordinates.
 * Tuned defaults for hand tracking at ~30fps webcam.
 */
export function createPointFilter(freq = 30, minCutoff = 1.5, beta = 0.01) {
  return {
    x: new OneEuroFilter(freq, minCutoff, beta),
    y: new OneEuroFilter(freq, minCutoff, beta),
    filter(rawX, rawY, timestamp) {
      return {
        x: this.x.filter(rawX, timestamp),
        y: this.y.filter(rawY, timestamp),
      };
    },
    reset() {
      this.x.reset();
      this.y.reset();
    },
  };
}
