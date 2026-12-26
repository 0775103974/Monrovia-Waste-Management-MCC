# Monrovia Clean City — Vercel deployment package

This project is a full-stack Node.js application with a static frontend and a Vercel serverless API.

## Deploy to Vercel

1. Extract this ZIP file.
2. Create a new GitHub repository (for example, `monrovia-clean-city`).
3. Upload the **contents** of this folder to the repository root. `package.json`, `vercel.json`, `api/`, `server/`, and `public/` must be at the top level (do not upload an extra enclosing folder).
4. In Vercel, select **Add New → Project**, import the GitHub repository, and keep the project root as the repository root.
5. Before deploying, open **Project Settings → Environment Variables** and add:
   - `ADMIN_PASSWORD` = a strong, unique administrator password (at least 16 characters recommended).
6. Deploy. Vercel detects `vercel.json`; no build command is required. The site is served from `public/`, and `/api/*` is routed to the serverless function in `api/index.js`.
7. Open the generated `https://...vercel.app` domain and test the landing page, `/api/health`, registration, and sign-in.

If you change environment variables, redeploy for them to take effect.

## Demo accounts

- Admin email: `admin@monroviacleancity.gov.lr`
- Admin password: the value you set for `ADMIN_PASSWORD` in Vercel.
- Citizen email: `john.flomo@example.com`
- Citizen password: `Citizen2026!`

The demo users and sample station data are seeded when a new database is initialized. Do not use demo credentials for a public production system.

## Important database limitation

The current application uses Node's built-in SQLite module (`node:sqlite`). Vercel serverless functions use temporary instance storage (`/tmp`); that storage is not a durable shared database. The app can be deployed as a public preview, but database changes may disappear when Vercel replaces or scales a function instance, and different instances may not see the same data.

**Before production use**, migrate the database to a persistent hosted database (for example, Turso/libSQL or PostgreSQL/Neon) and update the data-access layer. This is essential for reliable registration, sessions, reports, payment records, and admin changes. Payments in this project are simulated and are not live mobile-money/card processing.

## Local development

Requires Node.js 24.x. Run:

```bash
npm start
```

Then open `http://localhost:3000`. Local development uses `data/monrovia_clean_city.db` and the local demo admin password `AdminMCC2026!` unless `ADMIN_PASSWORD` is set.
