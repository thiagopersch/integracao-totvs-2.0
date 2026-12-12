import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Other Claude sessions' git worktrees (own node_modules and builds).
    ".claude/**",
    "generated/**",
    "test-results/**",
    "playwright-report/**",
    // Mobile app (Expo): its own package.json, tsconfig and lint.
    "mobile/**",
  ]),
]);

export default eslintConfig;
