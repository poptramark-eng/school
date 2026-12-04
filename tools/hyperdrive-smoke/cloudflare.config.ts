import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

const workerName = process.env.HYPERDRIVE_SMOKE_WORKER_NAME;
if (!workerName) {
  throw new Error("HYPERDRIVE_SMOKE_WORKER_NAME must be set.");
}

export default defineConfig({
  accountId: "8c18dba23f63bd897b29628ebb67a661",
  worker: {
    name: workerName,
    entrypoint,
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    env: {
      HYPERDRIVE: bindings.hyperdrive({
        id: "00068cedaef84d42a0431d6963f2587c",
      }),
    },
  },
});
