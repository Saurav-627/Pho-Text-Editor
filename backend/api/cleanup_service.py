import base64
import re
import cv2
import numpy as np

def inpaint_text_region(image_data_url, bounds):
    """
    Decodes base64 data URL, creates a binary inpainting mask for the given bounds,
    runs OpenCV Fast Marching Telea inpainting, and returns the cleaned image base64 data URL.
    """
    # Parse base64 header
    match = re.match(r"^data:(image/[a-zA-Z0-9.+-]+);base64,(.+)$", image_data_url)
    if match:
        mime_type = match.group(1)
        b64_data = match.group(2)
    else:
        mime_type = "image/png"
        b64_data = image_data_url

    raw_bytes = base64.b64decode(b64_data)
    nparr = np.frombuffer(raw_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if img is None:
        raise ValueError("Failed to decode base64 image data")

    h, w = img.shape[:2]
    mask = np.zeros((h, w), dtype=np.uint8)

    # Normalize bounds to list
    bounds_list = bounds if isinstance(bounds, list) else [bounds]

    for b in bounds_list:
        left = int(b.get("left", 0))
        top = int(b.get("top", 0))
        width = int(b.get("width", 0))
        height = int(b.get("height", 0))

        # Margin expansion to ensure glyph strokes, descenders, and anti-aliased edges are encompassed
        pad_x = max(3, int(round(width * 0.05)))
        pad_y = max(4, int(round(height * 0.22)))

        x1 = max(0, left - pad_x)
        y1 = max(0, top - pad_y)
        x2 = min(w, left + width + pad_x)
        y2 = min(h, top + height + pad_y)

        if x2 <= x1 or y2 <= y1:
            continue

        # Sample local background from a 3px halo outside the box to preserve interior texture
        hx1 = max(0, x1 - 3)
        hy1 = max(0, y1 - 3)
        hx2 = min(w, x2 + 3)
        hy2 = min(h, y2 + 3)
        halo_mask = np.ones((hy2 - hy1, hx2 - hx1), dtype=bool)
        halo_mask[(y1 - hy1):(y2 - hy1), (x1 - hx1):(x2 - hx1)] = False
        halo_pixels = img[hy1:hy2, hx1:hx2][halo_mask]

        roi = img[y1:y2, x1:x2]
        stroke_mask_added = False

        if len(halo_pixels) >= 8:
            # For wide regions (e.g. full lines across lighting gradients), estimate background per-column
            # from top & bottom halo strips; otherwise use global halo median.
            if (x2 - x1) > (y2 - y1) * 3 and hy1 < y1 and y2 < hy2:
                top_strip = img[hy1:y1, x1:x2].astype(np.float32)
                bot_strip = img[y2:hy2, x1:x2].astype(np.float32)
                tb_strip = np.concatenate([top_strip, bot_strip], axis=0)
                col_bg = np.median(tb_strip, axis=0)  # shape (w_roi, 3)
                bg_field = np.broadcast_to(col_bg[None, :, :], roi.shape)
            else:
                bg_color = np.median(halo_pixels, axis=0).astype(np.float32)
                bg_field = np.broadcast_to(bg_color[None, None, :], roi.shape)

            diff = np.linalg.norm(roi.astype(np.float32) - bg_field, axis=2)
            # Dynamic threshold: at least 14, or 1.6x the halo std-dev to catch anti-aliased edges
            halo_std = float(np.mean(np.std(halo_pixels.astype(np.float32), axis=0)))
            thresh = max(14.0, min(42.0, 14.0 + halo_std * 1.6))
            fg = (diff >= thresh).astype(np.uint8) * 255

            if np.count_nonzero(fg) >= 4:
                # Dilate only the glyph strokes by 3px to fully cover anti-aliased fringes
                k = 3 if height >= 20 else 2
                kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k * 2 + 1, k * 2 + 1))
                dilated = cv2.dilate(fg, kernel, iterations=1)
                mask[y1:y2, x1:x2] = np.maximum(mask[y1:y2, x1:x2], dilated)
                stroke_mask_added = True

        if not stroke_mask_added:
            # Fallback: mask full rectangle if foreground contrast is too low
            cv2.rectangle(mask, (x1, y1), (x2, y2), 255, -1)

    # Run OpenCV Telea Inpainting with radius=4 for smooth natural fill
    cleaned = cv2.inpaint(img, mask, inpaintRadius=4, flags=cv2.INPAINT_TELEA)

    # Encode back to PNG
    success, buffer = cv2.imencode(".png", cleaned)
    if not success:
        raise RuntimeError("Failed to encode inpainting result")

    encoded_b64 = base64.b64encode(buffer).decode("utf-8")
    cleaned_data_url = f"data:image/png;base64,{encoded_b64}"

    return cleaned_data_url
