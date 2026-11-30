import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/**/*.ts", "!src/**/*.test.ts"],
  format: ["esm"],
  platform: "node",
  target: "node22",
  // Avoid bundling so esbuild cannot rewrite node:sqlite → sqlite.
  bundle: false,
  dts: { entry: "src/index.ts" },
  clean: true,
  splitting: false,
});
