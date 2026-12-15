"""Process topology for WTP-001 - the piping model the tracer walks.

The graph is **declared**, not inferred. Every pipe below is an engineering
statement about what connects to what, written once, here. Nothing in this
module guesses a connection from 3D proximity, drawing adjacency or tag
numbering - that is the difference between a topology and a decoration.

Consequence, stated plainly: this table is the authority. If a real P&ID
disagrees with it, the table is what has to change, and the validation report
exists to make that disagreement visible instead of silent.

Node kinds
  equipment   a tagged asset from the register
  boundary    the edge of the scope - raw water source, distribution network

Why the tracer returns *paths* and not a flat walk
  A breadth-first walk over a branching graph visits TK-101 -> ST-101 ->
  P-101A and also TK-101 -> P-101B. Flattening that visit order into one
  sequence renders the two parallel pumps as a series chain, which is a false
  statement about the plant. This module therefore enumerates simple paths
  and reports branches explicitly, so the UI can never draw a route the
  piping does not have.
"""

from __future__ import annotations

from collections import defaultdict
from typing import Iterable

# ---------------------------------------------------------------------------
# boundaries and declared route ends
# ---------------------------------------------------------------------------

BOUNDARIES: dict[str, dict] = {
    "SRC-RAW": {
        "tag": "SRC-RAW",
        "name": "Raw water source",
        "kind": "boundary",
        "medium": "raw water",
    },
    "OUT-DIST": {
        "tag": "OUT-DIST",
        "name": "Distribution network",
        "kind": "boundary",
        "medium": "treated water",
    },
}

#: tanks that legitimately begin a route with only one connection
SOURCE_TAGS = {"SRC-RAW", "TK-101", "TK-201"}

#: nodes a route may legitimately end at
SINK_TAGS = {"OUT-DIST"}


# ---------------------------------------------------------------------------
# the piping table
# ---------------------------------------------------------------------------

PIPES: list[dict] = [
    # --- raw intake -------------------------------------------------------
    {
        "tag": "L-100", "frm": "SRC-RAW", "to": "TK-101",
        "medium": "raw water", "service": "Raw water supply into storage",
        "dn": 250, "valves": [], "instruments": [],
    },
    {
        "tag": "L-101", "frm": "TK-101", "to": "ST-101",
        "medium": "raw water", "service": "Tank outlet to strainer",
        "dn": 200, "valves": ["FV-101"], "instruments": [],
    },
    {
        "tag": "L-102", "frm": "ST-101", "to": "P-101A",
        "medium": "raw water", "service": "Strainer to duty pump suction",
        "dn": 200, "valves": [], "instruments": [],
    },
    {
        "tag": "L-103", "frm": "TK-101", "to": "P-101B",
        "medium": "raw water", "service": "Tank outlet to standby pump suction",
        "dn": 200, "valves": [], "instruments": [],
    },
    {
        "tag": "L-104", "frm": "P-101A", "to": "FLT-101",
        "medium": "raw water", "service": "Duty pump discharge to filter inlet",
        "dn": 150, "valves": ["NRV-101"], "instruments": ["FT-101", "PT-101", "PI-101"],
    },
    {
        "tag": "L-105", "frm": "P-101B", "to": "FLT-101",
        "medium": "raw water", "service": "Standby pump discharge to filter inlet",
        "dn": 150, "valves": [], "instruments": [],
    },
    # --- filtration to temperature skid ----------------------------------
    {
        "tag": "L-106", "frm": "FLT-101", "to": "HX-101",
        "medium": "filtered water", "service": "Filter outlet to skid inlet",
        "dn": 150, "valves": ["FCV-101", "FV-102"],
        "instruments": ["DPT-101", "FT-102", "PI-102"],
    },
    {
        "tag": "L-107", "frm": "HX-101", "to": "TK-102",
        "medium": "treated water", "service": "Skid outlet to treated storage",
        "dn": 150, "valves": ["TCV-101"], "instruments": ["TT-101", "TI-101"],
    },
    # --- heating loop (the one declared recirculation) --------------------
    {
        "tag": "L-108", "frm": "P-101C", "to": "HX-101",
        "medium": "hot water", "service": "Circulation pump to exchanger shell",
        "dn": 80, "valves": [], "instruments": ["TIC-101"],
    },
    {
        "tag": "L-109", "frm": "HX-101", "to": "P-101C",
        "medium": "hot water", "service": "Exchanger shell return to pump suction",
        "dn": 80, "valves": [], "instruments": [],
    },
    # --- chemical dosing --------------------------------------------------
    {
        "tag": "L-110", "frm": "TK-201", "to": "DP-201",
        "medium": "chemical", "service": "Dosing tank to metering pump suction",
        "dn": 25, "valves": [], "instruments": ["LT-201"],
    },
    {
        "tag": "L-111", "frm": "DP-201", "to": "HX-101",
        "medium": "chemical", "service": "Dosing pump to skid inlet injection point",
        "dn": 25, "valves": ["NRV-201"], "instruments": ["FT-201"],
    },
    # --- treated storage to distribution ----------------------------------
    {
        "tag": "L-112", "frm": "TK-102", "to": "P-102",
        "medium": "treated water", "service": "Treated tank to transfer pump suction",
        "dn": 200, "valves": [], "instruments": ["LT-102"],
    },
    {
        "tag": "L-113", "frm": "P-102", "to": "OUT-DIST",
        "medium": "treated water", "service": "Transfer pump to distribution",
        "dn": 150, "valves": ["FCV-102"], "instruments": ["PT-102", "FT-103"],
    },
]

PIPE_BY_TAG: dict[str, dict] = {p["tag"]: p for p in PIPES}

#: every tag the piping model mentions, boundaries included
TOPOLOGY_TAGS: set[str] = (
    {p["frm"] for p in PIPES} | {p["to"] for p in PIPES} | set(BOUNDARIES)
)

#: equipment tags only (boundaries excluded)
EQUIPMENT_TAGS: set[str] = (
    {p["frm"] for p in PIPES} | {p["to"] for p in PIPES}
) - set(BOUNDARIES)

#: instruments and valves mounted inline on a pipe - not expected to appear as
#: pipe endpoints, so their absence from the endpoint set is not a finding
INLINE_TAGS: set[str] = (
    {t for p in PIPES for t in p["instruments"]} |
    {t for p in PIPES for t in p["valves"]}
)

#: the one recirculation the model declares, as a set of pipes
DECLARED_CYCLE = {"L-108", "L-109"}


# ---------------------------------------------------------------------------
# index
# ---------------------------------------------------------------------------


def _adjacency() -> tuple[dict[str, list[dict]], dict[str, list[dict]]]:
    out: dict[str, list[dict]] = defaultdict(list)
    inn: dict[str, list[dict]] = defaultdict(list)
    for p in PIPES:
        out[p["frm"]].append(p)
        inn[p["to"]].append(p)
    return out, inn


OUT_EDGES, IN_EDGES = _adjacency()


# ---------------------------------------------------------------------------
# live condition
# ---------------------------------------------------------------------------


def _valve_positions(snapshot: dict | None) -> dict[str, float]:
    """Map the inline final elements this model knows about to live position.

    The snapshot writes actuators under their tag (`FCV-101`), not a short name,
    so both spellings are accepted — the tag form is what the engine emits.
    """
    if not snapshot:
        return {}
    act = snapshot.get("actuators") or {}
    out: dict[str, float] = {}
    for tag, short, default in (("FCV-101", "fcv", 55.0), ("LCV-101", "lcv", 55.0),
                                ("TCV-101", "tcv", 42.0), ("PCV-101", "pcv", 0.0)):
        if tag in act:
            out[tag] = float(act[tag])
        elif short in act:
            out[tag] = float(act[short])
        else:
            out[tag] = default
    return out


def _pump_running(snapshot: dict | None, tag: str, default: bool) -> bool:
    """Read a pump's running state from the live snapshot."""
    if not snapshot:
        return default
    act = snapshot.get("actuators") or {}
    entry = act.get(tag)
    if isinstance(entry, dict):
        return bool(entry.get("running", default))
    # legacy short form
    short = {"P-101A": "a_running", "P-101B": "b_running"}.get(tag)
    pumps = snapshot.get("pumps") or {}
    if short and short in pumps:
        return bool(pumps[short])
    return default


#: which pipe a scenario restriction lands on, and what it does
RESTRICTIONS: dict[str, dict] = {
    "pipe_blocked": {
        "pipe": "L-104", "kind": "restriction", "retained_pct": 62,
        "note": "Discharge line partially blocked - flow retained, pressure up.",
    },
    "filter_dp_rise": {
        "pipe": "L-106", "kind": "restriction", "retained_pct": 78,
        "note": "Filter loading - the outlet line sees the dP, not the line itself.",
    },
    "fcv_stuck": {
        "pipe": "L-106", "kind": "stuck_valve", "valve": "FCV-101",
        "note": "FCV-101 seized at 30 % - the line is throttled and cannot recover.",
    },
    "tcv_fail": {
        "pipe": "L-107", "kind": "stuck_valve", "valve": "TCV-101",
        "note": "TCV-101 frozen at its last position - temperature control is open loop.",
    },
    "ft_disconnect": {
        "pipe": "L-104", "kind": "signal_loss", "instrument": "FT-101",
        "note": "FT-101 signal lost - flow is real, the measurement is not.",
    },
    "dosing_low": {
        "pipe": "L-111", "kind": "low_flow", "retained_pct": 35,
        "note": "Dosing line flow below target - injection is starved.",
    },
    "pump_trip": {
        "pipe": "L-104", "kind": "no_flow",
        "note": "Duty pump tripped - this route is dead until the standby starts.",
    },
    "lt_stuck": {
        "pipe": "L-112", "kind": "signal_loss", "instrument": "LT-102",
        "note": "LT-102 frozen - the level reading is stale, the level is not.",
    },
}


def _edge_status(pipe: dict, scenario: str, valves: dict[str, float],
                 snapshot: dict | None) -> dict:
    """Annotate one edge with its live condition."""
    status = "flowing"
    notes: list[str] = []
    detail: dict = {}

    for v in pipe["valves"]:
        if v in valves and valves[v] <= 0.5:
            status = "closed"
            notes.append(f"{v} closed")

    r = RESTRICTIONS.get(scenario)
    if r and r["pipe"] == pipe["tag"]:
        kind = r["kind"]
        if kind == "restriction":
            status = "restricted"
            notes.append(r["note"])
            detail["retained_pct"] = r["retained_pct"]
        elif kind == "stuck_valve":
            status = "restricted"
            notes.append(r["note"])
            detail["stuck_valve"] = r["valve"]
        elif kind == "no_flow":
            status = "no flow"
            notes.append(r["note"])
        elif kind == "low_flow":
            status = "restricted"
            notes.append(r["note"])
            detail["retained_pct"] = r["retained_pct"]
        elif kind == "signal_loss":
            notes.append(r["note"])
            detail["signal_loss"] = r["instrument"]

    # a stopped pump is physical, so it overrides the scenario layer
    if snapshot:
        if pipe["frm"] == "P-101A" and not _pump_running(snapshot, "P-101A", True):
            status = "no flow"
            notes.append("P-101A stopped")
        if pipe["frm"] == "P-101B" and not _pump_running(snapshot, "P-101B", False):
            status = "no flow"
            notes.append("P-101B stopped")

    return {"status": status, "notes": notes, **detail}


# ---------------------------------------------------------------------------
# graph
# ---------------------------------------------------------------------------


def graph(scenario: str = "normal", snapshot: dict | None = None) -> dict:
    """The whole network, with live condition on every edge."""
    valves = _valve_positions(snapshot)

    nodes: dict[str, dict] = {}
    for tag, b in BOUNDARIES.items():
        nodes[tag] = {**b, "degree": 0}

    for p in PIPES:
        for end in (p["frm"], p["to"]):
            if end in nodes:
                continue
            nodes[end] = {"tag": end, "kind": "equipment", "degree": 0}

    edges = []
    for p in PIPES:
        st = _edge_status(p, scenario, valves, snapshot)
        edges.append({
            "tag": p["tag"],
            "frm": p["frm"],
            "to": p["to"],
            "medium": p["medium"],
            "service": p["service"],
            "dn": p["dn"],
            "valves": p["valves"],
            "instruments": p["instruments"],
            **st,
        })
        nodes[p["frm"]]["degree"] += 1
        nodes[p["to"]]["degree"] += 1

    return {
        "nodes": sorted(nodes.values(), key=lambda n: (n["kind"] != "equipment", n["tag"])),
        "edges": edges,
        "scenario": scenario,
        "counts": {
            "nodes": len(nodes),
            "edges": len(edges),
            "equipment": sum(1 for n in nodes.values() if n["kind"] == "equipment"),
            "boundaries": len(BOUNDARIES),
            "restricted": sum(1 for e in edges if e["status"] == "restricted"),
            "closed": sum(1 for e in edges if e["status"] == "closed"),
            "no_flow": sum(1 for e in edges if e["status"] == "no flow"),
        },
    }


# ---------------------------------------------------------------------------
# tracing - paths, not walks
# ---------------------------------------------------------------------------


def _reachable(start: str, edges_map: dict[str, list[dict]], key: str) -> list[dict]:
    """Every pipe reachable from `start` - used for highlighting, not ordering."""
    seen: set[str] = set()
    out: list[dict] = []
    stack = [start]
    visited = {start}
    while stack:
        node = stack.pop()
        for pipe in edges_map.get(node, []):
            if pipe["tag"] in seen:
                continue
            seen.add(pipe["tag"])
            out.append(pipe)
            nxt = pipe[key]
            if nxt not in visited:
                visited.add(nxt)
                stack.append(nxt)
    return out


def _simple_paths(start: str, edges_map: dict[str, list[dict]], key: str,
                  max_paths: int = 32) -> list[list[dict]]:
    """Enumerate simple paths from `start` to every terminal node.

    A path ends when the node has no outgoing edge, or when it is a declared
    sink. The heating recirculation is followed once and then stopped, so the
    loop does not generate infinite paths.
    """
    paths: list[list[dict]] = []

    def walk(node: str, visited: set[str], acc: list[dict]) -> None:
        if len(paths) >= max_paths:
            return
        edges = edges_map.get(node, [])
        if not edges or node in SINK_TAGS:
            if acc:
                paths.append(list(acc))
            return
        extended = False
        for pipe in edges:
            nxt = pipe[key]
            if nxt in visited:
                continue
            extended = True
            walk(nxt, visited | {nxt}, acc + [pipe])
        if not extended and acc:
            paths.append(list(acc))

    walk(start, {start}, [])
    return paths


def _branch_points(start: str, edges_map: dict[str, list[dict]], key: str) -> list[dict]:
    """Nodes on the reachable set where more than one route continues."""
    out: list[dict] = []
    seen: set[str] = set()
    stack = [start]
    while stack:
        node = stack.pop()
        if node in seen:
            continue
        seen.add(node)
        edges = edges_map.get(node, [])
        if len(edges) > 1:
            out.append({
                "node": node,
                "routes": [{"pipe": e["tag"], "to": e[key]} for e in edges],
            })
        for e in edges:
            nxt = e[key]
            if nxt not in seen:
                stack.append(nxt)
    return out


def _annotate(route: list[dict], scenario: str, valves: dict[str, float],
              snapshot: dict | None) -> list[dict]:
    return [
        {
            "tag": p["tag"], "frm": p["frm"], "to": p["to"],
            "medium": p["medium"], "service": p["service"], "dn": p["dn"],
            "valves": p["valves"], "instruments": p["instruments"],
            **_edge_status(p, scenario, valves, snapshot),
        }
        for p in route
    ]


def _side(start: str, edges_map: dict[str, list[dict]], key: str,
          scenario: str, valves: dict[str, float], snapshot: dict | None) -> dict:
    reachable = _reachable(start, edges_map, key)
    raw_paths = _simple_paths(start, edges_map, key)

    routes = []
    for path in raw_paths:
        annotated = _annotate(path, scenario, valves, snapshot)
        nodes = [start] + [p[key] for p in annotated]
        routes.append({
            "nodes": nodes,
            "pipes": [p["tag"] for p in annotated],
            "detail": annotated,
            "ends_at": nodes[-1],
            "blocked": any(p["status"] in ("closed", "no flow") for p in annotated),
            "degraded": any(p["status"] == "restricted" for p in annotated),
        })

    # shortest route, for a one-line summary only
    shortest = min(routes, key=lambda r: len(r["pipes"]), default=None)

    return {
        "pipes": _annotate(reachable, scenario, valves, snapshot),
        "routes": routes,
        "shortest": shortest,
        "branches": _branch_points(start, edges_map, key),
        "terminals": sorted({r["ends_at"] for r in routes}),
    }


def trace(tag: str, direction: str = "both", scenario: str = "normal",
          snapshot: dict | None = None) -> dict:
    """Trace the process route through a tag.

    direction: downstream (product flow), upstream (supply), both.
    """
    if tag not in TOPOLOGY_TAGS:
        raise KeyError(tag)

    valves = _valve_positions(snapshot)
    result: dict = {"tag": tag, "scenario": scenario, "start": tag}

    if direction in ("downstream", "both"):
        result["downstream"] = _side(tag, OUT_EDGES, "to", scenario, valves, snapshot)
    if direction in ("upstream", "both"):
        result["upstream"] = _side(tag, IN_EDGES, "frm", scenario, valves, snapshot)

    instruments: list[str] = []
    valves_on_route: list[str] = []
    media: list[str] = []
    blockers: list[dict] = []

    for side in ("downstream", "upstream"):
        for p in result.get(side, {}).get("pipes", []):
            instruments += [i for i in p["instruments"] if i not in instruments]
            valves_on_route += [v for v in p["valves"] if v not in valves_on_route]
            if p["medium"] not in media:
                media.append(p["medium"])
            if p["status"] in ("closed", "no flow", "restricted"):
                blockers.append({
                    "pipe": p["tag"], "status": p["status"], "notes": p["notes"],
                })

    result["instruments"] = instruments
    result["valves"] = valves_on_route
    result["media"] = media
    result["medium"] = media[0] if media else None
    result["blockers"] = blockers
    result["blocked"] = any(b["status"] in ("closed", "no flow") for b in blockers)
    result["degraded"] = any(b["status"] == "restricted" for b in blockers)
    return result


# ---------------------------------------------------------------------------
# validation
# ---------------------------------------------------------------------------


def _find_cycles() -> list[list[str]]:
    """Cycle search over the pipe graph. Teaching-scale graph, DFS is enough."""
    adj: dict[str, list[tuple[str, str]]] = defaultdict(list)
    for p in PIPES:
        adj[p["frm"]].append((p["to"], p["tag"]))

    cycles: list[list[str]] = []
    seen: set[frozenset] = set()

    def dfs(node: str, stack_nodes: list[str], stack_pipes: list[str]) -> None:
        for nxt, pipe_tag in adj.get(node, []):
            if nxt in stack_nodes:
                i = stack_nodes.index(nxt)
                cyc = stack_pipes[i:]
                key = frozenset(cyc)
                if key and key not in seen:
                    seen.add(key)
                    cycles.append(cyc)
            else:
                dfs(nxt, stack_nodes + [nxt], stack_pipes + [pipe_tag])

    for start in sorted({p["frm"] for p in PIPES}):
        dfs(start, [start], [])
    return cycles


def _components() -> list[set[str]]:
    parent: dict[str, str] = {}

    def find(x: str) -> str:
        parent.setdefault(x, x)
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: str, b: str) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    for p in PIPES:
        union(p["frm"], p["to"])

    groups: dict[str, set[str]] = defaultdict(set)
    for tag in TOPOLOGY_TAGS:
        groups[find(tag)].add(tag)
    return list(groups.values())


def validate(known_equipment: Iterable[str],
             known_instruments: Iterable[str]) -> dict:
    """Check the piping model against the register and against itself.

    Findings are split on purpose:
      model     a defect in this table - unknown tag, dangling end, bad cycle
      register  an asset the table does not route, which is informational:
                control-room and civil assets do not carry process piping
    """
    known_eq = set(known_equipment)
    known_inst = set(known_instruments)

    model: list[dict] = []
    register: list[dict] = []

    # 1. pipes pointing at tags that do not exist
    for p in PIPES:
        for end in (p["frm"], p["to"]):
            if end in BOUNDARIES:
                continue
            if end not in known_eq:
                model.append({
                    "code": "UNKNOWN_ENDPOINT", "pipe": p["tag"], "tag": end,
                    "detail": f"{p['tag']} references {end}, which is not in the equipment register.",
                    "severity": "high",
                })

    # 2. instruments or valves named on a pipe that the twin does not define
    for p in PIPES:
        for i in p["instruments"] + p["valves"]:
            if i not in known_inst:
                model.append({
                    "code": "UNKNOWN_INSTRUMENT", "pipe": p["tag"], "tag": i,
                    "detail": f"{p['tag']} lists {i}, which is not in the instrument table.",
                    "severity": "medium",
                })

    # 3. equipment the table does not route, excluding inline instruments
    for tag in sorted(known_eq - EQUIPMENT_TAGS - INLINE_TAGS):
        register.append({
            "code": "UNROUTED_EQUIPMENT", "tag": tag,
            "detail": f"{tag} is in the register but carries no process piping.",
            "severity": "info",
        })

    # 4. dangling ends, excluding declared sources and sinks
    degree: dict[str, int] = defaultdict(int)
    for p in PIPES:
        degree[p["frm"]] += 1
        degree[p["to"]] += 1
    for tag, d in sorted(degree.items()):
        if d == 1 and tag not in BOUNDARIES and tag not in SOURCE_TAGS and tag not in SINK_TAGS:
            model.append({
                "code": "DANGLING_END", "tag": tag,
                "detail": f"{tag} has one connection and is not a declared source or sink.",
                "severity": "medium",
            })

    # 5. cycles other than the declared heating recirculation
    for cyc in _find_cycles():
        if set(cyc) <= DECLARED_CYCLE:
            continue
        model.append({
            "code": "UNEXPECTED_CYCLE", "pipes": cyc,
            "detail": f"Loop through {', '.join(cyc)} is not a declared recirculation.",
            "severity": "high",
        })

    # 6. connected components
    comps = _components()
    if len(comps) > 1:
        model.append({
            "code": "DISCONNECTED_NETWORK",
            "detail": f"The network splits into {len(comps)} components: "
                      + " | ".join(", ".join(sorted(c)) for c in comps),
            "severity": "high",
        })

    return {
        "pipes": len(PIPES),
        "nodes": len(TOPOLOGY_TAGS),
        "model_findings": model,
        "register_findings": register,
        "components": [sorted(c) for c in comps],
        "declared_cycles": [sorted(DECLARED_CYCLE)],
        "result": "PASS" if not model else "REVIEW",
        "note": "Model findings are defects in the piping table. Register findings are "
                "assets the table does not route - control-room and civil items carry no "
                "process piping, so they are informational.",
    }


# ---------------------------------------------------------------------------
# topology explorer payload
# ---------------------------------------------------------------------------


def plant_topology(scenario: str = "normal", snapshot: dict | None = None) -> dict:
    """Everything the explorer page needs in one response."""
    g = graph(scenario, snapshot)
    by_medium: dict[str, list[str]] = defaultdict(list)
    for e in g["edges"]:
        by_medium[e["medium"]].append(e["tag"])

    return {
        "graph": g,
        "by_medium": {k: sorted(v) for k, v in by_medium.items()},
        "media": sorted(by_medium),
        "restrictions": RESTRICTIONS,
        "note": "The piping graph is a declared engineering model in "
                "apps/api/app/twin/topology.py. It is not inferred from 3D "
                "proximity or tag numbering.",
    }
