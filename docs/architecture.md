# JoyLink Architecture Overview

JoyLink delivers synchronized wedding-friendly interactive games across three surfaces: the admin control panel, the stage big screen, and audience mobile H5 clients. The system is implemented as a monorepo with a Node.js/Express backend, a SQLite persistence layer, and a React (Vite) front-end served as a single-page application with role-specific routes.

## High-Level Components

- **Server (Express + Socket.IO)**
  - Hosts REST APIs for event configuration, participant management, and game control.
  - Manages persistent state using SQLite via `better-sqlite3`.
  - Orchestrates real-time flows (audience selection games, prize selection) with Socket.IO namespaces scoped per event.
- **Client (React + Vite)**
  - Single build with role-aware routes: `/admin`, `/admin/event/:eventId`, `/screen/:eventId`, and `/mobile/:eventId`.
  - Shared state using Zustand; real-time updates via `socket.io-client`.
  - Distinct visual themes per role; H5 optimized styling with viewport units.
- **Assets & Styling**
  - Theming emphasises a joyful wedding aesthetic with gradient palettes, festive typography, and decorative particles.
  - Supports configurable imagery/colors defined on the event.

## Data Model (SQLite)

```
Table events {
  id TEXT PRIMARY KEY        // Nanoid of the event
  name TEXT                  // Display name (e.g., "Zoe & Ken Wedding")
  theme TEXT                 // Chosen theme key (e.g., "romance")
  config_json TEXT           // Serialized configuration (lightboard, race, prize grid)
  created_at TEXT            // ISO timestamp
}

Table participants {
  id TEXT PRIMARY KEY
  event_id TEXT REFERENCES events(id)
  display_name TEXT
  light_color TEXT
  blessing TEXT
  avatar_uri TEXT
  is_online INTEGER
  metadata_json TEXT
  created_at TEXT
}

Table prizes {
  id TEXT PRIMARY KEY
  event_id TEXT REFERENCES events(id)
  title TEXT
  description TEXT
  image_uri TEXT
  prize_type TEXT            // "fixed" | "grid"
  stock INTEGER              // Remaining quantity
  weight INTEGER             // For weighted draws
  metadata_json TEXT         // Grid position, etc.
  created_at TEXT
}

Table draw_logs {
  id TEXT PRIMARY KEY
  event_id TEXT REFERENCES events(id)
  module TEXT                // "lightboard" | "race" | "prize-grid" etc.
  payload_json TEXT          // Structured detail of winners/results
  created_at TEXT
}
```

## Socket.IO Contract

All clients join room `event:{eventId}`. Each connection declares a `role` (`admin`, `screen`, `mobile`). Server enforces role-specific permissions.

### Server → Client Events

- `event:state` — Broadcast canonical event state (participants, stage, timers, module configs).
- `participants:update` — Participant list changed (join/leave/update).
- `lightboard:start` — Begin lightboard shimmer; payload includes palette, cycle speed.
- `lightboard:winner` — Announces winning participant and celebratory message.
- `race:start` — Starts shake race; includes track length, countdown.
- `race:progress` — Emits array of participants progress for big screen.
- `race:finish` — Announces winner + ranking.
- `prize:grid:start` — Sends 3×3 grid definition and interactive instructions.
- `prize:grid:reveal` — Reveals selected prize to all surfaces.
- `toast` — Generic notification surface for admin feedback.

### Client → Server Events

- `event:config:update` (admin) — Applies configuration mutations (theme, modules).
- `module:trigger` (admin) — Start/stop modules with payload `{ module: 'lightboard'|'race'|'prize-grid', action: 'start'|'stop', options }`.
- `participant:join` (mobile) — Audience join handshake providing display name, color, blessing.
- `participant:update` (mobile) — Update their lightboard color/blessing.
- `race:shake` (mobile) — Race progress increment (debounced to prevent flooding).
- `prize:grid:pick` (winner) — Selected grid index.

## Module Logic Summary

### Lightboard Lottery
1. Admin triggers `module:trigger` with `module='lightboard'`.
2. Server broadcasts `lightboard:start`, toggles shimmer animation on screen/mobile.
3. After countdown (configurable), server randomly selects a participant weighted by `is_online` and optional `weight` overrides.
4. Broadcast `lightboard:winner`; update participant `is_winner` in SQLite; append `draw_logs` entry.

### Shake-to-Win Race
1. Admin starts race specifying `durationSeconds` or `targetShakes`.
2. Server resets race state and emits `race:start` with countdown.
3. Mobile clients emit `race:shake` events. Server aggregates; per-event debouncing to 50ms ensures fairness.
4. Server periodically emits `race:progress` to render lanes on big screen.
5. First participant to reach target triggers `race:finish`; others receive final ranking.

### Prize Selection
- **Fixed Prize**: Admin prelinks prize -> winner; server decrements stock and broadcasts `prize:grid:reveal` with `mode='fixed'`.
- **Nine-Grid**: Admin configures 3×3 prize entries (title, subtitle, image). Winner chooses cell on mobile; server reveals prize, optionally animating highlight on big screen.
- Additional modules can extend by adding new records in `prizes` and `config_json` definitions.

## H5 / WeChat Considerations

- H5 pages expose QR share metadata via HTML meta tags and provide placeholders to inject WeChat JS-SDK config.
- Server exposes `/api/wechat/config` returning signature bundle; implementation may be filled in per deployment.
- Mobile view avoids tall viewport jumps by using CSS `env(safe-area-inset-*)` and dynamic viewport units.

## Theming & Branding

- Global theme tokens: `--color-rose`, `--color-gold`, `--color-ivory`, `--color-berry`, `--color-midnight`.
- Decorative components: animated confetti canvas, light sweep overlays, soft glow buttons.
- Typography: Playfair Display for headlines, Inter for body text.

## Deployment Notes

- Build pipeline: `npm run build` generates backend `dist/` and front-end `dist/` bundles. Express serves static front-end assets for production (with fallback to SPA index).
- Environment variables sourced via `.env` (SQLite file path, socket origins, WeChat credentials).
- For high concurrency venues, consider migrating to PostgreSQL and enabling Redis-backed Socket.IO adapter.
