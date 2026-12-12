/**
 * Utility to process uploaded image files into an Image object & data URL
 */

export async function loadDocumentOrImage(file) {
  if (!file || !file.type.startsWith('image/')) {
    throw new Error('Unsupported file type. Please upload a PNG, JPG, JPEG, or WebP image.');
  }
  return await loadImageFile(file);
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
      img.onerror = () => reject(new Error('Failed to load image format'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}
