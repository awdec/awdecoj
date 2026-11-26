import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "coverage",
      "src/routeTree.gen.ts",
      "src/lib/api-contract.gen.ts",
      "eslint.config.js",
    ],
  },
  {
    files: ["**/*.{ts,tsx}"],
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
    },
  },
  {
    files: [
      "src/routes/**/*.tsx",
      "src/components/ui/**/*.tsx",
      "src/components/theme-provider.tsx",
      "src/features/submissions/verdict-badge.tsx",
      "src/main.tsx",
    ],
    rules: {
      "react-refresh/only-export-components": "off",
    },
  },
);
