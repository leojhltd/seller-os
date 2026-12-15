/** @type {import('tailwindcss').Config} */

export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: {
          DEFAULT: "#0B0F14",
          1: "#0F141B",
          2: "#151C26",
          3: "#1A2030",
          4: "#222B3B",
        },
        border: {
          DEFAULT: "#1E2A3A",
          light: "#2A3749",
        },
        text: {
          primary: "#F1F5F9",
          secondary: "#94A3B8",
          muted: "#64748B",
          dim: "#475569",
        },
        amber: {
          DEFAULT: "#F59E0B",
          dark: "#D97706",
          light: "#FBBF24",
        },
        emerald: {
          DEFAULT: "#10B981",
          dark: "#059669",
        },
        rose: {
          DEFAULT: "#EF4444",
          dark: "#DC2626",
        },
        skill: {
          research: "#8B5CF6",    // 紫 - 选品
          keywords: "#EC4899",    // 粉 - 关键词
          listing: "#06B6D4",     // 青 - Listing
          ads: "#F59E0B",         // 琥珀 - 广告
          supply: "#14B8A6",      // 蓝绿 - 库存
          profit: "#22C55E",      // 绿 - 利润
          compliance: "#A78BFA",  // 淡紫 - 合规
          analytics: "#3B82F6",   // 蓝 - 分析
          ops: "#64748B",         // 灰 - 运营
          ai: "#F472B6",          // 粉 - AI
        },
      },
      fontFamily: {
        mono: [
          "JetBrains Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
        sans: [
          "Noto Sans SC",
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Helvetica",
          "Arial",
          "sans-serif",
        ],
      },
      boxShadow: {
        glow: "0 0 24px -4px rgba(245, 158, 11, 0.35)",
        card: "0 1px 0 0 rgba(255,255,255,0.04) inset, 0 8px 24px -16px rgba(0,0,0,0.6)",
      },
      backgroundImage: {
        grid:
          "linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)",
      },
      backgroundSize: {
        grid: "32px 32px",
      },
    },
  },
  plugins: [],
};
