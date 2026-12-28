/**
 * Pure rules for uploading banner media to R2 (no I/O). The sign route (`app/api/media/sign`) uses
 * `planUpload`; the POS uses the same limits to refuse a file before sending it.
 */

export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
export const VIDEO_TYPES = ['video/mp4', 'video/webm'] as const;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
};

/** Where an upload lives in the bucket: banner media, product photos, category pictures. */
export const UPLOAD_FOLDERS = ['hero', 'products', 'categories'] as const;
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];

/** Anything that isn't a known folder name becomes 'hero' (the original behaviour). */
export function uploadFolder(v: unknown): UploadFolder {
  return typeof v === 'string' && (UPLOAD_FOLDERS as readonly string[]).includes(v) ? (v as UploadFolder) : 'hero';
}

export type UploadPlan =
  | { ok: true; key: string; contentType: string; kind: 'IMAGE' | 'VIDEO' }
  | { ok: false; error: string };

const mb = (n: number) => `${Math.round(n / (1024 * 1024))} MB`;

/**
 * Decide whether a file may be uploaded and where it will live. `random` is a short lowercase
 * alphanumeric string and `date` is YYYYMMDD (both passed in so the result is testable).
 * The key never contains anything from the file name: no path tricks, no overwriting.
 */
export function planUpload(
  input: { contentType: unknown; size: unknown },
  random: string,
  date: string,
  folder: UploadFolder = 'hero',
): UploadPlan {
  const type = typeof input.contentType === 'string' ? input.contentType.toLowerCase().trim() : '';
  const size = typeof input.size === 'number' ? input.size : Number.NaN;
  const ext = EXT[type];
  if (!ext) return { ok: false, error: 'Use a JPG, PNG, WebP or AVIF image, or an MP4 or WebM video.' };
  if (!Number.isFinite(size) || size <= 0) return { ok: false, error: 'The file is empty.' };
  const isVideo = (VIDEO_TYPES as readonly string[]).includes(type);
  const max = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (size > max) return { ok: false, error: `That ${isVideo ? 'video' : 'image'} is too big. The limit is ${mb(max)}.` };
  if (!/^[a-z0-9]{8,32}$/.test(random) || !/^\d{8}$/.test(date)) return { ok: false, error: 'Could not name the file.' };
  return { ok: true, key: `${uploadFolder(folder)}/${date}-${random}.${ext}`, contentType: type, kind: isVideo ? 'VIDEO' : 'IMAGE' };
}

/** `https://media.example.com` + `hero/x.jpg` → the public link, tolerating a trailing slash in the base. */
export function publicUrlFor(base: string, key: string): string {
  return `${base.replace(/\/+$/, '')}/${key.replace(/^\/+/, '')}`;
}

/** Longest side allowed for an uploaded banner image; bigger ones are shrunk in the POS first. */
export const MAX_IMAGE_SIDE = 2400;

/** Size an image down to `MAX_IMAGE_SIDE` on its longest side, keeping the shape. Never enlarges. */
export function fitWithin(width: number, height: number, max = MAX_IMAGE_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const longest = Math.max(width, height);
  if (longest <= max) return { width: Math.round(width), height: Math.round(height) };
  const k = max / longest;
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}
