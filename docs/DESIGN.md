# Corner Pocket v5: build contract

Corner Pocket is an original pool game by Breakroom Arcade. Theme: **an after-hours pool club hidden inside an office building.**
You start in the Break Room at 25 coins a seat and work your way up to The Corner Office at 5 billion.
Genre mechanics (coins, gems, levels, cues, leagues) are fair game. **Never copy a specific existing game**: no other game's names, art, layout, city names or look.
No real money anywhere: coins and gems are earned, never sold. No purchase or payment UI.

Look (v5, asked for by the owner: modern, bright gradients, nothing that looks old): dusk over the city as the office empties. Night-indigo glass panels, one hot horizon gradient (amber, coral, magenta) for the thing to press, and one colour for each way to play: violet tournaments, aqua friends, green free play, orange free rewards. Gold means coins, mint means gems and aim. All tokens live at the top of `shell.css`.
Type: one variable family, Archivo (Google Fonts, linked in `index.html`), stretched wide for names and titles, normal for reading.

**Always sideways.** The game is played the way you hold a phone for a film. `view.js` draws the whole page a quarter turn round on a touch screen held upright, so it works with rotation locked. Consequences:
* Never use `window.innerWidth`, `clientX` or `getBoundingClientRect` for layout or input. Use `CPView.w/h`, `CPView.pt(event)` and `CPView.rect(element)`.
* Styles use container queries on `stage` (the body) with `cqw`/`cqh`, never viewport media queries or `vw`/`vh`. Safe areas are `--st --sr --sb --sl`.
* Anything fixed to the screen is `position: absolute` inside the body.
* While the page is turned, `view.js` does finger scrolling. A control that handles its own dragging must be in the list there.
* `CPView.up(reason, true)` stands the page upright: signing in, typing, and the Home Screen instructions.

Plain ES5-friendly JS, no build step, no external assets. British English. No em dashes in user-facing copy. Works at 1280x800, 1440x900, 1920x1080 and on phones both ways up.

## Files and owners (do not edit files you do not own; report problems instead)
| Path | Owner | Global |
|---|---|---|
| `games/corner-pocket/shared/*.js` (physics, ai, match, host, economy, career) | lead | `CornerPocketPhysics`, `CornerPocketAI`, `CornerPocketMatch`, `CornerPocketHost`, `CornerPocketEconomy` (E), `CornerPocketCareer` (C); `require()`-able in Node |
| `games/corner-pocket/view.js`, `backend.js`, `config.js`, `engine.js`, `ui.js`, `ui.css` | lead | `CPView`, `CPBackend`, `CornerPocket`, `CornerPocketUI` |
| `games/corner-pocket/art-table.js` | table-art | `CornerPocketArt` (tables, cloths, balls, cues) |
| `games/corner-pocket/art-rooms.js`, `art-icons.js`, `avatars.js` | room-art | `CornerPocketRooms`, `CornerPocketIcons`, `CornerPocketAvatars` |
| `games/corner-pocket/shell.js`, `shell.css`, `index.html`, `guide.html`, `/index.html` copy edits | shell | `CPShell` |
| `server/**`, `admin/**`, `package.json`, `Dockerfile`, `.dockerignore`, `.gitignore`, `docs/SERVER.md` | server | |

Script order in `games/corner-pocket/index.html`: `view.js`, `config.js`, `shared/{physics,ai,match,economy,career,host}.js`, `art-table.js`, `art-rooms.js`, `art-icons.js`, `avatars.js`, `backend.js`, `engine.js`, `ui.js`, `shell.js`.

All catalogue ids, prices, levels, rewards come from `shared/economy.js` (E.VENUES, E.CATALOG, E.LEAGUES, ...). Never hard-code numbers elsewhere. Read that file and `career.js` first.

## Page structure
```html
<body class="cpx" data-screen="auth|home|match">
  <canvas id="cp-room"></canvas>   <!-- full-viewport room backdrop, painted by CornerPocketRooms, driven by shell.js -->
  <div id="cp-shell"></div>         <!-- login, lobby, store... shell.js -->
  <div id="cp-app"></div>           <!-- the table and match HUD. ui.js -->
</body>
```
Full-viewport app (100dvh, no page scroll). In `match` the shell is hidden and `#cp-app` fills the viewport; otherwise `#cp-app` is hidden.
* `CPShell.show(screen)`: `'home'` or any tab id; sets `body[data-screen]`, un-hides the shell, hides `#cp-app`.
* `CPShell.enterMatch(roomId)`: hides the shell, shows `#cp-app`, paints that room darkened behind the table. Called by ui.js.
* `CPShell.toast(text, kind)`, `CPShell.rewards({events, why})`: reward pop-ups; shell also listens to `CPBackend.on('rewards')`, and must hold them back while `data-screen="match"`, showing them when the player returns.
* `CornerPocketUI.startLocal({ mode: 'practice'|'cpu'|'local', game: '8ball'|'9ball', difficulty })`: free play, no coins. Shell calls this.
* ui.js listens to `CPBackend.on('match')` itself and takes over the screen; the result screen after a match belongs to ui.js.

## CPBackend (see backend.js, it is short, read it)
`mode`, `user {id, username, name, role}`, `profile`, `summary`, `presence {online, venues}`, `conn`, `queued`, `match`, `serverUp`, `needsCode`, `canRegister`.
Methods: `init() login(u,p) register({username,password,name,code}) guest(name) hasGuest() logout() rename(name) act(what,args) queue(venue,game) cancelQueue() house(venue,game) send(msg) api(method,path,body) on(event,fn)`.
Events: `change signedIn signedOut presence queue match play matchEnd rewards conn error challenge challengeOff friends room rematch tourney notice matchLost`.
`act`: `daily | spin | tip | mission{i} | ach{id} | season{tier} | crate{kind} | buy{type,id} | equip{type,id} | upgrade{id} | coins{pack}` -> `{ok, error, events, reward|prize|loot}`.

## REST API (JSON; `Authorization: Bearer <token>`; every response has `ok`; errors are short codes in `error`)
| | |
|---|---|
| GET `/api/health` | `{ok, app:'corner-pocket', needsCode, canRegister, online}` |
| POST `/api/register` `{username,password,name,code?}` | `{ok, token, user, profile, summary}`. Errors: `username-taken bad-username bad-password bad-name bad-code closed rate` |
| POST `/api/login` `{username,password}` | same. Errors: `bad-login disabled rate` |
| POST `/api/logout`, GET `/api/me` | |
| POST `/api/action` `{do, ...args}` | `{ok, events, reward?/prize?/loot?, profile, summary}` |
| POST `/api/profile` `{name}` ; POST `/api/password` `{old,new}` | `{ok,user}` ; other sessions are signed out on password change |
| GET `/api/leaderboard?board=league|rating|level|coins` | `{ok, board, rows:[{rank,id,name,avatar,level,rating,value,you}], you:{rank,value}}` top 50. `league` = points this week |
| GET `/api/history` | last 30 matches `[{at, venue, game, oppName, oppBot, won, code, coins, xp, rating}]` |
| GET `/api/friends` | `{ok, friends:[{id,username,name,avatar,level,rating,status:'online'|'playing'|'offline'}], incoming:[..], outgoing:[..]}` |
| POST `/api/friends` `{do:'add',username}` / `{do:'accept'|'decline'|'remove'|'block',id}` | same as GET, or error `no-user self already` |
| GET `/api/player/:id` | public card: name, avatar, level, title, rating, league tier, wins, played, bestStreak, tourneyWins, cue |
| GET `/api/tournaments` | `{ok, list:[{id, waiting, joined}]}` |
| `/api/admin/*` | server-owned, admin role only |

## WebSocket `/ws` (JSON `{t: ...}`)
Client: `auth{token}` first; `ping`; `queue{venue,game}` `cancel` `house{venue,game}`; `challenge{to,venue,game,friendly}` `challengeReply{id,accept}` `challengeCancel{id}`; `roomOpen{venue,game,friendly}` `roomJoin{code}` `roomClose`; `rematch{on}`; `tourneyJoin{id}` `tourneyLeave`; in a match, handled by `Host.handle(seat, m)`: `shoot{n,angle,power,spin,cue,pocket}` `aim{a,p,x,y,k}` `chat{id}` `resign`.
Server: `hello{user,profile,summary,presence,inMatch}`; `presence{online,venues}`; `queued{venue,game}` / `queued{off:true}`; `matchStart{...}` `shot` `skip` `aim` `chat` `reject` `oppLeft` `oppBack` (all from Host); `matchEnd{result, settle, profile, summary, canRematch}`; `profile{profile,summary,events,why}`; `challenge{id,from:{id,name,level,avatar},venue,game,friendly}` `challengeOff{id,why}`; `room{code,venue,game}` / `room{off:true}`; `rematch{state:'offered'|'waiting'|'off'}`; `friends{}` (= refetch); `tourney{state:'waiting'|'bracket'|'over'|'off', id, players, bracket, round, place, prize}`; `notice{text}`; `error{error}`.
Close codes: 4001 bad session, 4002 signed in elsewhere.

## Art contracts (units: millimetres of table space, origin at the top-left cushion nose, geometry from CornerPocketPhysics)
`CornerPocketArt`
* `paintTable(ctx, sc, { table, cloth })`: replaces `drawTable` in engine.js (lines ~714-899 on this branch are the reference and the quality floor). ctx is already scaled by `sc` px/mm. Covers the full `OW x OH` outline including frame, rails, pockets, cushions, cloth, sights. `cloth: 'default'` = the table's own cloth. Pocket holes and cushion shapes must match POCKETS / CUSHIONS exactly.
* `paintCue(ctx, x0, L, w0, w1, sc, cueId)`: tip at x0, butt at x0+L, centred on y=0 (reference: `paintCue` in engine.js).
* `ballTexture(setId, n)`: a 512x256 canvas, equirectangular (reference: the first half of `buildBallTexture`). Numbers must stay readable, solids/stripes unmistakable, colours keep their standard order.
* `ballColor(setId, n)`: css colour. `clothColors(clothId)`: `{hi, mid, lo, edge, nose}`.
* `thumb(type, id, w, h, dpr)`: canvas for the store. type `cue | table | cloth | balls`, or `venue` with id `table/cloth`: the whole table from above on nothing, for the lobby cards.
`CornerPocketRooms`
* `paint(ctx, w, h, roomId, { dim })`: full scene at any aspect ratio (390x844 to 2560x1080). dim 0 (lobby) to 1 (behind a table: calmer, darker, detail kept to the edges because the table covers the middle).
* `fx(ctx, w, h, roomId, t)`: optional light animation layer (snow, flicker, bubbles), cheap. `thumb(roomId, w, h, dpr)`: canvas for venue cards. `accent(roomId)`: css colour.
`CornerPocketIcons`: SVG strings, each `fn(size)`: `coin gem xp trophy star lock friends store league home cue gear bell crate(kind,size) league(tierIndex,size)` etc.
`CornerPocketAvatars`: `svg(avatarId)` for `p0`..`p23` (p0-p9 are the existing portraits in ui.js, same style), `name(id)`.
