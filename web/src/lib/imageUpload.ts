/**
 * Client-side image resizer & JPEG re-encoder (strips EXIF/GPS metadata, keeps size <= ~1.2MB
 * so Vision / Fridge / Media upload routes never reject modern 5-12MB phone photos with 413/415).
 */
export async function compressImageToDataUrl(
  file: File,
  opts: { maxDim?: number; quality?: number; maxBytes?: number } = {}
): Promise<string> {
  const maxDim = opts.maxDim ?? 1024;
  const maxBytes = opts.maxBytes ?? 1_200_000;
  let quality = opts.quality ?? 0.82;

  const readRaw = () =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không đọc được tệp ảnh'));
      reader.readAsDataURL(file);
    });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return readRaw();
  }

  const rawUrl = await readRaw();
  return new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let out = canvas.toDataURL('image/jpeg', quality);
        while (out.length * 0.75 > maxBytes && quality > 0.45) {
          quality -= 0.12;
          out = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(out);
      } catch {
        resolve(rawUrl);
      }
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}
