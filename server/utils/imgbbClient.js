import { getImgbbConfig } from '../config/env.js';

const IMGBB_UPLOAD_URL = 'https://api.imgbb.com/1/upload';
const MAX_IMGBB_BYTES = 32 * 1024 * 1024; // ImgBB 32 MB ceiling

/**
 * Upload an announcement image buffer to ImgBB cloud storage via POST multipart/form-data.
 * Keeps IMGBB API key strictly on the backend.
 */
export async function uploadImageToImgbb(
  imageBuffer,
  { name = 'announcement', originalname = 'banner.png' } = {},
  { fetchImpl = fetch, imgbbConfig = getImgbbConfig() } = {}
) {
  if (!imgbbConfig?.apiKey) {
    const err = new Error('IMGBB API key is not configured on the backend server.');
    err.statusCode = 503;
    throw err;
  }

  if (!Buffer.isBuffer(imageBuffer) || imageBuffer.length === 0) {
    const err = new Error('Uploaded image file is empty.');
    err.statusCode = 400;
    throw err;
  }

  if (imageBuffer.length > MAX_IMGBB_BYTES) {
    const err = new Error('Image exceeds ImgBB maximum size of 32 MB.');
    err.statusCode = 413;
    throw err;
  }

  const cleanName =
    String(name || originalname || 'announcement')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .slice(0, 60) || 'announcement';

  const form = new FormData();
  form.append('key', imgbbConfig.apiKey);
  form.append('image', imageBuffer.toString('base64'));
  form.append('name', cleanName);

  const response = await fetchImpl(IMGBB_UPLOAD_URL, {
    method: 'POST',
    body: form,
  });

  const json = await response.json().catch(() => ({}));
  if (!response.ok || !json?.success || !json?.data?.url) {
    const errMsg = json?.error?.message || json?.status_txt || `ImgBB upload failed (HTTP ${response.status})`;
    const err = new Error(errMsg);
    err.statusCode = 502;
    throw err;
  }

  const d = json.data;
  return {
    imgbbId: String(d.id || ''),
    title: String(d.title || cleanName),
    imageUrl: String(d.display_url || d.url),
    originalUrl: String(d.url || d.display_url),
    thumbUrl: String(d.thumb?.url || d.display_url || d.url),
    deleteUrl: String(d.delete_url || ''),
    width: d.width ? Number(d.width) : null,
    height: d.height ? Number(d.height) : null,
  };
}
