import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
    ...(process.platform === "win32" ? { pool: "threads", maxWorkers: 2 } : {}),
  },
});
