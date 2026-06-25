# QuickSight Console vs. Embedded — AI Feature Gap Analysis

**Context:** QuickSight deployed as an *embedded* application in Frankfurt
(eu-central-1). Two AI features available in Console mode are missing once
QuickSight is embedded.

**Verdict:** Both gaps are **confirmed** against first-party AWS documentation.
Neither feature is embeddable today. The workaround —
**Quick Suite Embedded Chat** — closes both gaps and is **validated in
Frankfurt**.

---

## Gap 1 — Dashboard Q&A: ❌ confirmed not embeddable

One-click Q&A on a dashboard with no Topic setup, for any Reader.

AWS's own feature-comparison table states it plainly
([source](https://docs.aws.amazon.com/quicksight/latest/user/dashboard-qa.html)):

| Q&A feature | Dashboard Q&A | Topic Q&A |
|---|---|---|
| Users in all roles can ask/answer | Yes | Yes |
| Author/admin can enable on dashboards | Yes | No (Pro only) |
| **Supported in Quick console embedding** | **No** | **Yes** |

**Closest embeddable alternative:** Topic-based **Generative Q&A**, embeddable
either standalone (`ExperienceConfiguration.GenerativeQnA`) or inside an embedded
console (`FeatureConfigurations.DataQnA.Enabled = true`).
**Trade-off:** it reintroduces exactly what the native Dashboard Q&A feature avoids
— a **Topic must be created**, and it is limited to **Author Pro / Reader Pro**
users (not basic Readers). It narrows the gap; it does not close it.

## Gap 2 — Scenarios: ❌ confirmed not embeddable at all

Describe a complex problem → AI decomposes into steps, returns insights,
interactive visuals, recommendations, follow-up threads.

- Scenarios is a Quick Suite **workspace/Spaces-level** capability, available only
  in the Quick console to **Admin Pro / Author Pro / Reader Pro** users
  ([source](https://docs.aws.amazon.com/quicksight/latest/user/scenarios.html)).
- The embedded-console Gen-BI API exposes **only four** Gen-BI features:
  **Executive summaries, Generative authoring, Q&A (DataQnA), Data stories**
  ([source](https://docs.aws.amazon.com/quick/latest/userguide/embedding-consoles-genbi.html)).
  **Scenarios is not among them**, and there is no `Scenarios` field in
  `FeatureConfigurations`. → **No embedding path exists.**

---

## What IS embeddable (Gen-BI)

| Capability | Standalone embed | In embedded console | API surface |
|---|---|---|---|
| Generative Q&A (Topic-based, Pro roles) | ✅ | ✅ | `GenerativeQnA` (standalone) / `DataQnA` (console) |
| Executive summaries | ✅ (dashboard) | ✅ | `ExecutiveSummary` |
| Generative authoring | — | ✅ | `GenerativeAuthoring` |
| Data stories | — | ✅ | `DataStories` |
| **Quick Suite unified chat** | ✅ | ✅ | `QuickChat` |
| Dashboard Q&A (1-click, no Topic) | ❌ | ❌ | — |
| Scenarios | ❌ | ❌ | — |

Both columns are **embedding** (neither is Console mode). They differ by *what*
you embed:
- **Standalone embed** — a single experience as its own iframe
  (`ExperienceConfiguration` = `Dashboard` / `GenerativeQnA` / `QuickChat` …).
  This PoC uses this (dashboard iframe + chat iframe).
- **In embedded console** — the whole QuickSight console
  (`QuickSightConsole`), with Gen-BI features toggled *inside* it via
  `FeatureConfigurations`.

## Strategic path — Quick Suite Embedded Chat (the recommendation)

AWS's go-forward answer to "conversational AI / Scenario-like analysis inside my
own app" is **Quick Suite Embedded Chat** (GA Nov 2025): an agentic chat agent,
embeddable by 1-click or API/iframe, reasoning over **structured + unstructured**
data in one conversation. This functionally covers much of both gaps in a single
embeddable surface. A runnable, validated PoC is in this repo (see `README.md`).

### ✅ Validated end-to-end in Frankfurt (eu-central-1) — 2026-06

Both gaps are now reproduced via the embeddable path, hands-on in eu-central-1:

1. Confirmed in code that `GenerateEmbedUrlForRegisteredUser` (`QuickChat`)
   generates and the chat **renders and answers** in Frankfurt.
2. Created a **custom chat agent** in the Quick web console, connecting a
   QuickSight **Dashboard as a Space** (knowledge source).
3. Loaded that agent into the embedded chat (`fixedAgentArn`).
4. **Verified in natural language:** Dashboard Q&A (ask questions of the
   dashboard data) **and** Scenario-style analysis (decompose a problem →
   insights → recommendations → follow-up threads) both work.

The PoC also embeds the **dashboard itself** beside the chat (two iframes; the
API allows exactly one experience per embed URL) — the dashboard and the
chat-driven Q&A/Scenario analysis on one page, a complete end-to-end workaround.

### Residual trade-offs to note

- **Functional substitute, not 1:1.** Embedded chat reproduces the *outcomes* of
  Dashboard Q&A and Scenarios; it is not those native features.
- **Pro license required** (Author/Reader Pro). No basic-Reader one-click Q&A.
- **Agent + Space setup required** — not the "zero setup" of native Dashboard Q&A.

## Region availability (Frankfurt / eu-central-1)

| Capability | Frankfurt? |
|---|---|
| Quick / Quick Sight (core) | ✅ |
| Amazon Q in Quick / Scenarios (**console only**) | ✅ |
| Embedded Topic Generative Q&A | ✅ |
| **Quick Suite Embedded Chat** | ✅ **validated** |

## Sources

- Dashboard Q&A: https://docs.aws.amazon.com/quicksight/latest/user/dashboard-qa.html
- Scenarios: https://docs.aws.amazon.com/quicksight/latest/user/scenarios.html
- Embedded console Gen-BI: https://docs.aws.amazon.com/quick/latest/userguide/embedding-consoles-genbi.html
- Embedded Generative Q&A: https://docs.aws.amazon.com/quick/latest/userguide/embedding-gen-bi.html
- Region support (Q in Quick / Scenarios): https://docs.aws.amazon.com/quick/latest/userguide/regions.html
- Embedded Chat (how-to): https://aws.amazon.com/blogs/business-intelligence/announcing-embedded-chat-in-amazon-quick-suite/
