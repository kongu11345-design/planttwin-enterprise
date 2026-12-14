"""Instrument definitions for the WTP-001 digital twin.

Single source of truth for: engineering range, unit, signal type, PLC channel,
control loop membership, physical location, purpose, expected failure modes and
the engineering verification step. The process model, the virtual PLC, the
calibration lab, the loop checker and the UI instrument panel all read this
table, so a range change propagates everywhere instead of drifting between
screens.

These are demonstration instruments in a synthetic plant. Ranges are plausible
engineering values chosen for the simulator, not nameplate data from a specific
purchased device. Manufacturer model links live in catalog/equipment_catalog.py
and carry their own verification flag.
"""
from __future__ import annotations

from dataclasses import dataclass, field, asdict

# Signal types. "local" devices have no control-system signal by definition.
SIGNAL_AI = "4-20 mA AI"
SIGNAL_AO = "4-20 mA AO"
SIGNAL_DI = "24 VDC DI"
SIGNAL_DO = "24 VDC DO"
SIGNAL_LOCAL = "local indication (no signal)"


@dataclass(frozen=True)
class Instrument:
    tag: str
    name: str
    kind: str                 # transmitter | gauge | controller | valve | pump | analyser | switch
    variable: str             # flow | level | temperature | pressure | composition | discrete
    unit: str
    range_min: float
    range_max: float
    signal: str
    plc_channel: str
    loop: str
    location: str
    zone: str
    purpose: str
    measures: str
    failure_modes: tuple[str, ...] = ()
    verification: str = ""
    controller: str = ""
    final_element: str = ""
    accuracy_pct: float = 0.5        # of span, used by calibration tolerance


def _i(**kw) -> Instrument:
    return Instrument(**kw)


INSTRUMENTS: dict[str, Instrument] = {i.tag: i for i in (
    # ---------------- FLOW ----------------
    _i(tag="FT-101", name="Raw Water Flow Transmitter", kind="transmitter", variable="flow",
       unit="m3/h", range_min=0.0, range_max=80.0, signal=SIGNAL_AI, plc_channel="AI-01",
       loop="FIC-101", location="Pump discharge header, upstream of FCV-101",
       zone="Zone A — Raw Water Intake",
       purpose="Provides the process flow measurement used by the flow controller to hold the "
               "filtration feed rate, and by the audit trail to detect a pump or valve problem.",
       measures="Volumetric flow rate of raw water leaving the pump discharge header.",
       failure_modes=("Signal loss (open loop)", "Zero drift", "Span error", "Frozen output",
                      "Air pockets in the measuring tube"),
       verification="Compare against a portable clamp-on reference; verify 4 mA and 20 mA at the "
                    "PLC input with a loop calibrator; check grounding on the mag-meter liner.",
       controller="FIC-101", final_element="FCV-101", accuracy_pct=0.5),
    _i(tag="FI-101", name="Local Flow Indicator", kind="gauge", variable="flow",
       unit="m3/h", range_min=0.0, range_max=80.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="FIC-101", location="Pump discharge header, local sight",
       zone="Zone A — Raw Water Intake",
       purpose="Gives the field operator a local read of flow during rounds, without a control "
               "system signal.",
       measures="Local indication only — no electrical output to the PLC.",
       failure_modes=("Sticking pointer", "Broken glass", "Blocked impulse line"),
       verification="Compare the local indicator against the transmitter reading during a stable "
                    "flow condition; a persistent offset is an indication problem, not a PLC problem."),
    _i(tag="FIC-101", name="Flow Indicating Controller", kind="controller", variable="flow",
       unit="m3/h", range_min=0.0, range_max=80.0, signal=SIGNAL_AO, plc_channel="PID-01",
       loop="FIC-101", location="PLC-001 control program, loop FIC-101",
       zone="Zone F — Automation and Control",
       purpose="Compares FT-101 with the flow setpoint and drives FCV-101 to remove the error.",
       measures="Controller function — PV, SP, CO and mode, not a field measurement.",
       failure_modes=("Wrong PID constants", "Output limit misconfigured", "Left in manual",
                      "Setpoint written by an unexpected source"),
       verification="Step the setpoint by 5 % and confirm PV follows within the documented settling "
                    "window; check the output tracks the valve command in auto.",
       final_element="FCV-101"),
    _i(tag="FCV-101", name="Filter Inlet Flow Control Valve", kind="valve", variable="flow",
       unit="% open", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-01",
       loop="FIC-101", location="Filtration inlet manifold",
       zone="Zone B — Filtration and Processing",
       purpose="Final control element of the flow loop — throttles the filtration feed.",
       measures="Valve position, commanded by the controller and fed back by the positioner.",
       failure_modes=("Actuator air failure", "Stuck stem", "Positioner calibration drift",
                      "Position feedback loss", "Packing friction"),
       verification="Run a 0-25-50-75-100 % stroke and compare command to feedback; a steady "
                    "deviation above 3 % is a positioner or linkage problem.",
       controller="FIC-101", accuracy_pct=1.0),

    # ---------------- LEVEL ----------------
    _i(tag="LT-101", name="Raw Water Tank Level Transmitter", kind="transmitter", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_AI, plc_channel="AI-02",
       loop="LIC-101", location="TK-101 tank top, guided-wave radar",
       zone="Zone A — Raw Water Intake",
       purpose="Feeds the level controller that positions the inlet valve, and drives the high and "
               "low level alarms.",
       measures="Liquid level in TK-101 as a percentage of the configured 0-8 m span.",
       failure_modes=("Stuck reading", "Echo loss on foam", "Zero drift", "Signal disconnected",
                      "Blocked stilling well"),
       verification="Dip the tank and compare against the transmitter; verify 4/12/20 mA at the "
                    "PLC and confirm the level response while filling.",
       controller="LIC-101", final_element="LCV-101", accuracy_pct=0.5),
    _i(tag="LI-101", name="Raw Water Tank Sight Glass", kind="gauge", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="LIC-101", location="TK-101 shell, side-mounted sight glass",
       zone="Zone A — Raw Water Intake",
       purpose="Independent local level reference used to challenge the level transmitter.",
       measures="Local visual level only.",
       failure_modes=("Fouled glass", "Isolation valves closed", "Scale misread"),
       verification="Read the sight glass against LT-101 at a steady level before signing the loop "
                    "check; disagreement over 2 % blocks the check."),
    _i(tag="LT-102", name="Treated Water Tank Level Transmitter", kind="transmitter", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_AI, plc_channel="AI-03",
       loop="LIC-102", location="TK-102 tank top",
       zone="Zone E — Treated Water Storage",
       purpose="Holds treated water inventory and protects the distribution pump from dry running.",
       measures="Treated water level as a percentage of the configured span.",
       failure_modes=("Stuck reading", "Zero drift", "Signal disconnected", "Foam echo loss"),
       verification="Dip and compare; confirm the low-level permissive blocks the distribution pump "
                    "below the configured threshold.",
       controller="LIC-102", final_element="P-102 speed", accuracy_pct=0.5),
    _i(tag="LT-201", name="Chemical Tank Level Transmitter", kind="transmitter", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_AI, plc_channel="AI-04",
       loop="", location="TK-201 tank top, ultrasonic",
       zone="Zone C — Chemical Dosing",
       purpose="Tracks chemical inventory so dosing cannot silently run dry.",
       measures="Chemical solution level in TK-201.",
       failure_modes=("Foam false echo", "Stuck reading", "Temperature drift"),
       verification="Compare with a manual dip; verify the empty and full echo at commissioning."),
    _i(tag="LIC-101", name="Raw Water Level Indicating Controller", kind="controller", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="PID-02",
       loop="LIC-101", location="PLC-001 control program",
       zone="Zone F — Automation and Control",
       purpose="Positions the inlet valve LCV-101 to hold raw water inventory at setpoint.",
       measures="Controller function only.",
       failure_modes=("Integral windup", "Wrong action direction", "Output limits too wide"),
       verification="Change the level setpoint and confirm the inlet valve moves in the correct "
                    "direction and the level settles without sustained cycling.",
       final_element="LCV-101"),
    _i(tag="LCV-101", name="Raw Water Inlet Control Valve", kind="valve", variable="flow",
       unit="% open", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-02",
       loop="LIC-101", location="TK-101 inlet line",
       zone="Zone A — Raw Water Intake",
       purpose="Final control element of the level loop.",
       measures="Valve position command and feedback.",
       failure_modes=("Stuck stem", "Actuator diaphragm leak", "Positioner zero drift"),
       verification="Stroke test 0-100 % and compare command against feedback.",
       controller="LIC-101", accuracy_pct=1.0),
    _i(tag="LCV-102", name="Treated Water Outlet Control Valve", kind="valve", variable="flow",
       unit="% open", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-03",
       loop="LIC-102", location="TK-102 outlet line",
       zone="Zone E — Treated Water Storage",
       purpose="Throttles the treated water outlet to hold tank inventory within the operating band.",
       measures="Valve position command and feedback.",
       failure_modes=("Stuck stem", "Hunting due to oversized valve"),
       verification="Stroke test and confirm the flow responds monotonically to opening.",
       controller="LIC-102", accuracy_pct=1.0),

    # ---------------- PRESSURE ----------------
    _i(tag="PT-101", name="Pump Discharge Pressure Transmitter", kind="transmitter", variable="pressure",
       unit="bar", range_min=0.0, range_max=10.0, signal=SIGNAL_AI, plc_channel="AI-05",
       loop="PIC-101", location="P-101A/B discharge header",
       zone="Zone A — Raw Water Intake",
       purpose="Protects the pump and pipeline: drives the discharge pressure controller and the "
               "high-pressure alarm.",
       measures="Gauge pressure at the pump discharge header.",
       failure_modes=("Zero drift", "Span error", "Impulse line blockage", "Signal loss",
                      "Progressive drift from a failing sensor"),
       verification="Compare with PI-101 and a calibrated reference gauge; verify 4/12/20 mA; "
                    "check the impulse line for air or blockage.",
       controller="PIC-101", final_element="PCV-101", accuracy_pct=0.25),
    _i(tag="PI-101", name="Pump Discharge Pressure Gauge", kind="gauge", variable="pressure",
       unit="bar", range_min=0.0, range_max=10.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="PIC-101", location="P-101A discharge, local",
       zone="Zone A — Raw Water Intake",
       purpose="Independent local pressure reference — the field check against PT-101.",
       measures="Bourdon tube local indication. No electrical signal, no PLC input.",
       failure_modes=("Sticking needle", "Blocked snubber", "Gauge over-range damage"),
       verification="Compare with PT-101 during steady operation; a sustained difference means one "
                    "of the two is wrong — do not assume the transmitter is correct."),
    _i(tag="DPT-101", name="Filter Differential Pressure Transmitter", kind="transmitter",
       variable="pressure", unit="bar", range_min=0.0, range_max=1.5, signal=SIGNAL_AI,
       plc_channel="AI-06", loop="", location="FLT-101 inlet/outlet tapping",
       zone="Zone B — Filtration and Processing",
       purpose="Detects solids loading across the filter and triggers the backwash requirement "
               "before the bed blinds.",
       measures="Pressure drop across the filter bed.",
       failure_modes=("Blocked high-side tapping", "Zero drift", "Venturi/tapping leak",
                      "Signal disconnected"),
       verification="Equalise both sides and confirm 0 bar, then compare against local gauges on "
                    "each side of the vessel."),
    _i(tag="PT-102", name="Distribution Header Pressure Transmitter", kind="transmitter",
       variable="pressure", unit="bar", range_min=0.0, range_max=10.0, signal=SIGNAL_AI,
       plc_channel="AI-07", loop="", location="Treated water distribution header",
       zone="Zone E — Treated Water Storage",
       purpose="Monitors distribution pressure so the outlet does not exceed the network rating.",
       measures="Gauge pressure in the treated water header.",
       failure_modes=("Zero drift", "Signal loss", "Blocked impulse line"),
       verification="Compare with PI-102 and a reference gauge; verify scaling at the PLC."),
    _i(tag="PI-102", name="Distribution Header Pressure Gauge", kind="gauge", variable="pressure",
       unit="bar", range_min=0.0, range_max=10.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="", location="Treated water header, local",
       zone="Zone E — Treated Water Storage",
       purpose="Local pressure reference for the operator.",
       measures="Local indication only.",
       failure_modes=("Sticking needle", "Blocked snubber"),
       verification="Compare with PT-102 during steady flow."),
    _i(tag="PIC-101", name="Discharge Pressure Indicating Controller", kind="controller",
       variable="pressure", unit="bar", range_min=0.0, range_max=10.0, signal=SIGNAL_AO,
       plc_channel="PID-03", loop="PIC-101", location="PLC-001 control program",
       zone="Zone F — Automation and Control",
       purpose="Opens the recirculation valve when discharge pressure approaches the limit.",
       measures="Controller function only.",
       failure_modes=("Reverse action configured as direct", "Output limit at 0 % prevents control"),
       verification="Raise the setpoint and confirm the recirculation valve opens — increasing "
                    "recirculation should reduce discharge pressure.",
       final_element="PCV-101"),
    _i(tag="PCV-101", name="Pump Recirculation Pressure Control Valve", kind="valve", variable="flow",
       unit="% open", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-04",
       loop="PIC-101", location="Pump discharge recirculation line to TK-101",
       zone="Zone A — Raw Water Intake",
       purpose="Final control element of the pressure loop — bypasses flow back to the tank.",
       measures="Valve position command and feedback.",
       failure_modes=("Stuck open", "Stuck closed", "Actuator air failure"),
       verification="Stroke test, then confirm the discharge pressure responds in the expected "
                    "direction with the recirculation flow.",
       controller="PIC-101", accuracy_pct=1.0),

    # ---------------- TEMPERATURE ----------------
    _i(tag="TT-101", name="Heat Exchanger Outlet Temperature Transmitter", kind="transmitter",
       variable="temperature", unit="degC", range_min=0.0, range_max=100.0, signal=SIGNAL_AI,
       plc_channel="AI-08", loop="TIC-101", location="HX-101 process outlet",
       zone="Zone D — Temperature Control",
       purpose="Measures the conditioned water temperature so the controller can hold the process "
               "setpoint by modulating the hot water valve.",
       measures="Process outlet temperature, RTD input converted to a 4-20 mA signal.",
       failure_modes=("RTD open circuit", "Stuck reading", "Zero drift", "Wrong sensor type "
                      "configured (Pt100 vs Pt1000)"),
       verification="Compare with TI-101 and a certified reference at two temperatures; check the "
                    "3-wire RTD compensation and the transmitter sensor type selection.",
       controller="TIC-101", final_element="TCV-101", accuracy_pct=0.5),
    _i(tag="TI-101", name="Heat Exchanger Outlet Temperature Gauge", kind="gauge", variable="temperature",
       unit="degC", range_min=0.0, range_max=100.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="TIC-101", location="HX-101 outlet, local dial",
       zone="Zone D — Temperature Control",
       purpose="Local temperature reference next to the exchanger.",
       measures="Local dial indication only.",
       failure_modes=("Broken capillary", "Bent stem"),
       verification="Compare with TT-101 at a stable temperature."),
    _i(tag="TIC-101", name="Temperature Indicating Controller", kind="controller", variable="temperature",
       unit="degC", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="PID-04",
       loop="TIC-101", location="PLC-001 control program",
       zone="Zone F — Automation and Control",
       purpose="Modulates the hot water control valve to hold the outlet temperature setpoint.",
       measures="Controller function only.",
       failure_modes=("Wrong action", "Integral windup during a long heat-up", "Derivative noise"),
       verification="Step the setpoint 2 degC and confirm the valve moves and the temperature "
                    "settles within the documented band.",
       final_element="TCV-101"),
    _i(tag="TCV-101", name="Hot Water Temperature Control Valve", kind="valve", variable="temperature",
       unit="% open", range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-05",
       loop="TIC-101", location="HX-101 hot water inlet",
       zone="Zone D — Temperature Control",
       purpose="Final control element of the temperature loop — sets the heating duty.",
       measures="Valve position command and feedback.",
       failure_modes=("Stuck at last position", "Positioner failure", "Air supply loss"),
       verification="Stroke test; confirm the outlet temperature responds to a 20 % valve step.",
       controller="TIC-101", accuracy_pct=1.0),
    _i(tag="TT-102", name="Hot Water Supply Temperature Transmitter", kind="transmitter",
       variable="temperature", unit="degC", range_min=0.0, range_max=120.0, signal=SIGNAL_AI,
       plc_channel="AI-09", loop="", location="Hot water loop supply header",
       zone="Zone D — Temperature Control",
       purpose="Detects loss of the heating source before it looks like a control valve problem.",
       measures="Hot water supply temperature.",
       failure_modes=("Sensor failure", "Signal loss"),
       verification="Compare against the boiler/heater local display."),

    # ---------------- ANALYSIS / DOSING ----------------
    _i(tag="FT-201", name="Chemical Dosing Flow Transmitter", kind="transmitter", variable="flow",
       unit="L/h", range_min=0.0, range_max=10.0, signal=SIGNAL_AI, plc_channel="AI-10",
       loop="", location="Chemical dosing line, downstream of DP-201",
       zone="Zone C — Chemical Dosing",
       purpose="Confirms the metering pump is actually delivering chemical, independent of the "
               "pump command.",
       measures="Dosing flow rate in litres per hour.",
       failure_modes=("Air lock", "Zero drift", "Signal loss", "Pulsation aliasing"),
       verification="Measure a calibrated draw-down over 5 minutes and compare against the totaliser."),
    _i(tag="AIT-101", name="Treated Water pH Analyser", kind="analyser", variable="composition",
       unit="pH", range_min=0.0, range_max=14.0, signal=SIGNAL_AI, plc_channel="AI-11",
       loop="", location="Treated water outlet, sample line",
       zone="Zone E — Treated Water Storage",
       purpose="Confirms dosing is holding treated water pH inside the target band.",
       measures="pH of the treated water sample.",
       failure_modes=("Electrode fouling", "Reference junction drift", "Buffer calibration expired"),
       verification="Two-point buffer calibration, then compare against a grab sample."),

    # ---------------- DISCRETE ----------------
    _i(tag="P-101A", name="Raw Water Pump A", kind="pump", variable="discrete", unit="",
       range_min=0.0, range_max=100.0, signal=SIGNAL_DO, plc_channel="DO-01",
       loop="", location="Zone A pump plinth",
       zone="Zone A — Raw Water Intake",
       purpose="Duty raw water pump. Runs with a start command and reports run and trip feedback.",
       measures="Run feedback and trip contact.",
       failure_modes=("Trip on overload", "Run feedback stuck", "Cavitation from low suction",
                      "Mechanical seal leak"),
       verification="Confirm run feedback within the configured start window; verify the trip "
                    "contact opens the run permissive."),
    _i(tag="P-101B", name="Raw Water Pump B", kind="pump", variable="discrete", unit="",
       range_min=0.0, range_max=100.0, signal=SIGNAL_DO, plc_channel="DO-02",
       loop="", location="Zone A pump plinth",
       zone="Zone A — Raw Water Intake",
       purpose="Standby raw water pump, started by the standby logic when the duty pump trips.",
       measures="Run feedback and trip contact.",
       failure_modes=("Auto-start blocked by a permissive", "Run feedback stuck"),
       verification="Force a duty pump trip and time the standby start against the configured delay."),
    _i(tag="P-102", name="Treated Water Distribution Pump", kind="pump", variable="discrete", unit="",
       range_min=0.0, range_max=100.0, signal=SIGNAL_DO, plc_channel="DO-03",
       loop="LIC-102", location="Zone E pump plinth",
       zone="Zone E — Treated Water Storage",
       purpose="Delivers treated water to the distribution network.",
       measures="Run feedback and speed reference.",
       failure_modes=("Dry-run trip", "VFD fault", "Run feedback loss"),
       verification="Confirm the low-level permissive prevents start below the configured threshold."),
    _i(tag="P-103", name="Heat Exchanger Circulation Pump", kind="pump", variable="discrete", unit="",
       range_min=0.0, range_max=100.0, signal=SIGNAL_DO, plc_channel="DO-04",
       loop="", location="Zone D skid",
       zone="Zone D — Temperature Control",
       purpose="Circulates the process side through HX-101 so the temperature loop has a moving "
               "stream to control.",
       measures="Run feedback.",
       failure_modes=("Trip", "Cavitation", "Run feedback loss"),
       verification="Confirm run feedback and that the outlet temperature responds to heating when "
                    "the pump is running."),
    _i(tag="DP-201", name="Chemical Metering Pump", kind="pump", variable="discrete", unit="",
       range_min=0.0, range_max=100.0, signal=SIGNAL_AO, plc_channel="AO-06",
       loop="", location="Zone C dosing skid",
       zone="Zone C — Chemical Dosing",
       purpose="Injects chemical proportional to the filtered flow.",
       measures="Speed reference and run feedback.",
       failure_modes=("Diaphragm rupture", "Air lock", "Speed reference lost"),
       verification="Compare the requested stroke rate with the measured dosing flow."),

    # ---------------- PROCESS EQUIPMENT (no instrument signal of their own) ----------------
    _i(tag="HX-101", name="Shell and Tube Heat Exchanger", kind="equipment", variable="temperature",
       unit="degC", range_min=0.0, range_max=100.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="TIC-101", location="Zone D temperature skid",
       zone="Zone D — Temperature Control",
       purpose="Transfers heat from the hot water loop into the filtered process stream.",
       measures="Equipment, not an instrument — its outlet temperature is measured by TT-101.",
       failure_modes=("Fouled tubes", "Tube leak", "Air pocket on the shell side"),
       verification="Compare approach temperatures on both sides; fouling shows as a falling "
                    "effectiveness at constant flows."),
    _i(tag="FLT-101", name="Sand Filtration Vessel", kind="equipment", variable="flow",
       unit="bar", range_min=0.0, range_max=1.5, signal=SIGNAL_LOCAL, plc_channel="",
       loop="", location="Zone B filtration",
       zone="Zone B — Filtration and Processing",
       purpose="Removes suspended solids; its loading is visible as rising differential pressure.",
       measures="Equipment — differential pressure measured by DPT-101.",
       failure_modes=("Bed blinding", "Channeling", "Media loss"),
       verification="Backwash and confirm differential pressure returns to the clean baseline."),
    _i(tag="TK-101", name="Raw Water Storage Tank", kind="equipment", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="LIC-101", location="Zone A",
       zone="Zone A — Raw Water Intake",
       purpose="Buffers raw water supply against demand swings.",
       measures="Equipment — level measured by LT-101.",
       failure_modes=("Overflow", "Low level exposing the pump suction"),
       verification="Confirm the high and low level alarms with a simulated level ramp."),
    _i(tag="TK-102", name="Treated Water Storage Tank", kind="equipment", variable="level",
       unit="%", range_min=0.0, range_max=100.0, signal=SIGNAL_LOCAL, plc_channel="",
       loop="LIC-102", location="Zone E",
       zone="Zone E — Treated Water Storage",
       purpose="Stores treated water and supplies the distribution network.",
       measures="Equipment — level measured by LT-102.",
       failure_modes=("Overflow", "Low level dry-run risk"),
       verification="Confirm the distribution pump permissive at low level."),
)}


# PLC tag database. The naming follows a plant convention, not a vendor's.
PLC_TAGS: list[dict] = [
    {"tag": "PT101_AI", "channel": "AI-05", "address": "AI 0", "type": "AI", "desc": "Pump discharge pressure", "range": [0, 10], "unit": "bar"},
    {"tag": "FT101_AI", "channel": "AI-01", "address": "AI 1", "type": "AI", "desc": "Raw water flow", "range": [0, 80], "unit": "m3/h"},
    {"tag": "LT101_AI", "channel": "AI-02", "address": "AI 2", "type": "AI", "desc": "Raw water tank level", "range": [0, 100], "unit": "%"},
    {"tag": "LT102_AI", "channel": "AI-03", "address": "AI 3", "type": "AI", "desc": "Treated water tank level", "range": [0, 100], "unit": "%"},
    {"tag": "LT201_AI", "channel": "AI-04", "address": "AI 4", "type": "AI", "desc": "Chemical tank level", "range": [0, 100], "unit": "%"},
    {"tag": "DPT101_AI", "channel": "AI-06", "address": "AI 5", "type": "AI", "desc": "Filter differential pressure", "range": [0, 1.5], "unit": "bar"},
    {"tag": "PT102_AI", "channel": "AI-07", "address": "AI 6", "type": "AI", "desc": "Distribution pressure", "range": [0, 10], "unit": "bar"},
    {"tag": "TT101_AI", "channel": "AI-08", "address": "AI 7", "type": "AI", "desc": "HX outlet temperature", "range": [0, 100], "unit": "degC"},
    {"tag": "TT102_AI", "channel": "AI-09", "address": "AI 8", "type": "AI", "desc": "Hot water supply temperature", "range": [0, 120], "unit": "degC"},
    {"tag": "FT201_AI", "channel": "AI-10", "address": "AI 9", "type": "AI", "desc": "Chemical dosing flow", "range": [0, 10], "unit": "L/h"},
    {"tag": "AIT101_AI", "channel": "AI-11", "address": "AI 10", "type": "AI", "desc": "Treated water pH", "range": [0, 14], "unit": "pH"},
    {"tag": "FCV101_AO", "channel": "AO-01", "address": "AO 0", "type": "AO", "desc": "Filter inlet flow valve", "range": [0, 100], "unit": "%"},
    {"tag": "LCV101_AO", "channel": "AO-02", "address": "AO 1", "type": "AO", "desc": "Raw water inlet valve", "range": [0, 100], "unit": "%"},
    {"tag": "LCV102_AO", "channel": "AO-03", "address": "AO 2", "type": "AO", "desc": "Treated water outlet valve", "range": [0, 100], "unit": "%"},
    {"tag": "PCV101_AO", "channel": "AO-04", "address": "AO 3", "type": "AO", "desc": "Recirculation pressure valve", "range": [0, 100], "unit": "%"},
    {"tag": "TCV101_AO", "channel": "AO-05", "address": "AO 4", "type": "AO", "desc": "Hot water temperature valve", "range": [0, 100], "unit": "%"},
    {"tag": "DP201_AO", "channel": "AO-06", "address": "AO 5", "type": "AO", "desc": "Chemical metering pump speed", "range": [0, 100], "unit": "%"},
    {"tag": "P101A_START_DO", "channel": "DO-01", "address": "DO 0", "type": "DO", "desc": "Pump A start command", "range": [0, 1], "unit": ""},
    {"tag": "P101B_START_DO", "channel": "DO-02", "address": "DO 1", "type": "DO", "desc": "Pump B start command", "range": [0, 1], "unit": ""},
    {"tag": "P102_START_DO", "channel": "DO-03", "address": "DO 2", "type": "DO", "desc": "Distribution pump start", "range": [0, 1], "unit": ""},
    {"tag": "P103_START_DO", "channel": "DO-04", "address": "DO 3", "type": "DO", "desc": "HX circulation pump start", "range": [0, 1], "unit": ""},
    {"tag": "DP201_RUN_DO", "channel": "DO-05", "address": "DO 4", "type": "DO", "desc": "Chemical pump run", "range": [0, 1], "unit": ""},
    {"tag": "P101A_RUN_DI", "channel": "DI-01", "address": "DI 0", "type": "DI", "desc": "Pump A run feedback", "range": [0, 1], "unit": ""},
    {"tag": "P101A_TRIP_DI", "channel": "DI-02", "address": "DI 1", "type": "DI", "desc": "Pump A trip feedback", "range": [0, 1], "unit": ""},
    {"tag": "P101B_RUN_DI", "channel": "DI-03", "address": "DI 2", "type": "DI", "desc": "Pump B run feedback", "range": [0, 1], "unit": ""},
    {"tag": "P102_RUN_DI", "channel": "DI-04", "address": "DI 3", "type": "DI", "desc": "Distribution pump run feedback", "range": [0, 1], "unit": ""},
    {"tag": "P103_RUN_DI", "channel": "DI-05", "address": "DI 4", "type": "DI", "desc": "Circulation pump run feedback", "range": [0, 1], "unit": ""},
    {"tag": "DP201_RUN_DI", "channel": "DI-06", "address": "DI 5", "type": "DI", "desc": "Chemical pump run feedback", "range": [0, 1], "unit": ""},
]

INSTRUMENT_LIST = list(INSTRUMENTS.values())

BY_VARIABLE: dict[str, list[Instrument]] = {}
for _d in INSTRUMENT_LIST:
    BY_VARIABLE.setdefault(_d.variable, []).append(_d)


def get(tag: str) -> Instrument:
    return INSTRUMENTS[tag]


def pct_of_range(inst: Instrument, value: float) -> float:
    span = inst.range_max - inst.range_min
    if span <= 0:
        return 0.0
    return max(0.0, min(100.0, (value - inst.range_min) / span * 100.0))


def to_ma(inst: Instrument, value: float) -> float:
    """Engineering value -> 4-20 mA. Below range clamps at 3.8 mA (under-range),
    above range at 20.8 mA (over-range), matching a real transmitter's saturation."""
    pct = (value - inst.range_min) / (inst.range_max - inst.range_min) * 100.0
    if pct < 0:
        return max(3.8, 4.0 + pct / 100.0 * 16.0)
    if pct > 100:
        return min(20.8, 4.0 + pct / 100.0 * 16.0)
    return 4.0 + pct / 100.0 * 16.0


def from_ma(inst: Instrument, ma: float) -> float:
    """4-20 mA -> engineering value, linear on the configured range."""
    pct = (ma - 4.0) / 16.0
    return inst.range_min + pct * (inst.range_max - inst.range_min)


def as_dict(inst: Instrument) -> dict:
    d = asdict(inst)
    d["failure_modes"] = list(inst.failure_modes)
    return d
