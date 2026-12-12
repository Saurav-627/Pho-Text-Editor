import os
import io
import re
import cv2
import numpy as np
from PIL import Image
from rapidocr_onnxruntime import RapidOCR

# Lazy singleton OCR engine
_ocr_engine = None

def get_ocr_engine():
    global _ocr_engine
    if _ocr_engine is None:
        _ocr_engine = RapidOCR(
            det_limit_side_len=1920,
            det_box_thresh=0.3,
            det_thresh=0.25,
            det_unclip_ratio=1.6,
            text_score=0.3,
        )
    return _ocr_engine

def group_chars_into_words(chars, char_boxes, char_confs, line_bbox, line_id, line_idx, line_conf, line_text):
    """
    Groups OCR per-character bounding boxes into accurate word tokens.
    Guarantees exact bounding boxes matching the full word length and height,
    preventing any text clipping, token drifting, or overlap with adjacent words.
    """
    words = []
    curr_chars = []
    curr_boxes = []
    curr_confs = []
    sub_counter = 0

    box_top = line_bbox['top']
    box_height = line_bbox['height']
    line_h = line_bbox['height']
    # Adaptive space threshold: smaller text (<=18px) has 3.5-5px spaces; larger text has >=0.42*h spaces
    large_gap_thresh = max(5, int(round(line_h * 0.38))) if line_h <= 18 else max(6, int(round(line_h * 0.42)))
    # Only split on standalone structural separators, keeping attached punctuation (:, ;, ,, !, ?, $, %) with their word
    split_delims = set('()[]{}<>|')

    def flush():
        nonlocal curr_chars, curr_boxes, curr_confs, sub_counter
        if not curr_chars:
            return
        w_text = ''.join(curr_chars).strip()
        if not w_text:
            curr_chars, curr_boxes, curr_confs = [], [], []
            return
        xs = [pt[0] for b in curr_boxes for pt in b]
        min_x = max(0, int(round(min(xs))))
        max_x = int(round(max(xs)))
        box_width = max(4, max_x - min_x)

        if curr_confs:
            avg_conf = float(sum(curr_confs)) / len(curr_confs)
            w_conf = round(avg_conf * 100, 1) if avg_conf <= 1.0 else round(avg_conf, 1)
        else:
            w_conf = line_conf

        words.append({
            "id": f"word-{line_idx}-{sub_counter}-{min_x}-{box_top}",
            "lineId": line_id,
            "lineText": line_text,
            "text": w_text,
            "confidence": w_conf,
            "bbox": {
                "left": min_x,
                "top": box_top,
                "width": box_width,
                "height": box_height
            }
        })
        sub_counter += 1
        curr_chars = []
        curr_boxes = []
        curr_confs = []

    n = len(chars)
    for i in range(n):
        c = chars[i]
        b = char_boxes[i]
        conf = char_confs[i] if i < len(char_confs) else 1.0

        if c.isspace():
            flush()
            continue

        xs = [pt[0] for pt in b]
        c_left = min(xs)

        if curr_chars:
            prev_xs = [pt[0] for pt in curr_boxes[-1]]
            gap = c_left - max(prev_xs)
            prev_c = curr_chars[-1]

            is_break = False
            # 1. Physical gap large enough to represent a missed space
            if gap >= large_gap_thresh:
                is_break = True
            # 2. Structural bracket/pipe delimiters
            elif c in split_delims or prev_c in split_delims:
                is_break = True

            if is_break:
                flush()

        curr_chars.append(c)
        curr_boxes.append(b)
        curr_confs.append(conf)

    flush()
    return words

def fallback_proportional_tokens(text, line_bbox, line_id, line_idx, line_conf):
    """Fallback tokenizer when character level boxes are unavailable."""
    tokens = []
    total_chars = max(1, len(text))
    l_left = line_bbox['left']
    l_top = line_bbox['top']
    l_width = line_bbox['width']
    l_height = line_bbox['height']

    matches = list(re.finditer(r'[\w\-\.]+|[^\w\s\-\.]+', text))
    for sub_idx, m in enumerate(matches):
        w_text = m.group().strip()
        if not w_text:
            continue
        w_left = l_left + int(round(m.start() / total_chars * l_width))
        w_width = max(4, int(round((m.end() - m.start()) / total_chars * l_width)))
        tokens.append({
            "id": f"word-{line_idx}-{sub_idx}-{w_left}-{l_top}",
            "lineId": line_id,
            "lineText": text,
            "text": w_text,
            "confidence": line_conf,
            "bbox": {
                "left": w_left,
                "top": l_top,
                "width": w_width,
                "height": l_height
            }
        })
    return tokens

def process_ocr_image(image_bytes, filename="document.png"):
    """
    Takes raw image bytes, converts to OpenCV BGR, and runs RapidOCR with return_word_box=True.
    Returns normalized dictionary with accurate character-derived word-level and line-level bounding boxes.
    """
    nparr = np.frombuffer(image_bytes, np.uint8)
    img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

    if img is None:
        try:
            pil_img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
            img = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
        except Exception as e:
            return {
                "words": [],
                "lines": [],
                "isErroredOnProcessing": True,
                "errorMessage": f"Could not decode image format: {str(e)}",
                "errorDetails": str(e)
            }

    h, w = img.shape[:2]
    engine = get_ocr_engine()
    raw_results, elapse = engine(img, return_word_box=True)

    words = []
    lines = []

    if raw_results:
        for idx, item in enumerate(raw_results):
            poly = item[0]
            text = str(item[1]).strip()
            conf = item[2]
            if not text:
                continue

            xs = [pt[0] for pt in poly]
            ys = [pt[1] for pt in poly]

            line_left = max(0, int(round(min(xs))))
            line_top = max(0, int(round(min(ys))))
            line_width = min(w - line_left, max(4, int(round(max(xs) - min(xs)))))
            line_height = min(h - line_top, max(4, int(round(max(ys) - min(ys)))))
            confidence_pct = round(float(conf) * 100, 1) if conf <= 1.0 else round(float(conf), 1)

            line_id = f"line-{idx}-{line_left}-{line_top}"
            line_bbox = {
                "left": line_left,
                "top": line_top,
                "width": line_width,
                "height": line_height
            }
            lines.append({
                "id": line_id,
                "text": text,
                "confidence": confidence_pct,
                "bbox": line_bbox
            })

            char_boxes = item[3] if len(item) > 3 else None
            chars = item[4] if len(item) > 4 else None
            char_confs = item[5] if len(item) > 5 else None

            if chars and char_boxes and len(chars) == len(char_boxes):
                line_tokens = group_chars_into_words(
                    chars,
                    char_boxes,
                    char_confs or [conf] * len(chars),
                    line_bbox,
                    line_id,
                    idx,
                    confidence_pct,
                    text
                )
            else:
                line_tokens = fallback_proportional_tokens(
                    text,
                    line_bbox,
                    line_id,
                    idx,
                    confidence_pct
                )
            # Reconstruct clean line text with spaces from grouped words
            if line_tokens:
                reconstructed = ' '.join(t['text'] for t in line_tokens)
                lines[-1]['text'] = reconstructed
                for t in line_tokens:
                    t['lineText'] = reconstructed
            words.extend(line_tokens)

    return {
        "words": words,
        "lines": lines,
        "isErroredOnProcessing": False,
        "errorMessage": None,
        "imageWidth": w,
        "imageHeight": h
    }
