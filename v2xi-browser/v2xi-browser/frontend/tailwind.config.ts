import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        void: "#050408",
        ink: "#0d0a18",
        panel: "#130f24",
        violet: { DEFAULT: "#8b3dff", soft: "#b57bff" },
        cobalt: "#3b6bff",
        mist: "#c9c3e6",
      },
      fontFamily: {
        display: ["var(--font-display)", "system-ui", "sans-serif"],
        sans: ["var(--font-body)", "system-ui", "sans-serif"],
      },
      keyframes: {
        slide: { "0%": { transform: "translateX(-100%)" }, "100%": { transform: "translateX(350%)" } },
        spinSlow: { to: { transform: "rotate(360deg)" } },
        pulseGlow: { "0%,100%": { opacity: "0.55" }, "50%": { opacity: "0.95" } },
        rise: { from: { opacity: "0", transform: "translateY(14px)" }, to: { opacity: "1", transform: "none" } },
      },
      animation: {
        slide: "slide 1.1s ease-in-out infinite",
        spinSlow: "spinSlow 28s linear infinite",
        pulseGlow: "pulseGlow 4s ease-in-out infinite",
        rise: "rise .7s cubic-bezier(.2,.7,.2,1) both",
      },
    },
  },
  plugins: [],
};
export default config;
