# Getting a SerpApi key

Frequent Flyer reads Google Flights through [SerpApi](https://serpapi.com). Each person uses their own key, and the free plan is enough.

## 1. Sign up

1. Go to **[serpapi.com/users/sign_up](https://serpapi.com/users/sign_up)**.
2. Sign up. "Sign up with Google" or "Sign up with GitHub" is quickest.
3. Choose the **Free** plan: 250 searches a month, $0.

## 2. Copy your key

1. Signed in, open **[serpapi.com/manage-api-key](https://serpapi.com/manage-api-key)** (also reachable from your dashboard).
2. Copy the long key.

## 3. Add it to Frequent Flyer

1. In Frequent Flyer, go to **Settings → Connect Google Flights**.
2. Paste the key and hit **Connect**.
3. Frequent Flyer asks SerpApi for your balance (this doesn't use a search) and shows your plan, searches left and renewal date. If the key is wrong, you'll see SerpApi's error.

That's it. The key is stored encrypted and is only used to run your searches.

## How far 250 searches go

- Each trip + dates checked is one search. 250 a month is about 8 a day.
- Frequent Flyer keeps a reserve (15 by default) for **Check now**, and spreads the rest evenly until your plan renews. You never run dry mid-month.
- Per SerpApi's pricing FAQ, errored and failed searches aren't counted. When Google has no flights for a route, SerpApi reports it as an error, so those cost nothing. The automatic retry from your first hub airport then uses one search.
- Want more coverage? Add fewer weekends (mark some busy on the Weekends page), mark low-priority trips **If cheap**, or upgrade your SerpApi plan. Frequent Flyer picks up a bigger quota automatically.

## Keep it private

Your key is tied to your SerpApi account and quota, so don't paste it anywhere else. If it leaks, generate a new one on the same page, then paste the new key in Settings.
