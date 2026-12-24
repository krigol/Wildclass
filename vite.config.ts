import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths work both locally and under a GitHub Pages sub-path.
  base: "./",
  build: { rolldownOptions: { input: ["index.html", "setup.html"] } },
});
