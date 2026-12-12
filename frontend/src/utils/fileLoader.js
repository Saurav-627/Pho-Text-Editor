/**
 * Utility to process uploaded files (Images & PDFs) into an Image object & data URL
 */
import * as pdfjsLib from 'pdfjs-dist';

// Use locally bundled pdf.js worker so PDFs work reliably offline and online
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();
}

export async function loadDocumentOrImage(file) {
  if (file.type === 'application/pdf') {
    return await renderPdfFirstPage(file);
  } else {
    return await loadImageFile(file);
  }
}

function loadImageFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const dataUrl = e.target.result;
      const img = new Image();
      img.onload = () => {
        resolve({
          file,
          image: img,
          dataUrl,
          width: img.naturalWidth || img.width,
          height: img.naturalHeight || img.height,
          name: file.name
        });
      };
      img.onerror = (err) => reject(new Error('Failed to load image format'));
      img.src = dataUrl;
    };
    reader.onerror = (err) => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

async function renderPdfFirstPage(file) {
  const arrayBuffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const page = await pdf.getPage(1);

  const scale = 2.0; // Render at 2x for crisp OCR
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const context = canvas.getContext('2d');

  await page.render({ canvasContext: context, viewport }).promise;

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
  const convertedFile = new File([blob], file.name.replace(/\.pdf$/i, '.png'), { type: 'image/png' });

  const img = new Image();
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = dataUrl;
  });

  return {
    file: convertedFile,
    image: img,
    dataUrl,
    width: canvas.width,
    height: canvas.height,
    name: convertedFile.name
  };
}
