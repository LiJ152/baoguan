#!/usr/bin/env python3
"""
高精度中英文单据本地 OCR 识别器（基于 RapidOCR / PaddleOCR PP-OCRv4 ONNX）。
支持：
1. 图片文件（PNG / JPG / JPEG / WEBP / BMP）
2. 扫描件 PDF（通过系统 pdftoppm 渲染前 6 页为 200 DPI PNG 后逐页识别）
并按空间坐标把同行文字重排为保留列结构的表格文本，方便 DeepSeek 精准提取报关单。
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def reconstruct_table_lines(ocr_result):
    if not ocr_result:
        return []

    boxes = []
    heights = []
    for item in ocr_result:
        if not item or len(item) < 2:
            continue
        quad, text = item[0], str(item[1] or "").strip()
        if not text:
            continue
        try:
            xs = [float(pt[0]) for pt in quad]
            ys = [float(pt[1]) for pt in quad]
        except Exception:
            continue
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)
        h = max(y_max - y_min, 8.0)
        heights.append(h)
        boxes.append({
            "x": x_min,
            "x_max": x_max,
            "y_center": (y_min + y_max) / 2.0,
            "h": h,
            "text": text,
        })

    if not boxes:
        return []

    heights.sort()
    median_h = heights[len(heights) // 2]
    row_tol = max(10.0, median_h * 0.6)

    boxes.sort(key=lambda b: (b["y_center"], b["x"]))
    rows = []
    for b in boxes:
        placed = False
        for row in reversed(rows[-4:]):
            if abs(b["y_center"] - row["y"]) <= row_tol:
                row["items"].append(b)
                row["y"] = sum(it["y_center"] for it in row["items"]) / len(row["items"])
                placed = True
                break
        if not placed:
            rows.append({"y": b["y_center"], "items": [b]})

    rows.sort(key=lambda r: r["y"])
    output_lines = []
    for row in rows:
        row["items"].sort(key=lambda b: b["x"])
        line = "  |  ".join(it["text"] for it in row["items"])
        if line.strip():
            output_lines.append(line)
    return output_lines


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "missing input file path"}, ensure_ascii=False))
        return

    input_path = Path(sys.argv[1])
    if not input_path.exists():
        print(json.dumps({"ok": False, "error": "file not found"}, ensure_ascii=False))
        return

    ext = input_path.suffix.lower()
    temp_dir = None
    try:
        from rapidocr_onnxruntime import RapidOCR

        ocr = RapidOCR()
        image_paths = []

        if ext == ".pdf":
            pdftoppm = shutil.which("pdftoppm")
            if not pdftoppm:
                print(json.dumps({"ok": False, "error": "pdftoppm not available"}, ensure_ascii=False))
                return
            temp_dir = tempfile.mkdtemp(prefix="baoguan_ocr_")
            out_prefix = os.path.join(temp_dir, "page")
            proc = subprocess.run(
                [pdftoppm, "-png", "-r", "200", "-f", "1", "-l", "6", str(input_path), out_prefix],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                timeout=35,
            )
            if proc.returncode != 0:
                err_msg = proc.stderr.decode("utf-8", errors="ignore").strip() or "pdftoppm failed"
                print(json.dumps({"ok": False, "error": err_msg}, ensure_ascii=False))
                return
            image_paths = sorted(Path(temp_dir).glob("page-*.png"))
        else:
            image_paths = [input_path]

        if not image_paths:
            print(json.dumps({"ok": False, "error": "no renderable pages"}, ensure_ascii=False))
            return

        all_pages_text = []
        total_lines = 0
        for idx, img_p in enumerate(image_paths, start=1):
            res, _ = ocr(str(img_p))
            lines = reconstruct_table_lines(res)
            total_lines += len(lines)
            if lines:
                if len(image_paths) > 1:
                    all_pages_text.append(f"--- 第 {idx} 页 ---")
                all_pages_text.extend(lines)

        text = "\n".join(all_pages_text).strip()
        print(
            json.dumps(
                {
                    "ok": True,
                    "pages": len(image_paths),
                    "lines": total_lines,
                    "text": text[:24000],
                },
                ensure_ascii=False,
            )
        )
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
    finally:
        if temp_dir and os.path.isdir(temp_dir):
            shutil.rmtree(temp_dir, ignore_errors=True)


if __name__ == "__main__":
    main()
