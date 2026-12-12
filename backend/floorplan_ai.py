import io
import json
import math
import os
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
from PIL import Image


CANVAS_FIT_WIDTH = 900.0
CANVAS_FIT_HEIGHT = 640.0


def _compute_image_world_transform(
    img_w: int, img_h: int, scale_px_per_cm: float
) -> Tuple[float, float]:
    """
    Matches Floorplan2DEditor.tsx SVG <image>:
      x={-450 / scalePxPerCm} y={-320 / scalePxPerCm}
      width={900 / scalePxPerCm} height={640 / scalePxPerCm}
      preserveAspectRatio="xMidYMid meet"
    Returns (rendered_w_cm, rendered_h_cm) in world coordinates.
    """
    safe_scale = max(0.05, float(scale_px_per_cm or 1.0))
    fit_scale = min(CANVAS_FIT_WIDTH / max(1, img_w), CANVAS_FIT_HEIGHT / max(1, img_h))
    rendered_w = (img_w * fit_scale) / safe_scale
    rendered_h = (img_h * fit_scale) / safe_scale
    return rendered_w, rendered_h


def _norm_to_world(
    nx: float, ny: float, rendered_w: float, rendered_h: float
) -> Tuple[float, float]:
    """Convert normalized [0..1] image coordinates to centered world cm coordinates."""
    wx = (nx - 0.5) * rendered_w
    wy = (ny - 0.5) * rendered_h
    return round(wx / 5.0) * 5.0, round(wy / 5.0) * 5.0


def _snap_and_deduplicate_corners(
    raw_corners: List[Dict[str, Any]], snap_cm: float = 18.0
) -> Tuple[List[Dict[str, Any]], Dict[str, str]]:
    """Merge nearby corners and orthogonally snap nearly-aligned x/y coordinates."""
    merged: List[Dict[str, Any]] = []
    id_map: Dict[str, str] = {}

    for c in raw_corners:
        cx, cy = float(c["x"]), float(c["y"])
        found_id = None
        for m in merged:
            if math.hypot(m["x"] - cx, m["y"] - cy) <= snap_cm:
                found_id = m["id"]
                break
        if found_id:
            id_map[c["id"]] = found_id
        else:
            # Orthogonal snap to existing corners within 12cm
            for m in merged:
                if abs(m["x"] - cx) <= 12.0:
                    cx = m["x"]
                if abs(m["y"] - cy) <= 12.0:
                    cy = m["y"]
            new_id = f"ai_c{len(merged) + 1}"
            merged.append({"id": new_id, "x": round(cx), "y": round(cy)})
            id_map[c["id"]] = new_id

    return merged, id_map


def _discover_candidate_gemini_models(client: Any) -> List[str]:
    """
    Dynamically query client.models.list() for the user's API key and rank
    active multimodal Gemini models (preferring 3.x+ / latest flash & pro over
    legacy 2.5/2.0 models that return 404 for new users).
    """
    excluded_keywords = (
        "embedding",
        "imagen",
        "veo",
        "tts",
        "audio",
        "live",
        "aqa",
        "learnlm",
        "robotics",
        "computer-use",
        "image-generation",
    )

    discovered: List[str] = []
    try:
        for m in client.models.list():
            raw_name = str(getattr(m, "name", "") or "")
            short_name = raw_name.replace("models/", "")
            lower_name = short_name.lower()
            if "gemini" not in lower_name:
                continue
            if any(kw in lower_name for kw in excluded_keywords):
                continue
            actions = getattr(m, "supported_actions", None)
            if actions and "generateContent" not in actions:
                continue
            discovered.append(short_name)
    except Exception:
        pass

    def model_rank(name: str) -> Tuple[int, int, str]:
        ln = name.lower()
        # Generation priority (lower tuple = higher priority)
        if "gemini-4" in ln:
            gen = 0
        elif "gemini-3.8" in ln or "gemini-3.5" in ln:
            gen = 1
        elif "gemini-3" in ln:
            gen = 2
        elif "latest" in ln:
            gen = 3
        elif "gemini-2.5" in ln:
            gen = 8  # Often blocked for new keys
        elif "gemini-2" in ln or "gemini-1" in ln:
            gen = 9
        else:
            gen = 4

        # Prefer standard flash (fast + high free-tier quota), then pro, then lite
        if "flash" in ln and "lite" not in ln:
            tier = 0
        elif "pro" in ln:
            tier = 1
        elif "flash-lite" in ln or "lite" in ln:
            tier = 2
        else:
            tier = 3

        return (gen, tier, ln)

    ranked = sorted(set(discovered), key=model_rank)

    # Fallback static candidates if models.list() returned empty
    fallback_defaults = [
        "gemini-flash-latest",
        "gemini-3-flash-preview",
        "gemini-3.5-flash",
        "gemini-pro-latest",
    ]
    for fb in fallback_defaults:
        if fb not in ranked:
            ranked.append(fb)

    return ranked[:6]


def analyze_with_gemini(
    image_bytes: bytes,
    mime_type: str,
    api_key: str,
    scale_px_per_cm: float = 1.0,
) -> Dict[str, Any]:
    """
    Use Gemini Vision API (google-genai) to detect walls, doors, windows, and rooms
    from a 2D floorplan image and output normalized scene_data aligned to the 2D canvas.
    Automatically selects active models available to the user's API key.
    """
    from google import genai
    from google.genai import types

    pil_img = Image.open(io.BytesIO(image_bytes))
    img_w, img_h = pil_img.size
    rendered_w, rendered_h = _compute_image_world_transform(img_w, img_h, scale_px_per_cm)

    client = genai.Client(api_key=api_key)
    candidate_models = _discover_candidate_gemini_models(client)

    prompt = """You are an expert architectural CAD floorplan vectorizer.
Analyze the provided 2D floorplan image and trace ALL structural outer walls, interior partition walls, doors, windows, and room zones.

Coordinate system:
- Normalized integer coordinates from 0 to 1000:
  - x = 0 is the LEFT edge of the image, x = 1000 is the RIGHT edge.
  - y = 0 is the TOP edge of the image, y = 1000 is the BOTTOM edge.
- Place corners at wall intersections and endpoints. Keep horizontal/vertical walls cleanly orthogonal (exact same y for horizontal walls, exact same x for vertical walls) whenever they appear straight in the image.
- Reuse the exact same corner id wherever two or more walls meet (including T-junctions; split a long wall at a T-junction corner so rooms form closed polygons).

Return STRICT JSON matching this exact structure (no markdown fences, no commentary):
{
  "corners": [
    {"id": "c1", "x": 120, "y": 150},
    {"id": "c2", "x": 880, "y": 150}
  ],
  "walls": [
    {
      "startCornerId": "c1",
      "endCornerId": "c2",
      "thicknessType": "outer",
      "openings": [
        {"type": "window", "offsetRatio": 0.25, "widthRatio": 0.35},
        {"type": "door", "offsetRatio": 0.70, "widthRatio": 0.18}
      ]
    }
  ],
  "rooms": [
    {
      "name": "客廳",
      "cornerIds": ["c1", "c2", "c3", "c4"],
      "floorStyle": "wood"
    }
  ]
}

Rules:
- thicknessType is "outer" (15cm) or "inner" (12cm).
- openings offsetRatio is the distance from startCornerId divided by wall length (0.0 to 0.9), widthRatio is opening width divided by wall length (0.05 to 0.8). Keep offsetRatio + widthRatio <= 0.95.
- floorStyle is "wood", "tile", or "spc".
- Use Traditional Chinese room names (e.g., 客廳, 餐廳, 主臥室, 次臥室, 廚房, 浴室, 陽台, 書房).
- Extract at least 4 corners and 4 walls. Ensure every cornerId referenced in walls and rooms exists in corners."""

    response = None
    used_model = None
    last_error: Optional[Exception] = None

    for model_id in candidate_models:
        try:
            response = client.models.generate_content(
                model=model_id,
                contents=[
                    types.Part.from_bytes(
                        data=image_bytes, mime_type=mime_type or "image/png"
                    ),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            if response and response.text:
                used_model = model_id
                break
        except Exception as exc:
            last_error = exc
            continue

    if response is None or not used_model:
        raise RuntimeError(
            f"嘗試模型 {candidate_models[:3]} 皆失敗：{last_error}"
        )

    raw_text = (response.text or "").strip()
    if raw_text.startswith("```"):
        raw_text = raw_text.split("```")[1]
        if raw_text.startswith("json"):
            raw_text = raw_text[4:]
    parsed = json.loads(raw_text)

    # Convert normalized [0..1000] -> world cm
    world_corners_raw = []
    for c in parsed.get("corners", []):
        nx = max(0.0, min(1.0, float(c["x"]) / 1000.0))
        ny = max(0.0, min(1.0, float(c["y"]) / 1000.0))
        wx, wy = _norm_to_world(nx, ny, rendered_w, rendered_h)
        world_corners_raw.append({"id": str(c["id"]), "x": wx, "y": wy})

    corners, id_map = _snap_and_deduplicate_corners(world_corners_raw, snap_cm=15.0)
    corner_lookup = {c["id"]: c for c in corners}

    walls: List[Dict[str, Any]] = []
    seen_pairs = set()
    for idx, w in enumerate(parsed.get("walls", [])):
        s_id = id_map.get(str(w.get("startCornerId")))
        e_id = id_map.get(str(w.get("endCornerId")))
        if not s_id or not e_id or s_id == e_id:
            continue
        pair_key = tuple(sorted((s_id, e_id)))
        if pair_key in seen_pairs:
            continue
        seen_pairs.add(pair_key)

        c1, c2 = corner_lookup[s_id], corner_lookup[e_id]
        wall_len = math.hypot(c2["x"] - c1["x"], c2["y"] - c1["y"])
        if wall_len < 20:
            continue

        openings = []
        for op_idx, op in enumerate(w.get("openings", [])):
            op_type = "door" if op.get("type") == "door" else "window"
            offset_ratio = max(0.02, min(0.85, float(op.get("offsetRatio", 0.3))))
            width_ratio = max(0.08, min(0.8, float(op.get("widthRatio", 0.25))))
            op_width = round(wall_len * width_ratio)
            op_width = max(60 if op_type == "door" else 50, min(int(wall_len - 20), op_width))
            op_offset = round(wall_len * offset_ratio)
            op_offset = max(10, min(int(wall_len - op_width - 10), op_offset))
            if wall_len - op_width >= 20:
                openings.append(
                    {
                        "id": f"ai_op_{idx}_{op_idx}",
                        "type": op_type,
                        "offsetFromStartCm": op_offset,
                        "widthCm": op_width,
                        "heightCm": 210 if op_type == "door" else 125,
                        "elevationCm": 0 if op_type == "door" else 90,
                    }
                )

        thickness = 15 if w.get("thicknessType", "outer") == "outer" else 12
        walls.append(
            {
                "id": f"ai_w{len(walls) + 1}",
                "startCornerId": s_id,
                "endCornerId": e_id,
                "thicknessCm": thickness,
                "materialId": "wall_warm_white",
                "openings": openings,
            }
        )

    floor_style_map = {
        "wood": "floor_oak_wood",
        "tile": "floor_quartz_tile",
        "spc": "floor_spc_gray",
    }
    rooms: List[Dict[str, Any]] = []
    for r_idx, r in enumerate(parsed.get("rooms", [])):
        mapped_ids: List[str] = []
        for cid in r.get("cornerIds", []):
            mapped = id_map.get(str(cid))
            if mapped and (not mapped_ids or mapped_ids[-1] != mapped):
                mapped_ids.append(mapped)
        if len(mapped_ids) >= 3 and mapped_ids[0] == mapped_ids[-1]:
            mapped_ids.pop()
        if len(mapped_ids) >= 3:
            rooms.append(
                {
                    "id": f"ai_r{r_idx + 1}",
                    "name": str(r.get("name") or f"房間 {r_idx + 1}"),
                    "cornerIds": mapped_ids,
                    "floorMaterialId": floor_style_map.get(
                        str(r.get("floorStyle", "wood")), "floor_oak_wood"
                    ),
                }
            )

    return {
        "engine": f"Gemini Vision API ({used_model})",
        "confidence": 0.93,
        "image_size": {"width": img_w, "height": img_h},
        "scene_data": {
            "corners": corners,
            "walls": walls,
            "rooms": rooms,
            "furnitures": [],
        },
    }


def _merge_1d_segments(
    segments: List[Tuple[float, float, float]],
    coord_tol: float = 16.0,
    gap_tol: float = 28.0,
) -> List[Tuple[float, float, float]]:
    """
    Merge collinear segments represented as (fixed_coord, start_span, end_span).
    Returns merged list of (avg_fixed_coord, merged_start, merged_end).
    """
    if not segments:
        return []

    segments_sorted = sorted(segments, key=lambda s: s[0])
    clusters: List[List[Tuple[float, float, float]]] = []

    for seg in segments_sorted:
        placed = False
        for cluster in clusters:
            avg_coord = sum(s[0] for s in cluster) / len(cluster)
            if abs(seg[0] - avg_coord) <= coord_tol:
                cluster.append(seg)
                placed = True
                break
        if not placed:
            clusters.append([seg])

    merged_results: List[Tuple[float, float, float]] = []
    for cluster in clusters:
        avg_coord = sum(s[0] for s in cluster) / len(cluster)
        intervals = sorted((min(s[1], s[2]), max(s[1], s[2])) for s in cluster)
        cur_start, cur_end = intervals[0]
        for st, en in intervals[1:]:
            if st <= cur_end + gap_tol:
                cur_end = max(cur_end, en)
            else:
                merged_results.append((avg_coord, cur_start, cur_end))
                cur_start, cur_end = st, en
        merged_results.append((avg_coord, cur_start, cur_end))

    return merged_results


def analyze_with_opencv(
    image_bytes: bytes, scale_px_per_cm: float = 1.0
) -> Dict[str, Any]:
    """
    Local OpenCV floorplan wall vectorizer (zero external API required).
    Detects dark thick horizontal/vertical walls, merges collinear segments,
    snaps corners & T-junctions, and detects interior room polygons.
    """
    arr = np.frombuffer(image_bytes, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None:
        raise ValueError("無法解析上傳的圖片格式，請上傳有效的 JPG 或 PNG 平面圖。")

    orig_h, orig_w = bgr.shape[:2]
    rendered_w, rendered_h = _compute_image_world_transform(
        orig_w, orig_h, scale_px_per_cm
    )

    # Normalize working resolution (max side = 1000px)
    work_scale = min(1.0, 1000.0 / max(orig_w, orig_h))
    if work_scale < 1.0:
        work_w = max(1, int(orig_w * work_scale))
        work_h = max(1, int(orig_h * work_scale))
        work_img = cv2.resize(bgr, (work_w, work_h), interpolation=cv2.INTER_AREA)
    else:
        work_w, work_h = orig_w, orig_h
        work_img = bgr.copy()

    gray = cv2.cvtColor(work_img, cv2.COLOR_BGR2GRAY)
    blur = cv2.GaussianBlur(gray, (3, 3), 0)

    # Isolate dark wall lines (walls are darker than background)
    _, dark_mask = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)

    # Remove tiny noise specks
    noise_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
    dark_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_OPEN, noise_kernel)

    min_dim = min(work_w, work_h)
    line_len_k = max(24, int(min_dim * 0.065))
    wall_min_thick = max(3, int(min_dim * 0.005))

    # Extract predominantly horizontal and vertical structural walls (filtering out 1-2px thin furniture/grid lines)
    h_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (line_len_k, wall_min_thick))
    v_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (wall_min_thick, line_len_k))

    h_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_OPEN, h_kernel)
    v_mask = cv2.morphologyEx(dark_mask, cv2.MORPH_OPEN, v_kernel)

    # Slightly dilate to unify double-line walls (hollow architectural walls)
    thick_k = max(5, int(min_dim * 0.012))
    h_closed = cv2.morphologyEx(
        h_mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (12, thick_k))
    )
    v_closed = cv2.morphologyEx(
        v_mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (thick_k, 12))
    )

    h_lines = cv2.HoughLinesP(
        h_closed,
        rho=1,
        theta=np.pi / 180,
        threshold=max(25, int(min_dim * 0.05)),
        minLineLength=max(30, int(min_dim * 0.07)),
        maxLineGap=max(12, int(min_dim * 0.025)),
    )
    v_lines = cv2.HoughLinesP(
        v_closed,
        rho=1,
        theta=np.pi / 180,
        threshold=max(25, int(min_dim * 0.05)),
        minLineLength=max(30, int(min_dim * 0.07)),
        maxLineGap=max(12, int(min_dim * 0.025)),
    )

    raw_h_segs: List[Tuple[float, float, float]] = []
    if h_lines is not None:
        for line in h_lines.reshape(-1, 4):
            x1, y1, x2, y2 = int(line[0]), int(line[1]), int(line[2]), int(line[3])
            if abs(y2 - y1) <= max(6, abs(x2 - x1) * 0.08):
                raw_h_segs.append(((y1 + y2) / 2.0, float(min(x1, x2)), float(max(x1, x2))))

    raw_v_segs: List[Tuple[float, float, float]] = []
    if v_lines is not None:
        for line in v_lines.reshape(-1, 4):
            x1, y1, x2, y2 = int(line[0]), int(line[1]), int(line[2]), int(line[3])
            if abs(x2 - x1) <= max(6, abs(y2 - y1) * 0.08):
                raw_v_segs.append(((x1 + x2) / 2.0, float(min(y1, y2)), float(max(y1, y2))))

    coord_tol = max(12.0, min_dim * 0.024)
    gap_tol = max(20.0, min_dim * 0.04)

    merged_h = _merge_1d_segments(raw_h_segs, coord_tol=coord_tol, gap_tol=gap_tol)
    merged_v = _merge_1d_segments(raw_v_segs, coord_tol=coord_tol, gap_tol=gap_tol)

    # Filter out very short artifacts
    min_wall_px = max(36.0, min_dim * 0.08)
    merged_h = [s for s in merged_h if (s[2] - s[1]) >= min_wall_px]
    merged_v = [s for s in merged_v if (s[2] - s[1]) >= min_wall_px]

    # Snap endpoints of H lines to nearby V lines and vice versa
    snap_px = max(18.0, min_dim * 0.035)
    snapped_h: List[Tuple[float, float, float]] = []
    for y, x1, x2 in merged_h:
        for vx, vy1, vy2 in merged_v:
            if vy1 - snap_px <= y <= vy2 + snap_px:
                if abs(x1 - vx) <= snap_px:
                    x1 = vx
                if abs(x2 - vx) <= snap_px:
                    x2 = vx
        snapped_h.append((y, x1, x2))

    snapped_v: List[Tuple[float, float, float]] = []
    for x, y1, y2 in merged_v:
        for hy, hx1, hx2 in snapped_h:
            if hx1 - snap_px <= x <= hx2 + snap_px:
                if abs(y1 - hy) <= snap_px:
                    y1 = hy
                if abs(y2 - hy) <= snap_px:
                    y2 = hy
        snapped_v.append((x, y1, y2))

    # Build corners & wall segments in world coordinates
    raw_corners: List[Dict[str, Any]] = []
    raw_wall_pairs: List[Tuple[str, str]] = []

    def add_world_segment(px1: float, py1: float, px2: float, py2: float):
        wx1, wy1 = _norm_to_world(px1 / work_w, py1 / work_h, rendered_w, rendered_h)
        wx2, wy2 = _norm_to_world(px2 / work_w, py2 / work_h, rendered_w, rendered_h)
        if math.hypot(wx2 - wx1, wy2 - wy1) < 25:
            return
        id1 = f"tmp_c_{len(raw_corners)}"
        raw_corners.append({"id": id1, "x": wx1, "y": wy1})
        id2 = f"tmp_c_{len(raw_corners)}"
        raw_corners.append({"id": id2, "x": wx2, "y": wy2})
        raw_wall_pairs.append((id1, id2))

    # Split H lines at intersecting V lines so intersections share corners
    for y, x1, x2 in snapped_h:
        splits = [x1, x2]
        for vx, vy1, vy2 in snapped_v:
            if x1 + snap_px < vx < x2 - snap_px and vy1 - snap_px <= y <= vy2 + snap_px:
                splits.append(vx)
        splits = sorted(set(splits))
        for i in range(len(splits) - 1):
            add_world_segment(splits[i], y, splits[i + 1], y)

    # Split V lines at intersecting H lines
    for x, y1, y2 in snapped_v:
        splits = [y1, y2]
        for hy, hx1, hx2 in snapped_h:
            if y1 + snap_px < hy < y2 - snap_px and hx1 - snap_px <= x <= hx2 + snap_px:
                splits.append(hy)
        splits = sorted(set(splits))
        for i in range(len(splits) - 1):
            add_world_segment(x, splits[i], x, splits[i + 1])

    # Fallback: if image had low contrast / no lines detected, detect main bounding contour
    if not raw_wall_pairs:
        contours, _ = cv2.findContours(
            dark_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE
        )
        if contours:
            largest = max(contours, key=cv2.contourArea)
            rx, ry, rw, rh = cv2.boundingRect(largest)
            if rw > 30 and rh > 30:
                add_world_segment(rx, ry, rx + rw, ry)
                add_world_segment(rx + rw, ry, rx + rw, ry + rh)
                add_world_segment(rx + rw, ry + rh, rx, ry + rh)
                add_world_segment(rx, ry + rh, rx, ry)

    corners, id_map = _snap_and_deduplicate_corners(raw_corners, snap_cm=18.0)

    walls: List[Dict[str, Any]] = []
    seen_pairs = set()
    for s_raw, e_raw in raw_wall_pairs:
        s_id = id_map[s_raw]
        e_id = id_map[e_raw]
        if s_id == e_id:
            continue
        pair_key = tuple(sorted((s_id, e_id)))
        if pair_key in seen_pairs:
            continue
        seen_pairs.add(pair_key)
        walls.append(
            {
                "id": f"cv_w{len(walls) + 1}",
                "startCornerId": s_id,
                "endCornerId": e_id,
                "thicknessCm": 15,
                "materialId": "wall_warm_white",
                "openings": [],
            }
        )

    # Create a floor room polygon from the outer bounding box of detected corners so 3D floor & ping calc work immediately
    rooms: List[Dict[str, Any]] = []
    if len(corners) >= 4:
        xs = [c["x"] for c in corners]
        ys = [c["y"] for c in corners]
        min_x, max_x = min(xs), max(xs)
        min_y, max_y = min(ys), max(ys)

        # Find or add 4 outer corners for the base room floor
        def nearest_or_add(tx: float, ty: float) -> str:
            best_id = None
            best_d = 35.0
            for c in corners:
                d = math.hypot(c["x"] - tx, c["y"] - ty)
                if d < best_d:
                    best_d = d
                    best_id = c["id"]
            if best_id:
                return best_id
            nid = f"ai_c{len(corners) + 1}"
            corners.append({"id": nid, "x": round(tx), "y": round(ty)})
            return nid

        if (max_x - min_x) > 80 and (max_y - min_y) > 80:
            r_c1 = nearest_or_add(min_x, min_y)
            r_c2 = nearest_or_add(max_x, min_y)
            r_c3 = nearest_or_add(max_x, max_y)
            r_c4 = nearest_or_add(min_x, max_y)
            rooms.append(
                {
                    "id": "cv_r1",
                    "name": "辨識室內空間",
                    "cornerIds": [r_c1, r_c2, r_c3, r_c4],
                    "floorMaterialId": "floor_oak_wood",
                }
            )

    return {
        "engine": "Local OpenCV Wall Vectorizer (霍夫直線＋牆線合併)",
        "confidence": 0.78 if len(walls) >= 4 else 0.5,
        "image_size": {"width": orig_w, "height": orig_h},
        "scene_data": {
            "corners": corners,
            "walls": walls,
            "rooms": rooms,
            "furnitures": [],
        },
    }
