const crypto = require("crypto");

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
let cachedKeys = null;
let keysExpireAt = 0;
let keysRequest = null;

function createAuthorizationUrl({ clientId, redirectUri, state, nonce, codeChallenge }) {
  const url = new URL(GOOGLE_AUTH_URL);
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email",
    state,
    nonce,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  return url.toString();
}

function decodeSegment(segment) {
  return JSON.parse(Buffer.from(segment, "base64url").toString("utf8"));
}

async function getSigningKey(kid, fetchImpl) {
  if (!cachedKeys || Date.now() >= keysExpireAt || !cachedKeys.some((key) => key.kid === kid)) {
    if (!keysRequest) {
      keysRequest = (async () => {
        const testUrl = process.env.NODE_ENV === "test" ? process.env.GOOGLE_TEST_JWKS_URL : "";
        const response = await fetchImpl(testUrl || GOOGLE_JWKS_URL, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`Google signing keys request failed (${response.status})`);
        const data = await response.json();
        if (!Array.isArray(data.keys)) throw new Error("Google signing keys response is invalid");
        const cacheControl = response.headers.get("cache-control") || "";
        const maxAge = Number((/max-age=(\d+)/i.exec(cacheControl) || [])[1]) || 3600;
        cachedKeys = data.keys.filter((key) => key.kty === "RSA" && key.kid && key.n && key.e);
        keysExpireAt = Date.now() + Math.max(60, Math.min(maxAge, 86400)) * 1000;
      })().finally(() => { keysRequest = null; });
    }
    await keysRequest;
  }
  const jwk = cachedKeys && cachedKeys.find((key) => key.kid === kid);
  if (!jwk) throw new Error("Google signing key was not found");
  return crypto.createPublicKey({ key: jwk, format: "jwk" });
}

async function verifyGoogleIdToken(idToken, { clientId, nonce, fetchImpl = fetch, now = Date.now() }) {
  if (typeof idToken !== "string" || idToken.length > 16384) throw new Error("Google ID token is invalid");
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("Google ID token is malformed");

  const header = decodeSegment(parts[0]);
  const claims = decodeSegment(parts[1]);
  if (header.alg !== "RS256" || typeof header.kid !== "string") throw new Error("Google ID token algorithm is invalid");

  const key = await getSigningKey(header.kid, fetchImpl);
  const signatureValid = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${parts[0]}.${parts[1]}`),
    key,
    Buffer.from(parts[2], "base64url")
  );
  if (!signatureValid) throw new Error("Google ID token signature is invalid");

  const audienceMatches = claims.aud === clientId || (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  const nowSeconds = Math.floor(now / 1000);
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") throw new Error("Google ID token issuer is invalid");
  if (!audienceMatches || (claims.azp && claims.azp !== clientId)) throw new Error("Google ID token audience is invalid");
  if (!Number.isFinite(claims.exp) || claims.exp <= nowSeconds) throw new Error("Google ID token has expired");
  if (!Number.isFinite(claims.iat) || claims.iat > nowSeconds + 300) throw new Error("Google ID token issue time is invalid");
  if (typeof nonce !== "string" || claims.nonce !== nonce) throw new Error("Google ID token nonce is invalid");
  if (claims.email_verified !== true && claims.email_verified !== "true") throw new Error("Google email is not verified");
  if (typeof claims.email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claims.email)) throw new Error("Google email is invalid");
  if (typeof claims.sub !== "string" || !claims.sub) throw new Error("Google account subject is missing");

  return { email: claims.email.trim().toLowerCase(), subject: claims.sub };
}

module.exports = { createAuthorizationUrl, verifyGoogleIdToken };
