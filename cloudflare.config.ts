import { bindings, defineConfig, defineWorker } from "cf/config";

const accountId = "8c18dba23f63bd897b29628ebb67a661";
const hyperdriveId = "00068cedaef84d42a0431d6963f2587c";
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "https://riairnyburqtgiyowubm.supabase.co";
const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_FP9byq8BLjjzcTQXZB9ZLw_DSNdAueg";
const applicationUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://school.poptramark.workers.dev";

const applicationBindings = {
  HYPERDRIVE: bindings.hyperdrive({ id: hyperdriveId }),
  ASSETS: bindings.assets(),
  NEXT_PUBLIC_SUPABASE_URL: bindings.text(supabaseUrl),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: bindings.text(supabasePublishableKey),
  NEXT_PUBLIC_APP_URL: bindings.text(applicationUrl),
  SUPABASE_SECRET_KEY: bindings.secret(),
};

const applicationAssets = {
  htmlHandling: "none" as const,
  notFoundHandling: "none" as const,
  runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
};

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

  if (mode === "e2e") {
    const workerName = process.env.SCHOOL_E2E_WORKER_NAME;
    if (!workerName) {
      throw new Error("SCHOOL_E2E_WORKER_NAME must be set for the isolated application E2E deployment.");
    }

    return {
      accountId,
      worker: defineWorker({
        name: workerName,
        entrypoint: "vinext/server/fetch-handler",
        compatibilityDate: "2026-12-03",
        compatibilityFlags: ["nodejs_compat"],
        assets: applicationAssets,
        workersDev: true,
        env: {
          ...applicationBindings,
          DB_SMOKE_TEST_TOKEN: bindings.secret(),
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
      assets: applicationAssets,
      env: applicationBindings,
    }),
  };
});
