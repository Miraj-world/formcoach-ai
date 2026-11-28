import { describe, expect, it } from 'vitest';
import { angleDeg, angleFromVertical, pickSide, toPixels } from '../src/geometry';
import { idx, type Joint } from '../src/landmarks';
import { H, squatPose, W } from './fixtures';

describe('angleDeg', () => {
  it('measures a right angle', () => {
    expect(angleDeg({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90);
  });
  it('measures a straight line as 180', () => {
    expect(angleDeg({ x: -1, y: 0 }, { x: 0, y: 0 }, { x: 2, y: 0 })).toBeCloseTo(180);
  });
  it('returns NaN for a zero-length segment', () => {
    expect(angleDeg({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeNaN();
  });
});

describe('angleFromVertical', () => {
  it('is 0 when upright, 45 when diagonal, 90 when horizontal', () => {
    expect(angleFromVertical({ x: 0, y: -1 }, { x: 0, y: 0 })).toBeCloseTo(0);
    expect(angleFromVertical({ x: 1, y: -1 }, { x: 0, y: 0 })).toBeCloseTo(45);
    expect(angleFromVertical({ x: -1, y: 0 }, { x: 0, y: 0 })).toBeCloseTo(90);
  });
});

describe('fixture pose', () => {
  it('has the requested knee angle and lean in pixel space', () => {
    const px = toPixels(squatPose({ kneeAngle: 95, lean: 40 }), W, H);
    const a = (j: Joint) => px[idx('left', j)];
    expect(angleDeg(a('hip'), a('knee'), a('ankle'))).toBeCloseTo(95, 3);
    expect(angleFromVertical(a('shoulder'), a('hip'))).toBeCloseTo(40, 3);
  });
  it('picks the more visible side', () => {
    expect(pickSide(squatPose({ kneeAngle: 170 }))).toBe('left');
  });
});
