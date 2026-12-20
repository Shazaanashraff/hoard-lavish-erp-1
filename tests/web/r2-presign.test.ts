// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { presignPut, r2Config } from '../../web/lib/r2';

const ENV = {
  R2_ACCOUNT_ID: 'acc123', R2_ACCESS_KEY_ID: 'AKIATEST', R2_SECRET_ACCESS_KEY: 'secret', R2_BUCKET: 'hl-media', R2_PUBLIC_URL: 'https://media.hoardlavish.com',
};

describe('R2 config', () => {
  it('needs all five values and an https public address', () => {
    expect(r2Config(ENV)).toMatchObject({ accountId: 'acc123', bucket: 'hl-media' });
    for (const k of Object.keys(ENV)) expect(r2Config({ ...ENV, [k]: '' })).toBeNull();
    expect(r2Config({ ...ENV, R2_PUBLIC_URL: 'http://media.hoardlavish.com' })).toBeNull();
    expect(r2Config({})).toBeNull();
  });
});

describe('R2 upload link', () => {
  it('is a short-lived link on the account endpoint that pins the content type and length', async () => {
    const url = new URL(await presignPut(r2Config(ENV)!, 'hero/20261220-abc12345.jpg', 'image/jpeg', 123456));
    expect(url.host).toBe('hl-media.acc123.r2.cloudflarestorage.com');
    expect(url.pathname).toBe('/hero/20261220-abc12345.jpg');
    expect(url.searchParams.get('X-Amz-Expires')).toBe('300');
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/);
    const signed = (url.searchParams.get('X-Amz-SignedHeaders') ?? '').split(';');
    expect(signed).toContain('content-type');
    expect(signed).toContain('content-length');
  });

  it('carries no checksum parameters (R2 and a browser PUT cannot use them)', async () => {
    const url = new URL(await presignPut(r2Config(ENV)!, 'hero/x.mp4', 'video/mp4', 5_000_000));
    const names = [...url.searchParams.keys()].map(k => k.toLowerCase());
    expect(names.filter(n => n.includes('checksum'))).toEqual([]);
  });

  it('never puts the secret key in the link', async () => {
    expect(await presignPut(r2Config(ENV)!, 'hero/x.png', 'image/png', 10)).not.toContain('secret');
  });
});
