import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "softflix-assessment",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
        compatibilityFlags: ["nodejs_compat"],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
          HYPERDRIVE: bindings.hyperdrive({ id: "00068cedaef84d42a0431d6963f2587c" }),
      ASSETS: bindings.assets(),
    },
  }),
});
