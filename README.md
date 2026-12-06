# Frequent Flyer

**Cheap flights for the weekends you're actually free.**

Tell it where you'd go, which weekends work, and what a good price looks like. Every day it checks Google Flights for you and sends a push to your phone when a fare is worth grabbing. It's a small desktop app that runs on your own computer.

- **Your city, your places.** Type your city and Frequent Flyer picks the airports around it (Los Angeles → LAX, BUR, LGB, SNA, ONT). Add trips the same way: "Tokyo" covers Haneda and Narita.
- **Flexible or fixed.** "Mexico City, any free weekend, 3+ nights" or "Oahu, Mar 3 → Mar 7".
- **Your weekends.** Pick your usual leave and return days, star the weekends you're eyeing, mark the busy ones, and add days off. A Monday off means coming back Monday.
- **Smart about a small quota.** SerpApi's free plan is 250 searches a month. Frequent Flyer spreads them evenly until your plan renews and spends them where they matter: must-go trips, starred weekends, and routes whose prices swing.
- **Sensible fares.** Cheap airlines are fine; silly itineraries aren't. Overnight layovers are always skipped. Got airline status? Name your favourite airline and it's picked when it's close to the cheapest.
- **Phone alerts** through [ntfy](https://ntfy.sh): free, no account. One alert per trip and dates, then another only if the price drops a further $15.
- **Midnight, Black or Light** themes.

---

## Get started

You need about ten minutes and three things: the app, a free SerpApi key, and the ntfy app on your phone.

### 1. Download the app

Files for every computer are on **[the latest release](https://github.com/tjr-dev/frequent-flyer/releases/latest)**:

| Computer | File |
|---|---|
| Mac with Apple chip (M1 or newer) | `Frequent-Flyer-mac-apple-silicon.zip` |
| Mac with Intel chip | `Frequent-Flyer-mac-intel.zip` |
| Windows 10/11 | `Frequent-Flyer-windows.exe` |
| Linux (x86-64) | `Frequent-Flyer-linux.tar.gz` |

#### Mac

The easiest way is one line in **Terminal** (it picks the right version for your Mac, installs it in Applications, and opens it):

```bash
curl -fsSL https://raw.githubusercontent.com/tjr-dev/frequent-flyer/main/install.sh | bash
```

Run it again any time to update. Your trips and settings are kept.

Prefer to download the zip yourself? Unzip it and drag **Frequent Flyer** into Applications. Because the app isn't notarized by Apple yet, the first time you open it macOS says *"Apple cannot check it for malicious software"*. To open it anyway:
- **macOS 14 Sonoma or earlier:** Control-click (or right-click) the app → **Open** → **Open**.
- **macOS 15 Sequoia or later:** click **Done**, open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** and confirm.

You only do this once.

#### Windows and Linux

- **Windows:** run the `.exe`. If SmartScreen says "Windows protected your PC", click **More info → Run anyway**. You only do this once.
- **Linux:** `tar xzf Frequent-Flyer-linux.tar.gz && ./frequent-flyer` (opens in your browser).

### 2. Set it up

The app walks you through it on first launch:

1. **Where you fly from.** Type your city in **Settings**. The major airports nearby are picked for you; tap others to add or remove them.
2. **Connect Google Flights.** Sign up for SerpApi's free plan and paste your key. Step by step: [docs/serpapi.md](docs/serpapi.md).
3. **Phone alerts.** Install ntfy, subscribe to the topic shown in **Settings → Phone alerts**, and hit **Send test**. Step by step: [docs/notifications.md](docs/notifications.md).
4. **Trips.** Add places: where, roughly when, and an "alert me under" price. Leave the price empty to be alerted when Google says it's low.
5. **Weekends.** Set when you usually leave and come back, star weekends (watched most) and mark busy ones.
6. **Settings → App → Start when I log in.** Turn this on so checks keep happening after a restart.

The Deals page fills in after the next daily check, or right away if you hit **Check now**.

### How the app runs

- Frequent Flyer opens in its own window. **Closing the window doesn't stop it**: a small background process keeps checking fares. Open the app again to see your deals.
- Checks run once a day after 7:00 while your computer is awake. If it was asleep or off, the check runs when it wakes up. Missed days don't waste searches: the budget is spread over the days that remain.
- To stop it completely, use **Settings → App → Quit Frequent Flyer**.
- Your data stays on your computer:
  - Mac: `~/Library/Application Support/Frequent Flyer`
  - Windows: `%APPDATA%\Frequent Flyer`
  - Linux: `~/.local/share/frequent-flyer`

  The only things sent anywhere are the searches (to SerpApi) and the alerts (to ntfy).
- **Uninstall:** turn off *Start when I log in*, quit, then delete the app and the data folder.

## How it picks what to search

Each trip + dates gets a check interval:

| | Must go | Keen | If cheap |
|---|---|---|---|
| Days between checks | ~2 | ~4 | ~10 |

- A flexible trip shares that rate across all its weekends, so a trip with eight possible weekends isn't checked eight times as often.
- Starred weekends are checked about 2.5× as often (others a bit less, once you've starred any).
- Volatile prices are checked more often and steady ones less. "Volatile" means a swing of 15% or more over recent checks, or a wide "usual" range from Google.
- Busy weekends, and weekends already taken by a dated must-go trip, are skipped for flexible trips.
- Each day's budget is `(searches left − reserve) ÷ days until your plan renews`, capped at a daily max. The most overdue checks go first, and nothing is checked twice in a day.
- All your home airports go into one search, so more airports cost nothing extra. If Google returns nothing for the whole group (it happens for some routes), Frequent Flyer retries from the first one.

## Run from source

Python 3.10+:

```bash
git clone https://github.com/tjr-dev/frequent-flyer.git && cd frequent-flyer
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m flyer app         # the desktop app, in its own window
```

`python -m flyer app --browser` opens it in your browser instead.

## Hosting one for a group (optional)

The same code can also run as a multi-user server: friends sign up with an invite code, and each uses their own SerpApi key. Handy if you have a machine that's always on.

```bash
cp .env.example .env        # set FLYER_INVITE_CODE and TZ
docker compose up -d        # http://<server>:8000
```

See **[docs/hosting.md](docs/hosting.md)** for HTTPS, backups and settings.

### Server settings (environment variables)

| Variable | Default | |
|---|---|---|
| `FLYER_INVITE_CODE` | *(empty)* | Needed to sign up. Empty means anyone who can reach the site can sign up. |
| `FLYER_SECRET` | auto | Encrypts stored SerpApi keys. Auto-generated into the data folder if empty. |
| `FLYER_RUN_HOUR` | `7` | Daily checks start after this hour (server time, see `TZ`). |
| `TZ` | system | e.g. `America/Los_Angeles` |
| `FLYER_SECURE_COOKIES` | `0` | Set to `1` behind HTTPS. |
| `FLYER_DATA` | `./data` | Where the SQLite database lives (`/data` in Docker). |
| `FLYER_HOST` / `PORT` | `127.0.0.1` / `8000` | Listen address (`0.0.0.0` in Docker). |
| `FLYER_SCHEDULER` | `1` | `0` turns off the built-in daily scheduler. `python -m flyer run-now` runs one day's checks and exits. |

## Privacy and security

- **The app:** its background process only listens on your own computer (`127.0.0.1`) and refuses requests addressed to any other host name. Your SerpApi key is stored encrypted in your data folder.
- **The server:** passwords are hashed with scrypt. Sessions are random tokens in an HttpOnly cookie, and API writes need a custom header, so other sites can't make requests as you. SerpApi keys are encrypted at rest. The host can still decrypt them (the app has to, to search), so only join a server run by someone you trust.
- **Alerts:** your ntfy topic works like a password: anyone who knows it can read your alerts. Keep it random, and use **Make a new topic** in Settings to rotate it.

## Development

```bash
pip install -r requirements.txt -r requirements-dev.txt
python -m unittest discover -s tests -t .
```

The tests never touch the network. The code is laid out like this:
- `flyer/planner.py`: dates and scheduling
- `flyer/flights.py`: SerpApi and picking the fare
- `flyer/runner.py`: daily runs and the scheduler
- `flyer/app.py`: the API
- `flyer/desktop.py`: the desktop app (window, background engine, start at login)
- `flyer/static/`: the GUI (plain JS, no build step). `airports.json` comes from [OurAirports](https://ourairports.com/data/) (public domain): airports with scheduled passenger service.

**Building the app:** `pip install pyinstaller && pyinstaller packaging/flyer.spec` builds it for the computer you're on. `python packaging/make_icons.py` rebuilds the app icons from `flyer/static/icon.svg` (macOS). Mac signing and notarization: [docs/macos-signing.md](docs/macos-signing.md). To release, push a tag like `v0.3.0`. GitHub Actions builds all four downloads, smoke-tests each one, and attaches them to a release.

Not affiliated with Google, SerpApi or ntfy. Fares change constantly, so always confirm on the airline's site before you book.

MIT licensed.
