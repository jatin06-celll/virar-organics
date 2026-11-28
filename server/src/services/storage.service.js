import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function uploadProductImage({ buffer, contentType }) {
  const mime = String(contentType || '').split(';')[0].trim().toLowerCase();
  const ext = MIME_TO_EXT[mime];
  if (!ext) {
    throw new AppError(400, 'Only JPEG, PNG, and WebP images are allowed', 'VALIDATION_ERROR');
  }

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError(400, 'Image file is empty', 'VALIDATION_ERROR');
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new AppError(413, 'Image file must be 5 MB or smaller', 'VALIDATION_ERROR');
  }

  const supabaseUrl = (env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceKey) {
    throw new AppError(
      503,
      'Cloud image upload is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in server/.env, or paste an image URL.',
      'STORAGE_NOT_CONFIGURED'
    );
  }

  const bucket = env.SUPABASE_STORAGE_BUCKET || 'product-images';
  const objectPath = `products/${crypto.randomUUID()}.${ext}`;
  const uploadUrl = `${supabaseUrl}/storage/v1/object/${encodeURIComponent(bucket)}/${objectPath}`;

  const res = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      'Content-Type': mime,
      'x-upsert': 'false',
    },
    body: buffer,
  });

  if (!res.ok) {
    throw new AppError(502, 'Failed to upload image to cloud storage', 'STORAGE_UPLOAD_FAILED');
  }

  const publicUrl = `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(bucket)}/${objectPath}`;
  return { imageUrl: publicUrl };
}
