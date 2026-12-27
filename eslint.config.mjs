import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // "_name" and rest siblings are how a prop is deliberately left out.
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
      // Only about what the React Compiler can't memoize; the compiler is not enabled here.
      "react-hooks/incompatible-library": "off",
    },
  },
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
