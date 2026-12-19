# Which Voice? maze

A small Node + Express + Socket.IO game for the Purposeful Steps opening.

## Pages
| Page | Who | PIN |
|---|---|---|
| `/screen` | Laptop on the projector. Fogged maze, QR code, shouts and your gold guide messages | `SCREEN_PIN` |
| `/guide` | Your phone. Full map with the right route, gate countdown, Start, Reset, New maze, Mute crowd, direction buttons and a message box | `GUIDE_PIN` |
| `/volunteer` | Volunteer's phone. A big arrow pad, nothing else | `VOLUNTEER_PIN` |
| `/join` | Congregation, from the QR code. Shout buttons and a 40-character text box | none |

Each device asks for its PIN once and remembers it.

## How a round goes
1. Open `/screen`, `/guide` and `/volunteer` before the service. The screen shows the QR code (lobby).
2. The congregation scans and starts shouting. Their shouts float on the screen as bubbles, at most 10 at a time. When the screen is full, new shouts are skipped until a bubble fades, so a big crowd stays readable.
3. Press **Mulai** on the guide phone. The QR shrinks to the corner and the maze appears under fog.
4. The volunteer moves with the arrow pad while watching the screen. Fake voices pop up every few seconds in the same white bubbles as the crowd, pointing toward dead ends.
5. Your messages (typed or the quick buttons) appear in a gold bar with a 🎧 at the bottom of the screen.
6. The only route passes a locked gate. It opens after the volunteer waits next to it for 25 seconds. Stepping away restarts the wait. Only your phone shows the countdown.
7. Reaching the star shows "Sampai!" and the three reflection questions.

**Ulang** restarts the same maze. **Maze baru** makes a different one. The guide page shows the maze's seed. Put it in `MAZE_SEED` to keep a maze you like.

## Deploy on Render
1. Push this folder to a GitHub repository.
2. In Render: New > Web Service, pick the repository.
   - Runtime: Node
   - Build command: `npm install`
   - Start command: `npm start`
   - Instance type: Free
3. Under Environment, add `GUIDE_PIN`, `VOLUNTEER_PIN` and `SCREEN_PIN` (6 digits each is best).
4. Deploy, then open `https://<your-service>.onrender.com/screen`.

`render.yaml` is included if you prefer New > Blueprint.

On the free plan the service sleeps when nobody visits for a while, and the first visit can take about a minute to wake it. Open the screen a few minutes before you preach.

## Optional settings
| Variable | Default | |
|---|---|---|
| `GATE_SECONDS` | 25 | Gate wait |
| `MAZE_W`, `MAZE_H` | 12, 7 | Maze size in rooms. Smaller is quicker |
| `MAZE_SEED` | random | Keep the same maze every restart |
| `FAKE_VOICE_MS` | 4500 | Average gap between fake voices |
| `PUBLIC_URL` | from the request | Override the address in the QR code |

## Run locally
```
npm install
GUIDE_PIN=111111 VOLUNTEER_PIN=222222 SCREEN_PIN=333333 npm start
npm test
```
