/**
 * Normalize an uploaded image toward passport style: center-crop to a square
 * and downscale to at most 512×512 JPEG. (Framing guidance — front-facing,
 * head and shoulders, plain background — is shown in the upload UI.)
 */
export async function processProfilePhoto(file: File): Promise<Blob> {
  const img = await createImageBitmap(file);
  const side = Math.min(img.width, img.height);
  const sx = (img.width - side) / 2;
  const sy = (img.height - side) / 2;
  const size = Math.min(512, side);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
  img.close();

  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not process image'))),
      'image/jpeg',
      0.85
    )
  );
}
