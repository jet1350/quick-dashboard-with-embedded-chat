// ─── Minimal authentication example ────────────────────────────────────────
//
// PURPOSE: show the production-shaped pattern the PoC otherwise skips —
//   authenticate the caller → map them to THEIR OWN QuickSight user ARN →
//   only then generate an embed URL.
//
// The PoC's default (AUTH_MODE=off) hands every visitor the same fixed
// QS_USER_ARN, so anyone who can open the page gets the same QuickSight
// identity. That's fine for a demo, NEVER for production. Turn on AUTH_MODE=demo
// to see the per-user flow.
//
// ⚠️ THIS IS A TEACHING STUB, NOT PRODUCTION AUTH. In a real deployment you
// would NOT keep a password table here. Instead:
//   • Front the app with Cognito / your corporate IdP (OIDC/SAML).
//   • Verify the incoming JWT's SIGNATURE against the IdP's JWKS.
//   • Read the verified identity (e.g. the `email`/`sub` claim) from the token.
//   • Map that identity to a registered QuickSight user ARN (lookup table or
//     a naming convention), then call GenerateEmbedUrlForRegisteredUser.
//   • Or, if the account uses IAM Identity Center, prefer
//     GenerateEmbedUrlForRegisteredUserWithIdentity (no app-asserted ARN —
//     identity is propagated and verified by AWS via trusted identity
//     propagation, so a compromised backend cannot forge it).

import crypto from 'node:crypto';

// Demo identity store. Maps a login → its OWN QuickSight user ARN.
// Replace with your IdP. The password field exists only to demonstrate a
// "validate credentials" step; real apps verify a token, not a password here.
//
// DEMO_USERS_JSON (in .env) overrides this, e.g.:
//   [{"username":"alice","password":"demo","arn":"arn:aws:quicksight:us-east-1:111:user/default/alice"}]
function loadUsers() {
  const raw = process.env.DEMO_USERS_JSON;
  if (raw) {
    try {
      return JSON.parse(raw);
    } catch {
      throw new Error('DEMO_USERS_JSON is not valid JSON.');
    }
  }
  // Fallback so the demo runs out-of-the-box: a single user pinned to the
  // existing QS_USER_ARN. (Same identity as AUTH_MODE=off — but now it only
  // works AFTER a login + verified token, which is the point being shown.)
  return [{ username: 'demo', password: 'demo', arn: process.env.QS_USER_ARN }];
}

// Lazy so env vars are read when first used (AFTER dotenv.config() runs in
// server.js) — NOT at import time, when process.env isn't populated yet.
let _users = null;
function users() {
  if (!_users) _users = loadUsers();
  return _users;
}
const secret = () => process.env.AUTH_SECRET || 'dev-only-insecure-secret-change-me';
const TOKEN_TTL_SECONDS = 60 * 60; // 1h demo session

const b64url = (buf) => Buffer.from(buf).toString('base64url');

// Issue a compact, signed token: base64url(payload).base64url(hmac).
// This stands in for a real IdP-issued JWT.
export function issueToken(username) {
  const payload = b64url(JSON.stringify({ sub: username, exp: nowSec() + TOKEN_TTL_SECONDS }));
  const sig = b64url(crypto.createHmac('sha256', secret()).update(payload).digest());
  return `${payload}.${sig}`;
}

// Verify signature + expiry, return the payload. Throws on any tampering.
// (A real app verifies the IdP's RS256/JWKS signature instead of this HMAC.)
export function verifyToken(token) {
  const [payload, sig] = String(token || '').split('.');
  if (!payload || !sig) throw new Error('Malformed token');
  const expected = b64url(crypto.createHmac('sha256', secret()).update(payload).digest());
  // Constant-time compare to avoid timing leaks.
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw new Error('Bad signature');
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
  if (claims.exp < nowSec()) throw new Error('Token expired');
  return claims;
}

// Validate demo credentials and return the matching user record.
export function login(username, password) {
  const user = users().find((u) => u.username === username && u.password === password);
  if (!user) throw new Error('Invalid username or password');
  if (!user.arn) throw new Error(`User "${username}" has no QuickSight ARN configured`);
  return user;
}

// Resolve the caller's QuickSight user ARN from their Bearer token.
// THIS is what replaces the hard-coded QS_USER_ARN in the embed endpoints.
export function resolveUserArn(req) {
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    const err = new Error('Missing Authorization: Bearer <token>');
    err.status = 401;
    throw err;
  }
  let claims;
  try {
    claims = verifyToken(token);
  } catch (e) {
    const err = new Error(`Invalid token: ${e.message}`);
    err.status = 401;
    throw err;
  }
  const user = users().find((u) => u.username === claims.sub);
  if (!user || !user.arn) {
    const err = new Error(`No QuickSight ARN mapped for "${claims.sub}"`);
    err.status = 403;
    throw err;
  }
  return { username: user.username, arn: user.arn };
}

// nowSec is wrapped so the rest of the module stays pure/testable.
function nowSec() {
  return Math.floor(Date.now() / 1000);
}
