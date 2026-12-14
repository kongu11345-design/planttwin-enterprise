"""Verified industrial equipment catalogue.

Every entry names a real product family and links to the manufacturer. Values in
`specs` are included ONLY where they are publicly documented to the best of the
author's knowledge; unknown values are omitted (the UI renders '-'). The
`verification` field states the evidentiary status, and the UI never presents an
illustrative 3D model as an exact product photograph.
"""
from __future__ import annotations

CATALOG: list[dict] = [
    {
        "id": "eh-cerabar-pmp71",
        "brand": "Endress+Hauser",
        "model": "Cerabar S PMP71",
        "category": "Pressure transmitter",
        "overview": "HART/4-20 mA pressure transmitter for gauge and absolute pressure in process and hygienic applications.",
        "specs": {
            "Measuring range": "up to 400 bar (depends on sensor)",
            "Output": "4-20 mA with HART",
            "Accuracy": "up to 0.05 % of span",
            "Process connection": "threaded / flange (variant dependent)",
            "Wetted material": "316L / Alloy C276 (variant dependent)",
        },
        "product_url": "https://www.endress.com/en/field-instruments-overview/pressure-measurement/Cerabar-S-PMP71",
        "datasheet_url": "https://www.endress.com/en/field-instruments-overview/pressure-measurement/Cerabar-S-PMP71",
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Endress+Hauser. Illustrative 3D model, not a product photograph.",
        "verification": "product-and-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "emerson-rosemount-3051",
        "brand": "Emerson",
        "model": "Rosemount 3051 Pressure Transmitter",
        "category": "Pressure transmitter",
        "overview": "Industry-standard coplanar pressure transmitter family, available in gauge and absolute variants.",
        "specs": {
            "Output": "4-20 mA with HART / FOUNDATION Fieldbus options",
            "Reference accuracy": "up to 0.04 % of span (3051S family)",
            "Process connection": "coplanar flange / threaded",
        },
        "product_url": "https://www.emerson.com/en-us/catalog/rosemount-3051-pressure-transmitter",
        "datasheet_url": "https://www.emerson.com/en-us/catalog/rosemount-3051-pressure-transmitter",
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Emerson. Illustrative 3D model, not a product photograph.",
        "verification": "product-and-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "siemens-sitrans-p320",
        "brand": "Siemens",
        "model": "SITRANS P320",
        "category": "Pressure transmitter",
        "overview": "Digital pressure transmitter for gauge and absolute pressure with HART communication.",
        "specs": {
            "Output": "4-20 mA with HART",
            "Measuring span": "variant dependent",
            "Process connection": "threaded / flange",
        },
        "product_url": "https://www.siemens.com/global/en/products/automation/process-instrumentation/pressure-measurement.html",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Siemens. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "yokogawa-eja110e",
        "brand": "Yokogawa",
        "model": "EJA110E Differential Pressure Transmitter",
        "category": "Differential pressure transmitter",
        "overview": "DPharp differential pressure transmitter for flow, level and density measurement.",
        "specs": {
            "Output": "4-20 mA with HART / BRAIN / FOUNDATION Fieldbus",
            "Accuracy": "up to 0.055 % of span",
            "Process connection": "1/4 NPT / flange (variant dependent)",
        },
        "product_url": "https://www.yokogawa.com/solutions/products/field-instruments/differential-pressure-transmitters/eja110e/",
        "datasheet_url": "https://www.yokogawa.com/solutions/products/field-instruments/differential-pressure-transmitters/eja110e/",
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Yokogawa. Illustrative 3D model.",
        "verification": "product-and-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "eh-promag-w400",
        "brand": "Endress+Hauser",
        "model": "Promag W 400",
        "category": "Electromagnetic flowmeter",
        "overview": "Electromagnetic flowmeter for water and wastewater with full-bore sensor.",
        "specs": {
            "Output": "4-20 mA / HART / Modbus / EtherNet/IP options",
            "Line size": "DN 25 to DN 3000 (variant dependent)",
            "Liner": "hard rubber / PTFE options",
        },
        "product_url": "https://www.endress.com/en/field-instruments-overview/flow-measurement-product-overview/Proline-Promag-W-400",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Endress+Hauser. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "siemens-sitrans-f-mag",
        "brand": "Siemens",
        "model": "SITRANS F M MAG 5100 W",
        "category": "Electromagnetic flowmeter",
        "overview": "Magnetic flow sensor for water applications with a wide range of liners and electrodes.",
        "specs": {
            "Line size": "DN 25 to DN 1200 (variant dependent)",
            "Liner": "hard rubber / EPDM / PTFE options",
        },
        "product_url": "https://www.siemens.com/global/en/products/automation/process-instrumentation/flow-measurement.html",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Siemens. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "samson-3241",
        "brand": "SAMSON",
        "model": "3241 Globe Valve",
        "category": "Pneumatic control valve",
        "overview": "Single-seat globe control valve for process control with pneumatic actuator options.",
        "specs": {
            "Valve type": "single-seat globe",
            "Actuator": "pneumatic diaphragm (variant dependent)",
            "Connection": "flanged / threaded",
        },
        "product_url": "https://www.samsongroup.com/en/products/control-valves/",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to SAMSON. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "festo-dfpd",
        "brand": "Festo",
        "model": "DFPD Quarter-Turn Actuator",
        "category": "Pneumatic actuator",
        "overview": "Pneumatic quarter-turn actuator for butterfly and ball valves.",
        "specs": {
            "Type": "quarter-turn pneumatic",
            "Torque": "variant dependent",
        },
        "product_url": "https://www.festo.com/",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Festo. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "siemens-s7-1500",
        "brand": "Siemens",
        "model": "SIMATIC S7-1500",
        "category": "PLC system",
        "overview": "Modular PLC family for discrete and process automation, programmed with TIA Portal.",
        "specs": {
            "Programming": "TIA Portal (LAD/FBD/SCL/STL)",
            "Communication": "PROFINET / PROFIBUS options",
            "I/O": "modular",
        },
        "product_url": "https://www.siemens.com/global/en/products/automation/systems/industrial/plc/simatic-s7-1500.html",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Siemens. Illustrative 3D model.",
        "verification": "product-family-verified; exact CPU variant requires datasheet confirmation",
    },
    {
        "id": "schneider-m580",
        "brand": "Schneider Electric",
        "model": "Modicon M580",
        "category": "PLC system",
        "overview": "Ethernet-native PAC/PLC for process and infrastructure automation.",
        "specs": {
            "Programming": "Unity Pro / EcoStruxure Control Expert",
            "Communication": "Ethernet / Modbus TCP",
        },
        "product_url": "https://www.se.com/ww/en/product-range/65838-modicon-m580/",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Schneider Electric. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "siemens-hmi-tp1500",
        "brand": "Siemens",
        "model": "SIMATIC HMI Comfort Panel TP1500",
        "category": "Industrial HMI panel",
        "overview": "15-inch touch comfort panel for machine and process visualization.",
        "specs": {
            "Display": "15-inch touch",
            "Communication": "PROFINET",
        },
        "product_url": "https://www.siemens.com/global/en/products/automation/systems/industrial/hmi/simatic-hmi-comfort-panels.html",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Siemens. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "grundfos-cr",
        "brand": "Grundfos",
        "model": "CR Vertical Multistage Centrifugal Pump",
        "category": "Centrifugal pump",
        "overview": "Vertical multistage centrifugal pump for water supply, boosting and process applications.",
        "specs": {
            "Type": "vertical multistage centrifugal",
            "Connection": "flanged / threaded (variant dependent)",
        },
        "product_url": "https://www.grundfos.com/products/find-product/cr",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Grundfos. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "eh-cerabar-m-pm",
        "brand": "Endress+Hauser",
        "model": "Cerabar M PMC71",
        "category": "Pressure transmitter",
        "overview": "Compact pressure transmitter for gauge and absolute pressure in standard applications.",
        "specs": {
            "Output": "4-20 mA with HART",
            "Accuracy": "up to 0.15 % of span",
        },
        "product_url": "https://www.endress.com/en/field-instruments-overview/pressure-measurement/Cerabar-M-PMC71",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Endress+Hauser. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "eh-level-mp",
        "brand": "Endress+Hauser",
        "model": "Levelflex FMP51",
        "category": "Level transmitter",
        "overview": "Guided radar level transmitter for liquids and solids.",
        "specs": {
            "Principle": "guided radar (TDR)",
            "Output": "4-20 mA / HART / fieldbus options",
        },
        "product_url": "https://www.endress.com/en/field-instruments-overview/level-measurement/Levelflex-FMP51",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Endress+Hauser. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "rosemount-2051",
        "brand": "Emerson",
        "model": "Rosemount 2051 Differential Pressure Transmitter",
        "category": "Differential pressure transmitter",
        "overview": "Coplanar differential pressure transmitter for flow, level and gauge applications.",
        "specs": {
            "Output": "4-20 mA with HART",
            "Reference accuracy": "up to 0.05 % of span",
        },
        "product_url": "https://www.emerson.com/en-us/catalog/rosemount-2051-differential-pressure-transmitter",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to Emerson. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
    {
        "id": "abb-2600t",
        "brand": "ABB",
        "model": "266 Series Pressure Transmitter",
        "category": "Pressure transmitter",
        "overview": "Pressure transmitter family for gauge, absolute and differential measurement.",
        "specs": {
            "Output": "4-20 mA with HART / PROFIBUS PA options",
        },
        "product_url": "https://new.abb.com/products/measurement-products/pressure",
        "datasheet_url": None,
        "image_url": None,
        "image_is_illustrative": True,
        "attribution": "Product names and links belong to ABB. Illustrative 3D model.",
        "verification": "product-family-verified; exact variant specs require datasheet confirmation",
    },
]


PRODUCT_BY_ID = {p["id"]: p for p in CATALOG}


def search(q: str = "", category: str = "", brand: str = "") -> list[dict]:
    ql = q.lower().strip()
    out = []
    for p in CATALOG:
        if category and p["category"].lower() != category.lower():
            continue
        if brand and p["brand"].lower() != brand.lower():
            continue
        if ql:
            hay = f"{p['brand']} {p['model']} {p['category']} {p['overview']}".lower()
            if ql not in hay:
                continue
        out.append(p)
    return out
