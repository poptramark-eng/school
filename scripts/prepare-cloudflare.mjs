import { readFileSync, writeFileSync } from "node:fs";

const hyperdriveId = "00068cedaef84d42a0431d6963f2587c";
const packagePath = new URL("../package.json", import.meta.url);
const configPath = new URL("../cloudflare.config.ts", import.meta.url);

const packageJson = JSON.parse(readFileSync(packagePath, "utf8"));
packageJson.type = "module";
packageJson.scripts = {
  ...packageJson.scripts,
  dev: "vite dev",
  build: "vite build",
  preview: "vite preview",
  deploy: "vinext-cloudflare deploy",
  "dev:next": "next dev",
  "build:next": "next build",
  "start:next": "next start"
};
writeFileSync(packagePath, JSON.stringify(packageJson, null, 2) + "\n");

let config = readFileSync(configPath, "utf8");
if (!config.includes("bindings.hyperdrive(")) {
  const envPattern = /env:\s*\{/;
  if (!envPattern.test(config)) throw new Error("Expected an env binding object in generated Cloudflare config.");
  config = config.replace(
    envPattern,
    "env: {\n          HYPERDRIVE: bindings.hyperdrive({ id: \"" + hyperdriveId + "\" }),"
  );
}
if (!/compatibilityFlags:\s*\[[^\]]*nodejs_compat/.test(config)) {
  const datePattern = /(compatibilityDate:\s*["'][^"']+["'],?)/;
  if (!datePattern.test(config)) throw new Error("Expected compatibilityDate in generated Cloudflare config.");
  config = config.replace(datePattern, "$1\n        compatibilityFlags: [\"nodejs_compat\"],");
}
writeFileSync(configPath, config);
