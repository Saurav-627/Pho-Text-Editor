/**
 * PhoText Image Analysis, Pixel-Accurate Typography Matching & Seamless Patching
 */

// Helper: clamp value between min and max
export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

// Convert RGB to Rec.601 perceptual luminance
export function getLuminance(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

// Convert RGB components to hex string
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(x => {
    const hex = clamp(Math.round(x), 0, 255).toString(16);
    return hex.length === 1 ? '0' + hex : hex;
  }).join('');
}

/**
 * Samples background luminance, color, and noise std-dev by inspecting
 * the surrounding 2-4px halo OUTSIDE the text bounding box.
 */
export function sampleBackgroundAndContrast(bbox, imageData) {
  const pad = 3;
  const imgW = imageData.width;
  const imgH = imageData.height;

  const left = clamp(Math.floor(bbox.left), 0, imgW - 1);
  const top = clamp(Math.floor(bbox.top), 0, imgH - 1);
  const width = clamp(Math.ceil(bbox.width), 1, imgW - left);
  const height = clamp(Math.ceil(bbox.height), 1, imgH - top);

  const x1 = clamp(left - pad, 0, imgW - 1);
  const y1 = clamp(top - pad, 0, imgH - 1);
  const x2 = clamp(left + width + pad, 0, imgW - 1);
  const y2 = clamp(top + height + pad, 0, imgH - 1);

  const haloColors = [];
  const haloLuminances = [];

  for (let y = y1; y <= y2; y++) {
    for (let x = x1; x <= x2; x++) {
      if (x >= left && x < left + width && y >= top && y < top + height) {
        continue;
      }
      const idx = (y * imgW + x) * 4;
      const r = imageData.data[idx];
      const g = imageData.data[idx + 1];
      const b = imageData.data[idx + 2];
      haloColors.push({ r, g, b });
      haloLuminances.push(getLuminance(r, g, b));
    }
  }

  if (haloColors.length < 4) {
    const corners = [
      [0, 0],
      [imgW - 1, 0],
      [0, imgH - 1],
      [imgW - 1, imgH - 1]
    ];
    corners.forEach(([cx, cy]) => {
      const idx = (cy * imgW + cx) * 4;
      const r = imageData.data[idx];
      const g = imageData.data[idx + 1];
      const b = imageData.data[idx + 2];
      haloColors.push({ r, g, b });
      haloLuminances.push(getLuminance(r, g, b));
    });
  }

  const sortedR = haloColors.map(c => c.r).sort((a, b) => a - b);
  const sortedG = haloColors.map(c => c.g).sort((a, b) => a - b);
  const sortedB = haloColors.map(c => c.b).sort((a, b) => a - b);
  const mid = Math.floor(sortedR.length / 2);

  const medR = sortedR[mid] !== undefined ? sortedR[mid] : 240;
  const medG = sortedG[mid] !== undefined ? sortedG[mid] : 240;
  const medB = sortedB[mid] !== undefined ? sortedB[mid] : 240;
  const bgLum = getLuminance(medR, medG, medB);

  // Compute halo luminance std-dev to adapt contrast threshold and grain matching
  const meanLum = haloLuminances.reduce((a, b) => a + b, 0) / Math.max(1, haloLuminances.length);
  const variance = haloLuminances.reduce((acc, l) => acc + (l - meanLum) ** 2, 0) / Math.max(1, haloLuminances.length);
  const haloStd = Math.sqrt(variance);
  const minContrast = clamp(Math.round(16 + haloStd * 1.4), 16, 48);

  return {
    background: bgLum,
    backgroundColor: rgbToHex(medR, medG, medB),
    bgR: medR,
    bgG: medG,
    bgB: medB,
    haloStd,
    minContrast
  };
}

/**
 * Finds exact tight ink pixel bounds inside bbox (with +3px vertical scan margin).
 */
export function getInkBounds(bbox, imageData) {
  const imgW = imageData.width;
  const imgH = imageData.height;
  const left = clamp(Math.floor(bbox.left), 0, imgW - 1);
  const top = clamp(Math.floor(bbox.top) - 2, 0, imgH - 1);
  const right = clamp(Math.ceil(bbox.left + bbox.width), 1, imgW);
  const bottom = clamp(Math.ceil(bbox.top + bbox.height) + 3, 1, imgH);
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);

  const bgStats = sampleBackgroundAndContrast(bbox, imageData);
  const { bgR, bgG, bgB, minContrast } = bgStats;

  let minX = imgW;
  let minY = imgH;
  let maxX = -1;
  let maxY = -1;
  let fgCount = 0;

  for (let y = top; y < bottom; y++) {
    let rowFg = 0;
    let rowMinX = imgW;
    let rowMaxX = -1;
    for (let x = left; x < right; x++) {
      const idx = (y * imgW + x) * 4;
      const dist = Math.hypot(
        imageData.data[idx] - bgR,
        imageData.data[idx + 1] - bgG,
        imageData.data[idx + 2] - bgB
      );
      if (dist >= minContrast) {
        rowFg++;
        if (x < rowMinX) rowMinX = x;
        if (x > rowMaxX) rowMaxX = x;
      }
    }
    // Require at least 2 foreground pixels in a row to ignore isolated 1px JPEG noise
    if (rowFg >= 2) {
      fgCount += rowFg;
      if (rowMinX < minX) minX = rowMinX;
      if (rowMaxX > maxX) maxX = rowMaxX;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  if (maxX < minX || maxY < minY || fgCount < 2) {
    return {
      minX: left,
      minY: clamp(Math.floor(bbox.top), 0, imgH - 1),
      maxX: right - 1,
      maxY: bottom - 1,
      inkWidth: width,
      inkHeight: Math.max(1, Math.ceil(bbox.height)),
      fgCount: 0,
      bgStats
    };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    inkWidth: Math.max(1, maxX - minX + 1),
    inkHeight: Math.max(1, maxY - minY + 1),
    fgCount,
    bgStats
  };
}

/**
 * Tight bounding box calculation from edge contrast histogram projection
 */
export function refineTightBoundingBox(bbox, imageData) {
  const left = clamp(Math.floor(bbox.left), 0, imageData.width - 1);
  const top = clamp(Math.floor(bbox.top), 0, imageData.height - 1);
  const width = clamp(Math.ceil(bbox.width), 1, imageData.width - left);
  const height = clamp(Math.ceil(bbox.height), 1, imageData.height - top);

  if (width < 6 || height < 6) return bbox;

  const ink = getInkBounds({ left, top, width, height }, imageData);
  if (ink.fgCount < 2) return bbox;

  return {
    left: ink.minX,
    top: top,
    width: Math.max(ink.inkWidth, Math.round(width * 0.9)),
    height: height
  };
}

/**
 * Extracts the exact text foreground color by isolating core glyph pixels
 * with the highest contrast distance against the local background.
 */
export function extractTextColor(bbox, imageData, fallback = '#111827') {
  const left = clamp(Math.round(bbox.left), 0, imageData.width - 1);
  const top = clamp(Math.round(bbox.top), 0, imageData.height - 1);
  const width = clamp(Math.round(bbox.width), 1, imageData.width - left);
  const height = clamp(Math.round(bbox.height), 1, imageData.height - top);

  const bgStats = sampleBackgroundAndContrast({ left, top, width, height }, imageData);
  const { bgR, bgG, bgB, minContrast } = bgStats;

  const contrastPixels = [];

  for (let y = top; y < top + height; y += 1) {
    for (let x = left; x < left + width; x += 1) {
      const idx = (y * imageData.width + x) * 4;
      const r = imageData.data[idx];
      const g = imageData.data[idx + 1];
      const b = imageData.data[idx + 2];

      const dist = Math.hypot(r - bgR, g - bgG, b - bgB);
      if (dist >= minContrast) {
        contrastPixels.push({ r, g, b, dist });
      }
    }
  }

  if (contrastPixels.length < 3) {
    return bgStats.background < 128 ? '#f8fafc' : fallback;
  }

  // Sort descending by contrast distance and take top 30% core glyph pixels (avoids anti-aliased edges)
  contrastPixels.sort((a, b) => b.dist - a.dist);
  const topCount = Math.max(3, Math.round(0.30 * contrastPixels.length));
  const topSlice = contrastPixels.slice(0, topCount);

  const sum = topSlice.reduce((acc, p) => ({
    r: acc.r + p.r,
    g: acc.g + p.g,
    b: acc.b + p.b
  }), { r: 0, g: 0, b: 0 });

  return rgbToHex(sum.r / topSlice.length, sum.g / topSlice.length, sum.b / topSlice.length);
}

// Shared offscreen canvas for metric measurements
let _measureCtx = null;
function getMeasureCtx() {
  if (!_measureCtx && typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    _measureCtx = c.getContext('2d');
  }
  return _measureCtx;
}

export function buildFontSpec(fontFamily, fontSize, fontWeight = 400, italic = false) {
  const fontStyle = italic ? 'italic ' : '';
  const isMono = fontFamily === 'Courier Prime' || /mono/i.test(fontFamily);
  const isSerif = /georgia|times|playfair|merriweather/i.test(fontFamily);
  const fallbackFamily = isMono
    ? '"Courier Prime", "SF Mono", Menlo, Monaco, Consolas, "Liberation Mono", "DejaVu Sans Mono", monospace'
    : (isSerif ? 'Georgia, "Times New Roman", serif' : 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif');
  return `${fontStyle}${fontWeight} ${fontSize}px "${fontFamily}", ${fallbackFamily}`;
}

export function measureRenderedTextWidth(text, style = {}) {
  const ctx = getMeasureCtx();
  if (!ctx || !text) return 0;
  ctx.font = buildFontSpec(
    style.fontFamily || 'Inter',
    style.fontSize || 24,
    style.fontWeight || 400,
    style.italic || false
  );
  const ls = style.letterSpacing || 0;
  return ctx.measureText(text).width + (ls ? Math.max(0, text.length - 1) * ls : 0);
}

/**
 * Binary-searches exact fontSize so that rendered glyph height
 * (actualBoundingBoxAscent + actualBoundingBoxDescent) matches the actual ink height.
 */
export function estimateFontSize(text, bbox, fontFamily = 'Inter', fontWeight = 400, italic = false, imageData = null) {
  if (!bbox || !bbox.height) return 24;

  const ink = imageData ? getInkBounds(bbox, imageData) : null;
  const targetH = ink && ink.fgCount >= 4 ? ink.inkHeight : Math.max(6, bbox.height * 0.82);

  const ctx = getMeasureCtx();
  const sampleText = (text || '').trim() || 'Hg';

  if (ctx) {
    ctx.font = buildFontSpec(fontFamily, 20, fontWeight, italic);
    const probe = ctx.measureText(sampleText);
    if (typeof probe.actualBoundingBoxAscent === 'number' && typeof probe.actualBoundingBoxDescent === 'number') {
      let lo = 6;
      let hi = 240;
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2;
        ctx.font = buildFontSpec(fontFamily, mid, fontWeight, italic);
        const m = ctx.measureText(sampleText);
        const h = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
        if (h < targetH) {
          lo = mid;
        } else {
          hi = mid;
        }
      }
      return clamp(Math.round(((lo + hi) / 2) * 2) / 2, 8, 200);
    }
  }

  const isMono = fontFamily === 'Courier Prime' || /mono/i.test(fontFamily);
  if (isMono || bbox.height <= 14) {
    return Math.max(8, bbox.height);
  }
  return clamp(Math.round(bbox.height * 0.85), 10, 180);
}

/**
 * Computes the exact baseline Y coordinate (relative to bbox.top) from the original
 * text's inkBounds and font metrics so replacement text stays locked on the exact same line.
 */
export function computeAnchorBaselineY(text, fontFamily, fontSize, fontWeight, italic, bbox, inkBounds) {
  if (!inkBounds || inkBounds.fgCount < 2 || !bbox) return null;
  const ctx = getMeasureCtx();
  const sampleText = (text || '').trim() || 'Hg';
  if (!ctx) return (inkBounds.minY - bbox.top) + fontSize * 0.78;

  ctx.font = buildFontSpec(fontFamily, fontSize, fontWeight, italic);
  const m = ctx.measureText(sampleText);
  const origAscent = typeof m.actualBoundingBoxAscent === 'number' ? m.actualBoundingBoxAscent : fontSize * 0.78;
  const origDescent = typeof m.actualBoundingBoxDescent === 'number' ? m.actualBoundingBoxDescent : fontSize * 0.18;

  const fromTop = (inkBounds.minY - bbox.top) + origAscent;
  const fromBot = (inkBounds.maxY + 1 - bbox.top) - origDescent;
  return Math.round(((fromTop + fromBot) / 2) * 2) / 2;
}

/**
 * Legacy helper kept for compatibility (returns 0 so the user's baseline slider starts centered).
 */
export function computeBaselineOffset() {
  return 0;
}

/**
 * Estimates font weight (300..800) from average horizontal stroke thickness relative to fontSize.
 */
export function estimateFontWeight(bbox, imageData, fontSize = null) {
  if (!bbox || !imageData) return 400;
  const ink = getInkBounds(bbox, imageData);
  if (ink.fgCount < 4) return 400;

  const { minX, maxX, minY, maxY, bgStats } = ink;
  const { bgR, bgG, bgB, minContrast } = bgStats;

  let runSum = 0;
  let runCount = 0;

  for (let y = minY; y <= maxY; y++) {
    let curRun = 0;
    for (let x = minX; x <= maxX; x++) {
      const idx = (y * imageData.width + x) * 4;
      const dist = Math.hypot(
        imageData.data[idx] - bgR,
        imageData.data[idx + 1] - bgG,
        imageData.data[idx + 2] - bgB
      );
      if (dist >= minContrast) {
        curRun++;
      } else if (curRun > 0) {
        // Ignore very wide horizontal bars (underscores, top/bottom of E/T/Z)
        if (curRun <= Math.max(3, ink.inkHeight * 0.45)) {
          runSum += curRun;
          runCount++;
        }
        curRun = 0;
      }
    }
    if (curRun > 0 && curRun <= Math.max(3, ink.inkHeight * 0.45)) {
      runSum += curRun;
      runCount++;
    }
  }

  const refH = fontSize || Math.max(10, ink.inkHeight / 0.75);
  if (runCount === 0) return 400;

  const avgStroke = runSum / runCount;
  const ratio = avgStroke / refH;

  if (ratio >= 0.21) return 800;
  if (ratio >= 0.165) return 700;
  if (ratio >= 0.13) return 600;
  if (ratio >= 0.105) return 500;
  if (ratio <= 0.065) return 300;
  return 400;
}

/**
 * Detects italic slant by comparing top-third vs bottom-third horizontal ink centroids.
 */
export function estimateItalic(bbox, imageData) {
  if (!bbox || !imageData || bbox.height < 14) return false;
  const ink = getInkBounds(bbox, imageData);
  if (ink.inkHeight < 14 || ink.fgCount < 10) return false;

  const { minX, maxX, minY, maxY, inkHeight, bgStats } = ink;
  const { bgR, bgG, bgB, minContrast } = bgStats;

  const topEnd = minY + Math.floor(inkHeight * 0.3);
  const botStart = maxY - Math.floor(inkHeight * 0.3);

  let topX = 0, topN = 0;
  let botX = 0, botN = 0;

  for (let y = minY; y <= maxY; y++) {
    if (y > topEnd && y < botStart) continue;
    for (let x = minX; x <= maxX; x++) {
      const idx = (y * imageData.width + x) * 4;
      const dist = Math.hypot(
        imageData.data[idx] - bgR,
        imageData.data[idx + 1] - bgG,
        imageData.data[idx + 2] - bgB
      );
      if (dist >= minContrast) {
        if (y <= topEnd) { topX += x; topN++; }
        else { botX += x; botN++; }
      }
    }
  }

  if (topN < 4 || botN < 4) return false;
  const shift = (topX / topN) - (botX / botN);
  return shift > inkHeight * 0.11;
}

/**
 * Smart font family detector using pixel-level IoU matching across
 * Sans-Serif, Serif, and Monospace fonts (no brittle punctuation overrides).
 */
export function estimateFontFamily(text, lineText = '', bbox = null, imageData = null, fontWeight = 400) {
  const ctx = getMeasureCtx();
  if (bbox && imageData && ctx && (text || '').trim().length >= 1) {
    const ink = getInkBounds(bbox, imageData);
    if (ink.fgCount >= 4 && ink.inkHeight >= 6 && ink.inkWidth >= 3) {
      const { minX, minY, inkWidth, inkHeight, bgStats } = ink;
      const { bgR, bgG, bgB, minContrast } = bgStats;

      // Build binary foreground mask of the actual image text
      const targetMask = new Uint8Array(inkWidth * inkHeight);
      for (let y = 0; y < inkHeight; y++) {
        for (let x = 0; x < inkWidth; x++) {
          const idx = ((minY + y) * imageData.width + (minX + x)) * 4;
          const dist = Math.hypot(
            imageData.data[idx] - bgR,
            imageData.data[idx + 1] - bgG,
            imageData.data[idx + 2] - bgB
          );
          if (dist >= minContrast) {
            targetMask[y * inkWidth + x] = 1;
          }
        }
      }

      const candidates = [
        'Inter',
        'Arial',
        'Roboto',
        'Lato',
        'Poppins',
        'Montserrat',
        'Outfit',
        'Georgia',
        'Times New Roman',
        'Playfair Display',
        'Merriweather',
        'Courier Prime',
      ];
      const testCanvas = document.createElement('canvas');
      testCanvas.width = inkWidth;
      testCanvas.height = inkHeight;
      const tCtx = testCanvas.getContext('2d', { willReadFrequently: true });

      if (tCtx) {
        let bestFont = 'Inter';
        let bestScore = -1;

        for (const candidate of candidates) {
          const matchedSize = estimateFontSize(text, bbox, candidate, fontWeight, false, imageData);
          tCtx.clearRect(0, 0, inkWidth, inkHeight);
          tCtx.font = buildFontSpec(candidate, matchedSize, fontWeight, false);
          tCtx.fillStyle = '#000000';
          tCtx.textBaseline = 'alphabetic';
          const m = tCtx.measureText(text);
          const ascent = typeof m.actualBoundingBoxAscent === 'number' ? m.actualBoundingBoxAscent : matchedSize * 0.78;
          tCtx.fillText(text, 0, ascent);

          const candData = tCtx.getImageData(0, 0, inkWidth, inkHeight).data;
          let intersection = 0;
          let union = 0;
          for (let i = 0; i < inkWidth * inkHeight; i++) {
            const cOn = candData[i * 4 + 3] >= 64 ? 1 : 0;
            const tOn = targetMask[i];
            if (cOn && tOn) intersection++;
            if (cOn || tOn) union++;
          }
          const iou = union > 0 ? intersection / union : 0;
          if (iou > bestScore) {
            bestScore = iou;
            bestFont = candidate;
          }
        }

        return bestFont;
      }
    }
  }

  return 'Inter';
}

/**
 * Refines fontWeight (300..800) by pixel-IoU against the actual image text
 * using the already-matched fontFamily and fontSize.
 */
export function refineFontWeightByIoU(text, bbox, imageData, fontFamily, fontSize, italic = false, fallbackWeight = 400) {
  const ctx = getMeasureCtx();
  if (!bbox || !imageData || !ctx || (text || '').trim().length < 1) return fallbackWeight;

  const ink = getInkBounds(bbox, imageData);
  if (ink.fgCount < 4 || ink.inkHeight < 6 || ink.inkWidth < 3) return fallbackWeight;

  const { minX, minY, inkWidth, inkHeight, bgStats } = ink;
  const { bgR, bgG, bgB, minContrast } = bgStats;

  const targetMask = new Uint8Array(inkWidth * inkHeight);
  for (let y = 0; y < inkHeight; y++) {
    for (let x = 0; x < inkWidth; x++) {
      const idx = ((minY + y) * imageData.width + (minX + x)) * 4;
      const dist = Math.hypot(
        imageData.data[idx] - bgR,
        imageData.data[idx + 1] - bgG,
        imageData.data[idx + 2] - bgB
      );
      if (dist >= minContrast) targetMask[y * inkWidth + x] = 1;
    }
  }

  const testCanvas = document.createElement('canvas');
  testCanvas.width = inkWidth;
  testCanvas.height = inkHeight;
  const tCtx = testCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return fallbackWeight;

  const weights = [300, 400, 500, 600, 700, 800];
  let bestWeight = fallbackWeight;
  let bestScore = -1;

  for (const w of weights) {
    tCtx.clearRect(0, 0, inkWidth, inkHeight);
    tCtx.font = buildFontSpec(fontFamily, fontSize, w, italic);
    tCtx.fillStyle = '#000000';
    tCtx.textBaseline = 'alphabetic';
    const m = tCtx.measureText(text);
    const ascent = typeof m.actualBoundingBoxAscent === 'number' ? m.actualBoundingBoxAscent : fontSize * 0.78;
    tCtx.fillText(text, 0, ascent);

    const candData = tCtx.getImageData(0, 0, inkWidth, inkHeight).data;
    let intersection = 0;
    let union = 0;
    for (let i = 0; i < inkWidth * inkHeight; i++) {
      const cOn = candData[i * 4 + 3] >= 64 ? 1 : 0;
      const tOn = targetMask[i];
      if (cOn && tOn) intersection++;
      if (cOn || tOn) union++;
    }
    const iou = union > 0 ? intersection / union : 0;
    if (iou > bestScore) {
      bestScore = iou;
      bestWeight = w;
    }
  }

  return bestWeight;
}

/**
 * Estimates subtle blur & noise grain from the image around bbox so edited text
 * blends naturally with camera/scanned/compressed images without looking pasted on.
 */
export function estimateAutoRealism(bbox, imageData) {
  if (!bbox || !imageData) {
    return { blurSoftnessEffect: 0, noiseGrainEffect: 0 };
  }

  const ink = getInkBounds(bbox, imageData);
  const haloStd = ink.bgStats?.haloStd || 0;

  // Map background std-dev to subtle noise grain (0..22%)
  const noiseGrainEffect = haloStd > 2.5 ? clamp(Math.round((haloStd - 2) * 1.4), 0, 22) : 0;

  // Measure edge gradient softness across horizontal transitions
  const { minX, maxX, minY, maxY, bgStats } = ink;
  const { bgR, bgG, bgB, minContrast } = bgStats;
  let softTransitions = 0;
  let totalTransitions = 0;

  for (let y = minY; y <= maxY; y += 2) {
    let prevDist = 0;
    for (let x = minX; x <= maxX; x++) {
      const idx = (y * imageData.width + x) * 4;
      const dist = Math.hypot(
        imageData.data[idx] - bgR,
        imageData.data[idx + 1] - bgG,
        imageData.data[idx + 2] - bgB
      );
      if (x > minX) {
        const delta = Math.abs(dist - prevDist);
        if (delta > 5 && delta < minContrast * 1.5) softTransitions++;
        if (delta > 5) totalTransitions++;
      }
      prevDist = dist;
    }
  }

  const softRatio = totalTransitions > 4 ? softTransitions / totalTransitions : 0;
  const blurSoftnessEffect = softRatio > 0.45 ? clamp(Math.round((softRatio - 0.4) * 28), 0, 16) : 0;

  return { blurSoftnessEffect, noiseGrainEffect };
}

/**
 * Client-side fallback when backend inpainting is unavailable:
 * Creates a smooth gradient-interpolated patch from the 4 edges of bbox + matching halo grain,
 * with feathered alpha edges so there is never a harsh flat rectangle.
 */
export function createSeamlessClientPatch(bbox, imageData, pad = null) {
  const padX = pad !== null ? pad : 4;
  const padY = pad !== null ? pad : Math.max(4, Math.round((bbox.height || 16) * 0.22));
  const imgW = imageData.width;
  const imgH = imageData.height;
  const x1 = clamp(Math.floor(bbox.left) - padX, 0, imgW - 1);
  const y1 = clamp(Math.floor(bbox.top) - padY, 0, imgH - 1);
  const x2 = clamp(Math.ceil(bbox.left + bbox.width) + padX, 1, imgW);
  const y2 = clamp(Math.ceil(bbox.top + bbox.height) + padY, 1, imgH);
  const w = Math.max(1, x2 - x1);
  const h = Math.max(1, y2 - y1);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const out = ctx.createImageData(w, h);
  const bgStats = sampleBackgroundAndContrast(bbox, imageData);
  const noiseAmp = Math.min(8, bgStats.haloStd * 0.8);

  const getPx = (px, py) => {
    const cx = clamp(px, 0, imgW - 1);
    const cy = clamp(py, 0, imgH - 1);
    const i = (cy * imgW + cx) * 4;
    return [imageData.data[i], imageData.data[i + 1], imageData.data[i + 2]];
  };

  for (let y = 0; y < h; y++) {
    const v = h > 1 ? y / (h - 1) : 0.5;
    const topPx = getPx(x1 + Math.round(v * 0), y1 - 1);
    const botPx = getPx(x1, y2);
    for (let x = 0; x < w; x++) {
      const u = w > 1 ? x / (w - 1) : 0.5;
      const tP = getPx(x1 + x, y1 - 1);
      const bP = getPx(x1 + x, y2);
      const lP = getPx(x1 - 1, y1 + y);
      const rP = getPx(x2, y1 + y);

      // Inverse-distance weighted blend of 4 border pixels
      const wT = 1 / (y + 1);
      const wB = 1 / (h - y);
      const wL = 1 / (x + 1);
      const wR = 1 / (w - x);
      const wSum = wT + wB + wL + wR;

      const jitter = noiseAmp > 0 ? (Math.random() - 0.5) * noiseAmp : 0;
      const r = clamp(Math.round((tP[0] * wT + bP[0] * wB + lP[0] * wL + rP[0] * wR) / wSum + jitter), 0, 255);
      const g = clamp(Math.round((tP[1] * wT + bP[1] * wB + lP[1] * wL + rP[1] * wR) / wSum + jitter), 0, 255);
      const b = clamp(Math.round((tP[2] * wT + bP[2] * wB + lP[2] * wL + rP[2] * wR) / wSum + jitter), 0, 255);

      // Feather alpha on outer 2px border
      const edgeDist = Math.min(x, y, w - 1 - x, h - 1 - y);
      const alpha = edgeDist < 2 ? Math.round(((edgeDist + 1) / 3) * 255) : 255;

      const idx = (y * w + x) * 4;
      out.data[idx] = r;
      out.data[idx + 1] = g;
      out.data[idx + 2] = b;
      out.data[idx + 3] = alpha;
    }
  }

  ctx.putImageData(out, 0, 0);
  return {
    dataUrl: canvas.toDataURL('image/png'),
    left: x1,
    top: y1,
    width: w,
    height: h
  };
}
