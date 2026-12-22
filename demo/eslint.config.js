// ESLint configuration for @tinoleaf/demo: enforces React, hooks, jsx-a11y, security rules, and forbids inline style=.
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import jsxA11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const securitySelectors = [
  {
    selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']",
    message: "dangerouslySetInnerHTML is forbidden.",
  },
  {
    selector: "JSXAttribute[name.name='style']",
    message: "Inline style= is forbidden in demo UI: use tino-ui tokens and classes.",
  },
  {
    selector: "MemberExpression[property.name=/^(innerHTML|outerHTML)$/]",
    message: "innerHTML/outerHTML is forbidden: build nodes with React or textContent.",
  },
  {
    selector: "MemberExpression[computed=true][property.value=/^(innerHTML|outerHTML)$/]",
    message: "innerHTML/outerHTML is forbidden.",
  },
  {
    selector: "CallExpression[callee.property.name=/^(insertAdjacentHTML|createContextualFragment)$/]",
    message: "Inserting raw HTML is forbidden.",
  },
  {
    selector: "MemberExpression[object.name='document'][property.name=/^(write|writeln)$/]",
    message: "document.write is forbidden.",
  },
  {
    selector:
      "JSXOpeningElement:has(JSXAttribute[name.name='target'][value.value='_blank']):not(:has(JSXAttribute[name.name='rel'][value.value=/noopener/]))",
    message: 'target="_blank" needs rel="noopener noreferrer".',
  },
];

export default defineConfig([
  globalIgnores(["dist/**", "coverage/**", "test-results/**", "playwright-report/**"]),
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "no-useless-assignment": "error",
      "no-unassigned-vars": "error",
      "preserve-caught-error": "error",
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { react, "react-hooks": reactHooks, "jsx-a11y": jsxA11y },
    languageOptions: { globals: globals.browser },
    settings: { react: { version: "19.3" } },
    rules: {
      ...react.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      "react/no-unknown-property": "off",
      "react/react-in-jsx-scope": "off",
      "react/prop-types": "off",
      "react/no-danger": "error",
      "jsx-a11y/alt-text": ["error", { elements: ["img"] }],
      "jsx-a11y/aria-props": "error",
      "jsx-a11y/aria-proptypes": "error",
      "jsx-a11y/aria-unsupported-elements": "error",
      "jsx-a11y/role-has-required-aria-props": "error",
      "jsx-a11y/role-supports-aria-props": "error",
      "@typescript-eslint/no-unused-vars": "error",
      "@typescript-eslint/no-unused-expressions": "error",
      "no-eval": "error",
      "no-implied-eval": "error",
      "no-new-func": "error",
      "no-script-url": "error",
      "no-restricted-properties": [
        "error",
        { property: "innerHTML", message: "Build nodes with React or textContent." },
        { property: "outerHTML", message: "Build nodes with React or textContent." },
        { property: "insertAdjacentHTML", message: "Build nodes with React or textContent." },
      ],
      "no-restricted-syntax": ["error", ...securitySelectors],
    },
  },
  {
    files: ["**/*.test.{ts,tsx,mjs}", "*.config.ts", "scripts/**", "e2e/**"],
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: { "no-script-url": "off" },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    languageOptions: { globals: globals.node },
  },
]);
