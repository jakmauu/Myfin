export interface PreprocessedImage {
  ocrBlob: Blob;
  previewUrl: string;
  width: number;
  height: number;
  invertedDarkScreenshot: boolean;
}

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_OCR_DIMENSION = 1600;

export async function preprocessReceiptImage(file: File): Promise<PreprocessedImage> {
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('Image is larger than 15 MB. Please choose a smaller photo or screenshot.');
  }

  const lowerName = file.name.toLowerCase();
  const isHeic =
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    lowerName.endsWith('.heic') ||
    lowerName.endsWith('.heif');

  const previewUrl = URL.createObjectURL(file);

  let source: ImageBitmap | HTMLImageElement;
  let origWidth = 0;
  let origHeight = 0;

  try {
    if (typeof createImageBitmap === 'function') {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      source = bitmap;
      origWidth = bitmap.width;
      origHeight = bitmap.height;
    } else {
      const img = await loadHtmlImage(previewUrl);
      source = img;
      origWidth = img.naturalWidth;
      origHeight = img.naturalHeight;
    }
  } catch {
    URL.revokeObjectURL(previewUrl);
    if (isHeic) {
      throw new Error(
        'This browser cannot decode HEIC images directly. On iPhone Safari this converts automatically; on desktop please export as JPEG or PNG.'
      );
    }
    throw new Error('Unsupported or corrupted image file. Please select a JPEG, PNG, or WebP image.');
  }

  const scale = Math.min(1, MAX_OCR_DIMENSION / Math.max(origWidth, origHeight, 1));
  const width = Math.max(1, Math.round(origWidth * scale));
  const height = Math.max(1, Math.round(origHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    if ('close' in source) source.close();
    throw new Error('Canvas image processing is unavailable in this browser.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  if ('close' in source) source.close();

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Measure average luminance to detect dark-mode banking screenshots
  let lumSum = 0;
  const pixelCount = width * height;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    lumSum += lum;
  }
  const avgLum = lumSum / Math.max(pixelCount, 1);
  const invertedDarkScreenshot = avgLum < 95;

  // Convert to high-contrast grayscale (and invert dark-mode screenshots so OCR sees dark text on white)
  const contrast = 1.28;
  for (let i = 0; i < data.length; i += 4) {
    let gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    if (invertedDarkScreenshot) {
      gray = 255 - gray;
    }
    gray = (gray - 128) * contrast + 128;
    const clamped = Math.max(0, Math.min(255, Math.round(gray)));
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
  ctx.putImageData(imgData, 0, 0);

  const ocrBlob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Failed to encode preprocessed image.'))),
      'image/png'
    );
  });

  return {
    ocrBlob,
    previewUrl,
    width,
    height,
    invertedDarkScreenshot,
  };
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = src;
  });
}
