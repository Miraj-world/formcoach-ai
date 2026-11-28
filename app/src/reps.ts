/**
 * Generic rep state machine with hysteresis.
 *
 * Works on one scalar "metric" per frame that starts HIGH at the rest position and goes LOW at the
 * working end of the rep (e.g. squat knee angle: ~175° standing, ~85° at the bottom; curl elbow
 * angle: ~170° arm straight, ~40° fully curled).
 *
 *   top ──(metric < attempt)──► moving ──(metric < bottom)──► bottom
 *    ▲                            │                              │
 *    └──(metric > top) partial ◄──┘     rep ◄──(metric > top)────┘
 *
 * Incomplete return: if, from the bottom, the metric rises past `attempt` but turns back down
 * below `bottom` without ever passing `top`, that is still a rep (with `fullReturn: false`), and
 * the next rep starts from the turning point. Without this, someone who never fully straightens
 * their arms would get one endless rep.
 *
 * A threshold must be crossed for `confirmFrames` frames in a row before the state changes, which
 * stops landmark jitter near a threshold from counting extra reps.
 */

export type RepPhase = 'top' | 'moving' | 'bottom';

export interface RepThresholds {
  /** Metric above this = back at the rest/top position. */
  top: number;
  /** Metric below this = reached the working end of the rep. */
  bottom: number;
  /** Metric below this = the user has started a rep (used to detect partial reps). */
  attempt: number;
  /** Consecutive frames needed to confirm a threshold crossing. */
  confirmFrames: number;
}

export interface RepSample<F> {
  t: number;
  metric: number;
  features: F;
}

export interface RepEvent<F> {
  type: 'rep' | 'partial';
  startTime: number;
  endTime: number;
  /** Lowest metric reached during the rep. */
  minMetric: number;
  /** False when the rep ended by turning back down before reaching the top position. */
  fullReturn: boolean;
  /** Every sample from leaving the top position to returning to it. */
  samples: RepSample<F>[];
}

type Target = RepPhase | 'rebottom';

export class RepCounter<F> {
  phase: RepPhase = 'top';
  private pending: { target: Target; count: number } | null = null;
  private samples: RepSample<F>[] = [];
  /** Recent samples at the top, so a rep's recording includes its standing start. */
  private topBuffer: RepSample<F>[] = [];
  private static readonly TOP_BUFFER = 5;
  private started = false;
  /** Index in `samples` where the current bottom phase began. */
  private bottomStart = 0;

  constructor(private cfg: RepThresholds) {}

  /** Feed one frame. Returns an event when a rep (or partial rep) ends. */
  update(t: number, metric: number, features: F): RepEvent<F> | null {
    if (!Number.isFinite(metric)) return null;
    const sample = { t, metric, features };

    // Wait until we first see the user at the top position before counting anything.
    if (!this.started) {
      if (metric > this.cfg.top) this.started = true;
      else return null;
    }

    const target = this.nextTarget(metric);
    let event: RepEvent<F> | null = null;

    if (target) {
      if (this.pending?.target === target) this.pending.count++;
      else this.pending = { target, count: 1 };
      if (this.pending.count >= this.cfg.confirmFrames) {
        event = this.transition(target);
        this.pending = null;
      }
    } else {
      this.pending = null;
    }

    if (event?.fullReturn) {
      // The frame that confirmed the return to the top belongs to the finished rep.
      event.samples.push(sample);
      event.endTime = t;
      this.topBuffer = [sample];
    } else if (this.phase === 'top') {
      this.topBuffer.push(sample);
      if (this.topBuffer.length > RepCounter.TOP_BUFFER) this.topBuffer.shift();
    } else {
      this.samples.push(sample);
    }
    return event;
  }

  private nextTarget(m: number): Target | null {
    const { top, bottom, attempt } = this.cfg;
    switch (this.phase) {
      case 'top':
        if (m < bottom) return 'bottom';
        if (m < attempt) return 'moving';
        return null;
      case 'moving':
        if (m < bottom) return 'bottom';
        if (m > top) return 'top';
        return null;
      case 'bottom': {
        if (m > top) return 'top';
        if (m < bottom && this.longestRunAboveAttempt() >= this.cfg.confirmFrames) return 'rebottom';
        return null;
      }
    }
  }

  /** Longest run of consecutive samples above `attempt` since the bottom phase began. */
  private longestRunAboveAttempt(): number {
    let best = 0;
    let run = 0;
    for (let i = this.bottomStart; i < this.samples.length; i++) {
      run = this.samples[i].metric > this.cfg.attempt ? run + 1 : 0;
      best = Math.max(best, run);
    }
    return best;
  }

  private transition(to: Target): RepEvent<F> | null {
    const from = this.phase;

    if (to === 'rebottom') {
      // Split at the highest point between the two bottoms: before it is the finished rep,
      // after it is the start of the next one.
      let peakIdx = this.bottomStart;
      for (let i = this.bottomStart; i < this.samples.length; i++) {
        if (this.samples[i].metric > this.samples[peakIdx].metric) peakIdx = i;
      }
      const done = this.samples.slice(0, peakIdx + 1);
      this.samples = this.samples.slice(peakIdx);
      this.bottomStart = this.samples.length; // the current sample is pushed next
      return this.makeEvent('rep', done, false);
    }

    this.phase = to;
    if (to === 'bottom') this.bottomStart = this.samples.length;
    if (from === 'top') {
      // Starting a rep: begin recording with the standing frames just before it.
      this.samples = [...this.topBuffer];
      this.topBuffer = [];
      if (to === 'bottom') this.bottomStart = this.samples.length;
      return null;
    }
    if (to === 'top') {
      const samples = this.samples;
      this.samples = [];
      return this.makeEvent(from === 'bottom' ? 'rep' : 'partial', samples, true);
    }
    return null;
  }

  private makeEvent(type: 'rep' | 'partial', samples: RepSample<F>[], fullReturn: boolean): RepEvent<F> {
    return {
      type,
      startTime: samples[0]?.t ?? 0,
      endTime: samples[samples.length - 1]?.t ?? 0,
      minMetric: Math.min(...samples.map((s) => s.metric)),
      fullReturn,
      samples,
    };
  }

  reset(): void {
    this.phase = 'top';
    this.pending = null;
    this.samples = [];
    this.topBuffer = [];
    this.started = false;
    this.bottomStart = 0;
  }
}
