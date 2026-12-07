import js from "@eslint/js";
import globals from "globals";
import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";

/**
 * Hand-rolled flat config.
 *
 * We deliberately do NOT use `eslint-config-next`. It pulls in
 * `@next/eslint-plugin-next` -> `fast-glob` -> `micromatch` -> `braces@3.0.3`,
 * and `braces` has an unpatched high-severity advisory (GHSA-vfj7-8cjw-p6xm,
 * "patched: None"), which would break the security requirement of zero
 * high/critical `npm audit` findings. See /docs/DECISIONS.md (D-6).
 */
export default tseslint.config(
  {
    ignores: [
      ".next/**",
      ".open-next/**",
      ".wrangler/**",
      "freebuff-sites-build/**",
      "freebuff.open-next.config.ts",
      "freebuff.wrangler.jsonc",
      "out/**",
      "build/**",
      "public/sw.js",
      "public/sw.js.map",
      "next-env.d.ts",
      // The home server has its own package, tsconfig and build.
      "server/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // Node CLI scripts (`scripts/*.mjs`) are ESM run by Node, not the browser.
    // They are the one place `console` is the point, so the rule is off here.
    files: ["**/*.mjs"],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: "module",
      globals: {
        ...globals.node,
      },
    },
    rules: {
      "no-console": "off",
    },
  },
  {
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    settings: {
      react: { version: "detect" },
    },
    plugins: {
      react,
      "react-hooks": reactHooks,
      "jsx-a11y": jsxA11y,
    },
    rules: {
      ...react.configs.flat.recommended.rules,
      ...react.configs.flat["jsx-runtime"].rules,
      ...reactHooks.configs.flat.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,

      // Our own `Input` renders an <input>, so a wrapping <label> does associate with
      // it; tell the rule rather than making it guess from the element name.
      "jsx-a11y/label-has-associated-control": [
        "error",
        { controlComponents: ["Input", "NumberDraftInput"] },
      ],

      // Rule 6 of the build brief: no `any` unless the line is commented.
      "@typescript-eslint/no-explicit-any": "error",
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "no-console": ["warn", { allow: ["warn", "error"] }],
      // TypeScript already checks props at compile time, so the JS-oriented
      // prop-types rule only produces false positives on typed components.
      "react/prop-types": "off",
    },
  },
);

