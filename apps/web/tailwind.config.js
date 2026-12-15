/** Design tokens for PlantTwin 3.0.
 *
 * Palette is industrial: near-black surfaces, warm neutral text, one green
 * accent for "live/healthy", amber for advisory, orange for high, red for
 * trip. There is no blue in the system — by rule, not by accident.
 *
 * Every colour is a CSS variable holding an `R G B` triplet so Tailwind's
 * opacity modifiers (`bg-slate-700/60`) keep working, and so switching the
 * `data-theme` attribute on <html> re-themes the whole app — charts, tables,
 * modals and 3D controls included — without a rebuild.
 */
/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // neutral ink ramp (was Tailwind slate — remapped to remove the blue cast)
        slate: {
          50: "rgb(var(--ink-50) / <alpha-value>)",
          100: "rgb(var(--ink-100) / <alpha-value>)",
          200: "rgb(var(--ink-200) / <alpha-value>)",
          300: "rgb(var(--ink-300) / <alpha-value>)",
          400: "rgb(var(--ink-400) / <alpha-value>)",
          500: "rgb(var(--ink-500) / <alpha-value>)",
          600: "rgb(var(--ink-600) / <alpha-value>)",
          700: "rgb(var(--ink-700) / <alpha-value>)",
          800: "rgb(var(--ink-800) / <alpha-value>)",
          900: "rgb(var(--ink-900) / <alpha-value>)",
          950: "rgb(var(--ink-950) / <alpha-value>)",
        },
        // surfaces
        navy: {
          950: "rgb(var(--surface-0) / <alpha-value>)",
          900: "rgb(var(--surface-1) / <alpha-value>)",
          800: "rgb(var(--surface-2) / <alpha-value>)",
          700: "rgb(var(--surface-3) / <alpha-value>)",
          600: "rgb(var(--surface-4) / <alpha-value>)",
        },
        // accent ramp — driven by the runtime accent picker (default violet)
        cyanx: {
          300: "rgb(var(--accent-300) / <alpha-value>)",
          400: "rgb(var(--accent-400) / <alpha-value>)",
          500: "rgb(var(--accent-500) / <alpha-value>)",
          600: "rgb(var(--accent-600) / <alpha-value>)",
        },
        accent: {
          300: "rgb(var(--accent-300) / <alpha-value>)",
          400: "rgb(var(--accent-400) / <alpha-value>)",
          500: "rgb(var(--accent-500) / <alpha-value>)",
          600: "rgb(var(--accent-600) / <alpha-value>)",
          ink: "rgb(var(--accent-ink) / <alpha-value>)",
        },
        signal: {
          ok: "rgb(var(--signal-ok) / <alpha-value>)",
          warn: "rgb(var(--signal-warn) / <alpha-value>)",
          high: "rgb(var(--signal-high) / <alpha-value>)",
          trip: "rgb(var(--signal-trip) / <alpha-value>)",
          idle: "rgb(var(--signal-idle) / <alpha-value>)",
        },
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      fontSize: {
        "2xs": ["10px", "14px"],
      },
      transitionDuration: { 120: "120ms" },
    },
  },
  plugins: [],
};
