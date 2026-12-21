import { fileURLToPath, URL } from "node:url";

import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
    }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.OJ_WEB_PORT ?? 5173),
    strictPort: true,
    proxy: {
      "/api": {
        target: process.env.OJ_API_TARGET ?? "http://127.0.0.1:8080",
        changeOrigin: false,
      },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/api": {
        target: process.env.OJ_API_TARGET ?? "http://127.0.0.1:8080",
        changeOrigin: false,
      },
    },
  },
  build: {
    // CodeMirror is an intentionally large lazy chunk; it must never enter the problems list bundle.
    chunkSizeWarningLimit: 600,
  },
});
