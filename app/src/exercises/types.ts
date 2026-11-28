import type { Joint, Landmarks, Side } from '../landmarks';
import type { RepEvent, RepThresholds } from '../reps';

export interface FaultDef {
  id: string;
  /** Short label shown on screen, e.g. "Too shallow". */
  label: string;
  /** Spoken cue, at most 5 words. */
  cue: string;
  /** Higher wins. Safety (back, knees) 40+, depth/range 30+, tempo 20+. */
  priority: number;
}

/** Plug-in interface every exercise implements. F = the per-frame features the exercise needs. */
export interface Exercise<F = unknown> {
  id: string;
  name: string;
  /** Where to put the phone and how to stand. Shown on the setup screen. */
  setupHints: string[];
  /** Joints (on the side facing the camera) that must be in frame before starting. */
  requiredJoints: Joint[];
  thresholds: RepThresholds;
  /** Label for the rep metric in the debug panel, e.g. "knee°". */
  metricLabel: string;
  /** Computes features from pixel-space landmarks; null if key joints are not visible. */
  features(px: Landmarks, side: Side): F | null;
  /** The scalar the rep counter runs on. Starts high at rest, goes low at the working end. */
  metric(f: F): number;
  /** Values shown live in the debug panel. */
  debug(f: F): Record<string, number>;
  /** Fault ids found in a completed rep. Empty = good rep. */
  evaluate(rep: RepEvent<F>): string[];
  /** Fault reported for a rep that started but never reached the bottom threshold. */
  partialFault?: string;
  faults: Record<string, FaultDef>;
}
