import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import prettierConfig from "eslint-config-prettier";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  // Must come last so it can disable any stylistic rules that would
  // otherwise conflict with Prettier's formatting.
  prettierConfig,
  {
    ignores: ["node_modules/**", ".next/**", "public/admin/**", "content/**"],
  },
  {
    // This project does not enable the React Compiler (no `reactCompiler` option
    // in next.config.mjs / no babel-plugin-react-compiler), so the React-Compiler-
    // oriented rules bundled into eslint-plugin-react-hooks don't apply here and
    // flag long-standing, intentional patterns (data-fetch-on-mount effects, the
    // client-mount gate in the login page, etc.). Revisit if the compiler is ever
    // adopted.
    rules: {
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/preserve-manual-memoization": "off",
    },
  },
  {
    // Standalone CLI script, run directly with `node` under CommonJS — not part
    // of the Next.js app bundle.
    files: ["scripts/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
];

export default eslintConfig;
