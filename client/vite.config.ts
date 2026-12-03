import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      // Saat dev, teruskan API ke server PesenAja (server/index.mjs)
      "/api": "http://localhost:8787",
    },
  },
  build: { outDir: "dist" },
});
