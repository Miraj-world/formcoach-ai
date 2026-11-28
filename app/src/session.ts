import type { Exercise } from './exercises/types';
import { pickSide, toPixels } from './geometry';
import type { Landmarks, Side } from './landmarks';
import { RepCounter, type RepPhase } from './reps';
import { LandmarkSmoother } from './smoothing';

/** One frame of unsmoothed MediaPipe output, as saved for training. */
export interface RawFrame {
  /** ms, same clock as the session's timestamps. */
  t: number;
  /** Normalized landmarks straight from the pose model (no smoothing). */
  lm: Landmarks;
}

export interface RepResult {
  /** 1-based rep number; 0 for partial reps (not counted). */
  number: number;
  type: 'rep' | 'partial';
  faults: string[];
  good: boolean;
  startTime: number;
  endTime: number;
  minMetric: number;
  /** Raw pose frames from the rep's start to its end. */
  frames: RawFrame[];
}

export interface FrameResult {
  /** Smoothed landmarks, normalized 0..1 (for drawing). */
  landmarks: Landmarks;
  side: Side;
  metric: number | null;
  phase: RepPhase;
  debug: Record<string, number>;
  rep: RepResult | null;
}

/**
 * The analysis pipeline shared by live and video modes:
 * landmarks → smoothing → features → rep state machine → per-rep fault check.
 */
export class Session<F = unknown> {
  private smoother = new LandmarkSmoother();
  private counter: RepCounter<F>;
  readonly reps: RepResult[] = [];
  side: Side | null = null;
  private sideVotes = { left: 0, right: 0 };
  /** Recent raw frames; reps copy their slice out of this. */
  private buffer: RawFrame[] = [];
  private static readonly BUFFER_MS = 30_000;
  /** Pixel size of the frames, recorded with saved data. */
  frameSize = { width: 0, height: 0 };

  constructor(readonly exercise: Exercise<F>) {
    this.counter = new RepCounter<F>(exercise.thresholds);
  }

  get count(): number {
    return this.reps.filter((r) => r.type === 'rep').length;
  }

  get goodCount(): number {
    return this.reps.filter((r) => r.type === 'rep' && r.good).length;
  }

  process(raw: Landmarks, width: number, height: number, tMs: number): FrameResult {
    this.frameSize = { width, height };
    this.buffer.push({ t: tMs, lm: raw });
    while (this.buffer.length && this.buffer[0].t < tMs - Session.BUFFER_MS) this.buffer.shift();
    const smoothed = this.smoother.smooth(raw, tMs);
    const side = this.chooseSide(smoothed);
    const px = toPixels(smoothed, width, height);
    const features = this.exercise.features(px, side);

    let rep: RepResult | null = null;
    let metric: number | null = null;
    let debug: Record<string, number> = {};
    if (features) {
      metric = this.exercise.metric(features);
      debug = this.exercise.debug(features);
      const ev = this.counter.update(tMs, metric, features);
      if (ev) {
        const faults =
          ev.type === 'rep'
            ? this.exercise.evaluate(ev)
            : this.exercise.partialFault
              ? [this.exercise.partialFault]
              : [];
        rep = {
          number: ev.type === 'rep' ? this.count + 1 : 0,
          type: ev.type,
          faults,
          good: ev.type === 'rep' && faults.length === 0,
          startTime: ev.startTime,
          endTime: ev.endTime,
          minMetric: ev.minMetric,
          frames: this.buffer.filter((f) => f.t >= ev.startTime && f.t <= ev.endTime),
        };
        this.reps.push(rep);
      }
    }
    return { landmarks: smoothed, side, metric, phase: this.counter.phase, debug, rep };
  }

  /**
   * Locks onto the side facing the camera once it is clear, so the analysis does not flip
   * between left and right mid-set.
   */
  private chooseSide(lm: Landmarks): Side {
    if (this.side) return this.side;
    const s = pickSide(lm);
    this.sideVotes[s]++;
    if (this.sideVotes[s] >= 15) this.side = s;
    return s;
  }

  /** Most frequent fault across counted reps and partials, or null. */
  mostCommonFault(): string | null {
    const counts = new Map<string, number>();
    for (const r of this.reps) for (const f of r.faults) counts.set(f, (counts.get(f) ?? 0) + 1);
    let best: string | null = null;
    let n = 0;
    for (const [f, c] of counts) if (c > n) [best, n] = [f, c];
    return best;
  }
}
