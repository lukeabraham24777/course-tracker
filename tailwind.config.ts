import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        maroon: { DEFAULT: "#500000", dark: "#492727", light: "#732f2f" },
      },
    },
  },
  plugins: [],
} satisfies Config;
