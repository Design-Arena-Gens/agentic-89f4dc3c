import base64
import json
import math
import os
from collections import defaultdict
from dataclasses import dataclass
from io import BytesIO
from typing import Dict, List, Optional, Tuple

import pandas as pd
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from werkzeug.wrappers import Response

G = 9.81

FLUIDS = {
    "water": {
        "density": 997.0,
        "specific_heat": 4180.0,
        "kinematic_viscosity": 7.0e-7,
    },
    "glycol30": {
        "density": 1040.0,
        "specific_heat": 3900.0,
        "kinematic_viscosity": 1.4e-6,
    },
}

PIPE_SERIES = {
    "pex": [
        {"dn": 16, "inner_mm": 12.0},
        {"dn": 20, "inner_mm": 15.8},
        {"dn": 25, "inner_mm": 20.4},
        {"dn": 32, "inner_mm": 26.2},
        {"dn": 40, "inner_mm": 32.6},
    ],
    "copper": [
        {"dn": 15, "inner_mm": 13.5},
        {"dn": 18, "inner_mm": 16.0},
        {"dn": 22, "inner_mm": 19.8},
        {"dn": 28, "inner_mm": 25.6},
        {"dn": 35, "inner_mm": 32.0},
    ],
    "iso": [
        {"dn": 20, "inner_mm": 19.2},
        {"dn": 25, "inner_mm": 24.6},
        {"dn": 32, "inner_mm": 31.8},
        {"dn": 40, "inner_mm": 38.0},
        {"dn": 50, "inner_mm": 47.0},
    ],
}


@dataclass
class PipeResult:
    pipe_id: str
    start: str
    end: str
    flow_lph: float
    diameter_mm: float
    velocity: float
    head_loss_pa: float
    length_m: float
    remarks: Optional[str] = None


def _friction_factor(reynolds: float, roughness: float, diameter: float) -> float:
    if reynolds < 2000.0 and reynolds > 0:
        return 64.0 / reynolds
    if reynolds <= 0:
        return 0.0
    relative_roughness = roughness / diameter
    return 0.25 / (
        math.log10(relative_roughness / 3.7 + 5.74 / (reynolds ** 0.9)) ** 2
    )


def _select_diameter(
    flow_lph: float,
    pipe_level: str,
    fluid: Dict[str, float],
    roughness: float,
    series: str,
) -> Tuple[float, float, float, str]:
    flow_m3s = flow_lph / 1000.0 / 3600.0
    options = PIPE_SERIES.get(series, PIPE_SERIES["pex"])
    if flow_m3s <= 0:
        dn = options[0]["dn"]
        inner = options[0]["inner_mm"] / 1000.0
        return float(dn), 0.0, 0.0, "لا يوجد تدفق"

    max_velocity = 1.2 if pipe_level == "main" else 0.8
    best = None
    note = ""
    for option in options:
        diameter = option["inner_mm"] / 1000.0
        area = math.pi * (diameter / 2) ** 2
        velocity = flow_m3s / area
        reynolds = velocity * diameter / fluid["kinematic_viscosity"]
        friction = _friction_factor(reynolds, roughness, diameter)
        dp_per_m = friction * fluid["density"] * velocity**2 / (2 * diameter)
        head_loss_pa = dp_per_m
        if velocity <= max_velocity:
            best = (option["dn"], velocity, head_loss_pa, "")
            break
        if best is None:
            best = (option["dn"], velocity, head_loss_pa, "سرعة أعلى من الحد")
    if best is None:
        option = options[-1]
        diameter = option["inner_mm"] / 1000.0
        area = math.pi * (diameter / 2) ** 2
        velocity = flow_m3s / area
        reynolds = velocity * diameter / fluid["kinematic_viscosity"]
        friction = _friction_factor(reynolds, roughness, diameter)
        head_loss_pa = friction * fluid["density"] * velocity**2 / (2 * diameter)
        return float(option["dn"]), velocity, head_loss_pa, "استخدم أكبر قطر متاح"

    dn, velocity, head_loss_pa, note = best
    return float(dn), velocity, head_loss_pa, note


def _build_excel(pipes: List[PipeResult], radiators: List[dict], summary: dict) -> str:
    buffer = BytesIO()
    with pd.ExcelWriter(buffer, engine="xlsxwriter") as writer:
        pipes_df = pd.DataFrame(
            [
                {
                    "Pipe": pipe.pipe_id,
                    "Start": pipe.start,
                    "End": pipe.end,
                    "Flow [L/h]": round(pipe.flow_lph, 2),
                    "Diameter [mm]": pipe.diameter_mm,
                    "Velocity [m/s]": round(pipe.velocity, 3),
                    "Length [m]": round(pipe.length_m, 2),
                    "Head loss [Pa]": round(pipe.head_loss_pa, 1),
                    "Remarks": pipe.remarks or "",
                }
                for pipe in pipes
            ]
        )
        pipes_df.to_excel(writer, sheet_name="Pipes", index=False)

        radiators_df = pd.DataFrame(radiators)
        radiators_df.to_excel(writer, sheet_name="Radiators", index=False)

        summary_df = pd.DataFrame([summary])
        summary_df.to_excel(writer, sheet_name="Summary", index=False)
    buffer.seek(0)
    return base64.b64encode(buffer.read()).decode("utf-8")


def _build_pdf(summary: dict, pipes: List[PipeResult], pumps: List[dict], worst_path: dict) -> str:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4
    cursor_y = height - 50

    def write(line: str, font_size: int = 11):
        nonlocal cursor_y
        pdf.setFont("Helvetica", font_size)
        pdf.drawString(40, cursor_y, line)
        cursor_y -= font_size + 6

    write("تقرير شبكة التدفئة", 16)
    write("")
    write(f"إجمالي التدفق: {summary['total_flow_lph']:.0f} لتر/ساعة")
    write(f"فقدان الضغط في المسار الحرِج: {summary['worst_path_pa']:.0f} باسكال")
    write("")
    write("أفضل خيارات المضخة:", 14)
    if not pumps:
        write("لا تتوفر مضخات مناسبة في القاعدة الحالية.")
    else:
        for pump in pumps:
            write(
                f"- {pump['name']} (حتى {pump['max_flow_m3h']:.1f} م³/س، {pump['max_head_kpa']:.1f} kPa)"
            )
    write("")
    write("المسار الأسوأ:", 14)
    write(" → ".join(worst_path["nodes"]))
    write(f"الطول المكافئ: {worst_path['headLossPa']:.0f} باسكال")
    write("")
    write("أعلى 5 خطوط حسب فقدان الضغط:", 14)
    for pipe in sorted(pipes, key=lambda p: p.head_loss_pa, reverse=True)[:5]:
        write(
            f"{pipe.pipe_id}: {pipe.head_loss_pa:.1f} Pa على {pipe.flow_lph:.0f} لتر/ساعة (DN {pipe.diameter_mm})"
        )

    pdf.showPage()
    pdf.save()
    buffer.seek(0)
    return base64.b64encode(buffer.read()).decode("utf-8")


def _build_bom(pipes: List[PipeResult], radiators: List[dict], pumps: List[dict]) -> List[dict]:
    pipe_totals: Dict[float, float] = defaultdict(float)
    for pipe in pipes:
        pipe_totals[pipe.diameter_mm] += pipe.length_m

    bom: List[dict] = []
    for diameter, length in sorted(pipe_totals.items()):
        bom.append(
            {
                "item": f"DN{diameter:g}",
                "description": f"أنابيب شبكات التدفئة DN {diameter:g}",
                "quantity": round(length, 2),
                "unit": "m",
            }
        )

    if radiators:
        bom.append(
            {
                "item": "RAD",
                "description": "صمامات رداتير ثنائية الأنابيب",
                "quantity": len(radiators),
                "unit": "pcs",
            }
        )

    if pumps:
        selected = pumps[0]
        bom.append(
            {
                "item": "PUMP",
                "description": selected["name"],
                "quantity": 1,
                "unit": "pcs",
            }
        )

    return bom


def _load_pumps() -> List[dict]:
    path = os.path.join(os.path.dirname(__file__), "..", "data", "pumps.json")
    with open(os.path.realpath(path), "r", encoding="utf-8") as handle:
        return json.load(handle)


def handler(request):
    if request.method != "POST":
        return Response("Only POST allowed", status=405)

    payload = request.get_json(silent=True)
    if not payload:
        return Response("Invalid JSON payload", status=400)

    node_map: Dict[str, dict] = {node["id"]: node for node in payload.get("nodes", [])}
    pipes = payload.get("pipes", [])
    radiators = payload.get("radiators", [])
    collectors = payload.get("collectors", [])
    boiler_node = payload.get("boilerNodeId")
    settings = payload.get("settings", {})

    if not boiler_node or boiler_node not in node_map:
        return Response("Boiler node is missing", status=400)

    fluid_key = settings.get("fluidType", "water")
    fluid = FLUIDS.get(fluid_key, FLUIDS["water"])
    roughness = max(1e-6, float(settings.get("roughnessMicrons", 15)) * 1e-6)
    delta_t = max(1.0, float(settings.get("deltaT", 20)))
    pipe_series = settings.get("pipeSeries", "pex")

    demand_per_node: Dict[str, float] = defaultdict(float)
    radiator_details: Dict[str, dict] = {}
    for radiator in radiators:
        node_id = radiator.get("nodeId")
        power = float(radiator.get("powerWatts", 0))
        if not node_id or node_id not in node_map or power <= 0:
            continue
        mass_flow = power / (fluid["specific_heat"] * delta_t)
        vol_flow = mass_flow / fluid["density"]  # m3/s
        demand_per_node[node_id] += vol_flow
        radiator_details[node_id] = radiator

    graph: Dict[str, List[Tuple[str, dict]]] = defaultdict(list)
    for pipe in pipes:
        start = pipe.get("start")
        end = pipe.get("end")
        if start in node_map and end in node_map:
            graph[start].append((end, pipe))
            graph[end].append((start, pipe))

    parent: Dict[str, Tuple[Optional[str], Optional[str]]] = {boiler_node: (None, None)}
    pipe_flow: Dict[str, float] = {}
    pipe_headloss: Dict[str, float] = {}
    pipe_velocity: Dict[str, float] = {}
    pipe_diameter: Dict[str, float] = {}
    pipe_notes: Dict[str, str] = {}

    visited = set()

    def dfs(node: str, parent_node: Optional[str]) -> float:
        visited.add(node)
        subtotal = demand_per_node[node]
        for neighbour, pipe in graph[node]:
            pipe_id = pipe.get("id")
            if not pipe_id:
                continue
            if neighbour == parent_node:
                continue
            if neighbour in visited:
                continue
            parent[neighbour] = (node, pipe_id)
            sub_flow = dfs(neighbour, node)
            pipe_flow[pipe_id] = sub_flow * 3600 * 1000  # to L/h later saved
            subtotal += sub_flow
        return subtotal

    total_flow_m3s = dfs(boiler_node, None)
    total_flow_lph = total_flow_m3s * 3600 * 1000

    results: List[PipeResult] = []
    for pipe in pipes:
        pipe_id = pipe.get("id")
        if pipe_id not in pipe_flow:
            pipe_flow[pipe_id] = 0.0
        flow_lph = pipe_flow[pipe_id]
        dn, velocity, dp_per_m, note = _select_diameter(
            flow_lph,
            pipe.get("level", "branch"),
            fluid,
            roughness,
            pipe_series,
        )
        length = float(pipe.get("length", 1.0))
        total_dp = dp_per_m * max(length, 0.1)
        pipe_headloss[pipe_id] = total_dp
        pipe_velocity[pipe_id] = velocity
        pipe_diameter[pipe_id] = dn
        if note:
            pipe_notes[pipe_id] = note
        results.append(
            PipeResult(
                pipe_id=pipe_id,
                start=pipe.get("start", ""),
                end=pipe.get("end", ""),
                flow_lph=flow_lph,
                diameter_mm=dn,
                velocity=velocity,
                head_loss_pa=total_dp,
                length_m=length,
                remarks=note or None,
            )
        )

    path_losses: Dict[str, float] = {}
    worst_loss = 0.0
    worst_node = boiler_node
    for node_id, radiator in radiator_details.items():
        cumulative = 0.0
        trace = node_id
        while trace != boiler_node and trace in parent:
            prev, pipe_id = parent[trace]
            if not prev or not pipe_id:
                break
            cumulative += pipe_headloss.get(pipe_id, 0.0)
            trace = prev
        path_losses[node_id] = cumulative
        if cumulative > worst_loss:
            worst_loss = cumulative
            worst_node = node_id

    worst_path_nodes: List[str] = []
    cursor = worst_node
    while cursor in parent and cursor is not None:
        worst_path_nodes.append(cursor)
        next_parent = parent[cursor][0]
        if next_parent is None:
            break
        cursor = next_parent
    worst_path_nodes.reverse()

    radiator_results = []
    for node_id, radiator in radiator_details.items():
        flow_m3s = demand_per_node[node_id]
        flow_lph = flow_m3s * 3600 * 1000
        flow_m3h = flow_m3s * 3600
        branch_head = path_losses.get(node_id, 0.0)
        target_dp = max(worst_loss, 1.0)
        valve_dp = max(target_dp - branch_head, target_dp * 0.15, 500.0)
        kv = flow_m3h / math.sqrt(max(valve_dp / 100000.0, 1e-6))
        radiator_results.append(
            {
                "id": radiator.get("id", node_id),
                "nodeId": node_id,
                "label": radiator.get("label", ""),
                "powerWatts": float(radiator.get("powerWatts", 0.0)),
                "flowLph": flow_lph,
                "kvSuggested": round(kv, 3),
                "deltaP": valve_dp,
                "designRoom": radiator.get("designRoom", ""),
            }
        )

    pumps = _load_pumps()
    required_flow_m3h = total_flow_lph / 1000
    required_head_kpa = worst_loss / 1000 * 1.3
    pump_options = [
        pump
        for pump in pumps
        if pump["max_flow_m3h"] >= required_flow_m3h * 1.1
        and pump["max_head_kpa"] >= required_head_kpa
    ]

    summary = {
        "total_flow_lph": total_flow_lph,
        "worst_path_pa": worst_loss,
        "collector_count": len(collectors),
        "radiator_count": len(radiators),
    }

    excel_report = _build_excel(results, radiator_results, summary)
    worst_path_payload = {
        "nodes": worst_path_nodes,
        "headLossPa": worst_loss,
        "flowLph": demand_per_node.get(worst_node, 0.0) * 3600 * 1000,
    }

    pdf_report = _build_pdf(summary, results, pump_options, worst_path_payload)

    bom = _build_bom(results, radiator_results, pump_options)

    response_body = {
        "pipes": [
            {
                "id": pipe.pipe_id,
                "start": pipe.start,
                "end": pipe.end,
                "flowLph": pipe.flow_lph,
                "diameterMm": pipe.diameter_mm,
                "velocityMs": pipe.velocity,
                "headLossPa": pipe.head_loss_pa,
                "remarks": pipe.remarks,
            }
            for pipe in results
        ],
        "radiators": [
            {
                "id": rad["id"],
                "nodeId": rad["nodeId"],
                "powerWatts": rad["powerWatts"],
                "flowLph": rad["flowLph"],
                "kvSuggested": rad["kvSuggested"],
                "deltaP": rad["deltaP"],
            }
            for rad in radiator_results
        ],
        "worstPath": worst_path_payload,
        "totalFlowLph": total_flow_lph,
        "pumpOptions": pump_options,
        "excelReport": excel_report,
        "pdfReport": pdf_report,
        "bom": bom,
    }

    return Response(json.dumps(response_body), status=200, content_type="application/json")
