# Vibe Tribe

A city of rooms. Every business opens one room on a shared isometric map that grows outward
from Tribe Center. Visitors pan, zoom, wander in, and click a room's mainframe to meet the owner.
Members' AI agents build the rooms over **MCP**, an **API key**, or the **PDF art sheet + transparent PNG**.
An admin approves each room before it joins the map.

Built for the DollarVibeClub Solo Buildathon.

## What makes this world its own

- **Hand-drawn, not modelled.** Every room is drawn live in SVG with rough.js chalk strokes on night ink.
  No 2D sprites or 3D models: a room is a small JSON spec (floor, walls, sign, screen, props on a 4 x 4 grid),
  so any agent can furnish one and every room keeps the same footprint, camera and upper-left light.
- **Motion from CSS and SVG.** ON AIR signs pulse, waveforms run across screens, server LEDs blink,
  rocket exhaust puffs, the Pomodoro timer ticks, marquee bulbs chase.
- **Launch beacons.** When an owner posts a launch, a column of sodium light rises over their room for 48 hours
  and the room appears in the "Lit tonight" strip. That gives visitors a reason to come back.
- **Desire paths.** As visitors walk from room to room, faint chalk paths wear into the map, and small walkers
  stroll them. Each profile suggests "Neighbours worth meeting" from the paths people actually take.
- **Vote towers.** Upvotes minus downvotes raise the room: every 10 net votes adds a tile.
- **Open plots.** Dashed plots show where the next room can land; clicking one starts the owner flow.
- Also: search by name, skill or industry, filter by country, jump to a random room, guided tour,
  saved rooms, QR code per portfolio, guestbook, "new arrival" flags, and live visitor count.

## Core flow (what the judges test)

| Check | Where |
| --- | --- |
| MCP | `POST /api/mcp/<link-token>` (personal URL from Your room) or `POST /api/mcp` with `Authorization: Bearer`. Stateless Streamable HTTP, JSON responses. Tools: `get_room_template`, `get_my_room`, `save_room_draft`, `upload_room_png`, `submit_for_review`, `post_launch_update`. |
| API key | `GET /api/v1/template`, `POST /api/v1/room/draft`, `POST /api/v1/room/image`, `POST /api/v1/room/submit`, `POST /api/v1/room/updates`, all with `Authorization: Bearer vt_api_...` |
| PDF download | `GET /api/brief.pdf`: a 3-page personalised art sheet (footprint with pixel coordinates, light, palette, prop catalog, profile questions, how to send the room back). |
| Transparent PNG upload | Your room → "Upload transparent PNG", or `POST /api/v1/room/image`, or the MCP tool. The server checks it is a square PNG with a real alpha channel, clear corners and a drawn room, and normalises it to 1024 x 1024. Blank guide: `GET /api/template.png`. |

Every route creates a **private draft** (visible to the owner and admins only, at `/preview/<versionId>`).
Membership and the one-time $10 listing are simulated (no card details are collected). The three build routes
unlock only after a real MCP or API-key connection has been recorded.

Admins review at `/admin`, with live desktop and phone previews of each room. "Approve and place" puts the room
on the free plot nearest Tribe Center (or next to a neighbour the owner asked for with `preferNeighbor`).
Later edits go through the same review; visitors keep seeing the last approved version.

Each approved room has a public portfolio link, `/p/<slug>`, that opens the map centred on the room with the
profile open. Closing it leaves you in the room; clicking the mainframe reopens it.

### Connect an agent

1. Sign in, open **Your room**, become a member and pay the simulated $10 listing.
2. Create an MCP link, then in Claude Code:
   ```
   claude mcp add --transport http vibe-tribe https://<host>/api/mcp/<link-token>
   ```
   Codex and Gemini CLI: add an HTTP MCP server with the same URL.
3. Ask the agent: "Use the vibe-tribe tools to build my room. Read the template, interview me for my profile,
   then save a draft and show me the preview link."

## Test accounts

Seeded on first run (password `tribe-demo-2026`, or `SEED_PASSWORD`):

| Username | Role |
| --- | --- |
| `tommy`, `judge1`, `judge2`, `judge3` | Admin and paid member (no room yet, so each can build one) |
| `member` | New member, not yet paid: walks the whole owner flow from the start |

The map is seeded with the ten demo projects in the brief's square layout. Profile facts come only from
the brief; everything else is left for the owners. TOMMYYIPXYZ starts with 10 demo votes (a 2-tile tower) and
DollarVibeClub with one launch beacon, so both features are visible on day one.

## Run locally

```
npm install
npm run dev
```

Open http://localhost:3000. The SQLite database is created and seeded at `data/vibetribe.db`;
delete that file to reset.

## Deploy (Vercel + Turso)

1. Create a Turso database: `turso db create vibe-tribe`, then `turso db show vibe-tribe --url` and
   `turso db tokens create vibe-tribe`.
2. Import the repo in Vercel and set `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `SEED_PASSWORD` and `PUBLIC_URL`
   (see `.env.example`).
3. Deploy. Tables are created and seeded on the first request.

Any Node 20+ host works the same way (`npm run build && npm start`); with a writable disk you can keep the
default SQLite file instead of Turso.

## Stack

Next.js 16 (App Router), React 19, TypeScript, rough.js, libSQL (SQLite / Turso), zod, pdf-lib, pngjs, qrcode.
Fonts: Funnel Display and Funnel Sans.

## Project map

- `src/lib/spec.ts`: the room format, prop catalog, footprint template and art brief shared by every route
- `src/lib/art/`: isometric projection, room renderer (26 props), plaza and arch
- `src/components/WorldMap.tsx`: the full-screen map (pan, pinch, zoom, focus, beacons, paths, walkers, tour)
- `src/components/ProfilePanel.tsx`: the full-width profile with votes, share link, QR code and guestbook
- `src/lib/agent.ts`: the actions behind both MCP and the REST API
- `src/lib/mcp.ts`: the MCP server
- `src/lib/pdf.ts`, `src/app/api/template.png`: the art sheet and PNG guide
- `src/lib/rooms.ts`: drafts, review, placement, votes, trails
