# Sidequest Sniper

**Cheap flights for the weekends you're actually free.**

Tell it where you'd go, which weekends work, and what a good price looks like. Every day it checks Google Flights for you and sends a push to your phone when a fare is worth grabbing. It's a small app that runs on your own computer.

- **Your hub, your places.** Set your home airports (e.g. `LAX,BUR,LGB,SNA`), then add trips. Make them flexible ("Mexico City, any free weekend, 3+ nights") or dated ("Oahu, Mar 3 → Mar 7").
- **Your calendar.** Pick your usual leave and return days, star the weekends you're eyeing, block the ones you can't do, and add days off. A Monday off means coming back Monday.
- **Smart about a small quota.** SerpApi's free plan is 250 searches a month. The sniper spreads them evenly until your plan renews and spends them where they matter: must-go trips, starred weekends, and routes whose prices swing.
- **Sensible fares.** Cheap airlines are fine; silly itineraries aren't. You choose the max stops and layover length, and overnight layovers are always skipped. Got airline status? Name your airline and it's picked when it's close to the cheapest.
- **Phone alerts** through [ntfy](https://ntfy.sh): free, no account. One alert per trip and dates, then another only if the price drops a further $15.

---

## Get started

You need about ten minutes and three things: the app, a free SerpApi key, and the ntfy app on your phone.

### 1. Download the app

Grab the file for your computer from **[the latest release](https://github.com/tjr-dev/sidequest-sniper/releases/latest)**:

| Computer | File |
|---|---|
| Mac with Apple chip (M1 or newer) | `Sidequest-Sniper-mac-apple-silicon.zip` |
| Mac with Intel chip | `Sidequest-Sniper-mac-intel.zip` |
| Windows 10/11 | `Sidequest-Sniper-windows.exe` |
| Linux (x86-64) | `Sidequest-Sniper-linux.tar.gz` |

- **Mac:** unzip it, drag **Sidequest Sniper** into Applications, and open it. The first time, macOS says it can't verify the app (it isn't from the App Store). Click **Done**, then open **System Settings → Privacy & Security**, scroll down, click **Open Anyway** and confirm. You only do this once.
- **Windows:** run the `.exe`. If SmartScreen says "Windows protected your PC", click **More info → Run anyway**. You only do this once.
- **Linux:** `tar xzf Sidequest-Sniper-linux.tar.gz && ./sidequest-sniper`

The sniper opens in your browser at `http://127.0.0.1:8723`. It has no window of its own: it runs quietly in the background, so you can close the tab whenever. To get back to it, open the app again.

### 2. Set it up

1. **SerpApi key.** Sign up for the free plan and paste your key in **Settings → SerpApi key**. Step by step: [docs/serpapi.md](docs/serpapi.md).
2. **Phone alerts.** Install ntfy, subscribe to the topic shown in **Settings → Phone alerts**, and hit **Send test**. Step by step: [docs/notifications.md](docs/notifications.md).
3. **Home airports.** In **Settings**, the airports you fly out of, comma-separated.
4. **Calendar.** Set when you usually leave and come back, and your free date range. Tap weekends to ★ star them (checked most) or mark them off. Add holidays.
5. **Trips.** Add places. Set **How much do you want it?** (Must go, Keen, If cheap, Paused) and a **target price**. Leave the target empty to be alerted when Google says the price is low.
6. **Settings → App → Start when I log in.** Turn this on so checks keep happening after a restart.

The board fills in after the next daily check, or right away if you hit **Check now**.

### Running on a laptop

- Checks run once a day after 7:00 while your computer is awake. If it was asleep or off, the check runs when it wakes up. Missed days don't waste searches: the budget is spread over the days that remain.
- **Quit** from **Settings → App**. Reopen the app to start it again.
- Your data stays on your computer:
  - Mac: `~/Library/Application Support/Sidequest Sniper`
  - Windows: `%APPDATA%\Sidequest Sniper`
  - Linux: `~/.local/share/sidequest-sniper`

  The only things sent anywhere are the searches (to SerpApi) and the alerts (to ntfy).
- **Uninstall:** turn off *Start when I log in*, quit the app, then delete the app and the data folder.

## How it picks what to search

Each trip + dates gets a check interval:

| | Must go | Keen | If cheap |
|---|---|---|---|
| Days between checks | ~2 | ~4 | ~10 |

- A flexible trip shares that rate across all its weekends, so a trip with eight possible weekends isn't checked eight times as often.
- Starred weekends are checked about 2.5× as often (others a bit less, once you've starred any).
- Volatile prices are checked more often and steady ones less. "Volatile" means a swing of 15% or more over recent checks, or a wide "usual" range from Google.
- Weekends you've blocked, and weekends already taken by a dated must-go trip, are skipped for flexible trips.
- Each day's budget is `(searches left − reserve) ÷ days until your plan renews`, capped at a daily max. The most overdue checks go first, and nothing is checked twice in a day.
- If Google returns nothing for your whole group of hub airports (it happens for some routes), the sniper retries from the first one.

## Run from source

Python 3.10+:

```bash
git clone https://github.com/tjr-dev/sidequest-sniper.git && cd sidequest-sniper
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python -m sniper app        # same as the downloaded app; opens http://127.0.0.1:8723
```

## Hosting one for a group (optional)

The same code can also run as a multi-user server: friends sign up with an invite code, and each uses their own SerpApi key. This is handy if you have a machine that's always on and want checks to run even when laptops are closed.

```bash
cp .env.example .env        # set SNIPER_INVITE_CODE and TZ
docker compose up -d        # http://<server>:8000
```

See **[docs/hosting.md](docs/hosting.md)** for HTTPS, backups and settings.

### Server settings (environment variables)

| Variable | Default | |
|---|---|---|
| `SNIPER_INVITE_CODE` | *(empty)* | Needed to sign up. Empty means anyone who can reach the site can sign up. |
| `SNIPER_SECRET` | auto | Encrypts stored SerpApi keys. Auto-generated into the data folder if empty. |
| `SNIPER_RUN_HOUR` | `7` | Daily checks start after this hour (server time, see `TZ`). |
| `TZ` | system | e.g. `America/Los_Angeles` |
| `SNIPER_SECURE_COOKIES` | `0` | Set to `1` behind HTTPS. |
| `SNIPER_DATA` | `./data` | Where the SQLite database lives (`/data` in Docker). |
| `SNIPER_HOST` / `PORT` | `127.0.0.1` / `8000` | Listen address (`0.0.0.0` in Docker). |
| `SNIPER_SCHEDULER` | `1` | `0` turns off the built-in daily scheduler. `python -m sniper run-now` runs one day's checks and exits. |

## Privacy and security

- **The app:** it only listens on your own computer (`127.0.0.1`) and refuses requests addressed to any other host name. Your SerpApi key is stored encrypted in your data folder.
- **The server:** passwords are hashed with scrypt. Sessions are random tokens in an HttpOnly cookie, and API writes need a custom header, so other sites can't make requests as you. SerpApi keys are encrypted at rest. The host can still decrypt them (the app has to, to search), so only join a sniper run by someone you trust.
- **Alerts:** your ntfy topic works like a password: anyone who knows it can read your alerts. Keep it random, and use **New** in Settings to rotate it.

## Development

```bash
pip install -r requirements.txt -r requirements-dev.txt
python -m unittest discover -s tests -t .
```

The tests never touch the network. The code is laid out like this:
- `sniper/planner.py`: dates and scheduling
- `sniper/flights.py`: SerpApi and picking the fare
- `sniper/runner.py`: daily runs and the scheduler
- `sniper/app.py`: the API
- `sniper/desktop.py`: the downloadable app (launcher, start at login)
- `sniper/static/`: the GUI (plain JS, no build step)

**Building the app:** `pip install pyinstaller && pyinstaller packaging/sniper.spec` builds it for the computer you're on. To release, push a tag like `v0.2.0`. GitHub Actions builds all four downloads, smoke-tests each one, and attaches them to a release.

Not affiliated with Google, SerpApi or ntfy. Fares change constantly, so always confirm on the airline's site before you book.

MIT licensed.
