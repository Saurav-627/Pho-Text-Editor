# PhoText - AI Photo & Document Text Editor (PWA)

A full-stack Progressive Web App reverse-engineered from [PhoText](https://photext.com/) using the [REA (morluto/rea)](https://github.com/morluto/rea) methodology.

## Features
- **Upload & Scan**: Drag & drop or upload photos, screenshots, and PDFs (with locally bundled `pdf.js` worker).
- **Deep OCR Detection**: Powered by RapidOCR (ONNX Runtime) with high-res small-text detection (`det_limit_side_len=1920`), adaptive word grouping, and automatic edge contrast tightening.
- **Auto Typography Matching**:
  - Auto-samples foreground text color from core glyph pixels against the local background halo.
  - Binary-searches exact font size to match actual ink pixel height (`actualBoundingBoxAscent + actualBoundingBoxDescent`) and aligns the pixel baseline.
  - Pixel-level IoU matching across 12 Sans-Serif, Serif, and Monospace fonts (`Inter`, `Arial`, `Roboto`, `Lato`, `Poppins`, `Montserrat`, `Outfit`, `Georgia`, `Times New Roman`, `Playfair Display`, `Merriweather`, `Courier Prime`) and font weights (`300` to `800`).
  - Automatic italic slant detection and same-line word reflow so longer edits never overlap adjacent words.
- **Seamless Stroke-Aware Inpainting**: Automatically erases original text without leaving a flat background box using OpenCV stroke-aware Telea inpainting (`/api/cleanup-text/`) with gradient-aware per-column background estimation and a feathered client-side fallback.
- **6 Photorealistic Realism Shaders** (with automatic blur & grain estimation from the surrounding image):
  1. **Ink Spread & Bleed**: Simulates capillary ink absorption into paper fibers.
  2. **Noise / Film Grain**: Adds camera sensor ISO grain.
  3. **JPEG DCT Artifacts**: Emulates 8x8 DCT quantization blockiness.
  4. **Opacity Jitter**: Micro-variations in toner & typewriter ribbon deposition.
  5. **Optical Softness**: Removes digital vector sharpness to blend into camera focus.
  6. **Document Aging**: Scanner contrast curves and paper tone degradation.
- **Full Resolution Export**: Export to PNG, JPEG, WebP, or PDF without quality loss.
- **PWA Ready**: Web App Manifest, Network-First Service Worker, and installable app shell.

---

## Architecture

- **Backend**: Django 6 + Django REST Framework + RapidOCR (ONNX Runtime) + OpenCV Telea Inpainting (managed with `uv`, Port 8000)
- **Frontend**: React 19 + Vite + Vanilla CSS Design System + PWA Service Worker (Port 5173)

---

## Running Locally

### Backend (Django + `uv`)
```bash
cd backend
# Install dependencies with uv
uv sync
# Run server
uv run python manage.py runserver 0.0.0.0:8000
```

### Frontend (React PWA)
```bash
cd frontend
# Install dependencies
npm install
# Start development server
npm run dev
```

Visit: `http://localhost:5173`
