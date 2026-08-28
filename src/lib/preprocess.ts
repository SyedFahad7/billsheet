const MIN_WIDTH = 1400;
const MAX_WIDTH = 2200;

function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read that file."));
    image.src = typeof src === "string" ? src : URL.createObjectURL(src);
  });
}

function toCanvas(source: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const width = source instanceof HTMLImageElement ? source.width : source.width;
  const height = source instanceof HTMLImageElement ? source.height : source.height;
  let scale = 1;
  if (width < MIN_WIDTH) scale = MIN_WIDTH / width;
  if (width * scale > MAX_WIDTH) scale = MAX_WIDTH / width;

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare images.");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function grayscaleAndContrast(data: Uint8ClampedArray) {
  let min = 255;
  let max = 0;
  const gray = new Float32Array(data.length / 4);
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    const value = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    gray[p] = value;
    if (value < min) min = value;
    if (value > max) max = value;
  }

  const range = Math.max(max - min, 1);
  const alreadyCrisp = range > 140;
  const lift = alreadyCrisp ? 1 : 1.18;

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    let value = ((gray[p] - min) / range) * 255;
    value = Math.min(255, Math.max(0, (value - 128) * lift + 128));
    data[i] = data[i + 1] = data[i + 2] = value;
  }
}

/**
 * Receipts often fill the gap between item and price with dots.
 * Tesseract reads those as long runs of "e" / "|". Wipe thin dotted rows.
 */
function eraseDottedLeaders(data: Uint8ClampedArray, width: number, height: number) {
  const darkAt = (x: number, y: number) => data[(y * width + x) * 4] < 90;

  for (let y = 0; y < height; y += 1) {
    let transitions = 0;
    let darkPixels = 0;
    let prev = false;
    let longestRun = 0;
    let run = 0;

    for (let x = 0; x < width; x += 1) {
      const dark = darkAt(x, y);
      if (dark) {
        darkPixels += 1;
        run += 1;
        if (run > longestRun) longestRun = run;
      } else {
        run = 0;
      }
      if (dark !== prev) transitions += 1;
      prev = dark;
    }

    const darkFrac = darkPixels / width;
    const dotted =
      transitions > Math.max(18, width / 14) &&
      darkFrac > 0.02 &&
      darkFrac < 0.28 &&
      longestRun < Math.max(10, width * 0.04);

    if (!dotted) continue;

    for (let x = 0; x < width; x += 1) {
      if (!darkAt(x, y)) continue;
      let blob = 1;
      let left = x;
      while (left > 0 && darkAt(left - 1, y)) {
        left -= 1;
        blob += 1;
      }
      let right = x;
      while (right < width - 1 && darkAt(right + 1, y)) {
        right += 1;
        blob += 1;
      }
      if (blob <= 6) {
        for (let px = left; px <= right; px += 1) {
          const i = (y * width + px) * 4;
          data[i] = data[i + 1] = data[i + 2] = 255;
        }
      }
    }
  }
}

/**
 * Enlarge, flatten to ink-on-paper, and remove receipt dotted leaders
 * so printed and kachi bills read cleaner. Runs only in the browser.
 */
export async function preprocessForOcr(source: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  let canvas: HTMLCanvasElement;
  if (source instanceof HTMLCanvasElement) {
    canvas = toCanvas(source);
  } else {
    const image = await loadImage(source);
    canvas = toCanvas(image);
    URL.revokeObjectURL(image.src);
  }

  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare images.");

  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  grayscaleAndContrast(frame.data);
  eraseDottedLeaders(frame.data, canvas.width, canvas.height);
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
