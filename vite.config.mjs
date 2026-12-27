import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";

const version = JSON.parse(
  fs.readFileSync(new URL("./package.json", import.meta.url)),
).version;

// The desktop output and isolated libraries can change while a preview is
// running. They are neither source files nor inputs to the web prototype.
const desktopFiles = [
  "**/qa/**",
  "**/release/**",
  "**/.local-data/**",
  "**/state-location.json",
  "**/*.bak",
];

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
    watch: { ignored: desktopFiles },
    fs: {
      // Preserve Vite's built-in deny list when extending it.
      deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", ...desktopFiles],
    },
    warmup: {
      clientFiles: ["./src/main.jsx"],
    },
  },
  plugins: [react()],
});
