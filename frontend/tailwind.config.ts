import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        navy: {
          950: "#050914",
          900: "#0A1124",
          800: "#101B36",
          700: "#19284C",
        },
        gold: {
          300: "#FDE68A",
          400: "#FBBF24",
          500: "#D4AF37",
          600: "#B58E24",
        },
      },
      boxShadow: {
        gold: "0 0 28px -6px rgba(212, 175, 55, 0.35)",
      },
    },
  },
  plugins: [],
};
export default config;
