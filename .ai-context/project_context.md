# Project Context — Ancile Business Manager (Frontend)

_The one-page orientation for any engineer or agent starting on this repo. Read this first, then read `architecture.md`._

---

## What we are building

**Ancile Business Manager (BM)** — an internal web application that acts as the **centralised commercial and operational control layer** for the Ancile recruitment ecosystem. BM sits above ATS (execution) and Funnel (client-facing UX) and orchestrates client relationships, subscriptions, billing, entitlements, usage tracking, and internal user management.

**BM does not do recruitment.** ATS does recruitment. Funnel shows recruitment status to clients. BM manages the commercial relationship that makes those things possible.

**This repo is the BM frontend.** It's a single-page React application, TypeScript, consumed exclusively by internal Ancile staff over authenticated SSO. Clients never see this UI.

## Who uses this

Internal Ancile personas (per BRD §4.1) — all authenticated via Microsoft Entra ID SSO, all governed by a fully dynamic RBAC layer with no hardcoded roles:

- Super Admin — full access, user + role management
- Sales / Account Executive — onboarding + subscription creation
- Finance — billing, payments, Stripe reconciliation
- Renewal Manager — subscription follow-up + dunning
- Product Manager — plans, packages, dynamic form design
- Operations — client monitoring + usage
- Business Manager — account management
- Support — read-only client + user lookup

**Clients (customers) do not access BM.** They access Funnel. This is a hard rule from BRD §5.3.

## Ecosystem this fits into

```
                    ┌────────────────────────────────┐
                    │   Business Manager (this app)  │  ← Control layer
                    │   Commercial + operational hub │
                    └───────────┬────────────┬───────┘
                                │            │
                          (BM → *)     (BM ← usage events)
                                │            │
                     ┌──────────▼────┐  ┌────▼───────────┐
                     │      ATS      │  │     Funnel     │  ← Execution
                     │  Recruitment  │  │  Client Web    │
                     │  execution    │  │  + Mobile      │
                     └───────┬───────┘  └────────────────┘
                             │
                     ┌───────▼────────┐
                     │ First Advantage│  ← ATS ONLY — no BM link
                     │  BG verify     │
                     └────────────────┘

              ┌───────────────┐
              │    Stripe     │  ← BM ↔ Stripe (billing + webhooks)
              └───────────────┘
```

## Boundaries this frontend does not cross

- **First Advantage.** Zero connection. Never call it, never render its data as if BM owns it.
- **Card handling.** Stripe Elements only. No card fields, no card numbers in any form.
- **Client-facing UI.** Anything client-facing is Funnel's problem, not BM's.
- **Recruitment logic.** Candidate flow, interview scheduling, AI matching — all ATS.
- **Self-Service AI product.** Future scope (BRD §17). Design should not preclude it, but do not build it.

## Current phase

**Phase 1 build** — foundation and core commercial screens, all mock-data-backed via RTK Query `fakeBaseQuery`. Real backend integration is a phase 2 workstream.

## Where to look for what

| Question                                        | File                                        |
|-------------------------------------------------|---------------------------------------------|
| What are the non-negotiable rules?              | `constitution.md`                           |
| What's the system design + current architecture?| `architecture.md`                           |
| Where did a requirement come from?              | `BRD.md`                                    |
| What's in flight this week?                     | `status.md`                                 |
| Why was a technical decision made?              | `decisions/ADR-NNNN-*.md`                   |
| Spec for feature X?                             | `specs/<feature-slug>.spec.md`              |
| How the agent should behave in this repo?       | `../.agent/rules/int-standards.react.md`    |

## Stakeholders

- **Sponsor:** Ancile Product Team
- **Business owner:** Head of Product, Ancile
- **Technical owner:** Frontend Tech Lead (this repo)
- **Backend counterpart:** BM Backend Tech Lead (separate repo, coordinated releases)
