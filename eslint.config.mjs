import coreWebVitals from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

/**
 * Flat config. `next lint` was removed in Next 16, so linting now runs
 * through the ESLint CLI directly (`npm run lint`).
 */
const config = [
  {
    ignores: [
      ".next/**",
      "node_modules/**",
      "coverage/**",
      "next-env.d.ts",
      "*.tsbuildinfo",
      // Standalone Node scripts that generate marketing assets — not part
      // of the Next app and not written against its module system.
      "marketing/**",
    ],
  },
  ...coreWebVitals,
  ...typescript,
  {
    // Standalone Node scripts, not Next pages — the Next plugin otherwise
    // tries to resolve a pages/ directory relative to scripts/.
    files: ["scripts/**/*.mjs"],
    rules: { "@next/next/no-html-link-for-pages": "off" },
  },
];

export default config;
