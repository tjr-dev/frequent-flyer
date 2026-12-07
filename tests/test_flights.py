import datetime as dt
import unittest
from unittest import mock

from flyer import flights as F

A, B = dt.date(2027, 2, 3), dt.date(2027, 2, 7)


class Summarize(unittest.TestCase):
    def test_preferred_airline_when_close(self):
        r = {"best_flights": [{"price": 244, "flights": [{"airline": "Volaris"}]}, {"price": 270, "flights": [{"airline": "American"}]}],
             "price_insights": {"price_level": "typical", "typical_price_range": [230, 290]}}
        s = F.summarize(r, {"prefer_airline": "american"})
        self.assertEqual((s["price"], s["airline"], s["cheapest"], s["cheapest_airline"]), (270, "American", 244, "Volaris"))
        self.assertTrue(F.is_deal(250, s))                                   # the cheapest is under target
        r["best_flights"][1]["price"] = 300
        s = F.summarize(r, {"prefer_airline": "American"})
        self.assertEqual((s["price"], s["cheapest"]), (244, None))

    def test_long_layovers_extra_stops_and_overnights_skipped(self):
        fl = [{"price": 400, "flights": [{"airline": "A"}, {"airline": "A"}], "layovers": [{"duration": 515}]},
              {"price": 410, "flights": [{"airline": "B"}] * 3, "layovers": [{"duration": 60}, {"duration": 60}]},
              {"price": 380, "flights": [{"airline": "C"}] * 2, "layovers": [{"duration": 200, "overnight": True}]},
              {"price": 419, "flights": [{"airline": "Delta"}]}, {"flights": [{"airline": "NoPrice"}]}]
        s = F.summarize({"other_flights": fl})
        self.assertEqual((s["price"], s["airline"], s["stops"], s["reasonable"]), (419, "Delta", 0, True))
        s = F.summarize({"other_flights": fl[:1]})
        self.assertFalse(s["reasonable"]); self.assertFalse(F.is_deal(999, s))

    def test_google_low_is_a_deal_without_target(self):
        s = F.summarize({"best_flights": [{"price": 500, "flights": [{"airline": "X"}]}], "price_insights": {"price_level": "low"}})
        self.assertTrue(F.is_deal(None, s))


class Search(unittest.TestCase):
    def test_error_body_raises_noresults(self):
        with mock.patch.object(F, "get_json", return_value={"error": "Google Flights hasn't returned any results for this query."}):
            with self.assertRaises(F.NoResults):
                F.search("k", "LAX", "HNL", A, B)

    def test_stops_param(self):
        with mock.patch.object(F, "get_json", return_value={}) as g:
            F.search("k", "LAX", "HNL", A, B, max_stops=1)
        self.assertIn("stops=2", g.call_args[0][0])

    def test_hub_falls_back_to_first_airport(self):
        calls = []
        def fake(key, origin, *a, **k):
            calls.append(origin)
            if "," in origin:
                raise F.NoResults("none")
            return {"ok": 1}
        with mock.patch.object(F, "search", side_effect=fake):
            res, used = F.search_hub("k", "LAX,BUR,SNA", "JFK", A, B)
        self.assertEqual((calls, used), (["LAX,BUR,SNA", "LAX"], "LAX"))


if __name__ == "__main__":
    unittest.main()


class Timeouts(unittest.TestCase):
    def test_retries_a_timeout_then_succeeds(self):
        calls = []
        def get(url, timeout=60):
            calls.append(url)
            if len(calls) < 3:
                raise TimeoutError("The read operation timed out")
            return {"best_flights": []}
        with mock.patch.object(F, "get_json", side_effect=get), mock.patch.object(F.time, "sleep") as sl:
            self.assertEqual(F.search("k", "LAX", "MEX", A, B), {"best_flights": []})
        self.assertEqual(len(set(calls)), 1)          # same query each time, so SerpApi serves it from its cache
        self.assertEqual(sl.call_count, 2)

    def test_gives_up_as_offline(self):
        import urllib.error
        with mock.patch.object(F, "get_json", side_effect=urllib.error.URLError("nodename nor servname provided")), \
             mock.patch.object(F.time, "sleep"):
            with self.assertRaises(F.Offline):
                F.search("k", "LAX", "MEX", A, B)

    def test_bad_request_is_not_retried(self):
        with mock.patch.object(F, "get_json", side_effect=ValueError("bad")) as g, mock.patch.object(F.time, "sleep"):
            with self.assertRaises(ValueError):
                F.search("k", "LAX", "MEX", A, B)
        self.assertEqual(g.call_count, 1)


class HttpErrors(unittest.TestCase):
    def test_bad_key_message_comes_through(self):
        import io
        import urllib.error
        err = urllib.error.HTTPError("https://serpapi.com/account.json", 401, "Unauthorized", {},
                                     io.BytesIO(b'{"error": "Invalid API key."}'))
        with mock.patch("urllib.request.urlopen", side_effect=err):
            with self.assertRaisesRegex(ValueError, "Invalid API key"):
                F.account("x" * 64)
