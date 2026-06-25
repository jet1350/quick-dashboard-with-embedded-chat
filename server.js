// ─── Amazon Quick Suite Embedded Chat — PoC backend ─────────────────────────
//
// One job: on request, call GenerateEmbedUrlForRegisteredUser with the
// QuickChat experience and hand the short-lived embed URL to the browser.
//
// The browser never sees AWS credentials. The embed URL it receives carries a
// bearer token valid for 5 minutes of *initial* use; the resulting chat
// session then lasts up to the SessionLifetimeInMinutes set below.
//
// In production this endpoint would sit behind your own auth (e.g. validate a
// Cognito / corporate-IdP JWT, then map the caller to a Quick Suite user ARN).
// For the PoC we read a single user ARN from .env so it stays easy to run.

import dotenv from 'dotenv';
// override: true so the PoC's .env is authoritative even if the developer's
// shell already exports AWS_REGION / AWS_DEFAULT_REGION (a common footgun —
// dotenv does NOT overwrite pre-set env vars by default).
dotenv.config({ override: true });
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import {
  QuickSightClient,
  GenerateEmbedUrlForRegisteredUserCommand,
} from '@aws-sdk/client-quicksight';
import { login, issueToken, resolveUserArn } from './auth.js';

const {
  AWS_REGION = 'eu-west-1',
  AWS_ACCOUNT_ID,
  QS_USER_ARN,
  QS_AGENT_ARN,
  QS_DASHBOARD_ID,
  ALLOWED_DOMAIN = 'http://localhost:3000',
  PORT = 3000,
  // 'off' (default): zero-config demo — every visitor gets the fixed QS_USER_ARN.
  // 'demo': require login; each caller is mapped to THEIR OWN user ARN (see auth.js).
  AUTH_MODE = 'off',
} = process.env;

const authEnabled = AUTH_MODE === 'demo';

// Resolve which QuickSight user to embed AS. With auth off, it's the fixed ARN
// from .env (anyone-who-can-reach-the-page shares one identity). With auth on,
// it's derived from the caller's verified token — the production-shaped path.
function userArnFor(req) {
  if (!authEnabled) return QS_USER_ARN;
  return resolveUserArn(req).arn; // throws 401/403 if unauthenticated/unmapped
}

function assertConfig() {
  const missing = [];
  if (!AWS_ACCOUNT_ID) missing.push('AWS_ACCOUNT_ID');
  if (!QS_USER_ARN) missing.push('QS_USER_ARN');
  if (missing.length) {
    throw new Error(
      `Missing required env vars: ${missing.join(', ')}. Copy .env.example to .env and fill them in.`,
    );
  }
}

const qs = new QuickSightClient({ region: AWS_REGION });
const app = express();
app.use(express.json());

// Demo login: validate credentials → issue a signed token. Only mounted when
// AUTH_MODE=demo. Stands in for "log in via Cognito / your IdP". The browser
// then sends the token as `Authorization: Bearer <token>` on embed requests.
app.post('/api/login', (req, res) => {
  if (!authEnabled) return res.status(404).json({ error: 'AuthDisabled', message: 'Set AUTH_MODE=demo to enable login.' });
  try {
    const { username, password } = req.body || {};
    const user = login(username, password);
    res.json({ token: issueToken(user.username), username: user.username });
  } catch (e) {
    res.status(401).json({ error: 'LoginFailed', message: e.message });
  }
});

// Generate (or refresh) an embed URL for the QuickChat experience.
app.get('/api/embed-url', async (req, res) => {
  try {
    // ExperienceConfiguration.QuickChat = {} selects the unified chat agent
    // experience. fixedAgentArn (set on the SDK side) pins a specific agent;
    // here we just pass the experience and let the front end choose the agent.
    const command = new GenerateEmbedUrlForRegisteredUserCommand({
      AwsAccountId: AWS_ACCOUNT_ID,
      UserArn: userArnFor(req), // fixed ARN (auth off) or per-user ARN (auth on)
      ExperienceConfiguration: { QuickChat: {} },
      AllowedDomains: [ALLOWED_DOMAIN],
      SessionLifetimeInMinutes: 600, // 10h max; the bearer token still expires in 5 min of first use
    });

    const { EmbedUrl } = await qs.send(command);
    res.json({ embedUrl: EmbedUrl, agentArn: QS_AGENT_ARN || null });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: 'AuthError', message: err.message });
    console.error('Failed to generate embed URL:', err);
    res.status(500).json({
      error: err.name || 'EmbedUrlError',
      message: err.message,
      hint:
        'Check: (1) region is a supported Embedded Chat region, (2) the IAM identity ' +
        'has quicksight:GenerateEmbedUrlForRegisteredUser, (3) QS_USER_ARN is a registered ' +
        'pro/enterprise user, (4) ALLOWED_DOMAIN is on the Quick Suite domain allow list.',
    });
  }
});

// Generate an embed URL for a Dashboard experience. One embed URL carries
// exactly one experience (per the API contract), so the dashboard and the chat
// are two separate URLs rendered in two iframes on the same page.
app.get('/api/dashboard-url', async (req, res) => {
  try {
    if (!QS_DASHBOARD_ID) {
      return res.status(400).json({
        error: 'MissingDashboardId',
        message: 'Set QS_DASHBOARD_ID in .env to embed a dashboard.',
      });
    }
    const command = new GenerateEmbedUrlForRegisteredUserCommand({
      AwsAccountId: AWS_ACCOUNT_ID,
      UserArn: userArnFor(req), // fixed ARN (auth off) or per-user ARN (auth on)
      ExperienceConfiguration: {
        Dashboard: { InitialDashboardId: QS_DASHBOARD_ID },
      },
      AllowedDomains: [ALLOWED_DOMAIN],
      SessionLifetimeInMinutes: 600,
    });
    const { EmbedUrl } = await qs.send(command);
    res.json({ embedUrl: EmbedUrl, dashboardId: QS_DASHBOARD_ID });
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: 'AuthError', message: err.message });
    console.error('Failed to generate dashboard embed URL:', err);
    res.status(500).json({
      error: err.name || 'EmbedUrlError',
      message: err.message,
      hint:
        'Check: (1) QS_DASHBOARD_ID exists in AWS_REGION, (2) the dashboard is shared with ' +
        'QS_USER_ARN, (3) the identity has quicksight:GenerateEmbedUrlForRegisteredUser.',
    });
  }
});

// Expose only non-secret config so the front end can pin an agent / dashboard.
app.get('/api/config', (_req, res) => {
  res.json({
    agentArn: QS_AGENT_ARN || null,
    dashboardId: QS_DASHBOARD_ID || null,
    region: AWS_REGION,
    authEnabled, // front end shows a login form when true
  });
});

app.use(express.static('public'));

assertConfig();

// HTTPS=true serves over TLS with a local self-signed cert. Needed because the
// embedded chat's inline visualizations require an https: parent (CSP
// frame-ancestors https:) — a plain http://localhost host gets blocked.
const useHttps = process.env.HTTPS === 'true';
const scheme = useHttps ? 'https' : 'http';

function startServer() {
  if (useHttps) {
    const key = process.env.TLS_KEY || 'certs/localhost-key.pem';
    const cert = process.env.TLS_CERT || 'certs/localhost-cert.pem';
    const options = { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
    return https.createServer(options, app).listen(PORT, onListen);
  }
  return http.createServer(app).listen(PORT, onListen);
}

function onListen() {
  console.log(`\n✅ Quick Suite Embedded Chat PoC running: ${scheme}://localhost:${PORT}`);
  console.log(`   Region:    ${AWS_REGION}  |  Account: ${AWS_ACCOUNT_ID}`);
  console.log(`   Agent:     ${QS_AGENT_ARN || '(system default chat agent)'}`);
  console.log(`   Dashboard: ${QS_DASHBOARD_ID || '(none — chat only)'}`);
  console.log(`   Auth:      ${authEnabled ? 'demo (per-user login required)' : 'off (shared fixed user — PoC only)'}`);
  console.log(`   TLS:       ${useHttps ? 'on (self-signed)' : 'off'}\n`);
}

startServer();
