import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

/**
 * Cloudflare R2 (S3-compatible) config from the environment, and a presigned upload link.
 * R2 holds the banner images and videos (never Supabase Storage: egress). The keys stay on this server;
 * the POS only ever receives a short-lived link for one file. (Only the sign route imports this; the keys are plain
 * server env variables, which a browser build never receives. Not `server-only` so the unit test can load it.)
 */
export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Public base URL of the bucket (custom domain or r2.dev), no trailing slash needed. */
  publicUrl: string;
}

export function r2Config(env: Record<string, string | undefined> = process.env): R2Config | null {
  const c = {
    accountId: env.R2_ACCOUNT_ID,
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    bucket: env.R2_BUCKET,
    publicUrl: env.R2_PUBLIC_URL,
  };
  if (!c.accountId || !c.accessKeyId || !c.secretAccessKey || !c.bucket || !c.publicUrl) return null;
  if (!/^https:\/\//.test(c.publicUrl)) return null;
  return c as R2Config;
}

/** A link that accepts exactly one PUT of this content type and length for five minutes. */
export async function presignPut(cfg: R2Config, key: string, contentType: string, size: number): Promise<string> {
  const client = new S3Client({
    region: 'auto',
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey },
    // R2 does not accept the extra checksum parameters newer SDKs add to the link; a browser could not send them anyway.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });
  return getSignedUrl(
    client,
    new PutObjectCommand({ Bucket: cfg.bucket, Key: key, ContentType: contentType, ContentLength: size }),
    // Sign the content type too: otherwise the uploader could store the file under any type (e.g. text/html).
    { expiresIn: 300, signableHeaders: new Set(['content-type']) },
  );
}
