import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "acfb-short-link",
    entrypoint,
    compatibilityDate: "2026-12-08",
    observability: { enabled: true },
    assets: { runWorkerFirst: true, notFoundHandling: "none" },
    env: {
      ASSETS: bindings.assets(),
      ENTRIES: bindings.kv(),
    },
  },
});
