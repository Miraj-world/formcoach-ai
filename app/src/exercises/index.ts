import { curl } from './curl';
import { pushup } from './pushup';
import { squat } from './squat';
import type { Exercise } from './types';

export interface ExerciseEntry {
  id: string;
  name: string;
  icon: string;
  /** Null = coming soon. */
  exercise: Exercise<any> | null;
}

export const EXERCISES: ExerciseEntry[] = [
  { id: 'squat', name: 'Squat', icon: '🏋️', exercise: squat },
  { id: 'pushup', name: 'Push-up', icon: '💪', exercise: pushup },
  { id: 'curl', name: 'Bicep curl', icon: '🦾', exercise: curl },
];

export function getExercise(id: string): Exercise<any> | null {
  return EXERCISES.find((e) => e.id === id)?.exercise ?? null;
}
