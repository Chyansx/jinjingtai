import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";

const version = JSON.parse(
  fs.readFileSync(new URL("./package.json", import.meta.url)),
).version;

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(version) },
  base: "./",
  build: {
    outDir: "dist/client",
    // Share a stable runtime across builds while keeping offline page
    // changes synchronous, including the first visit to Settings.
    rollupOptions: {
      output: { manualChunks: { react: ["react", "react-dom/client"] } },
    },
  },
  optimizeDeps: {
    include: ["react", "react-dom/client"],
  },
  server: {
    host: "0.0.0.0",
    allowedHosts: ["terminal.local"],
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react()],
});
