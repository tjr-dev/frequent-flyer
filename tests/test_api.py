"""API + daily run, end to end, against a temporary database. No network: SerpApi and ntfy are mocked."""
import datetime as dt
import tempfile
import unittest
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient

from flyer import config, db, flights, runner, security

H = {"X-Flyer": "1"}
KEY = "a" * 64


def fake_result(price, airline="Volaris", level="typical"):
    return {"best_flights": [{"price": price, "flights": [{"airline": airline}]}],
            "price_insights": {"price_level": level, "typical_price_range": [200, 400]},
            "search_metadata": {"google_flights_url": "https://www.google.com/travel/flights?x"}}


class Api(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.p = [mock.patch.object(config, "DATA", Path(self.tmp.name)), mock.patch.object(config, "DB_PATH", Path(self.tmp.name) / "t.db"),
                  mock.patch.object(config, "INVITE_CODE", "letmein")]
        for p in self.p:
            p.start()
        security._fernet.cache_clear()
        db.init()
        from flyer.app import app
        self.c = TestClient(app)

    def tearDown(self):
        for p in self.p:
            p.stop()
        security._fernet.cache_clear()
        self.tmp.cleanup()

    def signup(self, name="maya"):
        r = self.c.post("/api/signup", json={"username": name, "password": "hunter22!", "invite": "letmein"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)

    def test_signup_needs_invite_and_csrf_header(self):
        self.assertEqual(self.c.post("/api/signup", json={"username": "x" * 5, "password": "y" * 8}, headers=H).status_code, 403)
        self.assertEqual(self.c.post("/api/signup", json={"username": "maya", "password": "hunter22!", "invite": "letmein"}).status_code, 403)
        self.signup()
        me = self.c.get("/api/me").json()
        self.assertEqual(me["username"], "maya")
        self.assertTrue(me["settings"]["ntfy"]["topic"].startswith("flyer-"))
        self.c.post("/api/logout", headers=H)
        self.assertEqual(self.c.get("/api/me").status_code, 401)
        self.assertEqual(self.c.post("/api/login", json={"username": "MAYA", "password": "hunter22!"}, headers=H).status_code, 200)

    def test_settings_validation(self):
        self.signup()
        r = self.c.put("/api/settings", json={"hub": "lax, bur ,lgb"}, headers=H)
        self.assertEqual(r.json()["settings"]["hub"], "LAX,BUR,LGB")
        self.assertEqual(self.c.put("/api/settings", json={"hub": "Los Angeles"}, headers=H).status_code, 422)
        r = self.c.put("/api/settings", json={"availability": {"weekends": {"2027-01-16": "star", "2027-01-23": "free"}, "days_off": ["2027-02-15"]}}, headers=H)
        self.assertEqual(r.json()["settings"]["availability"]["weekends"], {"2027-01-16": "star"})
        self.assertEqual(self.c.put("/api/settings", json={"availability": {"weekends": {"2027-01-15": "star"}}}, headers=H).status_code, 422)

    def test_key_is_verified_and_encrypted(self):
        self.signup()
        with mock.patch.object(flights, "account", side_effect=ValueError("Invalid API key.")):
            self.assertEqual(self.c.put("/api/key", json={"key": KEY}, headers=H).status_code, 422)
        with mock.patch.object(flights, "account", return_value={"left": 250, "renews": "2027-01-05", "plan": "Free Plan", "per_month": 250}):
            me = self.c.put("/api/key", json={"key": KEY}, headers=H).json()
        self.assertEqual(me["key"], {"set": True, "last4": "aaaa"})
        with db.conn() as c:
            stored = c.execute("SELECT serp_key FROM users").fetchone()[0]
        self.assertNotIn(KEY, stored)
        self.assertEqual(security.decrypt(stored), KEY)

    def test_trips_and_a_daily_run(self):
        self.signup()
        self.c.put("/api/settings", json={"hub": "LAX,BUR", "prefs": {"prefer_airline": "American"}}, headers=H)
        today = dt.date.today()
        out, back = today + dt.timedelta(days=30), today + dt.timedelta(days=34)
        r = self.c.post("/api/trips", json={"name": "Oahu", "to": "hnl", "kind": "dates", "out": out.isoformat(), "back": back.isoformat(),
                                            "target": 300, "want": "must"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        self.c.post("/api/trips", json={"name": "CDMX", "to": "MEX", "kind": "flex", "min_nights": 3, "target": 250, "want": "keen"}, headers=H)
        self.assertEqual(self.c.post("/api/trips", json={"name": "Bad", "to": "MEX", "kind": "dates"}, headers=H).status_code, 422)
        self.assertEqual(len(self.c.get("/api/trips").json()), 2)

        with mock.patch.object(flights, "account", return_value={"left": 200, "renews": (today + dt.timedelta(days=20)).isoformat(), "plan": "Free", "per_month": 250}):
            self.c.put("/api/key", json={"key": KEY}, headers=H)
            sent = []
            with mock.patch.object(flights, "search", side_effect=lambda k, o, dest, a, b, *x: fake_result(280 if dest == "HNL" else 400)), \
                 mock.patch("flyer.notify.send", side_effect=lambda *a, **k: sent.append(a)):
                uid = 1
                s = runner.run_user(uid, "daily")
                self.assertEqual(s["budget"], 10)                         # ceil((200-15)/20)
                self.assertEqual(s["searches"], 10)
                self.assertEqual(s["alerts"], 1)                          # Oahu at $280 < $300
                self.assertIn("Oahu", sent[0][2])
                again = runner.run_user(uid, "manual")                    # extra run: small, no repeat alert
                self.assertLessEqual(again["searches"], 3)
                self.assertEqual(len(sent), 1)
        board = self.c.get("/api/board").json()
        oahu = [c for c in board["cards"] if c["name"] == "Oahu"][0]
        self.assertTrue(oahu["deal"])
        self.assertEqual(oahu["price"], 280)
        self.assertEqual(len(self.c.get("/api/runs").json()), 2)
        tid = oahu["trip_id"]
        self.assertEqual(self.c.delete(f"/api/trips/{tid}", headers=H).status_code, 200)
        self.assertFalse([c for c in self.c.get("/api/board").json()["cards"] if c["name"] == "Oahu"])

    def test_offline_run_is_retried_later(self):
        self.signup()
        self.c.put("/api/settings", json={"hub": "LAX"}, headers=H)
        self.c.post("/api/trips", json={"name": "CDMX", "to": "MEX", "kind": "flex", "target": 250}, headers=H)
        with mock.patch.object(flights, "account", return_value={"left": 200, "renews": None, "plan": "Free", "per_month": 250}):
            self.c.put("/api/key", json={"key": KEY}, headers=H)
        import urllib.error
        with mock.patch.object(flights, "account", side_effect=urllib.error.URLError("offline")):
            s = runner.run_user(1, "daily")
        self.assertIn("Couldn't reach", s["error"])
        with db.conn() as c:
            self.assertIsNone(c.execute("SELECT last_run FROM users WHERE id=1").fetchone()[0])   # not counted as today's run
        # Online for the quota check, but searches keep failing: stop early, still not counted.
        with mock.patch.object(flights, "account", return_value={"left": 200, "renews": None, "plan": "Free", "per_month": 250}), \
             mock.patch.object(flights, "search", side_effect=flights.Offline("couldn't reach SerpApi")) as srch:
            s = runner.run_user(1, "daily")
        self.assertEqual(srch.call_count, 1)
        with db.conn() as c:
            self.assertIsNone(c.execute("SELECT last_run FROM users WHERE id=1").fetchone()[0])

    def test_desktop_endpoints_hidden_on_server(self):
        self.assertEqual(self.c.get("/api/app").status_code, 404)
        self.assertFalse(self.c.get("/api/config").json()["local"])

    def test_users_cannot_see_each_other(self):
        self.signup("maya")
        r = self.c.post("/api/trips", json={"name": "Oahu", "to": "HNL", "kind": "flex"}, headers=H).json()
        self.c.post("/api/logout", headers=H)
        self.signup("sam")
        self.assertEqual(self.c.get("/api/trips").json(), [])
        self.assertEqual(self.c.put(f"/api/trips/{r['id']}", json={"name": "Mine", "to": "HNL"}, headers=H).status_code, 404)
        self.c.delete(f"/api/trips/{r['id']}", headers=H)
        with db.conn() as c:
            self.assertEqual(c.execute("SELECT COUNT(*) FROM trips").fetchone()[0], 1)


if __name__ == "__main__":
    unittest.main()


class Desktop(unittest.TestCase):
    """Desktop mode: one person, no sign-in, only answers on 127.0.0.1/localhost."""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.p = [mock.patch.object(config, "DATA", Path(self.tmp.name)), mock.patch.object(config, "DB_PATH", Path(self.tmp.name) / "t.db"),
                  mock.patch.object(config, "LOCAL", True)]
        for p in self.p:
            p.start()
        security._fernet.cache_clear()
        db.init()
        from flyer.app import app
        self.c = TestClient(app, base_url="http://127.0.0.1:8723")

    def tearDown(self):
        for p in self.p:
            p.stop()
        security._fernet.cache_clear()
        self.tmp.cleanup()

    def test_new_install_starts_at_login(self):
        from flyer import desktop
        with mock.patch.object(desktop, "autostart_supported", return_value=True), mock.patch.object(desktop, "set_autostart") as sa:
            desktop.default_autostart()
        sa.assert_called_once_with(True)
        with mock.patch.object(desktop, "autostart_supported", return_value=False), mock.patch.object(desktop, "set_autostart") as sa:
            desktop.default_autostart()                       # running from source: leave login items alone
        sa.assert_not_called()

    def test_no_sign_in_needed(self):
        self.assertTrue(self.c.get("/api/config").json()["local"])
        me = self.c.get("/api/me").json()
        self.assertTrue(me["local"])
        self.assertTrue(me["settings"]["ntfy"]["topic"].startswith("flyer-"))
        r = self.c.post("/api/trips", headers=H, json={"name": "Oahu", "to": "HNL", "kind": "dates", "out": "2027-03-05", "back": "2027-03-08"})
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual(len(self.c.get("/api/trips").json()), 1)
        self.assertEqual(self.c.get("/api/me").json()["username"], "me")   # still the same single user

    def test_other_hosts_refused(self):
        self.assertEqual(TestClient(self.c.app, base_url="http://evil.example:8723").get("/api/me").status_code, 403)
        self.assertEqual(TestClient(self.c.app, base_url="http://localhost:8723").get("/api/me").status_code, 200)

    def test_app_endpoints(self):
        a = self.c.get("/api/app").json()
        self.assertFalse(a["autostart_supported"])    # running from source, not the packaged app
        self.assertEqual(self.c.put("/api/app/autostart", headers=H, json={"on": True}).status_code, 400)
        self.assertEqual(self.c.post("/api/app/quit", headers=H).status_code, 400)   # no launcher in tests

    def test_erase_starts_fresh(self):
        t1 = self.c.get("/api/me").json()["settings"]["ntfy"]["topic"]
        self.assertEqual(self.c.delete("/api/account", headers=H).status_code, 200)
        self.assertNotEqual(self.c.get("/api/me").json()["settings"]["ntfy"]["topic"], t1)


class NewSettings(Desktop):
    def test_hub_place_and_theme(self):
        r = self.c.put("/api/settings", headers=H, json={"hub": "lax, bur", "hub_name": "Los Angeles, CA", "theme": "light"})
        self.assertEqual(r.status_code, 200, r.text)
        st = r.json()["settings"]
        self.assertEqual((st["hub"], st["hub_name"], st["theme"]), ("LAX,BUR", "Los Angeles, CA", "light"))
        self.assertEqual(self.c.put("/api/settings", headers=H, json={"theme": "neon"}).status_code, 422)

    def test_default_theme_is_midnight(self):
        self.assertEqual(self.c.get("/api/me").json()["settings"]["theme"], "midnight")


class Migration(unittest.TestCase):
    def test_old_database_name_is_carried_over(self):
        with tempfile.TemporaryDirectory() as d:
            (Path(d) / "sniper.db").write_text("x")
            with mock.patch.object(config, "DATA", Path(d)):
                config.migrate_legacy()
            self.assertTrue((Path(d) / "flyer.db").exists())
            self.assertFalse((Path(d) / "sniper.db").exists())
