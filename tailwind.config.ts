import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/lib/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: "rgb(var(--color-cream) / <alpha-value>)",
        oat: "rgb(var(--color-oat) / <alpha-value>)",
        sand: "rgb(var(--color-sand) / <alpha-value>)",
        stone: "rgb(var(--color-stone) / <alpha-value>)",
        ink: "rgb(var(--color-ink) / <alpha-value>)",
        muted: "rgb(var(--color-muted) / <alpha-value>)",
        sage: {
          DEFAULT: "rgb(var(--color-sage) / <alpha-value>)",
          dark: "rgb(var(--color-sage-dark) / <alpha-value>)",
          light: "rgb(var(--color-sage-light) / <alpha-value>)",
        },
        terracotta: {
          DEFAULT: "rgb(var(--color-terracotta) / <alpha-value>)",
          dark: "rgb(var(--color-terracotta-dark) / <alpha-value>)",
          light: "rgb(var(--color-terracotta-light) / <alpha-value>)",
        },
        gold: "#F59E0B",
      },
      fontFamily: {
        serif: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        sans: ['"Plus Jakarta Sans"', "system-ui", "-apple-system", "sans-serif"],
        editorial: ['"Cormorant Garamond"', "Georgia", "serif"],
      },
      boxShadow: {
        soft: "0 20px 50px -12px rgba(0, 0, 0, 0.25)",
        card: "0 4px 24px -6px rgba(0, 0, 0, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;
