// Upload a banner image or video (or a product / category photo) from the POS straight to Cloudflare R2 (docs/plans/website-hero-and-urgency.md).
// The store server (web/app/api/media/sign) checks the shared secret and hands back a 5-minute link for one file;
// the file itself never passes through the store or Supabase. Rules shared with the server: web/lib/media-core.ts.
import { MAX_IMAGE_BYTES, MAX_VIDEO_BYTES, MAX_IMAGE_SIDE, fitWithin, type UploadFolder } from '../../web/lib/media-core';
import { getStoreLink } from './web';

export interface UploadedMedia {
  url: string;
  kind: 'IMAGE' | 'VIDEO';
}

const VIDEO_OK = ['video/mp4', 'video/webm'];
const IMAGE_OK = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

/** Shrink a big photo to at most 2400 px on its longest side as WebP. Returns the original when it is already small. */
export async function prepareImage(file: File): Promise<File | Blob> {
  if (typeof createImageBitmap !== 'function') return file;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file);
  } catch {
    return file;
  }
  try {
    const fit = fitWithin(bmp.width, bmp.height, MAX_IMAGE_SIDE);
    if (fit.width === bmp.width && fit.height === bmp.height && file.size <= MAX_IMAGE_BYTES) return file;
    const canvas = document.createElement('canvas');
    canvas.width = fit.width;
    canvas.height = fit.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(bmp, 0, 0, fit.width, fit.height);
    const blob = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/webp', 0.86));
    return blob && blob.size < file.size ? blob : file;
  } finally {
    bmp.close();
  }
}

/** A problem with the chosen file in plain words, or null. Checked before anything is sent. */
export function checkMediaFile(file: File, allow: 'IMAGE' | 'VIDEO' | 'BOTH'): string | null {
  const t = file.type.toLowerCase();
  const isImg = IMAGE_OK.includes(t);
  const isVid = VIDEO_OK.includes(t);
  if (!isImg && !isVid) return 'Use a JPG, PNG, WebP or AVIF image, or an MP4 or WebM video.';
  if (allow === 'IMAGE' && !isImg) return 'This one needs an image (JPG, PNG, WebP or AVIF).';
  if (allow === 'VIDEO' && !isVid) return 'This one needs a video (MP4 or WebM).';
  if (isVid && file.size > MAX_VIDEO_BYTES) return `That video is ${(file.size / 1048576).toFixed(0)} MB. The limit is 40 MB: use a short, muted loop.`;
  return null;
}

function put(url: string, body: Blob, contentType: string, onProgress?: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', contentType);
    xhr.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`The upload was refused (${xhr.status}). Check the R2 bucket's CORS rule.`)));
    xhr.onerror = () => reject(new Error('The upload could not reach the storage. Check the connection and the R2 bucket\'s CORS rule.'));
    xhr.send(body);
  });
}

export async function uploadWebMedia(
  file: File,
  allow: 'IMAGE' | 'VIDEO' | 'BOTH' = 'BOTH',
  onProgress?: (pct: number) => void,
  folder: UploadFolder = 'hero',
): Promise<UploadedMedia> {
  const problem = checkMediaFile(file, allow);
  if (problem) throw new Error(problem);

  const { siteUrl, secret } = await getStoreLink();
  if (!siteUrl || !secret) throw new Error('Set the website address and secret in Website → Settings first.');

  const body: Blob = file.type.startsWith('image/') ? await prepareImage(file) : file;
  const contentType = body instanceof File ? body.type : body.type || 'image/webp';

  let res: Response;
  try {
    res = await fetch(`${siteUrl}/api/media/sign`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, contentType, size: body.size, folder }),
    });
  } catch {
    throw new Error('Could not reach the website. Check the connection.');
  }
  const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; uploadUrl?: string; publicUrl?: string; kind?: 'IMAGE' | 'VIDEO' };
  if (!res.ok || !json.ok || !json.uploadUrl || !json.publicUrl || !json.kind) {
    throw new Error(json.error || (res.status === 401 ? 'The website did not accept the secret. Check Website → Settings.' : 'Could not prepare the upload.'));
  }
  await put(json.uploadUrl, body, contentType, onProgress);
  return { url: json.publicUrl, kind: json.kind };
}
