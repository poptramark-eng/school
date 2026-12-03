export function isAuthorizedSmokeRequest(request, expectedToken) {
  if (!expectedToken) return false;
  const authorization = request.headers.get("authorization");
  if (!authorization?.startsWith("Bearer ")) return false;
  return authorization.slice("Bearer ".length) === expectedToken;
}
