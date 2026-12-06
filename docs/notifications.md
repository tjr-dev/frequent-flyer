# Phone alerts with ntfy

Deal alerts arrive as push notifications through **[ntfy](https://ntfy.sh)**, a free, open-source notification service. There's no account: you subscribe to a *topic* (a name), and Frequent Flyer posts to it.

Frequent Flyer makes you a random topic, like `flyer-3f9a1c0b2d4e`. Find it in **Settings → Phone alerts**.

## iPhone

1. Install **ntfy** from the [App Store](https://apps.apple.com/app/ntfy/id1625396347).
2. Open it and tap **+** to subscribe to a topic.
3. Type (or paste) your topic **exactly**. Leave the server as `ntfy.sh`.
4. Allow notifications when iOS asks.

## Android

1. Install **ntfy** from [Google Play](https://play.google.com/store/apps/details?id=io.heckel.ntfy) or [F-Droid](https://f-droid.org/packages/io.heckel.ntfy/).
2. Tap **+**, enter your topic exactly, keep the default server, and subscribe.
3. If alerts come late, exclude ntfy from battery optimisation (Android settings → Apps → ntfy → Battery).

## Test it

In Frequent Flyer, go to **Settings → Phone alerts → Send test**. Your phone should buzz within a few seconds with "Alerts are working". The setup checklist on your board ticks off once a test has been sent.

## What an alert looks like

```
✈ Mexico City $244
Thu Feb 4 → Sun Feb 7 round trip from LAX: $244 (under your $250 target).
American · nonstop
Cheapest: $229 on Viva
Usually $230–290
```

Tap it to open the search in Google Flights. Deals under your target come in as high priority. "Google rates it low" deals come in as normal priority.

You get one alert per trip and dates. Another comes only if that price drops a further $15.

## Desktop too

Open [ntfy.sh/app](https://ntfy.sh/app) in a browser and subscribe to the same topic to get alerts on your computer.

## Keep your topic private

Anyone who knows your topic can read your alerts. Topics on ntfy.sh are public names, with no password. Keep it random:
- in **Settings → Phone alerts → More options**, hit **Make a new topic**, then **Save**;
- then subscribe to the new one in the app (and remove the old one).

## Self-hosted ntfy (optional)

If you run your own ntfy server, put its URL in **Server**. On iPhone, instant notifications from a self-hosted server need extra server setup. See ntfy's docs for `upstream-base-url`.
