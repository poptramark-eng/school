import { bindings, defineConfig, defineWorker } from "cf/config";

const accountId = "8c18dba23f63bd897b29628ebb67a661";
const hyperdriveId = "00068cedaef84d42a0431d6963f2587c";

export default defineConfig(({ mode }) => {
  if (mode === "hyperdrive-smoke") {
    const workerName = process.env.HYPERDRIVE_SMOKE_WORKER_NAME;
    if (!workerName) {
      throw new Error("HYPERDRIVE_SMOKE_WORKER_NAME must be set for the smoke build.");
    }

    return {
      accountId,
      worker: defineWorker({
        name: workerName,
        entrypoint: "tools/hyperdrive-smoke/src/index.ts",
        compatibilityDate: "2026-12-03",
        compatibilityFlags: ["nodejs_compat"],
        env: {
          HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }),
        },
      }),
    };
  }

  return {
    accountId,
    worker: defineWorker({
      name: "school",
      entrypoint: "vinext/server/fetch-handler",
      compatibilityDate: "2026-12-03",
      compatibilityFlags: ["nodejs_compat"],
      assets: {
        htmlHandling: "none",
        notFoundHandling: "none",
        runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
      },
      env: {
        HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }),
        ASSETS: bindings.assets(),
      },
    }),
  };
});
