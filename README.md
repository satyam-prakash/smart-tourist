# Smart Tourist Safety & City Exploration Guide (SIH25002 + SIH25137)

Unified **100% JavaScript** capstone monorepo combining AI safety-aware trip planning, multi-tier geo-fencing, contextual risk scoring, multilingual voice assistance, offline SMS SOS fallback, and Zero-PII Blockchain Digital Tourist IDs.

## Monorepo Structure
- `infra/` — Docker Compose (`PostgreSQL 16 + PostGIS 3.4`) and schema seed (`init.sql`).
- `contracts/` — Solidity smart contract (`TouristSafetyRegistry.sol`), Hardhat node & tests.
- `services/api/` — Node.js Express + Socket.IO + PostGIS + AI Planner + Risk Engine + Swagger `/docs`.
- `apps/tourist-app/` — Mobile-first **React PWA** (port `5173`) for Tourists.
- `apps/authority-web/` — **React** Authority Incident Response & Verification Dashboard (port `5174`).
- `scripts/` — Spatial & trajectory simulator (`simulate_tourist.mjs`).

---

## Quick Start (Backend Lead + All 6 Teammates)

### 1. Start PostgreSQL + PostGIS
```bash
cd infra
docker compose up -d
```

### 2. (Optional) Start Local Blockchain & Deploy Contract
```bash
cd contracts
npm install
npm test
npx hardhat node
# In another terminal:
npm run deploy:local
```
*(Note: By default `MOCK_BLOCKCHAIN=true` in `services/api/.env.example`, so the API works immediately even without Hardhat running. Set `MOCK_BLOCKCHAIN=false` in `services/api/.env` to anchor real transactions on Hardhat.)*

### 3. Start Node.js API & Seed Demo Accounts
```bash
cd services/api
copy .env.example .env
npm install
npm run seed
npm run dev
```
- Swagger API Docs: `http://localhost:8000/docs`
- Demo Tourist: `tourist@demo.com` / `tourist123`
- Demo Authority: `authority@demo.com` / `authority123`

### 4. Start Tourist Mobile PWA (`apps/tourist-app`)
```bash
cd apps/tourist-app
npm install
npm run dev
```
Open `http://localhost:5173` (use Mobile Device Toolbar in Chrome DevTools, or connect an Android phone via USB and run `adb reverse tcp:5173 tcp:5173` + `adb reverse tcp:8000 tcp:8000` so GPS & PWA install work on `localhost` on the phone!).

### 5. Start Authority Dashboard (`apps/authority-web`)
```bash
cd apps/authority-web
npm install
npm run dev
```
Open `http://localhost:5174`.

### 6. Run Paper Micro-Benchmark & Trajectory Simulator
```bash
node scripts/simulate_tourist.mjs
```
