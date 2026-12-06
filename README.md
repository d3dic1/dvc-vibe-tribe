# Vibe Tribe

An archipelago of floating rooms above a sea of clouds at sunrise. Every business opens one island on a
shared map that grows outward from Tribe Center. Visitors pick a character, walk across rope bridges,
wander into rooms, and step up to a room's mainframe to meet the owner.
Members' AI agents build the rooms over **MCP**, an **API key**, or the **PDF art sheet + transparent PNG**.
An admin approves each room before it joins the map.

Built for the DollarVibeClub Solo Buildathon.

## What makes this world its own

- **A walkable 3D world, not a grid of cards.** Three.js (React Three Fiber) renders every island live.
  You walk as an animated character (WASD or click to walk on desktop, tap to walk on phones), cross bridges
  between neighbours, and open a profile by walking up to the glowing mainframe and pressing E, or clicking it.
- **Same footprint, camera and light for every room.** A room is a small JSON spec (floor, walls, sign,
  screen, motion, props on a 4 x 4 grid), so any agent can furnish one. Props map to real low-poly models.
  A PNG room stands on its island as a paper diorama lined up with the floor, and its painted mainframe opens the profile.
- **Vote towers.** Every 10 net votes lifts the island one tier, with lit windows in each tier, and its bridges slope to meet it.
- **Launch beacons.** When an owner posts a launch, a column of light rises over their island for 48 hours and the
  room appears in the "Launched this week" strip.
- **Other visitors, live.** A presence heartbeat shows everyone else walking the islands as their chosen character,
  with name tags. Villagers stroll between rooms so the map never feels empty.
- **Onboarding film.** A first-time visitor picks a character and enters a name, then a 45-second film flies the
  real map: sunrise title card, rising out of the cloud sea, through the Tribe Center arch, round a room, into a
  mainframe, up a vote tower, over an open plot, and then their own character sails in by airship. Letterbox, depth of field,
  film grain and captions built from the live rooms. Esc skips it; "Replay intro" in sound settings plays it again.
- **First person.** Press V (or the "First person" button) to see through your character's eyes: WASD to walk,
  A/D to strafe, drag or arrow keys to look, Q/E to turn 45 degrees. Scroll out or press V to step back.
- **A sky that follows your clock.** Sunrise, a clear midday, golden hour, dusk, then a starry night with a moon,
  lit windows, glowing plaza lamps and fireflies. The music moves to softer night chords and crickets come out.
  Pick a fixed time in sound settings if you prefer.
- **Weather made by the community.** Every upvote sends a burst of petals from that island, every launch fires a
  firework over it, and a quiet hour with no activity brings soft rain. Everyone on the map sees the same moments.
- **Island soundscapes.** Each room sounds like what's in it: café murmur and cups, typing, a studio beat through
  the wall, trickling water in the gardens. It fades in as you walk closer.
- **The landing page is the world.** A newcomer's first page is the live archipelago. Scrolling flies their character
  over it by airship, one stop per section: an island and its owner, an agent rebuilding an island, votes and notes
  arriving. At the last stop a boarding pass hangs from the gondola on two ropes. Pick a character (it changes in the
  gondola as you choose), visit as a guest or create an account right there, and the same airship sets you down on the
  plaza with no page load. `/?landing` shows it any time.
- **Agents at work, live.** Whenever an owner's AI agent calls Vibe Tribe (MCP or the REST API), a little builder bot
  flies to their island, taps away with a hammer and throws sparks, with a tag like "Claude is building a new draft".
  It packs up a minute after the last call. Only islands already on the map show it, and only the kind of work, never
  the draft.
- **Arrive by airship.** Every visitor to the plaza flies in: a little striped airship carries your character in over
  the cloud sea, docks by the fountain, and you hop off to a cheer before it hums away. It waits behind the loading
  screen and the character picker, so the whole flight is seen. Reduce Motion skips it.
- **Watch your agent build your room.** Open a draft preview and the room assembles itself: the walls grow, then each
  piece of furniture drops in with a pop, and the mainframe lands last with a chime. Keep the preview open while your
  agent works: every new draft it saves is picked up within a few seconds, and only what changed builds in.
- **The lantern bird.** In Find a room, say what you need in plain words ("someone to build my website"). A bird of
  lantern light lifts off from you, flies over the bridges to the three islands that fit best, saving the best for
  last, and leaves a glowing lantern with its rank over each. A card lists them to visit. Shift + Enter sends it.
- **Field guide.** After the intro, Wick, a small lantern bird, flies beside newcomers and teaches the world one
  step at a time: walking, islands and stamps, profiles, votes, notes, emotes, the lantern bird, courier quests,
  passport, photos, first person, the sky, and getting an island of your own. Each step ticks itself off when you do
  it, and "Show me" starts it for you. Wick also explains things the first time they happen: nightfall, rain, the
  whale, an island's real weather, opening hours, launch beams. On phones it shows just the next step.
- **Raising ceremony.** When an admin approves a new island, everyone on the map sees it rise out of the cloud sea,
  build itself piece by piece, and set off fireworks, with a card to go and say hello. Approved updates to an
  existing island rebuild in place.
- **Courier quests.** Owners post an ask from their studio ("a designer who knows Webflow"). A parcel with a gold
  mark floats over their island. Visitors pick it up, carry it (the lantern bird can suggest where) and hand it
  over on an island that fits. Both owners then find an introduction in their guestbook.
- **Constellations.** After dark a star hangs over every island. Faint lines join neighbours, and routes people
  actually walk between islands glow brighter the more they are walked.
- **Real weather over each island.** Islands whose profile gives a location show the weather there right now, as
  a little sky of their own: sun or moon by the owner's clock, cloud, drizzle, rain, snow, fog or a thunderstorm.
  The island card says it in words ("Belgium: 4° and cloudy right now"). From Open-Meteo, free and keyless.
- **Hot-air balloon travel.** Long trips are flown, not teleported: a striped balloon inflates around you, sails over
  the clouds and sets you down at the island.
- **Passport stamps.** Walk onto an island and it stamps your passport with its own inked emblem. Press P to see the
  book, with every island you've missed and a tap to fly there.
- **Emotes.** Keys 1 to 4 (or the smiley button) to wave, cheer, nod or sit, with a speech bubble. Other visitors see it.
- **Paper-plane notes.** Write a note to any island and it flies as a paper plane to the owner's mailbox, raising its
  flag. It lands in their guestbook, and everyone on the map sees the plane.
- **Photo mode.** Press C to frame a shot, add a miniature blur, stickers, an instant-camera, postcard or film frame
  and a caption, then save it as a PNG.
- **Open now.** Owners can give their opening hours with a time zone. Each island gets a small Open or Closed board,
  and the room card and profile say "Open now, until 5:30 PM" or "Back Monday at 9:00 AM" in the visitor's own time.
- **Trading cards.** Every island is a collectible card with its own render as the art. Taller islands give rarer
  cards with more foil, and launches are a launch edition. Collect from a profile, keep them in the passport, tilt
  them to catch the light, and save one as an image or share the island.
- **Cards of the moment.** The card you collect depends on the island's real sky right then: day, golden hour,
  night, rain, snow, storm, launch, rainbow or cloud whale, so there are nine to find per island. Each card carries
  real facts from the server: its serial number ("No. 3", the third card ever collected of that island), the edition
  (which approved version of the island it shows, marked Retired once the island changes) and the votes it had that
  day. Owners see who collected their card in Your room and can sign one or all of them with a short note; the
  collector sees a gold signature appear on the card. An owner's agent can write the card's special move and
  flavour text over MCP (`write_room_card`), as a private draft like any other change.
- **My tribe and card trades.** Pin up to five cards to your tribe; they sit on your passport cover like a hand
  of cards. Tap another visitor on the map to see their tribe, then ask for one of those cards in return for one of
  yours, or just give them a card. They get the offer at once and can take it or turn it down within a day. The
  card itself changes hands with its serial number, edition, signature and art, so a No. 1 stays a No. 1.
- **Owners' lanterns and the bell.** While an owner is on Vibe Tribe, a paper lantern floats over their island
  and their profile says so. Visitors can ring the bell; the owner gets a card on their map and can wave back,
  and the wave reaches that visitor wherever they are.
- **Coins, supporters and the community jar.** Visitors earn coins by exploring: 5 for each new stamp, 10 for each
  card, 3 for a first question on an island, 5 for each day they come back. They give them to islands from the
  profile's Support tab, with a note for the supporter wall, and a shower of gold falls over the island for
  everyone on the map. Owners thank supporters from Your room and the thank-you reaches them on the map. The
  passport's Coins page shows what you earned and where it went. Spare coins go in the jar at Tribe Center:
  at 100 sky lanterns rise over the map every evening, at 400 hot air balloons drift between the islands.
  Nothing is bought; coins only come from exploring.
- **Matchmaker bridges.** The map spots islands with something in common and draws a dashed arc between them
  with the reason ("both build with AI") when you look at one. Owners see their matches in Your room; when both
  say yes, it becomes a glowing gold bridge for everyone.
- **Island swap day.** Each day the map pairs the islands up, the same for every visitor. A signpost on each
  island points at its partner for the day, and the profile suggests the visit.
- **Launch countdowns.** Owners (or their agents, with `post_launch_update` and an `at` time) can schedule a
  launch up to 60 days ahead. The island shows a countdown and a rocket on its pad, visitors can tap Remind me,
  and at zero the rocket lifts off with fireworks. A reminder that went off while you were away greets you
  when you come back.
- **The talking mainframe.** Owners record up to 30 seconds in Your room (or upload a file). An admin listens
  and approves it in the review queue; then it plays when a visitor walks up to the mainframe, and the profile
  gets a play button.
- **Try it in the room.** A profile can carry a demo link: YouTube links play in place, other sites open in a
  frame, with a link out when a site doesn't allow frames.
- **Testimonials and paper birds.** Owners can add up to three real customer quotes. They show in the profile
  and fly as paper birds around the island you're looking at; tap one to read it. Islands without quotes fly
  their latest guestbook notes instead.
- **Island diaries.** Every island keeps a diary, written from its approved versions: the day it opened, what
  was added or moved with each change, and its launches.
- **Seasons.** Snow in winter, blossom in spring, drifting seeds in summer and falling leaves in autumn, by the
  real month (`?season=spring` to preview another).
- **Watching your agent build.** In the live preview, each new draft is narrated as it assembles: the floor, the
  walls, the pieces placed and cleared, the sign, then the profile.
- **Ask the island.** Visitors ask an owner a question from the profile. If the profile already says it (price,
  location, hours, how to reach them, skills, traction) the island answers at once, privately. Anything else waits
  for the owner, who answers in Your room, or for their agent over MCP (`list_visitor_questions`,
  `answer_visitor_question`); those answers go on the island's public Q&A board and a paper plane brings the
  answer back to the visitor if they're on the map.
- **Sleeping islands.** While an island is closed by its opening hours, its night lights stay off and little z's
  drift up over it.
- **Follow an island.** Press Follow on a profile. When that island launches, rebuilds or schedules a meetup, a
  paper plane flies to it and the news reaches you, wherever you are on the map. The passport lists who you follow.
- **Boosts.** Every launch in a profile's Updates has a Boost button, once per visitor. Each boost makes the
  island's launch beacon taller and wider on the map.
- **Jump to a random island.** The dice button in the bottom bar flies you to an island you haven't stamped yet
  (or any island once you have them all).
- **Meetups.** Owners schedule a meetup from Your room. Visitors say they're coming from the profile, a flag goes
  up on the island, and when it starts the flag turns red and island chat opens by itself for everyone standing there.
- **Island chat.** Stand on an island and a chat opens for everyone on it, with speech bubbles over each speaker.
  Lines last an hour; links are left out and floods are slowed down.
- **Polls.** Owners ask visitors a question with two to four answers. A small board stands on the island and the
  profile shows live results once you've voted (you can change your answer).
- **Collections.** Visitors make public lists of islands ("Tools for makers") from a profile's Add to collection.
  Each list has its own page at `/c/<slug>`, and Take the tour flies the map through it island by island.
- **Share and embed.** Share opens X, LinkedIn, WhatsApp, Facebook and the phone's share sheet, plus an iframe
  snippet. `/embed/<slug>` is a small island card any site can show, and every profile link carries its own
  generated preview image (`/p/<slug>/opengraph-image`) with the island drawn in the owner's colour.
- **Friends and messages.** Tap a visitor on the map to add them as a friend or say hello. A stranger can send
  one short hello a day; friends write freely. Messages land in the passport's Mail page as paper planes, and
  friends' name tags glow gold. Visitor ids are claimed on first use, so nobody can read another's mailbox.
- **Collaborators.** Owners make a one-time invite link (7 days) in Your room. A collaborator can build drafts
  and send them for review like the owner; only the owner invites or removes people, up to three.
- **Crews.** A private group of islands: start one in Your room and share its code. A coloured line joins the
  crew's islands on the map, and members share a notice board only they can see.
- **Featured work order.** Owners put their featured work in the order they want, in Your room.
- **Ghost trails.** Faint footprints show where people walked today, glowing softly after dark.
- **Island of the week.** The island with the most different visitors in the last seven days wears a gold crown,
  and a board at Tribe Center points to it.
- **Night market.** Owners can set one offer (a discount, a free trial). After dusk a little stall opens on
  their island with it, and the profile shows Tonight's offer.
- **Mood weather.** Owners set their mood in Your room: a sun for "open to chat", a purple cloud for "heads down,
  building", a moon for "away". It hangs over their island for 12 hours.
- **A storybook look.** One screen pass, written for this world (`Paint.tsx`), draws plum ink lines on every
  silhouette and crease, matching the sticker outlines of the interface, and tints shadows lavender and
  highlights peach. Soft ambient occlusion settles furniture into its corners, and over the whole map the top
  and bottom of the view soften like a tilt-shift photo, so the archipelago reads as a miniature.
- **Rooms light up at night.** After dusk, warm pools of light spread under each lamp, screens and servers
  throw a cool glow, and every mainframe washes the floor in its room's own brand colour.
- **Waterfalls and wind.** On about a third of the islands a spring breaks out of the cliff and pours into
  the cloud sea. A breeze with gusts runs through the world: trees, bushes and flowers lean with it, and the
  clouds drift faster when it blows.
- **Villagers with lives.** The people walking the islands sit on sofas and plaza benches, browse shelves and
  stalls, tend plants, read the mainframes, carry parcels from crates to shop counters, and arrange to meet a
  friend on the plaza for a chat. Every spot comes from the rooms themselves, so a new room gives them new things to do.
- **Light and sky.** The islands and the cloud whale cast soft shadows on the cloud sea. Low sun throws shafts of
  light through the air at dawn and golden hour. When rain clears in daylight a rainbow rises out of the clouds;
  on clear nights an aurora rolls across the cloud tops and the odd shooting star falls past the islands.
- **Smooth on any device.** Quality steps down by itself if the frame rate sags (first ambient occlusion and
  tilt-shift, then every screen effect) and back up when there is headroom, without mistaking a background tab
  for a slow device.
- **The cloud whale.** Every few minutes a whale made of cloud rises out of the sea at the far edge of the islands,
  blows a spout, sings, and sinks again. If you have been idle on the map, the view turns gently to show it.
- **Judge link.** Open `/?demo` to skip the intro and see the world at night: the whale, fireworks, petals and a
  paper plane, then the guided tour of every island. It doesn't change the visitor's saved settings.
- **Sound.** Kenney CC0 footsteps (grass and wood), UI and book sounds, plus a generative sunrise score
  (pads, a music box and wind) synthesised live with Web Audio. Separate music and effects volume sliders
  are saved on the device, so they hold across refreshes.
- **Motion.** Clouds drift under the islands, gulls circle, screens tick, ON AIR lights blink, signal rings pulse,
  steam rises and orbiting sparks circle rooms. Reduced-motion settings are respected.
- Also: hover lifts an island and names it, search by name, skill or industry, filter by country, guided tour,
  open plots you can click to start your own room, saved rooms, QR code per portfolio, guestbook,
  "new arrival" flags, a postcard snapshot of the island on every profile, and live visitor count.

## Core flow (what the judges test)

| Check | Where |
| --- | --- |
| MCP | `POST /api/mcp/<link-token>` (personal URL from Your room) or `POST /api/mcp` with `Authorization: Bearer`. Stateless Streamable HTTP, JSON responses. Tools: `get_room_template`, `get_my_room`, `save_room_draft`, `upload_room_png`, `submit_for_review`, `post_launch_update`, `write_room_card`, `list_visitor_questions`, `answer_visitor_question`. |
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

Next.js 16 (App Router), React 19, TypeScript, three.js with React Three Fiber, drei and postprocessing (with N8AO), libSQL (SQLite / Turso),
zod, pdf-lib, pngjs, qrcode. Fonts: Shantell Sans and Funnel Sans.

## Credits

Characters from the Ultimate Animated Character Pack by Quaternius (quaternius.com), CC0, with skin tones
added in the browser. Models and sound effects by Kenney (kenney.nl), CC0: Furniture Kit, Nature Kit, Mini Shop,
City Kit Commercial, RPG Audio, Interface Sounds, Impact Sounds and Music Jingles. Licence files are in
`public/assets/licenses/`. The background music is generated in the browser.

## Project map

- `src/lib/quests.ts`: courier quests (asks, deliveries, the introductions they leave)
- `src/lib/weather.ts` and `src/app/api/weather`: real weather per island, cached for 20 minutes
- `src/components/FieldGuide.tsx`: the field guide steps, first-time tips and progress
- `src/lib/match.ts`: plain-words matching of a visitor's need to islands, for the lantern bird
- `src/lib/spec.ts`: the room format, prop catalog, footprint template and art brief shared by every route
- `src/components/world/`: the 3D world: `layout.ts` (grid, bridges, walkable ground, pathfinding),
  `Scene.tsx` (camera, player, input, visitors, villagers), `Island.tsx` (rooms, mainframe, signs, PNG dioramas),
  `Plaza.tsx` (Tribe Center, bridges, open plots), `cinematic.ts` (the onboarding film shots),
  `Atmosphere.tsx` (day and night, stars, fireflies, lamps, rain), `Moments.tsx` (balloon, petals, fireworks,
  paper planes, mailboxes), `Whale.tsx` (the cloud whale), `Paint.tsx` (the ink and painted-light screen pass),
  `NightLights.tsx` (room light pools after dusk), `Waterfall.tsx`, `SeaShadow.tsx` (island and whale shadows, aurora light on the clouds),
  `SunRays.tsx`, `SkyEvents.tsx` (rainbow, aurora, shooting stars), `villagerLife.ts` (what villagers can do), `fx.ts` (the event bus for shared moments and the wind), `Sky.tsx`,
  `Blimp.tsx` (the arrival airship), `landing.ts` (the landing page's route, shared with the scene), `AgentBots.tsx` (agents at work), `LanternBird.tsx`, `GuideBird.tsx` (Wick), `Courier.tsx` (quest parcels),
  `IslandWeather.tsx`, `Constellations.tsx`, `Props.tsx`, `Avatar.tsx`, `audio.ts`
- `src/components/Landing.tsx`: the landing page's scroll sections and the boarding pass
- `src/components/WorldMap.tsx`: the screen chrome over the world (room card, search, tour, character picker, profile)
- `src/components/WorldExtras.tsx`: passport and stamps, paper-plane note composer, emote tray, photo mode
- `src/components/TradingCard.tsx`: collectible island cards, the flip reveal and the PNG export
- `src/lib/cards.ts`: card collects, serials, editions and signatures
- `src/lib/trades.ts`, `src/components/TradeUI.tsx`: tribe pins and card trades between visitors
- `src/lib/alive.ts`: diaries, spoken intros, owners online and the bell, coins, the jar, matchmaker bridges
- `src/components/IslandLife.tsx`, `CommunityJar.tsx`, `StudioLife.tsx`, `world/Alive.tsx`: their screens and 3D pieces
- `src/lib/swap.ts`: the daily swap-day pairing
- `src/lib/social.ts`: follows, boosts, meetups, chat, polls, collections, friends, messages, collaborators,
  crews, island of the week, footprints, night market and moods; `src/components/SocialLife.tsx`,
  `StudioSocial.tsx` and `world/SocialLayers.tsx` are their screens and 3D pieces; `IslandArt.tsx` draws the
  island for share images and embeds
- `src/lib/questions.ts`: Ask the island, instant profile answers and the Q&A board
- `src/lib/hours.ts`: opening hours in the owner's time zone, labelled in the visitor's
- `src/components/ProfilePanel.tsx`: the full-width profile with votes, share link, QR code and guestbook
- `src/lib/agent.ts`: the actions behind both MCP and the REST API
- `src/lib/mcp.ts`: the MCP server
- `src/lib/pdf.ts`, `src/app/api/template.png`: the art sheet and PNG guide
- `src/lib/rooms.ts`: drafts, review, placement, votes, trails
