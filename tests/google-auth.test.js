const assert = require("assert");
const crypto = require("crypto");
const { verifyGoogleIdToken, createAuthorizationUrl } = require("../backend/platform/google-auth");

const pair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = pair.publicKey.export({ format: "jwk" });
jwk.kid = "test-key";
jwk.use = "sig";
const fetchImpl = async () => new Response(JSON.stringify({ keys: [jwk] }), {
  status: 200,
  headers: { "content-type": "application/json", "cache-control": "max-age=3600" }
});
const now = Date.now();
const makeToken = (overrides = {}, signer = pair.privateKey) => {
  const header = Buffer.from(JSON.stringify({ alg: "RS256", kid: "test-key" })).toString("base64url");
  const claims = Buffer.from(JSON.stringify({
    iss: "https://accounts.google.com",
    aud: "client-id",
    sub: "google-account-123",
    email: "Person@Example.com",
    email_verified: true,
    nonce: "expected-nonce",
    iat: Math.floor(now / 1000),
    exp: Math.floor(now / 1000) + 3600,
    ...overrides
  })).toString("base64url");
  const input = `${header}.${claims}`;
  const signature = crypto.sign("RSA-SHA256", Buffer.from(input), signer).toString("base64url");
  return `${input}.${signature}`;
};
const options = { clientId: "client-id", nonce: "expected-nonce", fetchImpl, now };

(async () => {
  const verified = await verifyGoogleIdToken(makeToken(), options);
  assert.deepStrictEqual(verified, { email: "person@example.com", subject: "google-account-123" });

  const authUrl = new URL(createAuthorizationUrl({
    clientId: "client-id",
    redirectUri: "https://example.test/auth/google/callback",
    state: "state-token",
    nonce: "nonce-token",
    codeChallenge: "challenge"
  }));
  assert.strictEqual(authUrl.origin, "https://accounts.google.com");
  assert.strictEqual(authUrl.searchParams.get("state"), "state-token");
  assert.strictEqual(authUrl.searchParams.get("nonce"), "nonce-token");
  assert.strictEqual(authUrl.searchParams.get("code_challenge_method"), "S256");
  assert.strictEqual(authUrl.searchParams.get("redirect_uri"), "https://example.test/auth/google/callback");

  for (const [label, overrides] of [
    ["wrong audience", { aud: "other-client" }],
    ["wrong issuer", { iss: "https://attacker.example" }],
    ["expired token", { exp: Math.floor(now / 1000) - 1 }],
    ["unverified email", { email_verified: false }],
    ["wrong nonce", { nonce: "other-nonce" }]
  ]) {
    await assert.rejects(verifyGoogleIdToken(makeToken(overrides), options), undefined, label);
  }

  const otherPair = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  await assert.rejects(verifyGoogleIdToken(makeToken({}, otherPair.privateKey), options), /signature is invalid/);
  await assert.rejects(verifyGoogleIdToken("not-a-jwt", options), /malformed/);
  console.log("GOOGLE AUTH: token verification and OAuth state parameters passed");
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
