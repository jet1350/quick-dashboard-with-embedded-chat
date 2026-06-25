# Amazon Quick Suite — Embedded Dashboard + Chat PoC

A runnable proof-of-concept that embeds an **Amazon Quick Suite unified chat
agent** ("QuickChat") **alongside a QuickSight dashboard** in a custom web app —
a complete end-to-end workaround.

This is the **embeddable workaround** for two native QuickSight gaps (see
[GAP-ANALYSIS.md](./GAP-ANALYSIS.md)): **Dashboard Q&A** and **Scenarios** are
*not* available once QuickSight is embedded, but the Quick Suite unified chat
agent **is**, and it reasons over both structured (dashboards/KPIs) and
unstructured (documents) data in one conversation. **Validated end-to-end in
Frankfurt (eu-central-1), 2026-06.**

```
                         GET /api/dashboard-url ┐
┌─────────────┐          GET /api/embed-url     ▼   ┌──────────────┐  GenerateEmbedUrl…   ┌──────────────┐
│   Browser   │ ───────────────────────────────── ─►│  PoC backend │ ───────────────── ──►│  Quick Suite │
│ (index.html)│ ◄────── two embed URLs ─────────────│  (server.js) │ ◄── short-lived URLs─│     API      │
│  + QS SDK   │                                     │  holds creds │                      └──────────────┘
└─────────────┘                                     └──────────────┘
   left pane:  embedDashboard()
   right pane: embedQuickChat()  (fixedAgentArn → custom agent w/ Dashboard-as-Space)
```

Note: the API allows **exactly one experience per embed URL**, so the dashboard
and chat are **two separate embed URLs in two iframes** on one page.

## 🔑 Authentication — how the embed identity is decided

This matters because the embed URL **carries a QuickSight identity** (which
drives row-/column-level security and what data the user can see). The PoC
supports two modes via `AUTH_MODE`:

**`AUTH_MODE=off` (default — PoC convenience):** the backend ignores the request
and embeds as the single fixed `QS_USER_ARN` from `.env`. **Anyone who can reach
the page gets that same QuickSight identity.** The backend's AWS credentials +
`quicksight:GenerateEmbedUrlForRegisteredUser` are the only thing gating access —
there is **no end-user authentication**. Fine for a demo, **never for production**.

**`AUTH_MODE=demo` (minimal auth example):** the page requires a login; the
backend validates it, issues a signed token, and on each embed request maps the
**verified caller to their own `UserArn`** (see `auth.js`). This is the
production-*shaped* flow — but it is a **teaching stub**, not production auth.

### What production should actually do

1. Front the app with **Cognito or your corporate IdP** (OIDC/SAML).
2. **Verify the JWT signature** against the IdP's JWKS (don't trust an unverified token).
3. Read the verified identity (e.g. `email`/`sub`) and **map it to a registered
   QuickSight user ARN** — never let the client choose the ARN.
4. Then call the embed API. The official sample
   [`aws-samples/sample-quicksuite-chat-embedding`](https://github.com/aws-samples/sample-quicksuite-chat-embedding)
   wires this with Cognito + API Gateway + Lambda + `AssumeRoleWithWebIdentity`.

### Which embed API — `…RegisteredUser` vs `…RegisteredUserWithIdentity`

| | `GenerateEmbedUrlForRegisteredUser` | `GenerateEmbedUrlForRegisteredUserWithIdentity` |
|---|---|---|
| Who asserts the user identity | **Your app** — you authenticate, then pass `UserArn` (AWS trusts it) | **IAM Identity Center** via trusted identity propagation (AWS verifies it) |
| `UserArn` in the request | Required | **Absent** — identity comes from an identity-enhanced IAM role session |
| Prerequisite | Any auth method; backend holds IAM creds | Account on **IAM Identity Center**; app has trusted identity propagation for QuickSight (`quicksight:read`) |
| Forgery risk | App-asserted — a compromised backend could request the wrong `UserArn` | Identity propagated & verified by AWS — backend **cannot** forge it |

Use the plain API with Cognito/SAML/OIDC/custom login (what this PoC uses; map
`UserArn` server-side from the verified token). Prefer **`…WithIdentity`** when
the account runs on IAM Identity Center, for end-to-end non-forgeable identity.

## Sample data

`test-data/` contains everything needed to stand up the demo dashboard from
scratch:

| File | Purpose |
|---|---|
| `test-data/helpdesk-tickets.csv` | 1,000 sample IT help-desk tickets (2025-01-06 → 2025-03-28). |
| `test-data/README.md` | Schema, use case, and dashboard ideas (from the AWS [Quick Suite Knowledge Hub](https://github.com/aws-samples/sample-amazon-quick-suite-knowledge-hub) sample). |

To reproduce the demo end-to-end:

1. In Quick Suite, create a **dataset** from `helpdesk-tickets.csv` (upload, or
   load via S3/Athena).
2. Build a **Helpdesk Tickets dashboard** on it (see the dashboard ideas in
   `test-data/README.md`), and note its dashboard ID → `QS_DASHBOARD_ID`.
3. Create a **chat agent** with that dashboard attached as a Space, and put its
   ARN in `QS_AGENT_ARN` (see `VERIFY-GAPS.md`).
4. Run the PoC (below) — dashboard + chat side by side, ready for the
   Dashboard-Q&A / Scenario verification in `VERIFY-GAPS.md`.

## Prerequisites

- Node.js 20+
- A Quick Suite subscription in a supported region
- A registered Quick Suite user (professional or enterprise license)
- (Optional) A custom chat agent — otherwise the system default agent is used
- AWS credentials available to the backend (env, profile, or instance role) with:
  ```json
  { "Effect": "Allow", "Action": ["quicksight:GenerateEmbedUrlForRegisteredUser"], "Resource": "*" }
  ```
- The domain serving this app added to the Quick Suite **domain allow list**
  (Manage Account → Security / Manage domains). For local dev:
  `https://localhost:3000` (https is needed for chat visualizations — see below).

## Run

```bash
npm install
cp .env.example .env      # fill in AWS_REGION, AWS_ACCOUNT_ID, QS_USER_ARN,
                          # plus QS_AGENT_ARN and QS_DASHBOARD_ID
npm start                 # → http://localhost:3000
```

Open http://localhost:3000. The page fetches two embed URLs and renders the
dashboard (left) and chat agent (right). Ask the chat questions about the
dashboard data to exercise the Dashboard-Q&A / Scenario workaround.

> Plain http is fine for text Q&A. To render the chat's **visualizations**, serve
> over https — see [Serving over HTTPS](#serving-over-https-required-for-chat-visualizations).

> **Identity vs. embed region:** `QS_USER_ARN` uses your **identity region**
> (where users live, e.g. `us-east-1`), which may differ from `AWS_REGION`
> (the embed/API region). Users only exist in the identity region; embedding can
> target another region.

## Serving over HTTPS (required for chat visualizations)

The chat agent renders inline visualizations in a nested frame whose CSP requires
an **`https:` parent** (`frame-ancestors https:`). Over plain `http://localhost`
those charts are blocked ("refused to connect" / CSP violation) — text answers
still work, but graphs don't. This is a host-protocol requirement, not a
permission or product limit. Two ways to get an https host:

**Local — self-signed cert**

```bash
# one-time: generate certs/localhost-cert.pem + certs/localhost-key.pem
openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout certs/localhost-key.pem -out certs/localhost-cert.pem -days 365 \
  -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

HTTPS=true npm start      # → https://localhost:3000 (accept the self-signed warning)
```

Set `ALLOWED_DOMAIN=https://localhost:3000` in `.env` so the embed URL's
`AllowedDomains` matches the browser's host exactly. (Cert paths are overridable
via `TLS_KEY` / `TLS_CERT`.)

**Deploy — CloudFront in front of EC2**

CloudFront serves the public **https** domain; EC2 can stay **http** as the
origin (the browser only ever sees CloudFront's https URL, so the CSP is
satisfied). Then:

- `ALLOWED_DOMAIN=https://<distribution>.cloudfront.net` (or your custom https domain)
- Add that same https domain to **Manage Account → Security / Manage domains**.
- The EC2 origin needs no TLS; run the app with plain `npm start`.

`ALLOWED_DOMAIN` always = the **https domain the browser loads** (CloudFront /
custom domain), never the EC2 origin address.

## How it maps to the AWS reference

This is a stripped-down version of the official sample
[`aws-samples/sample-quicksuite-chat-embedding`](https://github.com/aws-samples/sample-quicksuite-chat-embedding),
which adds the production scaffolding (CDK, Cognito OAuth, CloudFront, WAF,
API Gateway, Lambda, JWT validation, `AssumeRoleWithWebIdentity`). For a real
deployment, swap the `.env`-based single user for your IdP-driven flow:
validate the caller's token, map them to a Quick Suite user ARN, then call
`GenerateEmbedUrlForRegisteredUser` exactly as `server.js` does.

## Files

| File | Purpose |
|---|---|
| `server.js` | Express backend; generates the QuickChat **and** Dashboard embed URLs. Holds AWS creds. |
| `auth.js` | Minimal auth example (token issue/verify + map caller → their own `UserArn`). Active when `AUTH_MODE=demo`. |
| `public/index.html` | Frontend; renders dashboard + chat side-by-side (Embedding SDK ≥ 2.11), plus the demo login overlay. |
| `.env.example` | Config template (region, account, user ARN, agent ARN, dashboard ID, allowed domain, auth, https). |
| `certs/` | Local self-signed TLS cert for `HTTPS=true` (git-ignored; generate with the openssl command above). |

### Try the auth example

Set `AUTH_MODE=demo` in `.env`, then:

```bash
npm start                         # then open http://localhost:3000
```

The page shows a login overlay. Sign in with a user from your `.env`:
- If `DEMO_USERS_JSON` is set, use one of those `username` / `password` pairs.
- Otherwise the default user `demo` / `demo` maps to `QS_USER_ARN`.

On success the backend maps the signed-in user to their own `UserArn` and embeds
as that user.

## Key API references

- [`GenerateEmbedUrlForRegisteredUser`](https://docs.aws.amazon.com/quicksight/latest/APIReference/API_GenerateEmbedUrlForRegisteredUser.html) — `ExperienceConfiguration: { QuickChat: {} }` or `{ Dashboard: { InitialDashboardId } }` (exactly one per URL)
- [Announcing embedded chat in Amazon Quick Suite](https://aws.amazon.com/blogs/business-intelligence/announcing-embedded-chat-in-amazon-quick-suite/)
- [Embedding SDK](https://github.com/awslabs/amazon-quicksight-embedding-sdk) — `embedQuickChat(frameOptions, contentOptions)`, `embedDashboard(...)`
