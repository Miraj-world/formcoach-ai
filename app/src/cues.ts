import type { FaultDef } from './exercises/types';
import type { RepResult } from './session';

export type CueKind = 'fault' | 'good' | 'one_more' | 'set_done';

export interface Cue {
  text: string;
  kind: CueKind;
}

export interface CueOptions {
  /** Minimum gap between spoken cues, ms. */
  minGapMs: number;
  /** Say "Good rep!" on every Nth clean rep. */
  goodEvery: number;
  /** Target reps for the set; enables "One more!". 0 = no target. */
  targetReps: number;
}

export const DEFAULT_CUE_OPTIONS: CueOptions = { minGapMs: 2500, goodEvery: 3, targetReps: 0 };

/**
 * Decides what (if anything) to say after each rep. Pure logic: it returns a cue and the caller
 * speaks it, which keeps it testable.
 *
 * Rules (from the project brief):
 * - at most one cue per `minGapMs`
 * - never the same cue twice in a row, unless that fault has persisted for 2+ reps since it was
 *   last said
 * - priority: safety > depth/range > tempo > encouragement
 * - "Good rep!" on every Nth clean rep, "One more!" one rep before the target, "Nice set!" at the end
 */
export class CueEngine {
  private lastSpokenAt = -Infinity;
  private lastText: string | null = null;
  /** For the last spoken fault cue: how many reps in a row it has been present since. */
  private persistSinceSpoken = 0;
  private cleanStreak = 0;

  constructor(
    private faults: Record<string, FaultDef>,
    private opts: CueOptions = DEFAULT_CUE_OPTIONS,
  ) {}

  setTarget(targetReps: number): void {
    this.opts = { ...this.opts, targetReps };
  }

  onRep(rep: RepResult, nowMs: number): Cue | null {
    const candidate = this.pick(rep);
    if (!candidate) return null;
    if (nowMs - this.lastSpokenAt < this.opts.minGapMs) return null;
    return this.say(candidate, nowMs);
  }

  /** End-of-set cue; ignores the rate limit. */
  onSetEnd(nowMs: number): Cue {
    return this.say({ text: 'Nice set!', kind: 'set_done' }, nowMs);
  }

  private pick(rep: RepResult): Cue | null {
    const top = rep.faults
      .map((id) => this.faults[id])
      .filter((f): f is FaultDef => !!f)
      .sort((a, b) => b.priority - a.priority)[0];

    // Track how long the last spoken fault cue has persisted.
    const lastFault = Object.values(this.faults).find((f) => f.cue === this.lastText);
    if (lastFault) {
      this.persistSinceSpoken = rep.faults.includes(lastFault.id) ? this.persistSinceSpoken + 1 : 0;
    }

    if (top) {
      this.cleanStreak = 0;
      if (top.cue === this.lastText && this.persistSinceSpoken < 2) return null;
      return { text: top.cue, kind: 'fault' };
    }

    if (rep.type !== 'rep') return null;
    this.cleanStreak++;
    const { targetReps } = this.opts;
    if (targetReps > 1 && rep.number === targetReps - 1) return { text: 'One more!', kind: 'one_more' };
    if (this.cleanStreak % this.opts.goodEvery === 0) return { text: 'Good rep!', kind: 'good' };
    return null;
  }

  private say(cue: Cue, nowMs: number): Cue {
    this.lastSpokenAt = nowMs;
    this.lastText = cue.text;
    this.persistSinceSpoken = 0;
    return cue;
  }

  reset(): void {
    this.lastSpokenAt = -Infinity;
    this.lastText = null;
    this.persistSinceSpoken = 0;
    this.cleanStreak = 0;
  }
}
