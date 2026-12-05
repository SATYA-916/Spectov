# NEXUS Deployment Guide

This guide covers deploying NEXUS on free-tier infrastructure:
- **Database**: MongoDB Atlas (M0 Free Cluster)
- **Backend API**: Render (Free Web Service)
- **Frontend**: Vercel (Hobby Plan)

---

## 1. MongoDB Atlas Setup
1. Create a free M0 cluster at [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with read/write permissions.
3. Under **Network Access**, allow access from Render (`0.0.0.0/0` for dynamic free-tier outbound IPs).
4. Copy your connection string (`mongodb+srv://<user>:<password>@<cluster>.mongodb.net/nexus_webintentos?retryWrites=true&w=majority`).

---

## 2. Backend Deployment (Render)
1. Push this repository to GitHub.
2. In Render, create a **New Web Service** connected to your repository with **Root Directory** set to `backend`.
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/api/health`
3. Add Environment Variables in Render:
   - `NODE_ENV` = `production`
   - `PORT` = `10000`
   - `MONGODB_URI` = `<your-mongodb-atlas-uri>`
   - `JWT_SECRET` = `<random-32+-character-secret>`
   - `GEMINI_API_KEY` = `<your-google-gemini-api-key>` (optional; falls back transparently to Demo Intent Engine if blank)
   - `GEMINI_MODEL` = `gemini-2.5-flash`
   - `FRONTEND_URL` = `https://<your-vercel-app>.vercel.app`
4. Deploy. On first boot, `server.ts` automatically runs `ensureSeeded(false)` to populate the 100 customers, 100 products, 200 orders, and 1,000 transactions safely without duplicating records.
5. Optionally run a one-off manual reseed via Render Shell: `npm run seed`.

---

## 3. Frontend Deployment (Vercel)
1. In Vercel, import the repository with **Root Directory** set to `frontend`.
2. Framework preset: **Vite**.
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Add Environment Variable in Vercel:
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com/api`
4. `frontend/vercel.json` is preconfigured with SPA rewrites so direct route refreshes (`/studio`, `/results`, `/audit`, etc.) resolve cleanly.
5. Deploy and copy your Vercel domain back into Render's `FRONTEND_URL` variable.

---

## 4. Cold-Start Handling
Render free-tier instances sleep after 15 minutes of inactivity. The NEXUS frontend (`frontend/src/lib/api.ts`) automatically detects slow responses (> 2.5s) or transient wakeup network errors, displays a non-intrusive reconnecting banner in `AppShell.tsx`, and retries cleanly.
