# NEXUS — WebIntentOS
**Your objective. Executed.**

> SpectoV National Hackathon 2026 | Track 2: Web Development | Problem Statement **SNH-WD-05: WebIntentOS**

NEXUS is an intent-native business operating platform that enables teams to operate a real business application through natural-language instructions. Rather than forcing users to manually navigate `Menu -> Page -> Search -> Filter -> Select -> Analyze -> Export`, NEXUS interprets user objectives, plans an approved workflow, validates Role-Based Access Control (RBAC) on the backend, executes parameterized MongoDB queries/mutations, verifies outcomes, dynamically adapts the UI to the task, and writes an immutable audit trail.

---

## Problem Statement & Proposed Solution

### The Problem
Traditional enterprise web applications organize functionality around static navigation trees and rigid CRUD screens. Accomplishing a simple business task requires memorizing where data lives, manually chaining filters, exporting spreadsheets, and switching tools to analyze or act.

### The NEXUS Solution
NEXUS places an AI-powered control plane over a full-stack business application:
1. **Understand Intent**: Google Gemini (with Zod schema validation and a clearly labeled deterministic demo fallback when `GEMINI_API_KEY` is omitted) converts natural language into a structured execution plan using only approved actions.
2. **Validate Permissions**: Backend RBAC enforces capabilities across `ANALYST`, `MANAGER`, and `ADMIN` roles before execution.
3. **Human-in-the-Loop Confirmation**: Sensitive mutations (e.g., `execute_refund`, `update_order_status`, `retry_payment`, `restock_product`) pause for explicit operator approval with full target context.
4. **Execute & Verify**: Parameterized Mongoose queries and mutations execute against MongoDB (with an offline `localStorage`-persisted fallback engine if the API is unreachable), followed by read-back verification.
5. **Interactive Operations & Dynamic UI Transformation**: The workspace reshapes itself into a task-specific dashboard (Payment Investigation, Product Comparison, Sales Report, Delayed Orders, Refund Receipt, or Interactive Results) with inline operational actions (`Retry`, `Restock +25`, `Ship`, `Deliver`) and direct **Data Explorer** CRUD (`+ New Order`, Record Inspector mutations).
6. **Audit Trail**: Every allowed, confirmed, rejected, clarification, cancelled, and failed operation is recorded in MongoDB and synced locally.

---

## Architecture

```mermaid
flowchart LR
  User[Operator / Judge] --> UI[React + Vite + Tailwind Frontend]
  UI -->|JWT + Natural Language| API[Express + TypeScript REST API]
  API --> AI[Gemini Intent Engine + Zod Validation]
  AI -->|Structured Plan| Planner[Workflow Planner & 14-Action Registry]
  Planner --> RBAC[Backend RBAC Guard]
  RBAC -->|Authorized| Exec[Workflow Executor & Verifier]
  RBAC -->|Denied| Audit[MongoDB AuditLog]
  Exec --> DB[(MongoDB Atlas / Mongoose)]
  Exec --> Audit
  Exec -->|Dynamic View + Data| UI
```

---

## Technology Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, React Router, TanStack Query, Recharts, Lucide React, jsPDF
- **Backend**: Node.js, Express.js, TypeScript, Zod, JWT (`jsonwebtoken`), `bcryptjs`, Helmet, Express Rate Limit
- **Database**: MongoDB Atlas & Mongoose (with `mongodb-memory-server` automatic local fallback when `MONGODB_URI=memory` or unset)
- **AI**: Google Gemini API (`@google/genai`) with structured JSON output & schema validation

---

## Synthetic Demo Dataset

On startup (or via `npm run seed`), NEXUS initializes an idempotent synthetic dataset for **Meridian Commerce India**:
- **100 Customers** (Enterprise, Mid-Market, SMB across Indian cities)
- **100 Products** across 5 enterprise categories
- **200 Orders** (`#1001`–`#1200`, including **Order `#1024`** ready for refund demonstration and delayed orders with SLA breach tracking)
- **1,000 Payment Transactions** (including today's failed payments across 5 failure reasons and high-value failures > ₹10,000)

*All records are synthetic demo data. No real payment gateways are connected.*

---

## Quick Start (Local Development)

### Prerequisites
- Node.js 20+ (`node -v`)
- Optional: MongoDB Atlas URI and Google Gemini API key (both have built-in local/demo modes if omitted for evaluation)

### Installation
```bash
npm install --prefix backend
npm install --prefix frontend
```

### Environment Configuration
Copy the example environment files (never commit `.env` files or API keys to GitHub):
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

In `backend/.env`:
```env
PORT=5000
NODE_ENV=development
MONGODB_URI=memory
JWT_SECRET=replace-with-strong-32-char-random-secret
GEMINI_API_KEY=<your-google-gemini-api-key>
GEMINI_MODEL=gemini-2.5-flash
FRONTEND_URL=http://localhost:5173
```

### Run Backend & Frontend
```bash
# Terminal 1 (Backend API + Auto-Seed)
npm --prefix backend run dev

# Terminal 2 (Frontend Vite Dev Server)
npm --prefix frontend run dev
```

Open `http://localhost:5173`.

### Run Verification Suites
```bash
# Backend + Gemini + MongoDB E2E suite
npm --prefix backend run test:e2e

# Frontend offline fallback & localStorage persistence checks
.\backend\node_modules\.bin\tsx.cmd frontend/tests/testOfflineFlow.ts
```

---

## Demo Login Credentials & Role Switcher

For immediate judging without registration, NEXUS auto-initializes a controlled **ANALYST** demo session on load and provides a **Demo Role Switcher** (`ANALYST` | `MANAGER` | `ADMIN`) in the top utility bar, as well as a standard email/password sign-in modal:

| Role | Email | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **ANALYST** | `analyst@nexus-demo.io` | `NexusDemo!2026` | Read data, investigate payments, compare products, generate/export reports. **Blocked** from refunds, payment retries, restocks, and order writes. |
| **MANAGER** | `manager@nexus-demo.io` | `NexusDemo!2026` | All Analyst capabilities + create orders, update order status, retry failed payments, restock inventory, and approve refunds. |
| **ADMIN** | `admin@nexus-demo.io` | `NexusDemo!2026` | Full workspace control including user role governance and demo dataset reset. |

---

## Required End-to-End Demonstrations

### Demo A — Payment Investigation
- **Prompt**: `"Investigate today's failed payments and generate a report showing the main failure reasons."`
- **Behavior**: Interprets intent -> validates permissions -> queries today's failed transactions in MongoDB -> groups by `failureReason` -> calculates failure rate & KPIs -> transforms UI into the **Payment Investigation Dashboard** with charts, filters, inline `Retry` actions, investigation summary, CSV export, and PDF download -> logs audit entry.

### Demo B — Product Comparison
- **Prompt**: `"Compare the three highest-revenue products."`
- **Behavior**: Aggregates product revenue and unit volume -> identifies top 3 SKUs -> transforms UI into the **Product Analytics Comparison** view with dual-axis Recharts comparison and margin table -> saves workflow history.

### Demo C — Unauthorized Refund & Approval Flow
- **Prompt**: `"Refund order #1024."`
- **As ANALYST**: Backend RBAC blocks `execute_refund`, displays a clear human explanation, shows Order `#1024` details safely, and logs a `REJECTED` audit record.
- **As MANAGER**: Retrieves Order `#1024` (Vikram Nair, ₹24,800), pauses at **Explicit Operator Confirmation**, executes the verified internal refund (`REF-1024-...`) after approval, verifies the updated `Refunded` state in MongoDB, and records a `CONFIRMED` + `VERIFIED` audit log.

---

## Three-Minute Hackathon Demo Script

- **0:00–0:20**: Introduce the friction of traditional SaaS navigation vs. NEXUS (*"Your objective. Executed."*), pointing out live MongoDB metrics on the Overview screen.
- **0:20–0:50**: Enter `"Investigate today's failed payments and generate a report showing the main failure reasons."` in the command bar.
- **0:50–1:20**: Walk through the 6-stage pipeline and readable workflow plan in **Intent Studio** (toggle *Technical Details* briefly to show Zod-validated JSON).
- **1:20–2:00**: Show the dynamically transformed **Payment Investigation** dashboard, filter by failure reason, and click **Export CSV** / **Download PDF**.
- **2:00–2:30**: Run `"Refund order #1024."` as **ANALYST** to demonstrate backend RBAC rejection and human-friendly feedback.
- **2:30–3:00**: Switch Demo Role to **MANAGER**, approve the explicit confirmation gate, verify the simulated refund receipt, and inspect the **Audit Trail** showing both `REJECTED` and `CONFIRMED` records.

---

## SNH-WD-05 Requirement Matrix

| Requirement | Implementation in NEXUS |
| :--- | :--- |
| Natural-language intent engine | `backend/src/ai/intentEngine.ts` + Zod schemas (`schemas.ts`) |
| Reusable action registry (14 actions) | `backend/src/workflow/actionRegistry.ts` |
| Dependency planner & execution verifier | `backend/src/workflow/planner.ts`, `executor.ts` |
| Backend RBAC across 3 roles | `backend/src/middleware/rbac.ts` + per-action checks |
| Dynamic UI transformation | `frontend/src/components/dashboard/DynamicDashboardRenderer.tsx` |
| Real MongoDB data & seeding | 7 Mongoose models + idempotent `seedService.ts` |
| CSV & PDF reporting | `reportingService.ts` + `pdfExport.ts` |
| Security & Audit Trail | JWT, `bcryptjs`, Helmet, Rate Limiting, `AuditLog` |
