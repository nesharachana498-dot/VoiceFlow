/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Bricolage Grotesque Variable"', '"Noto Sans Devanagari"', "system-ui", "sans-serif"],
        sans: ['"Noto Sans"', '"Noto Sans Devanagari"', "system-ui", "sans-serif"],
      },
      colors: {
        paper: { DEFAULT: "#f3f4ef", card: "#fcfcf9", line: "#dfe2d8" },
        ink: { DEFAULT: "#13211f", soft: "#4b5b57", faint: "#7c8a86" },
        night: { DEFAULT: "#0d1514", card: "#141f1d", line: "#243230" },
        tide: { DEFAULT: "#0c7a6d", strong: "#095f55", wash: "#dcefe9", glow: "#3fc5b2" },
        ember: { DEFAULT: "#d8472a", wash: "#fbe4de" },
      },
    },
  },
  plugins: [],
};
