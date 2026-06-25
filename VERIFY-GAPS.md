# Verifying the two gaps against Embedded Chat — test protocol

**What this answers:** "Two native QuickSight features — **Dashboard Q&A** and
**Scenarios** — are not available once QuickSight is embedded. Can **Quick Suite
Embedded Chat** serve as a workaround that closes those gaps?"

**Method:** capability-equivalence testing. The two native features cannot be
toggled in the embed URL (no parameter exists). Instead, attach data to a
**custom chat agent**, embed *that* agent, then run scripted prompts and score
the outcomes against each native feature's characteristics.

---

## Step 0 — Build a knowledge-bearing chat agent (one-time, console)

> The default agent has no data. Skipping this makes every data question fail
> for the wrong reason.

1. Quick Suite console → **Explore → Chat agents → Create**.
2. Give it instructions (persona/tone) and attach **knowledge sources**:
   - Dashboard: **Helpdesk Tickets Dashboard**
   - Dataset(s) behind it (fields incl. `category`, `priority`,
     `SLA Met Flag`, `actualresolutionhours`, `datesubmitted`, `ticketid`)
   - (Optional, for Gap 2 depth) upload an unstructured doc — e.g. a short
     "support SLA policy" PDF — so you can test structured+unstructured reasoning.
3. Copy the agent link (⋯ → **View chat agent details → Copy link**); the part
   after `view=` is the agent ID.
4. Put the ARN in `.env`:
   `QS_AGENT_ARN=arn:aws:quicksight:us-east-1:<your-account-id>:agent/<agent-id>`
5. Restart `npm start`. The embed now pins your data-aware agent.

---

## Gap 1 — Dashboard Q&A

**Native feature (not embeddable):** one-click natural-language Q&A over a
dashboard's data, for **basic Reader** users, with **no Topic setup**.

**Test prompts (ask in the embedded chat):**
- "Which category has the most tickets?"
- "What is this month's SLA compliance rate? Which priority misses SLA most often?"
- "How has the average resolution time (actualresolutionhours) changed month over month?"

**Scoring rubric:**

| Check | Pass = | Notes |
|---|---|---|
| Answers data questions correctly | Matches dashboard numbers | Core capability |
| Usable by a **Reader-role** user | Reader can use it embedded | ⚠️ Embedded chat needs a **Pro** license (Author/Reader Pro). |
| No per-dashboard Topic needed | Agent reuses dashboard/dataset | ⚠️ Requires a one-time **agent** setup — not "zero setup," but one-time, not per-dashboard |

**Result:** natural-language Q&A over the dashboard data works in the embedded
chat — the core outcome of the native feature is reproduced as a workaround. However, a **Pro** license is required, and a one-time **agent/Space** setup is required.

**Added value:** native Dashboard Q&A is scoped to a single dashboard, whereas the
chat agent's Space can span **multiple dashboards/datasets plus unstructured
documents** — so users can ask across all of them, and combine data with business
context, in one place. The one-time agent setup is also what enables this broader,
richer Q&A scope.

## Gap 2 — Scenarios

**Native feature (not embeddable):** describe a complex problem → AI decomposes it
into steps → returns insights + **interactive visuals** + recommendations →
supports **follow-up threads**.

**Test prompts:**
1. Opening: "SLA compliance dropped this month. Analyze the likely causes and recommend ways to improve ticket-handling efficiency."
2. Follow-up (same thread): "Focus on the category with the worst overruns — specifically, how should we reallocate resources?"
3. Cross-source (if you attached a doc): "Based on the SLA policy document, does the current resolution time meet our SLA targets?"

**Scoring rubric:**

| Check | Pass = | Notes |
|---|---|---|
| Decomposes into steps | Multi-step reasoning shown | Chat does this |
| Returns insights + recommendations | Actionable next steps | Chat does this |
| **Interactive visuals** | Renders charts in chat | ✅ Confirmed — chat renders interactive visualizations in the embedded experience. Requires an **https host** (see note below) |
| Follow-up threads | Context carried across turns | Chat is natively threaded ✅ |
| Structured + unstructured together | Cites both data and doc | Chat's differentiator ✅ |

> **Note on visuals + https:** the chat's inline visualizations load in a nested
> frame whose CSP requires an `https:` parent (`frame-ancestors https:`). A plain
> `http://localhost` host gets blocked ("refused to connect" / CSP violation).
> Serve the PoC over https (`HTTPS=true npm start`, or behind CloudFront) and the
> charts render. This is a host-protocol requirement, **not** a product limit and
> **not** a permission issue.

**Result:** the embedded chat reproduced all the characteristics of the native
Scenarios feature — breaks the problem into steps, returns insights, renders
**interactive visuals** (verified over https), gives recommendations, and supports
follow-up threads. The gap is closed as a workaround.

**Added value:** the chat agent can also draw on **unstructured sources** (e.g. an
SLA-policy doc attached to its Space), so it answers "how/why" questions that
combine the dashboard data with business context in one thread — useful for
root-cause and policy-aware analysis on top of the characteristics above.

---

## Record results

For each prompt, capture: the prompt, the answer, a screenshot, and a
pass/partial/fail against the rubric. Roll up to a per-gap result
(covers / partially covers / doesn't) — this is the defensible evidence.

## Summary

- Quick Suite Embedded Chat works as a **functional workaround** for both native
  features that are not embeddable, and adds value (broader Q&A scope; combining
  structured data with unstructured documents).
- Two structural trade-offs to note: a **Pro license** is required (no basic-Reader
  Q&A), and a one-time **agent configuration** is required (vs. the native
  "one-click, no setup" of Dashboard Q&A).
- Region: validated end-to-end in **Frankfurt (eu-central-1)** with test data (see README.md).
