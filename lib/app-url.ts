export function getApplicationUrl(): URL {
  const configured = process.env.NEXT_PUBLIC_APP_URL;
  if (configured) return new URL(configured);
  return new URL(process.env.NODE_ENV === "production"
    ? "https://school.poptramark.workers.dev"
    : "http://localhost:3001");
}
