import json
import math
import os
import tempfile
from typing import Dict, List, Tuple

import ezdxf
from werkzeug.wrappers import Response

Coordinates = Tuple[float, float]


def _collect_lines(layout) -> Tuple[List[Dict[str, float]], float, float]:
    min_x, min_y = math.inf, math.inf
    max_x, max_y = -math.inf, -math.inf
    segments: List[Dict[str, float]] = []

    def _update_bounds(x: float, y: float) -> None:
        nonlocal min_x, min_y, max_x, max_y
        min_x = min(min_x, x)
        min_y = min(min_y, y)
        max_x = max(max_x, x)
        max_y = max(max_y, y)

    def _add_segment(start: Coordinates, end: Coordinates) -> None:
        sx, sy = start
        ex, ey = end
        _update_bounds(sx, sy)
        _update_bounds(ex, ey)
        segments.append({"x1": sx, "y1": sy, "x2": ex, "y2": ey})

    for entity in layout:
        if entity.dxftype() in {"LINE", "XLINE"}:
            start = entity.dxf.start[:2]
            end = entity.dxf.end[:2]
            _add_segment(start, end)
        elif entity.dxftype() == "LWPOLYLINE":
            points = entity.get_points("xy")
            if len(points) < 2:
                continue
            for index in range(len(points) - 1 + int(entity.closed)):
                start = points[index % len(points)]
                end = points[(index + 1) % len(points)]
                _add_segment(start, end)
        elif entity.dxftype() == "POLYLINE":
            vertices = [tuple(v.dxf.location[:2]) for v in entity.vertices()]
            if len(vertices) < 2:
                continue
            for index in range(len(vertices) - 1 + int(entity.is_closed)):
                start = vertices[index % len(vertices)]
                end = vertices[(index + 1) % len(vertices)]
                _add_segment(start, end)

    if math.isinf(min_x) or math.isinf(min_y):
        min_x = min_y = 0.0
        max_x = max_y = 0.0

    width = max(max_x - min_x, 1.0)
    height = max(max_y - min_y, 1.0)

    normalized_segments = [
        {
            "x1": segment["x1"] - min_x,
            "y1": height - (segment["y1"] - min_y),
            "x2": segment["x2"] - min_x,
            "y2": height - (segment["y2"] - min_y)
        }
        for segment in segments
    ]

    return normalized_segments, width, height


def _build_floor(layout, name: str) -> Dict:
    segments, width, height = _collect_lines(layout)
    return {
        "id": name,
        "name": name,
        "width": width,
        "height": height,
        "lines": segments
    }


def handler(request):
    if request.method != "POST":
        return Response("Only POST allowed", status=405)

    upload = request.files.get("file")
    if upload is None:
        return Response("No file provided", status=400)

    suffix = os.path.splitext(upload.filename or "")[1].lower()
    if suffix not in {".dxf", ".dwg"}:
        return Response("Unsupported format", status=400)

    with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as tmp:
        tmp.write(upload.stream.read())
        tmp.flush()
        tmp_path = tmp.name

    floors: List[Dict] = []
    try:
        if suffix == ".dwg":
            raise ValueError("DWG parsing requires conversion to DXF")
        doc = ezdxf.readfile(tmp_path)
        for layout in doc.layouts:
            if layout.name.lower() == "model":
                continue
            floor = _build_floor(layout, layout.name)
            if floor["lines"]:
                floors.append(floor)
        if not floors:
            floors.append(_build_floor(doc.modelspace(), "Model"))
    except Exception as exc:  # pylint: disable=broad-except
        os.unlink(tmp_path)
        return Response(str(exc), status=400)
    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)

    body = json.dumps({"floors": floors})
    return Response(body, status=200, content_type="application/json")
