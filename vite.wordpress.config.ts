import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const projectRoot = process.cwd();
export default defineConfig({
  configFile: false,
  root: projectRoot,
  plugins: [react()],
  resolve: { alias: { "@": projectRoot } },
  css: { postcss: path.join(projectRoot, "postcss.config.mjs") },
  build: {
    outDir: path.join(projectRoot, "wordpress-plugin/assets"),
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: path.join(projectRoot, "php-ui/main.tsx"),
      formats: ["es"],
      fileName: () => "main.js",
      cssFileName: "style",
    },
    rollupOptions: { output: { assetFileNames: "[name][extname]" } },
  },
});
