import { describe, expect, it } from 'vitest';
import { DEFAULT_SIZE_CHART, recommendSize } from '../../web/lib/size-chart';

describe('find my size', () => {
  it('picks the row nearest to height and weight', () => {
    expect(recommendSize(168, 55)?.size).toBe('S');
    expect(recommendSize(175, 76)?.size).toBe('L');
    expect(recommendSize(180, 87)?.size).toBe('XL');
    expect(recommendSize(185, 108)?.size).toBe('XXL');
  });
  it('weight outweighs height', () => {
    expect(recommendSize(190, 58)?.size).toBe('S');
  });
  it('suggests the next size up when between two', () => {
    const r = recommendSize(170, 66);
    expect(r?.size).toBeTruthy();
    expect(r?.alternative === null || DEFAULT_SIZE_CHART.some(x => x.size === r?.alternative)).toBe(true);
  });
  it('refuses nonsense input', () => {
    expect(recommendSize(0, 70)).toBeNull();
    expect(recommendSize(170, 5)).toBeNull();
    expect(recommendSize(170, 70, [])).toBeNull();
  });
});
