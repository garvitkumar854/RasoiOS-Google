import { friendly, supabase } from './supabase';

/**
 * Images are shrunk in the browser before upload, so storage and data use stay small.
 * Redrawing also removes hidden details such as the GPS location of the photo.
 */
const PRESETS = {
  menu: { size: 640, maxKb: 60, thumb: true },
  avatar: { size: 256, maxKb: 15, thumb: false },
  logo: { size: 320, maxKb: 20, thumb: false },
  qr: { size: 600, maxKb: 400, thumb: false }, // kept lossless so it always scans
} as const;

export type ImageKind = keyof typeof PRESETS;

const base = ((import.meta.env.VITE_MEDIA_BASE_URL as string | undefined) || `${import.meta.env.VITE_SUPABASE_URL}/storage/v1/object/public/media`).replace(/\/+$/, '');

const thumbPath = (path: string) => path.replace(/(\.\w+)$/, '_t$1');

export function mediaUrl(path: string | null | undefined, thumb = false): string | null {
  if (!path) return null;
  if (path.startsWith('http')) return path;
  return `${base}/${thumb ? thumbPath(path) : path}`;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('This image could not be processed.'))), type, quality));

/** A square part of the photo, in the photo's own pixels, chosen in the crop dialog. */
export interface Crop {
  x: number;
  y: number;
  size: number;
}

async function encode(source: ImageBitmap, size: number, maxKb: number, lossless: boolean, crop?: Crop): Promise<Blob> {
  const [sx, sy, sw, sh] = crop ? [crop.x, crop.y, crop.size, crop.size] : [0, 0, source.width, source.height];
  let edge = size;
  for (;;) {
    const scale = Math.min(1, edge / Math.max(sw, sh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    if (lossless) return toBlob(canvas, 'image/png');
    // Browsers that cannot write WebP return PNG instead; those use JPEG on a white background.
    const webp = (await toBlob(canvas, 'image/webp', 0.8)).type === 'image/webp';
    if (!webp) {
      ctx.globalCompositeOperation = 'destination-over';
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    for (const quality of [0.8, 0.7, 0.6, 0.5]) {
      const blob = await toBlob(canvas, webp ? 'image/webp' : 'image/jpeg', quality);
      if (blob.size <= maxKb * 1024) return blob;
    }
    edge = Math.round(edge * 0.8);
  }
}

/** Checks the file before the crop dialog opens, so problems show at once. */
export function checkImage(file: File) {
  if (!file.type.startsWith('image/')) throw new Error('Please choose an image.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That image is too large. Choose one under 25 MB.');
}

export async function compressImage(file: File, kind: ImageKind, crop?: Crop): Promise<{ full: Blob; thumb: Blob | null }> {
  checkImage(file);
  const source = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('This image type is not supported here. Try a JPG or PNG.');
  });
  try {
    const { size, maxKb, thumb } = PRESETS[kind];
    return { full: await encode(source, size, maxKb, kind === 'qr', crop), thumb: thumb ? await encode(source, 240, 10, false, crop) : null };
  } finally {
    source.close();
  }
}

/** Uploads into a folder the database allows, and returns the path to save on the record. */
export async function uploadImage(file: File, kind: ImageKind, folder: string, crop?: Crop): Promise<string> {
  const { full, thumb } = await compressImage(file, kind, crop);
  const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }[full.type] ?? 'webp';
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  // Every upload has a new name, so browsers can keep it for a year.
  const options = { contentType: full.type, cacheControl: '31536000' };
  const uploads = [supabase.storage.from('media').upload(path, full, options)];
  if (thumb) uploads.push(supabase.storage.from('media').upload(thumbPath(path), thumb, options));
  for (const { error } of await Promise.all(uploads)) if (error) throw new Error(friendly({ message: error.message, code: '42501' }));
  return path;
}

/** Best effort: the daily job also removes images that nothing uses. */
export function removeImage(path: string | null) {
  if (path && !path.startsWith('http')) void supabase.storage.from('media').remove([path, thumbPath(path)]);
}
