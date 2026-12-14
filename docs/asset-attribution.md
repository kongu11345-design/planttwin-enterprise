# Asset Attribution

## 1. Software dependencies

| Package | Licence | Use |
|---|---|---|
| FastAPI | MIT | HTTP API |
| Uvicorn | BSD-3-Clause | ASGI server |
| Pydantic / pydantic-settings | MIT | validation, configuration |
| SQLAlchemy | MIT | ORM |
| PyMuPDF (fitz) | AGPL-3.0 (or commercial) | PDF text + rendering |
| ReportLab | BSD-3-Clause | PDF report generation |
| openpyxl | MIT | XLSX generation |
| python-pptx | MIT | PPTX generation |
| Pillow | HPND | image handling |
| pytest / pytest-asyncio | MIT / Apache-2.0 | test suite |
| React | MIT | UI |
| React Router | MIT | routing |
| three.js | MIT | 3D rendering |
| @react-three/fiber | MIT | React renderer for three |
| @react-three/drei | MIT | 3D helpers |
| Vite | MIT | build tooling |
| Tailwind CSS | MIT | styling |
| Vitest | MIT | frontend tests |

Note on **PyMuPDF**: the AGPL applies to distribution of derivative works. For
a commercial closed-source deployment, obtain the Artifex commercial licence or
replace the PDF layer. This is recorded here because it is a real deployment
consideration, not a formality.

---

## 2. 3D assets

All equipment geometry in the 3D twin is **original parametric work** built from
three.js primitive solids (`BoxGeometry`, `CylinderGeometry`, `SphereGeometry`,
`ConeGeometry`, `TorusGeometry`, `RingGeometry`) inside
`apps/web/src/viewer3d/equipmentModels.tsx`.

No manufacturer CAD models, STEP files, meshes or textured assets are bundled.
No third-party 3D model was downloaded or converted. Equipment silhouettes are
recognisable by category, not by brand. The models added in v3 — heat exchanger
with channel heads, control valve with positioner and stem travel, gauge with a
270° needle sweep, pump with a spinning rotor — are likewise original
primitives.

---

## 2b. Instrument library illustrations

The 22-type instrument library (`apps/web/src/components/instrumentArt.tsx`)
uses **inline SVG technical illustrations** written for this repository. They
are diagrams of the device class — a Bourdon gauge face, a two-wire transmitter
body, a pneumatic actuator yoke, a PLC rack — not photographs and not tracings
of any manufacturer's product.

No manufacturer photograph is bundled, downloaded, hot-linked or cached. Every
library card carries an `illustrative` label, and the record field
`is_illustrative` is `true` for all 22 types. The manufacturer product URL is
provided so a reader can open the real datasheet themselves.

---

## 3. Manufacturer references

The catalogue names real product families and links to the manufacturer's own
product pages. Brand and product names are trademarks of their respective
owners and are used here only to identify the equipment family a tag refers to.

| Brand | Families referenced |
|---|---|
| Endress+Hauser | Cerabar, Promag, Levelflex |
| Emerson | Rosemount 3051, Rosemount 2051 |
| Siemens | SITRANS, SIMATIC S7-1500, TP1500 Comfort |
| Yokogawa | EJA110E |
| SAMSON | 3241 |
| Festo | DFPD |
| Schneider Electric | Modicon M580 |
| Grundfos | CR |
| ABB | 266 |

Each catalogue entry carries a `verification` string stating what was checked
(product family and manufacturer page) and `image_is_illustrative: true`. No
manufacturer datasheet, photograph, logo or drawing is redistributed in this
repository.

---

## 4. Synthetic documents

`apps/api/app/document_engine/sample_pid.py` generates the demonstration P&IDs
and GA drawings with ReportLab. They are original, contain no third-party
drawing content, and carry a synthetic-data watermark. Tag naming follows
ISA-5.1 conventions as a public standard, not as copied artwork.

---

## 5. Fonts and icons

The UI uses system font stacks only (`Inter` if present, then `Segoe UI`, then
the platform sans). No webfont is bundled. Iconography is Unicode glyphs and
CSS, not an icon package.

---

## 6. Reference standard

Instrument tag conventions follow ISA-5.1 (Instrumentation Symbols and
Nomenclature) as a public convention for letter meanings (P = pressure,
T = transmitter, F = flow, L = level, A = analyser, V = valve, CV = control
valve, TK = tank, P = pump). The standard itself is not reproduced.
