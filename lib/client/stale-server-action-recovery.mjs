const RELOAD_GUARD_KEY = "softflix:stale-action-reload-at";
const RELOAD_GUARD_WINDOW_MS = 10_000;

function isDynamicImportFailure(error) {
  const message =
    error && typeof error === "object" && "message" in error
      ? String(error.message)
      : typeof error === "string"
        ? error
        : "";

  return /failed to fetch dynamically imported module|error loading dynamically imported module|importing a module script failed/i.test(
    message
  );
}

/**
 * Recover only when a Server Action's lazy client chunk failed because this
 * document belongs to a deployment that is no longer being served.
 *
 * @param {unknown} error
 * @param {{
 *   document: { querySelector(selector: string): { src: string } | null },
 *   fetch: (input: string, init: { method: string; cache: RequestCache }) => Promise<{ status: number }>,
 *   location: { href: string; origin: string; reload(): void },
 *   sessionStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void }
 * }} browser
 * @param {number} [now]
 * @returns {Promise<"not-a-chunk-error" | "refresh-required" | "reloading">}
 */
export async function recoverFromStaleServerActionChunk(error, browser, now = Date.now()) {
  if (!isDynamicImportFailure(error)) return "not-a-chunk-error";

  const entryScript = browser.document.querySelector("script#_R_");
  if (!entryScript?.src) return "refresh-required";

  let entryUrl;
  try {
    entryUrl = new URL(entryScript.src, browser.location.href);
  } catch {
    return "refresh-required";
  }

  // Never issue a diagnostic HEAD request to an unrelated script origin.
  if (entryUrl.origin !== browser.location.origin) return "refresh-required";

  let response;
  try {
    response = await browser.fetch(entryUrl.href, {
      method: "HEAD",
      cache: "no-store"
    });
  } catch {
    // A network failure does not prove deployment skew. Preserve the page
    // and ask the user to refresh manually rather than discarding their input.
    return "refresh-required";
  }

  if (response.status !== 404) return "refresh-required";

  try {
    const lastAttempt = Number(
      browser.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0
    );
    if (
      Number.isFinite(lastAttempt) &&
      lastAttempt > 0 &&
      now - lastAttempt < RELOAD_GUARD_WINDOW_MS
    ) {
      return "refresh-required";
    }
    browser.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
  } catch {
    // Without a persistent per-tab guard, an automatic reload could loop.
    return "refresh-required";
  }

  browser.location.reload();
  return "reloading";
}
