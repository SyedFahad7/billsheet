const MIN_WIDTH = 1600;

function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read that file."));
    image.src = typeof src === "string" ? src : URL.createObjectURL(src);
  });
}

/**
 * Enlarge, sharpen, and lift contrast so printed and kachi handwriting
 * are easier for on-device OCR. Runs only in the browser.
 */
export async function preprocessForOcr(source: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare images.");

  if (source instanceof HTMLCanvasElement) {
    const scale = source.width < MIN_WIDTH ? MIN_WIDTH / source.width : 1;
    canvas.width = Math.round(source.width * scale);
    canvas.height = Math.round(source.height * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  } else {
    const image = await loadImage(source);
    const scale = image.width < MIN_WIDTH ? MIN_WIDTH / image.width : 1;
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (typeof source !== "string") {
      URL.revokeObjectURL(image.src);
    }
  }

  const { width, height } = canvas;
  const frame = ctx.getImageData(0, 0, width, height);
  const data = frame.data;

  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    if (gray < min) min = gray;
    if (gray > max) max = gray;
  }

  const range = Math.max(max - min, 1);
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    const stretched = ((gray - min) / range) * 255;
    const lifted = Math.min(255, Math.max(0, (stretched - 128) * 1.35 + 128));
    data[i] = data[i + 1] = data[i + 2] = lifted;
  }

  ctx.putImageData(frame, 0, 0);
  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = "image/png"): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error("Could not prepare the image."));
        return;
      }
      resolve(blob);
    }, type);
  });
}
