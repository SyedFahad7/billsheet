const MIN_WIDTH = 1600;
const MAX_WIDTH = 2400;

function loadImage(src: Blob | string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not read that file."));
    image.src = typeof src === "string" ? src : URL.createObjectURL(src);
  });
}

function sourceSize(source: HTMLImageElement | HTMLCanvasElement) {
  return {
    width: source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width,
    height: source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height,
  };
}

function drawOnWhite(source: HTMLImageElement | HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = sourceSize(source);
  let scale = 1;
  if (width < MIN_WIDTH) scale = MIN_WIDTH / width;
  if (width * scale > MAX_WIDTH) scale = MAX_WIDTH / width;

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare images.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function cropToInk(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  const { width, height } = canvas;
  const { data } = ctx.getImageData(0, 0, width, height);

  let minX = width;
  let minY = height;
  let maxX = 0;
  let maxY = 0;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * 4;
      if (data[i] > 236 && data[i + 1] > 236 && data[i + 2] > 236) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX <= minX || maxY <= minY) return canvas;

  const padX = Math.round((maxX - minX) * 0.04);
  const padY = Math.round((maxY - minY) * 0.03);
  minX = Math.max(0, minX - padX);
  minY = Math.max(0, minY - padY);
  maxX = Math.min(width - 1, maxX + padX);
  maxY = Math.min(height - 1, maxY + padY);

  const cropped = document.createElement("canvas");
  cropped.width = maxX - minX + 1;
  cropped.height = maxY - minY + 1;
  const next = cropped.getContext("2d");
  if (!next) return canvas;
  next.fillStyle = "#ffffff";
  next.fillRect(0, 0, cropped.width, cropped.height);
  next.drawImage(canvas, minX, minY, cropped.width, cropped.height, 0, 0, cropped.width, cropped.height);
  return cropped;
}

function grayscale(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const value = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = value;
  }
}

/**
 * Only wipe leader dots in the middle of the line so item names
 * on the left and prices on the right stay intact.
 */
function eraseMidlineDots(data: Uint8ClampedArray, width: number, height: number) {
  const leftKeep = Math.floor(width * 0.2);
  const rightKeep = Math.floor(width * 0.8);
  const darkAt = (x: number, y: number) => data[(y * width + x) * 4] < 110;

  for (let y = 0; y < height; y += 1) {
    let transitions = 0;
    let prev = false;
    for (let x = leftKeep; x < rightKeep; x += 1) {
      const dark = darkAt(x, y);
      if (dark !== prev) transitions += 1;
      prev = dark;
    }
    if (transitions < Math.max(12, (rightKeep - leftKeep) / 18)) continue;

    for (let x = leftKeep; x < rightKeep; x += 1) {
      if (!darkAt(x, y)) continue;
      let left = x;
      while (left > leftKeep && darkAt(left - 1, y)) left -= 1;
      let right = x;
      while (right < rightKeep - 1 && darkAt(right + 1, y)) right += 1;
      if (right - left <= 5) {
        for (let px = left; px <= right; px += 1) {
          const i = (y * width + px) * 4;
          data[i] = data[i + 1] = data[i + 2] = 255;
        }
      }
      x = right;
    }
  }
}

/**
 * Flatten a photo or PNG onto paper-white, crop to the bill,
 * and clear dotted price leaders. Stays on this device.
 */
export async function preprocessForOcr(source: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  let drawn: HTMLCanvasElement;
  if (source instanceof HTMLCanvasElement) {
    drawn = drawOnWhite(source);
  } else {
    const image = await loadImage(source);
    drawn = drawOnWhite(image);
    URL.revokeObjectURL(image.src);
  }

  const canvas = cropToInk(drawn);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser cannot prepare images.");

  const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
  grayscale(frame.data);
  eraseMidlineDots(frame.data, canvas.width, canvas.height);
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
