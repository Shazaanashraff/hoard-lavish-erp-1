import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const getStoreLink = vi.fn();
vi.mock('../services/db/web', () => ({ getStoreLink: () => getStoreLink() }));

import { checkMediaFile, uploadWebMedia } from '../services/db/webMedia';

const file = (name: string, type: string, size = 100) => {
  const f = new File(['x'], name, { type });
  Object.defineProperty(f, 'size', { value: size });
  return f;
};

describe('picking a file', () => {
  it('accepts the allowed image and video types', () => {
    expect(checkMediaFile(file('a.jpg', 'image/jpeg'), 'BOTH')).toBeNull();
    expect(checkMediaFile(file('a.mp4', 'video/mp4', 39 * 1048576), 'BOTH')).toBeNull();
  });

  it('refuses other types, wrong kind for the slot, and videos over 40 MB', () => {
    expect(checkMediaFile(file('a.gif', 'image/gif'), 'BOTH')).toMatch(/JPG, PNG/);
    expect(checkMediaFile(file('a.svg', 'image/svg+xml'), 'BOTH')).toMatch(/JPG, PNG/);
    expect(checkMediaFile(file('a.mp4', 'video/mp4'), 'IMAGE')).toMatch(/needs an image/);
    expect(checkMediaFile(file('a.jpg', 'image/jpeg'), 'VIDEO')).toMatch(/needs a video/);
    expect(checkMediaFile(file('a.mp4', 'video/mp4', 41 * 1048576), 'BOTH')).toMatch(/limit is 40 MB/);
  });
});

describe('uploading to R2', () => {
  const realFetch = globalThis.fetch;
  const realXhr = globalThis.XMLHttpRequest;
  let puts: { url: string; type: string; body: unknown }[];

  beforeEach(() => {
    getStoreLink.mockReset();
    puts = [];
    class FakeXhr {
      upload: { onprogress?: (e: unknown) => void } = {};
      onload: () => void = () => {};
      onerror: () => void = () => {};
      status = 200;
      private url = '';
      private type = '';
      open(_m: string, url: string) { this.url = url; }
      setRequestHeader(k: string, v: string) { if (k === 'Content-Type') this.type = v; }
      send(body: unknown) {
        puts.push({ url: this.url, type: this.type, body });
        this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 2 });
        this.onload();
      }
    }
    globalThis.XMLHttpRequest = FakeXhr as unknown as typeof XMLHttpRequest;
  });
  afterEach(() => { globalThis.fetch = realFetch; globalThis.XMLHttpRequest = realXhr; });

  it('asks the website for a link, sends the file there, and returns the public address', async () => {
    getStoreLink.mockResolvedValue({ siteUrl: 'https://hoardlavish.com', secret: 's3cret' });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 200,
      json: async () => ({ ok: true, uploadUrl: 'https://r2.example.com/put?sig=1', publicUrl: 'https://media.example.com/hero/a.mp4', kind: 'VIDEO' }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    const progress = vi.fn();
    const out = await uploadWebMedia(file('loop.mp4', 'video/mp4', 5000), 'BOTH', progress);
    expect(out).toEqual({ url: 'https://media.example.com/hero/a.mp4', kind: 'VIDEO' });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://hoardlavish.com/api/media/sign');
    expect(JSON.parse(init.body)).toEqual({ secret: 's3cret', contentType: 'video/mp4', size: 5000, folder: 'hero' });
    expect(puts).toEqual([{ url: 'https://r2.example.com/put?sig=1', type: 'video/mp4', body: expect.anything() }]);
    expect(progress).toHaveBeenCalledWith(50);
  });

  it('explains what to do first when the website address is not set', async () => {
    getStoreLink.mockResolvedValue({ siteUrl: '', secret: '' });
    await expect(uploadWebMedia(file('a.jpg', 'image/jpeg'))).rejects.toThrow(/Settings/);
    expect(puts).toEqual([]);
  });

  it('passes on the website’s own explanation (e.g. uploads not set up) and uploads nothing', async () => {
    getStoreLink.mockResolvedValue({ siteUrl: 'https://hoardlavish.com', secret: 's' });
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 503, json: async () => ({ ok: false, error: 'Uploads are not set up on the website yet. You can paste a link to a file instead.' }) }) as unknown as typeof fetch;
    await expect(uploadWebMedia(file('a.jpg', 'image/jpeg'))).rejects.toThrow(/paste a link/);
    expect(puts).toEqual([]);
  });

  it('a wrong secret gets a clear message', async () => {
    getStoreLink.mockResolvedValue({ siteUrl: 'https://hoardlavish.com', secret: 'bad' });
    globalThis.fetch = vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({ ok: false }) }) as unknown as typeof fetch;
    await expect(uploadWebMedia(file('a.jpg', 'image/jpeg'))).rejects.toThrow(/did not accept the secret/);
  });

  it('refuses a bad file before contacting anything', async () => {
    globalThis.fetch = vi.fn() as unknown as typeof fetch;
    await expect(uploadWebMedia(file('a.html', 'text/html'))).rejects.toThrow(/JPG, PNG/);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    expect(getStoreLink).not.toHaveBeenCalled();
  });
});
