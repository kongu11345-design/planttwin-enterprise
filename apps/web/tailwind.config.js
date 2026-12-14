/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#060d17",
          900: "#0b1626",
          800: "#0f2136",
          700: "#13315c",
          600: "#1b4a80",
        },
        cyanx: {
          400: "#22d3ee",
          500: "#00b4d8",
          600: "#0891b2",
        },
      },
      fontFamily: {
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
    },
  },
  plugins: [],
};
