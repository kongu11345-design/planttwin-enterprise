/** Technical illustrations for the equipment library.
 *
 * These are drawn here, in SVG, for this project. They are schematic line
 * drawings in the sense a textbook uses — not manufacturer photographs, and
 * the library page says so under every card.
 *
 * Style: single stroke weight, warm grey body, one accent for the active
 * element (the thing that moves or measures). Nothing blue.
 */
import type { ReactElement, ReactNode } from "react";

const BODY = "#8f938c";
const DARK = "#4a4d48";
const FACE = "#e8e5dc";
// Follows the runtime accent picker (CSS variable written by AppContext).
// SVG presentation attributes accept var(); the fallback keeps a violet tone
// if the variable is missing.
const ACCENT = "rgb(var(--accent-500, 139 92 246))";
const HOT = "#c07a4a";
const WARN = "#d6a348";

const S = { stroke: BODY, strokeWidth: 1.6, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const SD = { stroke: DARK, strokeWidth: 1.4, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const SA = { stroke: ACCENT, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const SH = { stroke: HOT, strokeWidth: 1.8, fill: "none", strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const Frame = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 120 92" className="w-full h-full" role="img">
    <rect x="0" y="0" width="120" height="92" fill="none" />
    {children}
  </svg>
);

export const ART: Record<string, () => ReactElement> = {
  gauge_analog: () => (
    <Frame>
      <circle cx="60" cy="42" r="24" {...S} />
      <circle cx="60" cy="42" r="19" fill={FACE} stroke={DARK} strokeWidth="0.8" />
      {[0, 1, 2, 3, 4].map((i) => {
        const a = (-225 + i * 67.5) * (Math.PI / 180);
        return <line key={i} x1={60 + Math.cos(a) * 15} y1={42 + Math.sin(a) * 15}
          x2={60 + Math.cos(a) * 18} y2={42 + Math.sin(a) * 18} stroke={DARK} strokeWidth="1.2" />;
      })}
      <line x1="60" y1="42" x2="74" y2="31" {...SA} />
      <circle cx="60" cy="42" r="1.8" fill={DARK} />
      <rect x="56" y="66" width="8" height="8" {...SD} />
      <line x1="60" y1="74" x2="60" y2="82" {...SD} />
      <line x1="52" y1="82" x2="68" y2="82" {...SD} />
    </Frame>
  ),
  gauge_digital: () => (
    <Frame>
      <rect x="34" y="24" width="52" height="40" rx="4" {...S} />
      <rect x="40" y="31" width="40" height="17" rx="2" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <text x="60" y="44" textAnchor="middle" fontSize="12" fontFamily="ui-monospace, monospace" fill={ACCENT}>6.08</text>
      <circle cx="46" cy="57" r="3" fill="none" stroke={DARK} />
      <circle cx="58" cy="57" r="3" fill="none" stroke={DARK} />
      <rect x="68" y="54" width="10" height="6" rx="1" fill="none" stroke={DARK} />
      <rect x="56" y="64" width="8" height="8" {...SD} />
      <line x1="60" y1="72" x2="60" y2="82" {...SD} />
      <line x1="50" y1="82" x2="70" y2="82" {...SD} />
    </Frame>
  ),
  transmitter_pressure: () => (
    <Frame>
      <rect x="42" y="20" width="36" height="28" rx="6" {...S} />
      <rect x="48" y="27" width="24" height="12" rx="1.5" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <text x="60" y="36" textAnchor="middle" fontSize="8" fontFamily="ui-monospace, monospace" fill={ACCENT}>4.00</text>
      <line x1="60" y1="48" x2="60" y2="58" {...SD} />
      <rect x="52" y="58" width="16" height="5" rx="1" {...SD} />
      <line x1="60" y1="63" x2="60" y2="74" {...S} />
      <rect x="50" y="74" width="20" height="4" rx="1" {...SD} />
      <line x1="78" y1="30" x2="92" y2="30" {...SA} />
      <circle cx="95" cy="30" r="2.5" fill={ACCENT} />
    </Frame>
  ),
  transmitter_dp: () => (
    <Frame>
      <rect x="40" y="22" width="40" height="26" rx="5" {...S} />
      <rect x="47" y="28" width="26" height="11" rx="1.5" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <text x="60" y="37" textAnchor="middle" fontSize="7" fontFamily="ui-monospace, monospace" fill={ACCENT}>0.17</text>
      <line x1="46" y1="48" x2="46" y2="72" {...SD} />
      <line x1="74" y1="48" x2="74" y2="72" {...SD} />
      <line x1="38" y1="72" x2="54" y2="72" {...S} />
      <line x1="66" y1="72" x2="82" y2="72" {...S} />
      <path d="M38 78 h44" {...SD} />
      <text x="60" y="88" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">HP / LP TAPS</text>
    </Frame>
  ),
  level_radar: () => (
    <Frame>
      <path d="M34 26 h52 v34 a26 26 0 0 1 -52 0 z" {...S} />
      <path d="M36 48 h48" stroke={ACCENT} strokeWidth="1.6" fill="none" strokeDasharray="3 3" />
      <rect x="50" y="12" width="20" height="14" rx="3" {...S} />
      <line x1="60" y1="26" x2="60" y2="62" {...SA} />
      <circle cx="60" cy="62" r="2.5" fill={ACCENT} />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M${54 - i * 3} ${32 + i * 8} q${6 + i * 3} 4 ${12 + i * 6} 0`} stroke={WARN} strokeWidth="1" fill="none" opacity={0.7 - i * 0.2} />
      ))}
    </Frame>
  ),
  level_ultrasonic: () => (
    <Frame>
      <path d="M32 30 h56 v32 a28 24 0 0 1 -56 0 z" {...S} />
      <path d="M34 50 h52" stroke={ACCENT} strokeWidth="1.6" strokeDasharray="3 3" fill="none" />
      <rect x="52" y="14" width="16" height="12" rx="2" {...S} />
      <path d="M54 26 L52 52 M66 26 L68 52" stroke={WARN} strokeWidth="1" fill="none" opacity="0.7" />
      <path d="M56 26 L58 52 M64 26 L62 52" stroke={WARN} strokeWidth="1" fill="none" opacity="0.35" />
    </Frame>
  ),
  level_switch: () => (
    <Frame>
      <path d="M34 24 h52 v38 a26 22 0 0 1 -52 0 z" {...S} />
      <line x1="34" y1="52" x2="86" y2="52" stroke={DARK} strokeWidth="0.8" strokeDasharray="2 3" />
      <circle cx="60" cy="52" r="7" fill="none" stroke={ACCENT} strokeWidth="1.8" />
      <line x1="60" y1="45" x2="60" y2="30" {...SD} />
      <rect x="52" y="16" width="16" height="10" rx="2" {...S} />
      <text x="60" y="86" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">LSH / LSL</text>
    </Frame>
  ),
  transmitter_temp: () => (
    <Frame>
      <rect x="44" y="16" width="32" height="24" rx="4" {...S} />
      <rect x="49" y="21" width="22" height="11" rx="1.5" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <text x="60" y="30" textAnchor="middle" fontSize="7" fontFamily="ui-monospace, monospace" fill={ACCENT}>34.3</text>
      <line x1="60" y1="40" x2="60" y2="60" {...SD} />
      <rect x="56" y="60" width="8" height="22" rx="3" {...SH} />
      <path d="M52 84 h16" {...SD} />
    </Frame>
  ),
  sensor_rtd: () => (
    <Frame>
      <rect x="54" y="14" width="12" height="16" rx="2" {...S} />
      <line x1="60" y1="30" x2="60" y2="44" {...SD} />
      <rect x="56" y="44" width="8" height="34" rx="4" {...SH} />
      <path d="M58 50 q4 6 0 12 q-4 6 0 12" stroke={WARN} strokeWidth="1.2" fill="none" />
      <text x="86" y="62" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">Pt100</text>
    </Frame>
  ),
  sensor_tc: () => (
    <Frame>
      <rect x="54" y="14" width="12" height="16" rx="2" {...S} />
      <line x1="60" y1="30" x2="60" y2="44" {...SD} />
      <rect x="56" y="44" width="8" height="30" rx="3" {...SH} />
      <circle cx="60" cy="76" r="4" fill="none" stroke={WARN} strokeWidth="1.6" />
      <text x="88" y="60" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">Type K</text>
    </Frame>
  ),
  flow_mag: () => (
    <Frame>
      <line x1="18" y1="46" x2="38" y2="46" {...S} />
      <line x1="82" y1="46" x2="102" y2="46" {...S} />
      <rect x="38" y="32" width="44" height="28" rx="4" {...S} />
      <circle cx="49" cy="46" r="3" fill={ACCENT} />
      <circle cx="71" cy="46" r="3" fill={ACCENT} />
      <line x1="60" y1="32" x2="60" y2="22" {...SD} />
      <rect x="50" y="10" width="20" height="12" rx="2" {...S} />
      <path d="M46 46 q6 -5 12 0 q6 5 12 0" stroke={WARN} strokeWidth="1.2" fill="none" />
      <text x="60" y="76" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">E = B·L·v</text>
    </Frame>
  ),
  flow_ultrasonic: () => (
    <Frame>
      <line x1="16" y1="46" x2="104" y2="46" stroke={BODY} strokeWidth="12" fill="none" opacity="0.18" />
      <line x1="16" y1="40" x2="104" y2="40" {...S} />
      <line x1="16" y1="52" x2="104" y2="52" {...S} />
      <rect x="30" y="26" width="16" height="12" rx="2" {...S} />
      <rect x="74" y="26" width="16" height="12" rx="2" {...S} />
      <path d="M38 38 L82 52" stroke={ACCENT} strokeWidth="1.6" strokeDasharray="3 2" fill="none" />
      <path d="M82 38 L38 52" stroke={WARN} strokeWidth="1.6" strokeDasharray="3 2" fill="none" />
      <text x="60" y="76" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">transit time</text>
    </Frame>
  ),
  valve: () => (
    <Frame>
      <path d="M20 56 h18 l10 -12 v24 l-10 -12" {...S} />
      <path d="M100 56 h-18 l-10 -12 v24 l10 -12" {...S} />
      <line x1="48" y1="34" x2="72" y2="34" {...SD} />
      <line x1="60" y1="34" x2="60" y2="22" {...S} />
      <path d="M44 22 h32" {...SD} />
      <path d="M44 22 q16 -14 32 0" {...SA} />
      <rect x="52" y="46" width="16" height="14" rx="2" {...SD} />
      <text x="60" y="82" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">FCV / TCV / LCV</text>
    </Frame>
  ),
  actuator_pneu: () => (
    <Frame>
      <path d="M38 30 q22 -16 44 0" {...S} />
      <line x1="34" y1="30" x2="86" y2="30" {...SD} />
      <line x1="38" y1="40" x2="82" y2="40" {...SD} />
      <line x1="60" y1="40" x2="60" y2="62" {...SA} />
      <rect x="48" y="62" width="24" height="10" rx="2" {...S} />
      <line x1="60" y1="72" x2="60" y2="82" {...SD} />
      <path d="M90 20 l8 4 l-8 4" {...SA} />
      <text x="24" y="24" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">air</text>
    </Frame>
  ),
  actuator_elec: () => (
    <Frame>
      <rect x="42" y="18" width="36" height="26" rx="3" {...S} />
      {[0, 1, 2, 3].map((i) => <line key={i} x1="48" y1={24 + i * 5} x2="72" y2={24 + i * 5} stroke={DARK} strokeWidth="0.9" />)}
      <circle cx="60" cy="52" r="8" {...SD} />
      <line x1="60" y1="44" x2="60" y2="60" {...SA} />
      <line x1="60" y1="60" x2="60" y2="74" {...SD} />
      <path d="M50 74 h20" {...S} />
      <text x="84" y="34" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">MOV</text>
    </Frame>
  ),
  positioner: () => (
    <Frame>
      <rect x="34" y="26" width="34" height="34" rx="3" {...S} />
      <circle cx="46" cy="40" r="7" fill={FACE} stroke={DARK} strokeWidth="0.9" />
      <line x1="46" y1="40" x2="51" y2="35" {...SA} />
      <rect x="58" y="34" width="6" height="18" rx="1" fill="none" stroke={DARK} />
      <line x1="68" y1="38" x2="92" y2="38" {...SA} />
      <line x1="68" y1="46" x2="92" y2="46" {...SD} />
      <text x="60" y="78" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">I/P + feedback</text>
      <circle cx="92" cy="38" r="2" fill={ACCENT} />
    </Frame>
  ),
  solenoid: () => (
    <Frame>
      <rect x="30" y="36" width="34" height="18" rx="2" {...S} />
      {[0, 1, 2, 3, 4].map((i) => <line key={i} x1={36 + i * 5} y1="38" x2={36 + i * 5} y2="52" stroke={ACCENT} strokeWidth="1" opacity="0.7" />)}
      <line x1="64" y1="45" x2="78" y2="45" {...SD} />
      <path d="M78 37 l10 8 l-10 8 z" {...S} />
      <line x1="88" y1="45" x2="98" y2="45" {...S} />
      <rect x="38" y="54" width="8" height="6" fill="none" stroke={DARK} />
      <text x="60" y="80" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">24 VDC</text>
    </Frame>
  ),
  pump: () => (
    <Frame>
      <rect x="20" y="26" width="28" height="26" rx="3" {...S} />
      <circle cx="34" cy="39" r="8" {...SD} />
      <line x1="48" y1="39" x2="58" y2="39" {...SD} />
      <circle cx="72" cy="46" r="18" {...S} />
      <circle cx="72" cy="46" r="6" {...SA} />
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return <line key={i} x1={72 + Math.cos(a) * 7} y1={46 + Math.sin(a) * 7}
          x2={72 + Math.cos(a) * 13} y2={46 + Math.sin(a) * 13} stroke={ACCENT} strokeWidth="1.4" />;
      })}
      <path d="M72 28 v-10 M86 46 h12" {...S} />
      <rect x="18" y="66" width="84" height="6" rx="1" fill="none" stroke={DARK} />
    </Frame>
  ),
  plc: () => (
    <Frame>
      <rect x="22" y="20" width="76" height="46" rx="2" {...S} />
      {[0, 1, 2, 3].map((i) => (
        <g key={i}>
          <rect x={28 + i * 18} y="26" width="14" height="34" rx="1" fill="none" stroke={DARK} />
          {[0, 1, 2, 3, 4].map((j) => (
            <rect key={j} x={30 + i * 18} y={30 + j * 5} width="3" height="3" fill={j === 0 ? ACCENT : DARK} />
          ))}
        </g>
      ))}
      <circle cx="26" cy="22" r="2" fill={ACCENT} />
      <text x="60" y="80" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">PLC-001</text>
    </Frame>
  ),
  io_module: () => (
    <Frame>
      <rect x="30" y="24" width="60" height="40" rx="2" {...S} />
      <rect x="36" y="30" width="20" height="12" rx="1" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <text x="46" y="39" textAnchor="middle" fontSize="7" fontFamily="ui-monospace, monospace" fill={ACCENT}>27648</text>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <g key={i}>
          <rect x={36 + i * 9} y="48" width="6" height="10" fill="none" stroke={DARK} />
          <line x1={39 + i * 9} y1="58" x2={39 + i * 9} y2="66" stroke={DARK} strokeWidth="1" />
        </g>
      ))}
      <text x="60" y="80" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">AI / AO 4–20 mA</text>
    </Frame>
  ),
  pid_block: () => (
    <Frame>
      <rect x="16" y="34" width="26" height="24" rx="3" {...S} />
      <text x="29" y="49" textAnchor="middle" fontSize="8" fill={DARK} fontFamily="ui-monospace, monospace">SP</text>
      <circle cx="60" cy="46" r="12" {...SA} />
      <path d="M54 46 h12 M60 40 v12" stroke={ACCENT} strokeWidth="0.9" />
      <rect x="82" y="34" width="22" height="24" rx="3" {...S} />
      <text x="93" y="49" textAnchor="middle" fontSize="8" fill={DARK} fontFamily="ui-monospace, monospace">CO</text>
      <line x1="42" y1="46" x2="48" y2="46" {...SD} />
      <line x1="72" y1="46" x2="82" y2="46" {...SD} />
      <path d="M60 72 v-14" {...SD} />
      <path d="M60 58 l-4 5 h8 z" fill={ACCENT} />
      <text x="60" y="84" textAnchor="middle" fontSize="7" fill={DARK} fontFamily="ui-monospace, monospace">PV feedback</text>
    </Frame>
  ),
  hmi: () => (
    <Frame>
      <rect x="28" y="20" width="64" height="44" rx="3" {...S} />
      <rect x="33" y="25" width="54" height="34" rx="1" fill="#12120f" stroke={DARK} strokeWidth="0.8" />
      <polyline points="38,52 46,44 54,48 62,36 70,41 78,33" stroke={ACCENT} strokeWidth="1.4" fill="none" />
      <line x1="38" y1="56" x2="82" y2="56" stroke={DARK} strokeWidth="0.9" />
      <rect x="52" y="64" width="16" height="6" {...SD} />
      <line x1="60" y1="70" x2="60" y2="80" {...SD} />
      <line x1="48" y1="80" x2="72" y2="80" {...SD} />
    </Frame>
  ),
};

export function InstrumentArt({ id, className = "" }: { id: string; className?: string }) {
  const C = ART[id] ?? ART.gauge_analog;
  return <div className={`${className} bg-[#101010] border border-slate-700/50 rounded`}><C /></div>;
}
