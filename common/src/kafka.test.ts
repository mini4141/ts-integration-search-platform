import { describe, expect, it } from 'vitest';
import { computeLag } from './kafka.js';

describe('computeLag', () => {
  it('sums latest minus committed offsets, counting uncommitted partitions from the low watermark', () => {
    const ends = [{ partition: 0, high: '100', low: '0' }, { partition: 1, high: '50', low: '10' }, { partition: 2, high: '5', low: '0' }];
    const committed = [{ partition: 0, offset: '90' }, { partition: 1, offset: '-1' }, { partition: 2, offset: '5' }];
    expect(computeLag(ends, committed)).toBe(10 + 40 + 0);
  });
});
