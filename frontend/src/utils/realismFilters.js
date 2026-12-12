/**
 * PhoText Reverse-Engineered Photorealistic Aging & Realism Filter Suite
 * Implements the 6 physical degradation algorithms extracted from photext.com.
 */

import { clamp } from './imageAnalysis';

/**
 * 1. Ink Spread / Capillary Bleed Effect
 * Simulates physical ink absorption and bleeding into paper fibers.
 */
export function drawTextWithInkSpread(ctx, text, x, y, letterSpacing, inkSpreadEffect) {
  const bleedFactor = clamp(inkSpreadEffect, 0, 100) / 100;

  if (bleedFactor > 0) {
    ctx.save();
    ctx.lineWidth = Math.max(0.3, 1.8 * bleedFactor);
    ctx.strokeStyle = ctx.fillStyle;
    
    if (letterSpacing && letterSpacing !== 0) {
      let curX = x;
      [...text].forEach(char => {
        ctx.strokeText(char, curX, y);
        curX += ctx.measureText(char).width + letterSpacing;
      });
    } else {
      ctx.strokeText(text, x, y);
    }
    ctx.restore();
  }

  // Draw main fill
  if (letterSpacing && letterSpacing !== 0) {
    let curX = x;
    [...text].forEach(char => {
      ctx.fillText(char, curX, y);
      curX += ctx.measureText(char).width + letterSpacing;
    });
  } else {
    ctx.fillText(text, x, y);
  }
}

/**
 * 2. Opacity Jitter Effect
 * Simulates microscopic ink/toner deposition unevenness across blocks.
 */
export function applyOpacityJitter(ctx, width, height, effectValue) {
  const intensity = clamp(effectValue, 0, 100) / 100;
  if (!intensity || width <= 0 || height <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const blockSize = Math.max(1, Math.round(4 - 2 * intensity));

  for (let y = 0; y < height; y += blockSize) {
    for (let x = 0; x < width; x += blockSize) {
      const alphaMult = 1 - Math.random() * intensity * 0.45;
      for (let by = y; by < Math.min(height, y + blockSize); by++) {
        for (let bx = x; bx < Math.min(width, x + blockSize); bx++) {
          const idx = (by * width + bx) * 4;
          if (data[idx + 3] !== 0) {
            data[idx + 3] = clamp(Math.round(data[idx + 3] * alphaMult), 0, 255);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 3. JPEG Compression DCT Blockiness Effect
 * Emulates 8x8 lossy Discrete Cosine Transform quantization and color stepping.
 */
export function applyJpegCompression(ctx, width, height, effectValue) {
  const intensity = clamp(effectValue, 0, 100) / 100;
  if (!intensity || width <= 0 || height <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const blockSize = intensity > 0.65 ? 8 : 4;
  const step = 2 + Math.round(18 * intensity);

  for (let y = 0; y < height; y += blockSize) {
    for (let x = 0; x < width; x += blockSize) {
      let rSum = 0, gSum = 0, bSum = 0, count = 0;

      for (let by = y; by < Math.min(height, y + blockSize); by++) {
        for (let bx = x; bx < Math.min(width, x + blockSize); bx++) {
          const idx = (by * width + bx) * 4;
          if (data[idx + 3] !== 0) {
            rSum += data[idx];
            gSum += data[idx + 1];
            bSum += data[idx + 2];
            count++;
          }
        }
      }

      if (!count) continue;

      const qR = Math.round(Math.round(rSum / count / step) * step);
      const qG = Math.round(Math.round(gSum / count / step) * step);
      const qB = Math.round(Math.round(bSum / count / step) * step);

      for (let by = y; by < Math.min(height, y + blockSize); by++) {
        for (let bx = x; bx < Math.min(width, x + blockSize); bx++) {
          const idx = (by * width + bx) * 4;
          if (data[idx + 3] !== 0) {
            data[idx] = Math.round(data[idx] * (1 - 0.5 * intensity) + qR * intensity * 0.5);
            data[idx + 1] = Math.round(data[idx + 1] * (1 - 0.5 * intensity) + qG * intensity * 0.5);
            data[idx + 2] = Math.round(data[idx + 2] * (1 - 0.5 * intensity) + qB * intensity * 0.5);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 4. Noise / Film Grain Effect
 * Simulates camera ISO sensor noise or scanner raster grain.
 */
export function applyNoiseGrain(ctx, width, height, effectValue) {
  const intensity = clamp(effectValue, 0, 100) / 100;
  const grainRange = Math.round(14 * intensity);
  if (!grainRange || width <= 0 || height <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    const delta = Math.round((Math.random() - 0.5) * grainRange);
    data[i] = clamp(data[i] + delta, 0, 255);
    data[i + 1] = clamp(data[i + 1] + delta, 0, 255);
    data[i + 2] = clamp(data[i + 2] + delta, 0, 255);
    data[i + 3] = clamp(data[i + 3] - Math.abs(delta) * 0.5, 0, 255);
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * 5. Blur / Softness Effect
 * Removes digital sharpness via subtle Gaussian blur.
 */
export function applyBlurSoftness(ctx, width, height, effectValue) {
  const intensity = clamp(effectValue, 0, 100) / 100;
  if (!intensity || width <= 0 || height <= 0) return;

  const blurPx = (intensity * 2.2).toFixed(1);
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = width;
  tempCanvas.height = height;
  const tempCtx = tempCanvas.getContext('2d');
  tempCtx.drawImage(ctx.canvas, 0, 0);

  ctx.clearRect(0, 0, width, height);
  ctx.save();
  ctx.filter = `blur(${blurPx}px)`;
  ctx.drawImage(tempCanvas, 0, 0);
  ctx.restore();
}

/**
 * 6. Document Quality Effect
 * Blends subtle optical degradation and paper contrast softening.
 */
export function applyDocumentQuality(ctx, width, height, effectValue) {
  const intensity = clamp(effectValue, 0, 100) / 100;
  if (!intensity || width <= 0 || height <= 0) return;

  const imgData = ctx.getImageData(0, 0, width, height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    // Slight contrast softening + warm tone tint
    data[i] = clamp(data[i] + Math.round(intensity * 12), 0, 255);
    data[i + 1] = clamp(data[i + 1] + Math.round(intensity * 8), 0, 255);
    data[i + 2] = clamp(data[i + 2] - Math.round(intensity * 4), 0, 255);
  }

  ctx.putImageData(imgData, 0, 0);
}

/**
 * Master Renderer: Renders text with all 6 realism effects applied to an offscreen canvas
 */
export function renderRealisticTextCanvas(options) {
  const {
    text = '',
    fontFamily = 'Inter',
    fontSize = 24,
    fontWeight = 400,
    color = '#111827',
    italic = false,
    letterSpacing = 0,
    lineHeight = 105,
    opacity = 100,
    anchorBaselineY = null,
    baselineOffset = 0,
    inkSpreadEffect = 0,
    opacityJitterEffect = 0,
    jpegCompressionEffect = 0,
    noiseGrainEffect = 0,
    blurSoftnessEffect = 0,
    documentQualityEffect = 0,
    width = 200,
    height = 50,
    backgroundColor = null,
    coverOriginal = false,
  } = options;

  const dpr = window.devicePixelRatio || 1;
  const pad = Math.max(12, Math.round(fontSize * 0.4));
  
  // Set font family with category-aware fallback stack
  const fontStyle = italic ? 'italic ' : '';
  const isMono = fontFamily === 'Courier Prime' || /mono/i.test(fontFamily);
  const isSerif = /georgia|times|playfair|merriweather/i.test(fontFamily);
  const fallbackFamily = isMono
    ? '"Courier Prime", "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", "DejaVu Sans Mono", monospace'
    : (isSerif ? 'Georgia, "Times New Roman", serif' : 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
  const fontSpec = `${fontStyle}${fontWeight} ${fontSize}px "${fontFamily}", ${fallbackFamily}`;

  // Measure text to accommodate longer or multi-line replacement text without truncation
  const lines = (text || '').split(/\r?\n/);
  const lineH = fontSize * (lineHeight / 100);
  const testCanvas = document.createElement('canvas');
  const testCtx = testCanvas.getContext('2d');
  let maxLineWidth = width;
  let firstLineAscent = fontSize * (isMono ? 0.82 : 0.78);
  let lastLineDescent = fontSize * 0.22;

  if (testCtx) {
    testCtx.font = fontSpec;
    lines.forEach((l, i) => {
      const m = testCtx.measureText(l || 'Hg');
      const measured = testCtx.measureText(l).width + (letterSpacing ? Math.max(0, l.length - 1) * letterSpacing : 0);
      maxLineWidth = Math.max(maxLineWidth, Math.ceil(measured));
      if (i === 0 && typeof m.actualBoundingBoxAscent === 'number') {
        firstLineAscent = m.actualBoundingBoxAscent;
      }
      if (i === lines.length - 1 && typeof m.actualBoundingBoxDescent === 'number') {
        lastLineDescent = m.actualBoundingBoxDescent;
      }
    });
  }

  const baseAscent = (anchorBaselineY !== null && anchorBaselineY !== undefined) ? anchorBaselineY : firstLineAscent;
  const effectiveWidth = Math.max(width, maxLineWidth);
  const neededTextHeight = baseAscent + Math.max(0, lines.length - 1) * lineH + lastLineDescent + Math.max(0, baselineOffset);
  const effectiveHeight = Math.max(height, Math.ceil(neededTextHeight));

  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((effectiveWidth + pad * 2) * dpr);
  canvas.height = Math.ceil((effectiveHeight + pad * 2) * dpr);

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas, padding: pad, width: effectiveWidth + pad * 2, height: effectiveHeight + pad * 2 };

  ctx.scale(dpr, dpr);

  // Only draw flat cover patch if explicitly requested (disabled by default for natural inpainted look)
  if (coverOriginal && backgroundColor && backgroundColor !== 'transparent') {
    ctx.save();
    ctx.fillStyle = backgroundColor;
    ctx.fillRect(pad, pad, width, height);
    ctx.restore();
  }

  ctx.font = fontSpec;
  ctx.fillStyle = color;
  ctx.globalAlpha = clamp(opacity, 0, 100) / 100;
  ctx.textBaseline = 'alphabetic';
  ctx.textRendering = 'geometricPrecision';

  const startY = pad + baseAscent + baselineOffset;

  // Draw lines with ink spread
  lines.forEach((line, idx) => {
    drawTextWithInkSpread(ctx, line, pad, startY + idx * lineH, letterSpacing, inkSpreadEffect);
  });
  ctx.globalAlpha = 1;

  // Apply pixel-level shaders in sequence
  const renderedW = canvas.width;
  const renderedH = canvas.height;

  if (documentQualityEffect > 0) {
    applyDocumentQuality(ctx, renderedW, renderedH, documentQualityEffect);
  }
  if (opacityJitterEffect > 0) {
    applyOpacityJitter(ctx, renderedW, renderedH, opacityJitterEffect);
  }
  if (jpegCompressionEffect > 0) {
    applyJpegCompression(ctx, renderedW, renderedH, jpegCompressionEffect);
  }
  if (noiseGrainEffect > 0) {
    applyNoiseGrain(ctx, renderedW, renderedH, noiseGrainEffect);
  }
  if (blurSoftnessEffect > 0) {
    applyBlurSoftness(ctx, renderedW, renderedH, blurSoftnessEffect);
  }

  return {
    canvas,
    padding: pad,
    width: canvas.width / dpr,
    height: canvas.height / dpr
  };
}
