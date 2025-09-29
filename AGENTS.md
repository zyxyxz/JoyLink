# Repository Guidelines

## Project Structure & Module Organization
- Root monorepo with two workspaces:
  - `server/` – Node.js (Express + Socket.IO, TypeScript), SQLite via `better-sqlite3`.
  - `client/` – React + Vite (TypeScript) SPA for Admin, Screen, Mobile.
- Shared docs: `README.md`, `docs/`, `agent.md` (agent notes).
- Build output: `server/dist/`, `client/dist/`. Data: `data/joylink.sqlite`.

## Build, Test, and Development Commands
- Root
  - `npm run dev` – run server (tsx watch) and client (Vite) concurrently.
  - `npm run build` – build server and client.
  - `npm start` – start compiled server (serves client `dist/`).
- Workspaces
  - `npm run dev --workspace server` – API + Socket.IO on `:4000`.
  - `npm run dev --workspace client -- --host 0.0.0.0` – Vite dev on `:5173`.
  - `npm run lint --workspace client` – ESLint check.

## Coding Style & Naming Conventions
- TypeScript, strict mode; prefer explicit types over `any`.
- Naming: `camelCase` for vars/functions, `PascalCase` for types/components, `kebab-case` filenames.
- Keep patches minimal and focused; avoid unrelated refactors.
- Linting: ESLint (flat config in `client/eslint.config.js`). Run before PR.

## Testing Guidelines
- No formal test suite yet. Prefer adding small, focused tests colocated under `server/src/**/__tests__` or `client/src/**/__tests__` when introducing complex logic.
- Name tests after subject file (e.g., `Feature.spec.ts`). Keep units deterministic; avoid real network/DB when possible.

## Commit & Pull Request Guidelines
- Commits: concise imperative subject (e.g., "feat(server): add flow step API"). Group related changes.
- PRs must include:
  - Summary of change, scope, and rationale.
  - Screenshots/GIFs for UI changes.
  - Verification steps (build/run commands) and risk assessment.

## Security & Configuration Tips
- Env: see `.env.example`. Bind `HOST=0.0.0.0` for LAN access; set `SQLITE_PATH` for persistent data.
- CORS/Sockets: restrict `CLIENT_ORIGIN` in production.

## Architecture Overview (Quick)
- Real-time event bus via Socket.IO rooms `event:{eventId}`; roles: admin/screen/mobile.
- Flow steps: `interaction` (lightboard/race + prize), `music`, `media`; server orchestrates and broadcasts state to all clients.
