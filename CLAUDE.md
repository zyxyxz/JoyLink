# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

JoyLink is a real-time wedding/event interactive platform with three synchronized surfaces: admin control panel, big screen display, and mobile H5 client. Built as a monorepo with Express + Socket.IO backend, SQLite persistence, and React (Vite) frontend. All interactive games (lightboard lottery, shake race, prize grid) run through Socket.IO event flows.

## Common Commands

### Development
```bash
npm run dev          # Start both server and client in watch mode
npm run build        # Build both server (TypeScript) and client (Vite)
npm start            # Run production server (requires build first)
npm run lint         # Lint client code
```

### Server-specific (from /server)
```bash
npm run dev          # Run server with tsx watch
npm run build        # Compile TypeScript to dist/
npm start            # Run compiled server from dist/
```

### Client-specific (from /client)
```bash
npm run dev          # Start Vite dev server on port 5173
npm run build        # Build client to dist/ (runs TypeScript check first)
npm run preview      # Preview production build
```

## Architecture

### Monorepo Structure
- `server/`: Express backend with Socket.IO hub at `src/socket/hub.ts`
- `client/`: React SPA with role-based routes (admin, screen, mobile)
- `data/`: SQLite database directory (created at runtime)
- `docs/`: Architecture documentation

### Key Backend Files
- `server/src/socket/hub.ts`: Central Socket.IO event orchestrator for all game modules (lightboard, race, prize grid, flows)
- `server/src/services/RuntimeStore.ts`: In-memory runtime state manager for active games
- `server/src/repositories/`: SQLite data access layer (Event, Participant, Prize, DrawLog)
- `server/src/types.ts`: Shared TypeScript types for configs and state

### Key Frontend Files
- `client/src/routes/admin/AdminEvent.tsx`: Admin control panel for triggering games
- `client/src/routes/screen/ScreenView.tsx`: Big screen display with animations
- `client/src/routes/mobile/MobileView.tsx`: Mobile H5 participant interface
- `client/src/types.ts`: Frontend type definitions (mirrors server types)

### Real-time Flow Pattern
1. Admin triggers module via Socket.IO event (e.g., `module:trigger`)
2. Server updates RuntimeStore, broadcasts state to all connected clients
3. Screen and mobile clients receive synchronized events (e.g., `lightboard:start`, `race:progress`)
4. Results persist to SQLite `draw_logs` table for audit trail

### Socket.IO Contract
All clients join room `event:{eventId}` with role: `admin | screen | mobile`. Key events:
- `event:state`: Full state broadcast on connect/change
- `module:trigger` (admin → server): Start/stop modules
- `lightboard:start/winner`, `race:start/progress/finish`, `prize:grid:start/reveal`: Game-specific broadcasts
- `flow:start/stop` (admin → server): Orchestrate multi-round interaction flows

### Game Modules
Three standalone modules + flow orchestrator:
1. **Lightboard**: Countdown → random participant selection
2. **Race**: Countdown → participants shake phones → first to target wins
3. **Prize Grid**: 9-grid prize selection by winner
4. **Flows**: Chains audience module (lightboard/race) + prize module (grid/fixed/random) for multi-round games

Each module has start/stop functions in `hub.ts` and uses timer registry for countdowns.

### Database Schema
- `events`: Event metadata + serialized `config_json` (LightboardConfig, RaceConfig, PrizeConfig, flows)
- `participants`: Guest info, light color, blessing, online status
- `prizes`: Prize definitions for extended features
- `draw_logs`: Audit log of all game results (module, winners, payload)

### Environment Variables
Backend (`.env`):
- `PORT`: Server port (default 4000)
- `SQLITE_PATH`: Database file path (default `./data/joylink.sqlite`)
- `CLIENT_ORIGIN`: CORS origin for frontend

Frontend (`client/.env`):
- `VITE_API_BASE`: Backend API URL
- `VITE_SOCKET_URL`: Socket.IO server URL

## Development Notes

### Testing Interactive Flows
- Use three browser windows: `/admin/event/:id`, `/screen/:id`, `/mobile/:id`
- Socket events can be monitored via browser DevTools Network tab (WS frames)
- RuntimeStore state is ephemeral (resets on server restart); use SQLite for persistent data

### Adding New Game Modules
1. Define config type in `server/src/types.ts` (add to `EventConfig`)
2. Implement start/stop functions in `server/src/socket/hub.ts`
3. Add Socket.IO event handlers (follow existing `module:trigger` pattern)
4. Update `RuntimeStore` to track module state
5. Emit broadcast events for screen/mobile clients
6. Create corresponding React components in client routes

### Flow System
Flows chain audience selection (lightboard/race) with prize distribution (grid/fixed/random) over multiple rounds. Runtime state in `FlowRuntime` type tracks:
- `currentRound/totalRounds`: Progress
- `status`: 'audience' → 'awaiting-prize' → 'revealing' → next round or 'completed'
- `remainingSlots`: For grid/random modes, filters out used prizes

Handle flow winner in `handleFlowWinner()` → `launchFlowPrize()` → `completeFlowRound()`.

### TypeScript Compilation
Server uses ES modules (`"type": "module"` in package.json), ensure imports use `.js` extension in TypeScript files (e.g., `import { foo } from './bar.js'`).

### Client Routing
All roles use same bundle; route determines UI:
- `/admin/event/:eventId`: Control panel with module triggers
- `/screen/:eventId`: Fullscreen display with animations
- `/mobile/:eventId`: Guest participation interface

Socket role determined by query param in connection handshake.