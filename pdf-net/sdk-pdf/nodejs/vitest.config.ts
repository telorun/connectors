import { defineConfig } from "vitest/config";

export default defineConfig({
  // tsconfig.base.json targets es2024, which this vitest's esbuild does not know.
  esbuild: { tsconfigRaw: { compilerOptions: { target: "es2022", jsx: "react-jsx" } } },
  test: { environment: "jsdom", include: ["tests/**/*.test.tsx"] },
});
