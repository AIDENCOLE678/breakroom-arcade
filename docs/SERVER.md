# Running the Corner Pocket server

The server keeps the accounts, coins and matches. It also serves the game itself, so there is only one thing to run.
Everything below is typed in **PowerShell** (press Start, type PowerShell, press Enter).

## First time on this computer

1. Install Node.js 24 or newer from [nodejs.org](https://nodejs.org).
2. Go to the game folder and fetch the one part it needs:

   ```
   cd "C:\Breakroom Arcade"
   npm install
   ```

3. Make yourself an admin. Pick any username (3 to 20 letters, numbers, dots, dashes or underscores):

   ```
   node server/cli.js create-admin yourname
   ```

   It prints a password **once**. Write it down.

4. Start the server:

   ```
   npm start
   ```

5. Open the game at <http://localhost:8080/games/corner-pocket/> and the admin page at <http://localhost:8080/admin/>. On the admin page, use **Change password** first.

Keep the PowerShell window open while people play. Press **Ctrl+C** to stop. If a match is on when you stop, the coins in play go back to the players.

## Let colleagues on the office network play

Start it with this instead:

```
npm run office
```

It prints an address such as `http://192.168.1.20:8080/games/corner-pocket/`. Send that to colleagues on the same network.

* The first time, Windows may ask whether to allow Node.js. Allow it on **private networks**.
* This computer has to stay on and awake. Its address can change after a restart, so check what the window prints.
* On the office network the connection is not encrypted (it is `http`, not `https`). Ask people not to reuse a work password.
* Only want invited people? Set a join code. They need it once, to create an account:

  ```
  $env:JOIN_CODE = "tea-time"
  npm run office
  ```

## The admin page

At `/admin/` you can search and sort players, and open one to see their sign-ins, matches and every coin that came or went. You can add a player, reset a password, disable or enable an account, give or take coins and gems (with a reason), and make other admins. Every change goes in the **Admin log**.

You cannot disable or demote yourself, so there is always an admin left. Forgot your own password? On this computer:

```
node server/cli.js reset-password yourname
```

Other commands: `node server/cli.js list` shows all accounts. These are safe to use while the server is running.

## Back up the data

Everything is in one folder: `C:\Breakroom Arcade\data`. To save a copy, even while people are playing:

```
node server/cli.js backup
```

The copy goes in `data\backups`. Now and then, put one somewhere else, such as a USB stick or your cloud drive.
You can choose the place: `node server/cli.js backup "D:\pool-backup.sqlite"`.

To restore: stop the server, delete `corner-pocket.sqlite`, `corner-pocket.sqlite-wal` and `corner-pocket.sqlite-shm` from the `data` folder (whichever are there), copy the backup into the folder, name it `corner-pocket.sqlite`, and start again.

The file holds names, usernames, sign-in times and browser types. Passwords are stored scrambled and cannot be read back. Network addresses are not stored. Treat backups as private.

## Put it online

You need a host that can run a Node.js or Docker app **all the time**, with:

* a **persistent disk** (without one, every account is lost at each update or restart), and
* **WebSockets** (live matches use them).

A small virtual server, or a service that runs Docker containers with a volume attached, will do. Run **one copy only**: do not turn on scaling to several.

**GitHub Pages cannot run the server.** It can only show the guest version, where progress stays in each person's own browser. The same goes for any host that only serves static files, and for "serverless" hosts.

### The easy way: Render

`render.yaml` holds all the settings. It costs about $7.25 a month (December 2026).

1. Open https://render.com/deploy?repo=https://github.com/AIDENCOLE678/breakroom-arcade/tree/corner-pocket-v4
2. Create a Render account or sign in, and add a payment card.
3. When it asks for `JOIN_CODE`, type a staff code of your choice. People need it to create an account.
4. Press the button to create the service and wait for it to say it is live.
5. Open the service's **Shell** tab and type `node server/cli.js create-admin yourname`. Write down the password it shows.

The game is then at `https://` + the address Render shows + `/games/corner-pocket/`. Each update restarts the server for a few seconds. Matches in progress stop and the stakes are returned.

### Any other host

With Docker (the `Dockerfile` is ready):

```
docker build -t corner-pocket .
docker run -d --name corner-pocket --restart unless-stopped -p 8080:8080 -v corner-pocket-data:/data -e TRUST_PROXY=1 -e JOIN_CODE=tea-time corner-pocket
docker exec -it corner-pocket node server/cli.js create-admin yourname
```

* Always use `https` online. Most hosts add it for you. Set `TRUST_PROXY=1` when the host puts its own web address in front of the server, and leave it out when it does not.
* Set a `JOIN_CODE`, or `REGISTRATION=closed` and add players from the admin page. Otherwise anyone who finds the address can sign up.
* If the log says it cannot open the database, the disk is not writable for the app. The container runs as the user `node` (number 1000), so the volume must belong to that user.

**Game on one address, server on another** (for example the pages on GitHub Pages): put the server's address in `games/corner-pocket/config.js`, and the address of the pages in `ALLOWED_ORIGINS` on the server.

## Settings

Set these before starting. In PowerShell: `$env:NAME = "value"`, then `npm start`. They last until you close the window.

| Name | Normally | What it does |
|---|---|---|
| `PORT` | `8080` | The number after the colon in the address |
| `HOST` | `127.0.0.1` | `127.0.0.1` is this computer only, `0.0.0.0` is everyone who can reach it. `npm run office` sets this for you |
| `DATA_DIR` | `data` in the game folder | Where the accounts are saved |
| `JOIN_CODE` | none | A code people must enter to create an account |
| `REGISTRATION` | `open` | `closed` means only an admin can add players |
| `ALLOWED_ORIGINS` | none | Other website addresses that may use this server, separated by commas, such as `https://yourname.github.io` |
| `TRUST_PROXY` | off | `1` when a hosting service or proxy sits in front of the server. Used only to limit repeated sign-in attempts fairly. Do not set it otherwise. If several proxies sit in front, open `/api/health` in a browser: `proxies` is the number to use |
| `CP_FAST` | off | For tests only: `1` skips the shot animations |

## If something is wrong

| What you see | What to do |
|---|---|
| "Running scripts is disabled on this system" | Type `npm.cmd` instead of `npm`, for example `npm.cmd start` |
| "Port 8080 is already in use" | It may already be running in another window. Or use another port: `$env:PORT = "8090"` |
| "Corner Pocket is already running with this data folder" | Close the other window first. After a power cut on another computer sharing the folder, wait 30 seconds |
| Colleagues cannot connect | Start with `npm run office`, same network, and allow Node.js through Windows Firewall on private networks |
| "Too many tries" when signing in | After 10 wrong passwords an account is locked for up to 10 minutes. Wait, or restart the server |
| The computer crashed in the middle of a match | Nothing to do. At the next start every stake that was in play is returned |

## For developers

`npm test` runs the whole suite on random local ports with temporary data (about 20 seconds). `SOAK_MS=60000` makes the random-play test run for a minute. The parts:
`server/app.js` puts it together, `accounts.js` passwords and sessions, `profiles.js` every coin change and the ledger, `matches.js` queues, challenges, rooms, rematches and paying out, `tournaments.js` knockouts, `hub.js` sockets, `api.js` and `admin.js` the REST routes, `static.js` the list of files that may be served. The rules themselves are in `games/corner-pocket/shared`.
