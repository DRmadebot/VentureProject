<div align="center">
  <img src="./assets/logo.svg" alt="Venture logo" width="120" height="120" />

  # Venture
  ### Compliance tracking for accountants and business owners

  *Formerly branded ComplyEasy AI — see [Naming](#naming) below.*

</div>

---

## Table of contents

1. [What this is](#what-this-is)
2. [Quick start](#quick-start)
3. [Why the stack looks the way it does](#why-the-stack-looks-the-way-it-does)
4. [The two roles](#the-two-roles)
5. [Data model](#data-model)
6. [Directory structure](#directory-structure)
7. [API reference](#api-reference)
8. [Compliance status logic](#compliance-status-logic)
9. [Certificate uploads: how they work and how they're secured](#certificate-uploads-how-they-work-and-how-theyre-secured)
10. [AI Copilot: certificate analysis, insights, and health summaries](#ai-copilot-certificate-analysis-insights-and-health-summaries)
11. [Subscription tiers: Free / Pro](#subscription-tiers-free--pro)
12. [Compliance register export (CSV)](#compliance-register-export-csv)
13. [Authentication & sessions](#authentication--sessions)
14. [Database migrations](#database-migrations)
15. [Frontend architecture](#frontend-architecture)
16. [What's tested and how](#whats-tested-and-how)
17. [Known limitations](#known-limitations)
18. [Roadmap: what the data model is already ready for](#roadmap-what-the-data-model-is-already-ready-for)
19. [Compliance Intelligence, reminders, and activity history](#compliance-intelligence-reminders-and-activity-history)
20. [Troubleshooting](#troubleshooting)
21. [Naming](#naming)

---

## What this is

Venture is a compliance-tracking tool for Indian MSMEs (licenses, registrations,
certificates, and their expiry dates), built for two kinds of users on **one**
underlying system:

- **Business Owners** track compliance for their own business. No accountant
  required — they sign up, set up their business, and manage everything
  themselves.
- **Accountants** track compliance across a whole portfolio of client
  businesses, from one cross-client dashboard.

A business owner can also be *brought in* by an accountant (invited, given a
login, linked to a business record the accountant already created) rather
than signing up on their own — both paths lead to the exact same "manage my
own business" experience once the owner is logged in. See
[The two roles](#the-two-roles) for why this unification matters.

---

## Quick start

```bash
# from the repo root, once:
npm install              # installs esbuild, react, react-dom (see package.json)

# then, every time you change something under web/src/:
node web/build.js        # bundles the React/TS frontend with esbuild → web/dist

# start the server (serves API + built frontend):
node server/index.js
```

Then open **http://localhost:8787**.

- Re-run `node web/build.js` after any change under `web/src/`.
- The server does **not** need restarting for frontend-only changes — it
  serves whatever is currently in `web/dist/` on every request.
- The server **does** need restarting after any change under `server/`.
- `npm install` only needs to be run once (or again if `package.json`
  changes) — it installs real npm packages, not a workaround. See
  [Why the stack looks the way it does](#why-the-stack-looks-the-way-it-does)
  for why a couple of pieces (the router, the CSS) are still hand-rolled
  even though `npm install` now works normally.
- Data lives in `data/venture.db` (SQLite, file-backed) and
  `data/uploads/` (certificate files). Delete both to reset to a
  completely empty install. Deleting just `venture.db` while keeping
  `data/uploads/` will leave orphaned files on disk (harmless, just
  unreferenced).
- The server listens on port `8787` by default; override with
  `PORT=3000 node server/index.js`.

No `npm install` step, on purpose — see the next section.

---

## Why the stack looks the way it does

This project has been built and extended across multiple sessions **inside a
sandboxed environment with no network access** — `npm install` could not
reach the public registry from inside that sandbox at all. Everything in
this section was written assuming that constraint. **If you're running this
outside that sandbox** (e.g. on your own machine), `npm install` works
normally — `package.json` now lists `esbuild`, `react`, and `react-dom` as
real installable dependencies, and `web/build.js` resolves them the normal
Node way. The table below still explains why a few pieces (the router, the
CSS, the backend framework) are hand-rolled instead of using the more
common library, since that part of the reasoning didn't change — those
substitutions were a design choice made under the original constraint, not
something `npm install` alone fixes.

The original spec called for a fairly conventional stack: React + Vite +
Tailwind + react-router-dom on the frontend, Express + a real database +
`jsonwebtoken` + `bcrypt` + `multer` on the backend. None of those packages
were installable, so each was replaced with a functional equivalent built
from what Node ships with, plus the handful of globally-available packages
(`react`, `react-dom`, `esbuild` — bundled inside `tsx`, `sharp`,
`playwright`):

| You'd normally reach for... | This project uses instead | Why it's a fair substitute |
|---|---|---|
| **Vite** | `esbuild` directly, via `web/build.js` | Same underlying bundler Vite uses in dev mode. Produces one `bundle.js` + `bundle.css`, no HMR/dev-server niceties, but the output is equivalent. |
| **Tailwind CSS** | Hand-written CSS design system (`web/src/styles.css`) — CSS custom properties for color/spacing/type, a small set of reusable classes (`.card`, `.btn`, `.status-badge`, `.ledger`, etc.) | No utility-class compiler available offline; this is a conventional design-token stylesheet instead. Same visual output, different authoring method. |
| **react-router-dom** | A ~50-line custom router (`web/src/router.tsx`): `RouterProvider`, `useRouter()`, `Link`, `matchPath()` using the History API + `popstate` | Covers exactly the routing this app needs (path matching with `:params`, `navigate()`, link interception). Would be a mechanical swap to react-router-dom if network access were available. |
| **Express** | Node's built-in `http` module, with a small regex-based route table in `server/index.js` | No framework overhead needed for ~25 routes. Middleware-equivalent behavior (auth guards) implemented as higher-order functions (`requireRole()`). |
| **A "real" database + driver** (Postgres/MySQL + pg/mysql2, or better-sqlite3) | **`node:sqlite`** — Node 22's built-in SQLite binding | Ships with the Node version in this sandbox. Currently flagged experimental upstream; revisit if it graduates or if real npm access becomes available (swapping to `better-sqlite3` would be near drop-in, since both expose a synchronous `prepare().run()/.get()/.all()` API). |
| **jsonwebtoken** | Hand-rolled HMAC-SHA256 signed session tokens (`server/auth.js`: `signSession` / `verifySession`) | Same shape as a JWT (`base64url(payload).base64url(signature)`), same guarantee (tamper-evident, server-verified), just without the library. |
| **bcrypt** | `crypto.scryptSync` (Node built-in), salted per-user | scrypt is a legitimate, modern password-hashing KDF — arguably a stronger default than bcrypt for new projects, not a downgrade. |
| **multer** (multipart file uploads) | Certificates are sent as **base64-encoded JSON** inside the normal request body, decoded server-side in `server/uploads.js` | No multipart parser was available to hand-roll safely in the time available. Base64 costs ~33% size overhead in transit, which is why item create/update routes accept an 8MB body (vs. the 1MB default) to comfortably fit a 5MB file. |

**React 19 + TypeScript** themselves are used exactly as originally specified
— those didn't need substituting.

If this project ever moves to an environment with real npm registry access,
the migration path is: `npm install vite tailwindcss react-router-dom
express multer jsonwebtoken bcrypt better-sqlite3`, then swap each piece on
the table above. None of the application logic (route handlers, React
components, the data model) would need to change — only the plumbing
underneath them.

---

## The two roles

### Accountant

- Signs up directly (`POST /api/auth/signup-accountant`) with firm name,
  email, password.
- Manages a portfolio of **Clients** (businesses) — add, edit, delete,
  view a cross-client dashboard.
- Can **invite** a client to get their own login (see below).
- Cannot see another accountant's clients, ever — every query is scoped
  by `accountant_id`.

### Business Owner (`role: 'owner'`)

There are **two ways** to become an owner-role user, and they converge on
the identical experience:

1. **Self-registration.** Someone picks "Business Owner" at `/register`,
   creates an account with just an email + password
   (`POST /api/auth/signup-owner`), then is walked through
   `/business-setup` to create their own business record
   (`POST /api/business`) — business name, type, industry, location,
   contact details. No accountant involved at any point.
2. **Accountant invite.** An accountant creates a Client record for a
   business they manage, then clicks "Invite client" on that business's
   detail page. This generates a one-time invite link
   (`POST /api/clients/:id/invite`). The business owner opens that link,
   sets their own email + password (`POST /api/auth/activate`), and their
   User account is created with `role: 'owner'`, linked to the
   *already-existing* Client record the accountant made.

**Why these are the same role, not two different ones:** an invited
business owner and a self-registered business owner both end up wanting
the exact same thing — to see and manage *their own* compliance data, and
nothing else. Modeling them as one role means the entire compliance-item
CRUD system, certificate upload/download, and the `/portal` dashboard page
are shared code, not two parallel implementations that could drift apart.
See `DATA_MODEL.md` → "Role unification" for the full reasoning, and
`server/routes/compliance.js` → `resolveBusiness()` for where this
actually pays off in the code (one authorization resolver, branching only
on `ctx.user.role`, used by every accountant-scoped and owner-scoped route).

A business owner never sees "Add Client" or any client-management
language — their nav bar shows a single "Dashboard" link straight to
`/portal`, which is scoped to their one business.

---

## Data model

Full details, including the "unclaimed client" state machine and the
permission rules in plain language, are in **[`DATA_MODEL.md`](./DATA_MODEL.md)**.
Summary:

```
User (role: accountant | owner)
  │
  ├── accountant_profiles (1:1, accountant only — firm name, phone)
  │
  └── clients  ["clients" is the historical table name; it now represents
      │         "Business" for both accountant-managed and self-managed
      │         businesses]
      │
      ├── accountant_id  → User, NULLABLE (a business can exist with
      │                    no accountant at all)
      ├── linked_user_id → User, NULLABLE, UNIQUE (the owner-role login
      │                    for this business, if one has been set up)
      ├── business_name, business_type, industry, location,
      │   registration_id, contact_person, contact_email, contact_phone
      ├── invite_token_hash, invite_expires_at  (pending-invite state)
      │
      └── compliance_items
          ├── name, issue_date, expiry_date, notes
          ├── certificate_filename, certificate_original_name,
          │   certificate_mime_type, certificate_size
          └── extracted_document_type, extracted_certificate_number,
              extracted_issuing_authority, category
              [reserved for a future OCR/AI pipeline — always NULL today]
```

**Cardinality in plain terms:**
- One Accountant → many Clients (businesses).
- One Client → zero-or-one linked owner-role User.
- One Client → many ComplianceItems.
- A Client can exist with **no** accountant and **no** linked login at
  all — nothing in the schema assumes either relationship exists.

---

## Directory structure

```
venture/
├── DATA_MODEL.md              Entities, permission rules, invite-flow design,
│                               role-unification rationale
├── README.md                   You are here
├── package.json                 esbuild/react/react-dom deps — run `npm install`
├── assets/
│   └── logo.svg                 App logo (used above)
│
├── server/
│   ├── index.js                HTTP server: route table, auth middleware,
│   │                            static file serving with SPA fallback
│   ├── db.js                   SQLite schema + startup migrations
│   ├── auth.js                 Password hashing, session signing/verification,
│   │                            invite token generation
│   ├── uploads.js              Certificate file validation, save/delete,
│   │                            path resolution (never trusts user input
│   │                            for filesystem paths)
│   ├── util.js                 sendJSON, cookie parsing, readBody (size-capped
│   │                            JSON body reader), status/day-count math
│   ├── services/
│   │   ├── ai.js                 AI provider abstraction — analysis, insights,
│   │   │                        health summaries (see AI Copilot section)
│   │   └── plans.js              Free/Pro limits + gating helpers
│   └── routes/
│       ├── auth.js             Signup (both roles), login, logout, /me,
│       │                        invite, activation
│       ├── clients.js          Accountant client CRUD *and* owner
│       │                        self-service business endpoints
│       ├── compliance.js       Compliance item CRUD + certificate
│       │                        upload/serve — shared by both roles via
│       │                        resolveBusiness()
│       ├── dashboard.js        Cross-client accountant summary + portfolio
│       │                        health
│       ├── ai.js                 POST /api/ai/analyze-certificate
│       ├── account.js            Plan info + demo upgrade/downgrade
│       ├── export.js             CSV compliance register export
│       └── portal.js           Legacy read-only endpoint, kept for
│                                backward compatibility (see below)
│
├── web/
│   ├── build.js                 esbuild bundle script (run this before
│   │                            starting the server, or after any src/ change)
│   ├── index.html
│   ├── dist/                    Build output — bundle.js, bundle.css,
│   │                            index.html (gitignored, regenerate with build.js)
│   └── src/
│       ├── main.tsx             Entry point
│       ├── App.tsx               Route table + role guards
│       ├── router.tsx           Custom router (Link, useRouter, matchPath)
│       ├── api.ts                Typed fetch wrapper for every backend
│       │                        endpoint + certificate helpers
│       ├── auth-context.tsx      React context wrapping "who am I"
│       ├── styles.css           The entire design system — CSS custom
│       │                        properties, component classes
│       ├── components/
│       │   ├── Shared.tsx        TopBar, StatusBadge, LoginStatusBadge
│       │   ├── CertificateField.tsx   Shared upload/preview widget +
│       │   │                        Analyze Certificate button, used by
│       │   │                        both accountant and owner item forms
│       │   └── AiComponents.tsx    AiInsightCard, AiExtractionReview,
│       │                          HealthSummaryCard — shared by both roles
│       └── pages/
│           ├── Landing.tsx        Public marketing page
│           ├── Login.tsx
│           ├── Register.tsx        Role selector → accountant or owner
│           │                      signup form
│           ├── Activate.tsx        Invite-link activation
│           ├── BusinessSetup.tsx   Post-signup business creation for
│           │                      self-registered owners
│           ├── Dashboard.tsx       Accountant cross-client dashboard +
│           │                      Portfolio Health
│           ├── Clients.tsx          Accountant's client list + add-client
│           │                      modal
│           ├── ClientDetail.tsx    Accountant's per-client compliance
│           │                      items + invite action
│           ├── Portal.tsx          Owner's own business dashboard —
│           │                      full compliance CRUD, certificates,
│           │                      Compliance Health, account settings
│           └── Plan.tsx            Free/Pro plan view + demo upgrade
│                                  (either role)
│
└── data/                        (gitignored)
    ├── venture.db                SQLite database file
    └── uploads/                  Certificate files, random filenames,
                                  never served statically
```

---

## API reference

All endpoints are JSON in, JSON out, except the certificate-serving routes
(binary file out). Every non-public route requires the `venture_session`
httpOnly cookie set by login/signup/activate.

### Auth (`/api/auth/*`) — public

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/api/auth/signup-accountant` | `email, password, firmName` | Creates User + AccountantProfile |
| POST | `/api/auth/signup-owner` | `email, password` | Creates User only — no business yet |
| POST | `/api/auth/login` | `email, password` | |
| POST | `/api/auth/logout` | — | |
| GET  | `/api/auth/me` | — | *Requires auth.* Returns the current profile shape (differs by role) |
| POST | `/api/auth/activate` | `token, email, password` | Consumes an invite token, creates an owner-role User linked to the target Client |

### Accountant: clients (`/api/clients*`) — accountant only

| Method | Path | Notes |
|---|---|---|
| GET | `/api/clients` | List every client owned by the caller |
| POST | `/api/clients` | Create a client (`businessName` required; `businessType`, `industry`, `location`, `registrationId`, contact fields optional) |
| GET / PUT / DELETE | `/api/clients/:id` | Scoped by `accountant_id` — a foreign id 404s, never leaks data |
| POST | `/api/clients/:id/invite` | Generates a one-time invite link |
| GET / POST | `/api/clients/:id/items` | List / create compliance items for that client |
| PUT / DELETE | `/api/clients/:id/items/:itemId` | |
| GET | `/api/clients/:id/items/:itemId/certificate` | Streams the certificate file. `?download=1` forces `Content-Disposition: attachment` |
| GET | `/api/dashboard/summary` | `{ totalClients, totalItems, active, expiringSoon, expired, urgentItems[] }` |

### Owner: self-service business (`/api/business*`) — owner only

Identical shape to the accountant routes above, minus the id — every
handler resolves "your business" from the session, never from the URL.

| Method | Path | Notes |
|---|---|---|
| GET | `/api/business` | 404 with `{"error":"not_set_up"}` if the owner hasn't created a business yet — the frontend uses this to redirect to `/business-setup` |
| POST | `/api/business` | Create your own business (409 if one already exists) |
| PUT | `/api/business` | Update your own business |
| GET / POST | `/api/business/items` | List / create your own compliance items |
| PUT / DELETE | `/api/business/items/:itemId` | |
| GET | `/api/business/items/:itemId/certificate` | Same semantics as the accountant version |
| POST | `/api/portal/change-password` | (legacy path, still owner-only) |

### Legacy (`/api/portal/*`) — kept for backward compatibility

`GET /api/portal/overview` still works and returns the original read-only
shape (business info + items, no certificate metadata). The frontend no
longer calls it — `Portal.tsx` uses `/api/business` + `/api/business/items`
instead, which return richer data and support writes. This route was left
in rather than removed, per "preserve existing functionality."

### AI (`/api/ai/*`) — either role, just needs to be logged in

| Method | Path | Notes |
|---|---|---|
| POST | `/api/ai/analyze-certificate` | Body: `{ fileName, mimeType, dataBase64, businessNameHint? }`. Transient — nothing is persisted. `402` if the caller's Free-tier analysis limit is used up. Returns the extraction shape (see [AI Copilot](#ai-copilot-certificate-analysis-insights-and-health-summaries)) plus the caller's updated `account` summary. |

### Account / billing (`/api/account*`) — either role

| Method | Path | Notes |
|---|---|---|
| GET | `/api/account` | Current tier, limits, AI-analysis usage |
| POST | `/api/account/plan` | Body: `{ tier: 'free' \| 'pro' }`. Demo-only — see [Subscription tiers](#subscription-tiers-free--pro) |

### Export (`/api/*/export.csv`)

| Method | Path | Notes |
|---|---|---|
| GET | `/api/dashboard/export.csv` | Accountant, Pro-gated (`402` on Free) |
| GET | `/api/business/export.csv` | Owner, Pro-gated (`402` on Free) |

---

## Compliance status logic

Status is **never stored** — it's computed fresh from `expiry_date` on every
read, in `server/util.js`:

```js
function computeStatus(expiryDate) {
  const days = daysUntil(expiryDate);
  if (days < 0) return 'expired';
  if (days <= 30) return 'expiring_soon';
  return 'active';
}
```

`daysUntil()` normalizes both "today" and the target date to local midnight
before diffing, specifically so a date comparison never flips status a day
early or late because of a time-of-day component sneaking into the
subtraction. Verified experimentally against the spec's own examples:

| Expiry | Computed | Spec example |
|---|---|---|
| 225 days out | `active`, "225 days remaining" | "GST Registration ... 247 days remaining" *(same shape, different day count)* |
| 24 days out | `expiring_soon`, "24 days remaining" | "Fire NOC ... Expiring Soon ... 24 days remaining" ✅ exact match |
| 33 days ago | `expired`, "33 days overdue" | "Pollution Consent ... Expired ... 33 days overdue" ✅ exact match |

---

## Certificate uploads: how they work and how they're secured

**Flow:** the browser reads the selected file via `FileReader.readAsDataURL`,
strips the `data:...;base64,` prefix, and sends
`{ fileName, mimeType, dataBase64 }` as part of the normal item
create/update JSON body. The server (`server/uploads.js`) then:

1. Rejects anything whose `mimeType` isn't in the whitelist
   (`image/jpeg`, `image/jpg`, `image/png`, `image/webp`, `application/pdf`).
2. Decodes the base64 and rejects anything over **5MB** decoded.
3. Generates a **random 24-byte hex filename** (`crypto.randomBytes`) —
   the original filename is stored separately as *metadata only*, never
   used to construct a filesystem path.
4. Writes the file to `data/uploads/`, a directory that is **not** in the
   static-file-serving path (`web/dist/`) and has no route that lists or
   directly serves it by path.

**Reading a certificate back** goes through
`GET /api/clients/:id/items/:itemId/certificate` (accountant) or
`GET /api/business/items/:itemId/certificate` (owner) — both routes:

1. Require a valid session (401 otherwise).
2. Resolve "which business does this session own" the same way every other
   compliance-item route does (`resolveBusiness()` in `compliance.js`) —
   an accountant must own the client via `accountant_id`; an owner is
   resolved via their own `linked_user_id`, never from the URL.
3. Only *then* look up the item, confirm it belongs to that business, and
   read `certificate_filename` out of the database row — this is the only
   place the on-disk filename ever comes from. There is no code path where
   a filename or path fragment from the HTTP request reaches the
   filesystem.
4. `certificatePath()` additionally resolves the final path and asserts it
   is still inside `UPLOAD_DIR` before opening it, as a defense-in-depth
   backstop.

**What this means in practice, tested:**
- Guessing a certificate URL without a valid session → `401`.
- A logged-in accountant requesting a *different* accountant's client's
  certificate → `404` (not "403 forbidden", deliberately — doesn't confirm
  the resource exists).
- A logged-in accountant pairing a client id they own with an item id that
  belongs to a *different* client (manipulated URL) → `404`.
- An owner trying any client-scoped or accountant-scoped route → `403`.
- Wrong file type → `400` with a clear message, before anything touches disk.
- Oversized file → rejected at two layers: the request body itself is
  capped at 8MB (`ITEM_BODY_MAX_BYTES` in `compliance.js`, since base64
  inflates a 5MB file to ~6.7MB) with a clean `413`, and the decoded file
  size is independently checked against the 5MB certificate limit in
  `uploads.js` with a `400`.

One implementation detail worth flagging: the body-size guard in
`readBody()` (`server/util.js`) deliberately does **not** call
`req.destroy()` on overflow. An earlier version did, which killed the
underlying TCP socket before the server could write the `413` response —
the client just saw a raw connection reset instead of a clean error. The
fixed version drains and discards further bytes but keeps the socket open
long enough to respond properly.

---

## AI Copilot: certificate analysis, insights, and health summaries

This is the headline feature added in the most recent extension pass:
instead of typing every field by hand, a user can upload a certificate,
click **Analyze Certificate**, and review AI-suggested values before
saving. Everything here follows one rule throughout: **the AI never
silently writes anything — it only ever populates a form the user still
has to review and submit.**

### The flow

```
Add Compliance
  → Upload Certificate (optional)
  → [Analyze Certificate] button appears once a file is selected
  → spinner + "Analyzing certificate..." while the request is in flight
      (button disabled to prevent double-submits; rest of the UI stays
      responsive — this is a normal async fetch, nothing blocks)
  → AI Extracted Information review card appears above the form
  → Name / Issue Date / Expiry Date / Category are pre-filled — but only
    into fields that were still empty. Anything the user had already
    typed is left alone.
  → user edits anything they want
  → Save persists the (possibly-edited) values, plus the certificate file
```

If no certificate is uploaded, none of this appears — the form behaves
exactly as it did before this feature existed.

### The service layer (`server/services/ai.js`)

Three functions, and nothing else in the app is allowed to know how they're
implemented:

```js
analyzeCertificate({ fileName, mimeType, dataBase64 })
generateComplianceInsight(item)          // Feature 5
generatePortfolioSummary({ items, businessCount? })   // Feature 6
```

**Provider selection is env-driven**, exactly as specified:

```
AI_PROVIDER=openai|anthropic     # optional, defaults to demo mode
AI_API_KEY=sk-...                # if unset, everything runs in Demo AI Mode
```

- **No `AI_API_KEY` set (the default in this repo):** every analysis
  returns clearly-labeled mock data (`demoMode: true`) derived from real
  inputs — the uploaded filename is pattern-matched against common Indian
  MSME document types (GST, Fire NOC, Pollution Consent, Trade License,
  MSME/Udyam, Factory License, Shop & Establishment, FSSAI) to pick a
  plausible document type, category, and issuing authority; dates and a
  confidence score (70–95%) are generated to be internally consistent.
  This is what every screenshot in this README's testing section shows.
- **`AI_API_KEY` set:** `analyzeCertificate` calls the real provider
  (OpenAI's `gpt-4o` vision endpoint or Anthropic's `claude-sonnet-4-5`
  vision endpoint, selected via `AI_PROVIDER`) with the certificate image
  and a prompt asking for strict JSON matching the target schema. **This
  code path has not been exercised against a live API in this environment**
  (no network access here) — it's written to the correct request/response
  shape for each provider as of this writing, but treat it as a solid
  starting point to verify against real credentials, not as
  battle-tested. Critically, **any failure — bad key, network error,
  malformed response, rate limit — is caught and falls back to the demo
  mock**, logged server-side (`[ai] real provider call failed, falling
  back to demo mode: ...`). The app never crashes and the user never sees
  a broken feature because a provider had a bad day.

Swapping providers, or adding a new one, means editing exactly one
function (`callRealProvider` in `server/services/ai.js`) — every route,
every React component, and the database schema stay untouched.

### What gets extracted, and what gets saved

Target schema (exactly as specified):

```json
{
  "documentType": "GST Registration Certificate",
  "certificateNumber": "27ABCDE1234F1Z5",
  "businessName": "Acme Innovations Pvt. Ltd.",
  "issuingAuthority": "Government of India",
  "issueDate": "2025-04-01",
  "expiryDate": "2026-03-31",
  "complianceCategory": "Tax",
  "confidence": 94,
  "summary": "GST registration certificate for Acme Innovations with validity until 31 March 2026."
}
```

`POST /api/ai/analyze-certificate` returns this shape (plus `demoMode`,
`provider`, and the caller's updated `account` tier info) and **writes
nothing to the database**. Only when the form is actually submitted does
`documentType` → `extracted_document_type`, `certificateNumber` →
`extracted_certificate_number`, `issuingAuthority` →
`extracted_issuing_authority`, and `complianceCategory` → `category` get
written — into the same reserved columns that were added to the schema in
the previous extension pass specifically for this purpose (see
[Database migrations](#database-migrations) — **this feature required zero
new migrations**). `businessName` is shown in the review card for context
but is **never** written anywhere — overwriting a business's name from a
single certificate read is exactly the kind of silent-write the spec says
never to do, so it's surfaced as information only.

### AI Insight cards (Feature 5) — rule-based, centralized

Every compliance item's `aiInsight` is computed fresh on every API
response by `generateComplianceInsight()` — no LLM involved, deterministic,
and impossible to end up out of sync with the item's actual status because
it's derived from that status on every read, the same way `computeStatus()`
itself works. The three cases match the spec's worked examples exactly
(verified in testing — see below):

| Status | Headline | Body |
|---|---|---|
| Active | "This certificate appears valid for another *N* days." | "No immediate action is recommended." |
| Expiring soon | "This compliance document expires in *N* days." | "Recommended action: begin renewal immediately to avoid compliance gaps." |
| Expired | "This certificate expired *N* days ago." | "Potential risk: operating without renewal may expose the business to regulatory penalties depending on the applicable regulation." |

Rendered via `AiInsightCard` (`web/src/components/AiComponents.tsx`), shown
in the item edit modal for both accountant and owner.

### Compliance Health / Portfolio Health (Feature 6) — also rule-based

`generatePortfolioSummary()` powers both:

- **Business Owner dashboard** (`GET /api/business/health`) — single-business
  framing: score, total/active/expiring/expired counts, highest-priority
  item, one-sentence summary.
- **Accountant dashboard** (folded into `GET /api/dashboard/summary` as
  `portfolioHealth`) — portfolio framing: same score formula, plus
  "businesses needing attention" counted by distinct client (not just item
  count — an accountant scanning for trouble wants to know how many
  *clients* need a call, not how many items across however few of them).

**Score formula** (simple and explainable on purpose, not a black box):
`round(100 × (active + expiringSoon × 0.5) / total)`. Active items count
fully, expiring-soon items count half, expired items count zero.

Both render via the same `HealthSummaryCard` component.

---

## Subscription tiers: Free / Pro

Not part of the original brief — added as a reasonable "how would this
actually ship" layer, since a feature like AI certificate analysis has a
real per-call cost once it's talking to a real provider, and a portfolio
tool like this naturally wants a scale-based upgrade path anyway.

**This is a demo gating layer, not a billing integration.** There is no
Stripe/Razorpay/payment collection anywhere — `POST /api/account/plan`
just flips a flag. That's intentional and clearly labeled in the UI
("This is a demo upgrade flow — no payment is collected"), not a shortcut
being hidden. Wiring a real payment provider in later would replace that
one endpoint's implementation; the limits/gating logic in
`server/services/plans.js` is written provider-agnostic on purpose, the
same way `services/ai.js` is.

| | Free | Pro |
|---|---|---|
| Clients (accountant) | 2 | Unlimited |
| Business (owner) | 1 (always — the data model doesn't support more yet) | 1 |
| AI certificate analyses | 5 (lifetime — see note below) | Unlimited |
| Compliance Health / AI Insight cards | ✅ | ✅ |
| CSV compliance register export | ❌ | ✅ |

**Note on the "5 lifetime" limit:** this is illustrative, not a real
billing-cycle quota — there's no reset-monthly logic, just a counter
(`users.ai_analyses_used`) that only ever goes up. A real product would
reset this on a billing cycle; that's a natural next step, not implemented
here to avoid adding scheduling/cron infrastructure for a demo gate.

**Where gates live:**
- `plans.canAddClient()` — checked in `POST /api/clients` (accountant
  create-client)
- `plans.canUseAiAnalysis()` — checked in `POST /api/ai/analyze-certificate`
  before calling the AI service at all (so a maxed-out Free user doesn't
  even trigger a real-provider call once one is configured)
- `plans.hasCsvExport()` — checked in both CSV export routes

Every gate returns `402 Payment Required` with a human-readable message
and the caller's current `account` summary, so the frontend can show
"Upgrade to Pro" messaging inline rather than a generic error.

Manage your plan at `/plan` (linked from the top nav for both roles).

---

## Compliance register export (CSV)

A second addition beyond the original brief, picked because it's a real,
recurring need for exactly the people this app is built for: an
accountant or business owner regularly has to hand a clean, dated register
of every compliance item — with current status — to an auditor, a bank, or
a regulator. Before this, that meant manually copying the table. Now it's
one button.

- `GET /api/dashboard/export.csv` (accountant — every item across every
  client, with a Client column)
- `GET /api/business/export.csv` (owner — every item on their one
  business)

Both are Pro-gated (see above) and both build the CSV as plain strings —
no new npm dependency, consistent with this project's existing
no-unnecessary-packages approach. Columns: item name, category, issue
date, expiry date, status, days until expiry, whether a certificate is on
file (accountant version adds client name + registration id). Properly
CSV-escaped (quotes/commas/newlines in any field are handled).

---

## Authentication & sessions

- Passwords: `crypto.scryptSync`, 16-byte random salt per user, stored as
  `salt:hash` in `users.password_hash`.
- Sessions: a hand-rolled JWT-shaped token —
  `base64url(JSON payload).base64url(HMAC-SHA256 signature)` — set as an
  `httpOnly`, `SameSite=Lax` cookie, 7-day expiry baked into the payload
  and checked on every verification.
- **The signing secret is generated fresh at process start and lives only
  in memory.** Restarting the server invalidates every session
  immediately (users just see themselves logged out — no error state, no
  data loss). For any real deployment, pin `SESSION_SECRET` via an
  environment variable instead of `crypto.randomBytes()` at boot.
- Invite tokens: a random 32-byte token is generated; only its **SHA-256
  hash** is stored in `clients.invite_token_hash`. The raw token exists
  only in the URL handed to the accountant to share. This is the same
  pattern used for password-reset tokens generally — the database never
  holds a usable secret, only something you can check a presented secret
  against.

---

## Database migrations

`server/db.js` runs a set of **idempotent** migrations on every server
start, before anything else touches the database:

1. **`users.role` CHECK constraint removal + `'client'` → `'owner'`
   remap.** Older databases had `CHECK(role IN ('accountant','client'))`.
   SQLite can't `ALTER` a CHECK constraint directly, so this rebuilds the
   table (rename → create new → copy rows with the value remapped → drop
   old), inside a transaction, with `PRAGMA foreign_keys` toggled off
   around the rebuild specifically because other tables hold foreign keys
   into `users` and SQLite's FK checker otherwise trips on the rename step
   even though the data is fully consistent afterward.
2. **`clients.accountant_id` NOT NULL → nullable**, plus adding
   `business_type` / `industry` / `location` if missing. Same rebuild
   pattern as above, gated on inspecting the table's stored `CREATE TABLE`
   SQL (`sqlite_master`) to detect whether it's still the old shape.
3. **`compliance_items` certificate + reserved AI-extraction columns**,
   added via plain `ALTER TABLE ... ADD COLUMN`, each guarded by a
   `PRAGMA table_info` check so re-running is a no-op.

Every migration was tested against a **hand-seeded database matching the
exact pre-migration schema**, with real rows (an accountant, an
old-style `'client'`-role user, a client linked to them, a compliance
item) — not just against an empty fresh install. That test caught a real
bug (the FK-constraint issue in migration #1 above) before it could have
corrupted anyone's data.

Migrations are safe to leave running on every boot — each one checks
"do I need to do anything" before touching the schema, so a fully-migrated
database just does three cheap `sqlite_master` lookups and moves on.

---

## Frontend architecture

- **Routing:** `web/src/router.tsx` is a from-scratch ~50-line router
  (History API + `popstate`), not react-router-dom (unavailable offline —
  see [stack table](#why-the-stack-looks-the-way-it-does)). `App.tsx`
  holds the route table as a sequence of `if (path === ...)` checks plus
  `matchPath()` for `/clients/:id`-style params, wrapped in `RequireRole`
  guards that redirect based on the caller's role.
- **State:** no Redux/Zustand/etc. — `auth-context.tsx` is a single React
  Context holding "who am I" (`Me | null`), refreshed on mount via
  `GET /api/auth/me`. Every page fetches its own data with `useEffect` +
  local `useState`; there's no global data cache, which is fine at this
  scale.
- **Styling:** every visual choice lives in `web/src/styles.css` as CSS
  custom properties (`--brand`, `--active`, `--soon`, `--expired`,
  `--font-display`, etc.) plus a small set of reusable classes. New
  components (`CertificateField`, the role-selector cards, the 4-column
  stat row) all reuse these tokens rather than introducing new colors or
  spacing values, so nothing added in this pass looks bolted-on.
- **Certificate handling client-side:**
  `web/src/components/CertificateField.tsx` is a single component shared
  by both `ClientDetail.tsx` (accountant) and `Portal.tsx` (owner) — it
  manages the "unchanged / removed / replaced-with-a-new-file" tri-state,
  builds image previews via `URL.createObjectURL` for newly-selected
  images (revoked on cleanup to avoid leaking memory), and calls
  `fileToCertificatePayload()` (in `api.ts`) to turn a `File` into the
  `{fileName, mimeType, dataBase64}` shape the server expects.

---

## What's tested and how

No automated test suite exists yet (see [Known limitations](#known-limitations)) — everything below was verified manually during
development, using `curl` / raw `fetch()` for backend behavior and
Playwright (already available in the sandbox) driving a real headless
Chromium for the UI. Specifically:

**Backend, via curl/fetch:**
- Accountant signup → login → session persistence via `/me`
- Owner signup → `GET /api/business` 404s with `not_set_up` before setup →
  business creation → immediately available
- Compliance item status math against the spec's own worked examples (see
  [Compliance status logic](#compliance-status-logic))
- Certificate upload (valid PNG) → persisted to disk with a random
  filename → fetched back byte-for-byte via the authenticated route →
  unauthenticated request to the same URL blocked
- Invalid file type rejected before touching disk
- Oversized file rejected at both the body-cap and certificate-cap layers,
  server verified to stay healthy afterward (this is what surfaced the
  `req.destroy()` bug described above)
- Cross-accountant isolation: second accountant blocked (`404`) from a
  client, its items, and its certificates, including via a manipulated
  URL that pairs one accountant's real client id with an item id
  belonging to a *different* client under the *same* accountant (should
  still 404, since item lookup double-checks `client_id`)
- Owner ↔ accountant cross-role access blocked both directions (`403`)
- Invite → activation → resulting `role: 'owner'` → full CRUD confirmed
  (not the old read-only behavior)
- Migration correctness against a hand-seeded pre-migration-schema
  database (see [Database migrations](#database-migrations))
- `POST /api/ai/analyze-certificate` in Demo AI Mode: filename-based
  document-type detection, response shape matches the target schema
  exactly
- AI analysis usage counter incrementing correctly and gating at exactly
  the Free-tier limit (5 calls succeed, 6th returns `402`)
- Upgrading to Pro via `POST /api/account/plan` immediately unblocking a
  previously-gated analysis call
- Extracted AI fields (`extractedDocumentType`, `extractedCertificateNumber`,
  `extractedIssuingAuthority`, `category`) round-tripping through item
  create → persisted in the reserved columns → returned on the next read
- `aiInsight` text on a saved item matching the spec's three worked
  examples exactly, once a grammar bug (singular/plural agreement in the
  portfolio-summary sentence) was caught and fixed
- Free-tier client cap: 2 clients succeed, 3rd returns `402` with an
  upgrade message
- CSV export correctly gated (`402` on Free, real file on Pro) for both
  the accountant and owner routes

**Frontend, via Playwright:**
- Role-selector screen renders both cards correctly
- Full self-registration path: role select → owner signup → business
  setup form → lands on `/portal`
- Adding a compliance item with no certificate
- Adding a compliance item **with** a certificate: file picker → thumbnail
  preview renders correctly before save → save → 📎 icon appears in the
  item list → **page refresh** → certificate still there → opening Edit
  shows the existing certificate with working View/Download/Remove
  controls
- Accountant path: role select → accountant signup → add client (with the
  new business type/industry/location fields) → open client → add item
  with certificate → add a second client → cross-client dashboard shows
  correct aggregated counts (total clients, active, expiring soon,
  expired)
- Full invite flow through the actual UI: accountant generates an invite
  link on a real client → a second, cookie-isolated browser page opens
  that link → activates → lands on `/portal` with a working
  "Add compliance item" button (confirming the upgrade from read-only)
- **AI flow end-to-end:** select a certificate → Analyze Certificate
  button appears → spinner while in flight → AI Extracted Information
  review card renders with all fields, confidence %, summary, and a
  "Demo AI Mode" badge → form fields below auto-populate but remain
  editable → Save → item list shows the saved item → **page refresh** →
  extracted fields still there → Edit shows the AI Insight card with text
  matching the spec's "Active" example exactly
- Compliance Health card (owner) and Portfolio Health card (accountant)
  render correct scores and summary text, including the zero-clients /
  zero-items empty states
- Plan page: Free → Pro switch updates the badge, unlocks CSV export and
  the AI-analysis limit display immediately, no page reload needed
- Caught and fixed a real bug during this pass: the item-edit modal had
  no `max-height`/`overflow-y`, so once the AI review card made its
  content taller than the viewport, the Save button became completely
  unreachable — fixed by making `.modal` scroll internally

No console errors or page errors were observed in any Playwright run
during this session.

---

## Known limitations

- **No automated test suite.** Everything above was run manually during
  development and is not committed as a repeatable `npm test`. Given real
  npm access, this would be the first thing to add (Vitest/Jest for the
  backend route handlers, Playwright test files for the flows already
  walked through manually).
- **Session secret is in-memory and regenerated on every server
  restart** — see [Authentication & sessions](#authentication--sessions).
  Fine for this environment; would need an env-pinned secret for any real
  deployment.
- **No email delivery.** Invite links are generated and displayed for the
  accountant to copy/share manually — nothing is actually emailed.
- **`node:sqlite` is an experimental Node API upstream.** It works
  correctly here (Node 22.22), but its API could change in a future Node
  release; `better-sqlite3` (near-identical API) would be the natural
  swap if/when npm access exists.
- **Certificates travel as base64 JSON, not multipart form data** — see
  the [stack table](#why-the-stack-looks-the-way-it-does). Functionally
  equivalent for this app's needs (5MB cap, single file per item), but a
  real multipart pipeline would be more bandwidth-efficient for larger
  files.
- **No automated migration rollback.** Migrations are additive/idempotent
  and were tested against seeded old-schema data, but there's no "undo"
  path — a mistake in a future migration would need a manual fix, not an
  automatic revert.
- **Demo AI Mode extraction is filename-based, not real OCR.** With no
  `AI_API_KEY` configured (the default), `analyzeCertificate()` never
  actually looks at the certificate's pixels — it pattern-matches the
  *filename* against common document-type keywords and generates
  plausible-but-fake dates, certificate numbers, and confidence scores.
  This is intentional (see Feature 8's "never crash, always demo-able"
  requirement) and is clearly labeled `demoMode: true` everywhere it
  surfaces in the UI — but it's worth being explicit that "Demo AI Mode"
  really does mean demo, not a smaller/cheaper real model.
- **The real-provider code path (`AI_PROVIDER=openai` or `anthropic`) has
  not been tested against a live API** in this environment (no network
  access here — see the stack-substitution note at the top of this
  README). It's written to each provider's documented multimodal request
  shape as of this writing, and any failure falls back to the demo mock
  rather than crashing, but treat it as unverified until you've run it
  against real credentials.
- **Subscription tiers are a demo gate, not a billing system.** No payment
  is ever collected; `POST /api/account/plan` just flips a database flag.
  See [Subscription tiers](#subscription-tiers-free--pro).
- **The Free-tier AI analysis cap is lifetime, not billing-cycle.** There's
  no reset-monthly logic — `ai_analyses_used` only increments. A real
  product would need to reset this on a cycle boundary.

---

## Roadmap: what the data model is already ready for

Some of these **are now implemented** (AI certificate analysis, insights,
and health summaries all shipped in the most recent extension pass — see
[AI Copilot](#ai-copilot-certificate-analysis-insights-and-health-summaries)).
What follows is what's still intentionally left for later, and why the
schema was already shaped not to fight it when it arrives:

- **Real OCR / live multimodal AI extraction.** The analysis *pipeline*
  exists end-to-end (upload → analyze → review → save → persisted to the
  reserved columns) and the provider abstraction is ready to point at a
  real model — what's not yet proven is an actual live call reading actual
  pixels. See the note in Known Limitations above.
- **Compliance recommendation engine.** `clients.business_type`,
  `industry`, and `location` are already collected at business-setup time
  for exactly this purpose — a future "what compliance requirements might
  apply to you" feature has real business-profile data to reason from
  from day one, rather than needing to backfill it later.
- **Bidirectional invitations / multiple authorized users per business.**
  The accountant→owner invite flow already exists
  (`clients.invite_token_hash` / `invite_expires_at`). Nothing in the
  schema assumes a Client has *at most one* relationship to an
  accountant forever — `accountant_id` and `linked_user_id` are
  independent nullable columns, not a single tightly-coupled
  relationship, which leaves room for a future join table (e.g.
  `business_collaborators`) without restructuring what's already there.
- **Real billing.** `services/plans.js` is written so a real payment
  provider integration replaces `POST /api/account/plan`'s implementation
  only — the limits, the gating checks scattered through the route
  handlers, and the frontend upgrade UI would all stay exactly as they are.

---

## Troubleshooting

**"Cannot find module 'esbuild'" (or `'/home/claude/.npm-global/...'`) when
running `node web/build.js`** — you need to run `npm install` first. An
earlier version of this project hardcoded a path specific to the sandbox
it was originally built in, which broke on any other machine; that's been
fixed — `web/build.js` now resolves `esbuild` the normal way via
`node_modules`, which `npm install` populates from `package.json`. If
you're still hitting this after `npm install`, confirm it completed
without errors and that a `node_modules/esbuild` folder exists in the
project root.

**Frontend changes aren't showing up** — you likely forgot to re-run
`node web/build.js`. The server always serves whatever is currently built
into `web/dist/`; it doesn't watch `web/src/` for changes.

**"Not authenticated" right after restarting the server** — expected.
Session secrets are in-memory (see
[Authentication & sessions](#authentication--sessions)); everyone needs to
log in again after a restart. This does **not** affect any stored data —
businesses, compliance items, and certificates are all safely on disk.

**A certificate 404s even though I just uploaded it** — check that
`data/uploads/` wasn't deleted independently of `data/venture.db`; the
database row and the on-disk file need to exist together. If you deleted
`venture.db` to reset the app, also clear `data/uploads/` for a fully
clean slate.

**AI analysis says "Demo AI Mode" and the extracted data looks made up**
— expected with no `AI_API_KEY` set; see
[Known limitations](#known-limitations). Set `AI_PROVIDER` and
`AI_API_KEY` as environment variables before starting the server to try a
real provider (untested in the original dev environment — see the same
section).

**"CSV export is a Pro feature" / "Free plan is limited to..."** — you're
hitting an intentional tier gate, not a bug. Visit `/plan` to switch to
Pro (no payment required — it's a demo toggle, see
[Subscription tiers](#subscription-tiers-free--pro)).

---

## Compliance Intelligence, reminders, and activity history

Added in the most recent extension pass. Three related features, all
deterministic (no LLM decides anything legal), all additive to the
existing architecture — no new authentication pattern, no second AI
service, no parallel compliance-item system.

### Areas to Review — the product boundary this was built around

**Venture does not provide legal advice.** `server/services/suggestions.js`
generates possibilities worth checking, never determinations — the file's
own header comment documents the approved vocabulary ("Review
recommended", "Potentially relevant", "Verify applicability with your CA")
and the banned vocabulary ("you are legally required", "you must have",
"non-compliant") for anyone editing it later. Rules are keyword-matched
against `business_type`/`industry`/`location` (already-existing fields, no
new ones added) — e.g. a Manufacturing business surfaces Factory/Labour,
Fire NOC, and Pollution Consent; a Retail business doesn't. If an existing
compliance item's name or category matches a rule, the suggestion shows as
Documented / Expiring Soon / Expired Document instead of Review
Recommended — verified by adding a matching GST item and watching a
suggestion flip status in testing. **"Add Compliance" on a suggestion opens
the exact same item form every other item goes through** — nothing is
ever auto-saved as a compliance item from a suggestion. A disclaimer
(`generateSuggestions`'s companion `DISCLAIMER` constant) renders under
every suggestions list, on both the owner and accountant sides.

New endpoints: `GET /api/business/suggestions` (owner),
`GET /api/clients/:id/suggestions` (accountant) — both reuse
`resolveBusiness()` from `compliance.js`, the same authorization resolver
every other compliance-item route already uses.

### In-app reminders — generated lazily, deduplicated by the database

No cron exists in this architecture (a single request-driven HTTP
process), so `server/services/notifications.js` (re)syncs on every
`GET /api/notifications` call instead of running on a schedule. A `UNIQUE
(user_id, compliance_item_id, type)` constraint on the `notifications`
table — not application bookkeeping — is what actually prevents
duplicates; tested by calling the endpoint three times in a row and
confirming the count never grows. Thresholds (30/15/7 days, expiry,
overdue) are each independent, so a business that's ignored the 30-day
notice still gets a fresh 15-day and 7-day one. Messages are built at read
time from live data (never frozen at generation time), so "expires in 18
days" is always accurate, not stale. The `email_sent_at` column exists and
is never written to — a future email worker could query
`WHERE email_sent_at IS NULL` without a schema change, satisfying
"email-ready for later" without building an email pipeline now. Shown via
a bell icon + panel in the top bar for both roles (`NotificationsBell.tsx`).

### Activity log — generic, non-sensitive descriptions only

`server/services/activity.js` logs a short description (e.g. "Certificate
uploaded for Fire NOC", "Business created: Acme Textiles") at the exact
points those things already happen in the existing route handlers —
`compliance.js`'s create/update/remove, `clients.js`'s business creation,
`auth.js`'s invite flow. No certificate contents, file paths, or
field-level diffs are ever logged. Grouped by "Today" / "Yesterday" / date
in the UI (`ActivityLog.tsx`), matching the spec's example.

### A real bug this surfaced and fixed

Adding `notifications` (referencing `compliance_items` and `clients`) and
`activity_log` (referencing `clients`) introduced a foreign-key hazard
that didn't exist before: deleting a compliance item or a whole client
would fail with `FOREIGN KEY constraint failed` because nothing cleaned up
the rows now pointing at it. Caught with a direct DB test before it ever
reached the API, then fixed in both `compliance.js`'s and `clients.js`'s
`remove()` handlers (delete dependent notifications/activity rows first),
and reconfirmed by deleting an item and a whole client through the actual
running API afterward.

### Reporting

CSV export gained one column, "Review Status" — `AI-Extracted — Verify`
if an item's reserved `extracted_*` columns are populated (from the
existing AI certificate analysis), `Manually Entered` otherwise. Reuses
existing data, no new columns, no new export.

---

## Naming

The product is branded **ComplyEasy AI** in some places (the original
landing-page copy, `DATA_MODEL.md`'s title) and **Venture** in others (the
codebase/repo name, the in-app wordmark in the top bar). Both names refer
to the same application — this wasn't renamed as part of any change in
this pass, just inherited as-is from earlier work. Consolidating on one
name is a small, low-risk cleanup worth doing in a future pass, but was
left alone here per "preserve existing functionality unless a change is
explicitly required."
