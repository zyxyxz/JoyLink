# JoyLink — Agent Brief (Requirements + Progress)

## Project Summary
- Multi-surface interactive show for weddings: Admin console, Big Screen, Mobile H5.
- Real-time audience participation and prize reveals; wedding-themed visuals.
- Stack: Node.js (Express + Socket.IO), SQLite (better-sqlite3), React + Vite.

## Core Requirements (Compressed)
- Three apps, one runtime:
  - Admin: create events, orchestrate steps/flows, control each game.
  - Screen: stage display follows admin and shows QR for joining.
  - Mobile H5: guests join, customize “lightboard” and play.
- Audience selection modules: lightboard lottery, shake-to-win race.
- Prize selection modules: fixed prize, nine-grid, random pool.
- Flow builder: compose steps (interaction, music, media); support ordering and per-step config.
- Realtime sync across all surfaces; WeChat H5 readiness (JS-SDK endpoint placeholder).
- Visuals: celebratory wedding theme; configurable colors/images.

## Current Architecture
- Backend
  - Express REST: events, participants, prizes, wechat/config placeholder.
  - Socket.IO: room per `event:{eventId}`; roles: admin/screen/mobile; broadcast state.
  - SQLite schema: `events`, `participants`, `prizes`, `draw_logs` (auto-migration in code).
  - Repositories: Event/Participant/Prize/DrawLog.
  - Runtime store: in-memory event stage + module data + flow runtime.
  - Modules:
    - Lightboard lottery: countdown, select winner, log & broadcast.
    - Shake race: countdown, progress, finish, log & broadcast.
    - Prize grid: start, pick, reveal; supports flow with remaining slots.
- Frontend
  - React + Vite, single SPA with routes:
    - Admin: `/admin`, `/admin/event/:eventId`
    - Screen: `/screen/:eventId`
    - Mobile: `/mobile/:eventId`
  - Shared socket hook `useEventSocket` with role + eventId.
  - Wedding theme styles applied; QR code display components.

## Implemented Features
- Backend
  - Event config with `flows` (step list). Steps supported in config:
    - `interaction` (audience module + prize module, rounds)
    - `music` (audioUrl, loop, duration)
    - `media` (image/video + optional bg music)
  - Flow runtime for `interaction` (lightboard || race + grid/fixed/random prizes) with auto round-advance.
  - Fixed bug: proper mapping from DB `config_json` -> `configJson` (camel) in EventRepository.
- Admin
  - Dashboard: create events and open event console.
  - Event console:
    - Realtime participants panel; control buttons for lightboard/race/grid.
    - Flow Builder: “+ 添加环节” modal supports 3 step types:
      - Interaction: choose lightboard/race; choose grid/fixed/random prizes; configure lists.
      - Music: configure audio link, loop, (optional) duration.
      - Media: image/video URLs, optional bg music, color, description.
    - Reorder steps (↑/↓), persist to event config.
    - Start interaction step → triggers flow start over socket (existing behavior for interaction steps).
- Screen/Mobile
  - Screen: adaptive displays for stage states; shows participants grid; prize stages; race scoreboard.
  - Mobile: join, customize lightboard, tap to progress race, pick prize in grid when winner.

## Known Fixes / Issues
- Fixed: `selectEvent` returned `undefined` `configJson` due to snake_case mapping; normalized in repository.
- Dev WebSocket: set client socket URL to `http://localhost:4000` in dev to avoid proxy WS hiccups.
- Admin modal UX: large JSX refactor completed; lint/build clean.
- TODO (see below): big-screen QR toggle + screen mode for music/media; step-level control surface.

## Dev / Run
- Dev
  - Server: `HOST=0.0.0.0 npm run dev --workspace server` (tsx watch)
  - Client: `npm run dev --workspace client -- --host 0.0.0.0`
  - Vite dev proxy for `/api` and `/socket.io` → `localhost:4000`.
- Build/Start
  - `npm run build` → `client/dist` + `server/dist`
  - `HOST=0.0.0.0 npm start` (Express serves SPA if built)
- Env
  - `.env`: `PORT`, `HOST`, `SQLITE_PATH`, `CLIENT_ORIGIN`, WeChat placeholders.

## Next Implementation (High Priority)
1. Step Control & Screen Mode
   - Socket events: `flow:step:enter`, `screen:set-mode` with payload { step summary, showQr }.
   - Backend APIs to `toggle QR` per event; store `showQr` in runtime; default true for interaction.
   - Screen handles new stages: `music-playing`, `media-playing` with simple players and optional bg audio.
2. Admin “Step Control” Page
   - Route: `/admin/event/:eventId/flow/:stepId`
   - Controls: Enter step → show participant count, toggle QR, Start interaction, Reveal prize, Next step.
3. Big Screen QR Block
   - Always compose `mobile join URL`: `${origin}/mobile/${eventId}`.
   - Add prominent QR overlay toggled via socket.
4. Mobile minor UX
   - Non-interaction steps: display passive message; block inputs.
5. WeChat H5 polish
   - Implement `/api/wechat/config` signature logic (env + cache), inject into mobile meta.

## Implementation Notes
- Flow steps in DB are normalized on read; legacy (audience+prize at top level) still supported.
- Interaction flow controls are compatible with existing lightboard/race/grid handlers.
- Reordering persists via `PATCH /api/events/:id` with new `flows`.

---
This file is the working memory for the agent. Keep it concise and update as features land.
