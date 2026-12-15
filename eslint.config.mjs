import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { AGENT_STATE_DIRS } from "./agent-state-dirs.mjs";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Every outbound request to flightlog.org must go through gatedFetch (see
    // src/lib/flightlog/outbound-gate.ts) so it's bounded by the request gate — a bare
    // fetch() anywhere in src/lib/flightlog would bypass concurrency, spacing, and the
    // timeout entirely. Scoped to the whole directory so moving request code between files
    // cannot switch the guard off; outbound-gate.ts is the one exemption, as it holds the
    // gate's own fetch.
    files: ["src/lib/flightlog/**/*.ts"],
    ignores: ["src/lib/flightlog/outbound-gate.ts"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "fetch",
          message: "Use gatedFetch from ./outbound-gate instead of a bare fetch() — see outbound-gate.ts's doc comment.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Not eslint-config-next defaults. Root-anchored: a checkout that sits under one of these
    // directories must still lint its own files.
    ...AGENT_STATE_DIRS.map((dir) => `${dir}/**`),
  ]),
]);

export default eslintConfig;
