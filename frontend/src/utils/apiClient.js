/**
 * API Client for PhoText Django Backend
 * Interacts with /api/ocr/ and /api/cleanup-text/
 */

const API_BASE = ''; // Uses Vite proxy in development or relative path in production

export async function requestOcr(file, onProgress) {
  if (onProgress) onProgress(20, 'Uploading image to OCR engine...');
  
  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch(`${API_BASE}/api/ocr/`, {
      method: 'POST',
      body: formData,
    });

    if (onProgress) onProgress(70, 'Analyzing typography and bounding boxes...');

    const data = await res.json();
    if (!res.ok || data.isErroredOnProcessing) {
      throw new Error(data.errorMessage || 'OCR provider returned an error.');
    }

    if (onProgress) onProgress(100, 'OCR Scan Complete!');
    return data;
  } catch (err) {
    console.warn('Backend OCR call failed:', err);
    throw err;
  }
}

export async function requestCleanupText(imageDataUrl, bounds) {
  try {
    const res = await fetch(`${API_BASE}/api/cleanup-text/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageDataUrl,
        bounds
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      throw new Error(errData?.error || `Inpainting failed with status ${res.status}`);
    }

    const data = await res.json();
    return data.cleanedImageDataUrl;
  } catch (err) {
    console.warn('Inpainting cleanup error:', err);
    throw err;
  }
}

export async function checkBackendHealth() {
  try {
    const res = await fetch(`${API_BASE}/api/health/`);
    if (!res.ok) return false;
    const data = await res.json();
    return data.status === 'healthy';
  } catch {
    return false;
  }
}
