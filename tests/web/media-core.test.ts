import { describe, expect, it } from 'vitest';
import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, MAX_VIDEO_BYTES, fitWithin, planUpload, publicUrlFor } from '../../web/lib/media-core';

const R = 'k3j9x2ab';
const D = '20261220';

describe('media upload plan', () => {
  it('names an allowed image or video, ignoring any file name', () => {
    expect(planUpload({ contentType: 'image/jpeg', size: 1_000_000 }, R, D)).toEqual({ ok: true, key: 'hero/20261220-k3j9x2ab.jpg', contentType: 'image/jpeg', kind: 'IMAGE' });
    expect(planUpload({ contentType: 'image/webp', size: 5 }, R, D)).toMatchObject({ ok: true, key: 'hero/20261220-k3j9x2ab.webp' });
    expect(planUpload({ contentType: 'VIDEO/MP4', size: 20_000_000 }, R, D)).toMatchObject({ ok: true, key: 'hero/20261220-k3j9x2ab.mp4', kind: 'VIDEO' });
  });

  it('refuses other types (scripts, svg, html, gif) and bad sizes', () => {
    for (const t of ['text/html', 'image/svg+xml', 'application/javascript', 'image/gif', 'video/quicktime', '', undefined, 5]) {
      expect(planUpload({ contentType: t, size: 100 }, R, D).ok).toBe(false);
    }
    for (const s of [0, -5, Number.NaN, '100', undefined, Infinity]) expect(planUpload({ contentType: 'image/png', size: s }, R, D).ok).toBe(false);
  });

  it('enforces 8 MB for images and 40 MB for videos', () => {
    expect(planUpload({ contentType: 'image/png', size: MAX_IMAGE_BYTES }, R, D).ok).toBe(true);
    const bigImg = planUpload({ contentType: 'image/png', size: MAX_IMAGE_BYTES + 1 }, R, D);
    expect(bigImg).toMatchObject({ ok: false });
    expect((bigImg as { error: string }).error).toMatch(/image.*8 MB/);
    expect(planUpload({ contentType: 'video/mp4', size: MAX_VIDEO_BYTES }, R, D).ok).toBe(true);
    expect((planUpload({ contentType: 'video/mp4', size: MAX_VIDEO_BYTES + 1 }, R, D) as { error: string }).error).toMatch(/video.*40 MB/);
  });

  it('refuses a random part or date that could build a path', () => {
    expect(planUpload({ contentType: 'image/png', size: 5 }, '../../etc', D).ok).toBe(false);
    expect(planUpload({ contentType: 'image/png', size: 5 }, R, '2026/12/20').ok).toBe(false);
  });

  it('joins the public base and the key without doubled slashes', () => {
    expect(publicUrlFor('https://media.x.com/', 'hero/a.jpg')).toBe('https://media.x.com/hero/a.jpg');
    expect(publicUrlFor('https://media.x.com', '/hero/a.jpg')).toBe('https://media.x.com/hero/a.jpg');
  });
});

describe('image shrinking', () => {
  it('keeps small images as they are and never enlarges', () => {
    expect(fitWithin(1200, 800)).toEqual({ width: 1200, height: 800 });
    expect(fitWithin(MAX_IMAGE_SIDE, 100)).toEqual({ width: MAX_IMAGE_SIDE, height: 100 });
  });

  it('shrinks the longest side to 2400 and keeps the shape', () => {
    expect(fitWithin(4800, 3200)).toEqual({ width: 2400, height: 1600 });
    expect(fitWithin(3000, 6000)).toEqual({ width: 1200, height: 2400 });
  });

  it('gives zero for nonsense sizes', () => {
    expect(fitWithin(0, 100)).toEqual({ width: 0, height: 0 });
    expect(fitWithin(Number.NaN, 100)).toEqual({ width: 0, height: 0 });
  });
});
