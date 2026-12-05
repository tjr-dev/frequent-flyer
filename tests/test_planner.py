import datetime as dt
import unittest

from sniper import planner as P

TODAY = dt.date(2026, 12, 5)  # a Saturday
AV = {"from": "2027-01-10", "to": "2027-03-10", "leave_day": "thu", "back_day": "sun", "weekends": {}, "days_off": []}


def flex(**kw):
    return {"id": 1, "name": "CDMX", "to": "MEX", "kind": "flex", "want": "keen", **kw}


class Windows(unittest.TestCase):
    def test_flex_uses_usual_weekend_inside_free_range(self):
        w = P.windows(flex(), AV, TODAY)
        self.assertEqual(w[0], (dt.date(2027, 1, 14), dt.date(2027, 1, 17)))      # Thu -> Sun
        self.assertTrue(all(a >= dt.date(2027, 1, 10) and b <= dt.date(2027, 3, 10) for a, b in w))
        self.assertTrue(all(a.weekday() == 3 and b.weekday() == 6 for a, b in w))

    def test_off_weekends_skipped(self):
        av = {**AV, "weekends": {"2027-01-16": "off", "2027-01-23": "star"}}
        outs = [a for a, _ in P.windows(flex(), av, TODAY)]
        self.assertNotIn(dt.date(2027, 1, 14), outs)
        self.assertIn(dt.date(2027, 1, 21), outs)

    def test_min_nights_leaves_earlier(self):
        a, b = P.windows(flex(min_nights=5), AV, TODAY)[0]
        self.assertEqual(((b - a).days, b), (5, dt.date(2027, 1, 17)))

    def test_monday_off_comes_back_monday(self):
        av = {**AV, "days_off": ["2027-02-15"]}
        self.assertIn((dt.date(2027, 2, 11), dt.date(2027, 2, 15)), P.windows(flex(), av, TODAY))

    def test_season(self):
        w = P.windows(flex(**{"from": "2027-02-01", "until": "2027-02-20"}), AV, TODAY)
        self.assertEqual([a for a, _ in w], [dt.date(2027, 2, 4), dt.date(2027, 2, 11), dt.date(2027, 2, 18)])

    def test_dated_trip_and_busy_weekend(self):
        oahu = {"id": 2, "name": "Oahu", "to": "HNL", "kind": "dates", "want": "must", "out": "2027-03-03", "back": "2027-03-07"}
        self.assertEqual(P.windows(oahu, AV, TODAY), [(dt.date(2027, 3, 3), dt.date(2027, 3, 7))])
        busy = P.busy_weekends([oahu], TODAY)
        self.assertIn(dt.date(2027, 3, 6), busy)
        outs = [a for a, _ in P.windows(flex(), {**AV, "to": "2027-04-01"}, TODAY, busy)]
        self.assertNotIn(dt.date(2027, 3, 4), outs)
        self.assertEqual(P.windows({**oahu, "out": "2026-11-01", "back": "2026-11-05"}, AV, TODAY), [])

    def test_weekend_of(self):
        self.assertEqual(P.weekend_of(dt.date(2027, 3, 3), dt.date(2027, 3, 7)), dt.date(2027, 3, 6))
        self.assertEqual(P.weekend_of(dt.date(2027, 2, 11), dt.date(2027, 2, 15)), dt.date(2027, 2, 13))


class Scheduling(unittest.TestCase):
    def setUp(self):
        self.trips = [flex(), {"id": 2, "name": "Oahu", "to": "HNL", "kind": "dates", "want": "must", "out": "2027-03-03", "back": "2027-03-07"},
                      {"id": 3, "name": "NYC", "to": "JFK", "kind": "flex", "want": "paused"}]

    def test_never_checked_first_paused_never_and_not_twice_a_day(self):
        p = P.plan(self.trips, AV, {}, TODAY, 100)
        self.assertEqual(p[0][0]["id"], 2)                      # must-go first among never-checked
        self.assertFalse([t for t, _ in p if t["id"] == 3])
        hist = {P.slot_key(t["id"], *w): {"last": TODAY.isoformat()} for t, w in p}
        self.assertEqual(P.plan(self.trips, AV, hist, TODAY, 100), [])
        self.assertEqual(len(P.plan(self.trips, AV, hist, TODAY + dt.timedelta(days=1), 3)), 3)  # uses the budget

    def test_starred_and_volatile_checked_sooner(self):
        t, w = flex(), (dt.date(2027, 1, 21), dt.date(2027, 1, 24))
        base = P.interval(t, w, {**AV, "weekends": {"2027-02-06": "star"}}, {})
        star = P.interval(t, w, {**AV, "weekends": {"2027-01-23": "star"}}, {})
        self.assertLess(star, base)
        self.assertLess(P.interval(t, w, AV, {"prices": [300, 360, 320]}, 3), P.interval(t, w, AV, {}, 3))
        self.assertGreater(P.interval(t, w, AV, {"prices": [300, 301, 302]}, 3), P.interval(t, w, AV, {}, 3))

    def test_budget_spread(self):
        self.assertEqual(P.run_budget(231, "2027-01-03", dt.date(2026, 12, 3)), 7)
        self.assertEqual(P.run_budget(10, "2027-01-03", dt.date(2026, 12, 3)), 0)
        self.assertEqual(P.run_budget(None, None, TODAY), 3)


if __name__ == "__main__":
    unittest.main()
