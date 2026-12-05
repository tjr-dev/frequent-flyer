"""Phone notifications through ntfy (https://ntfy.sh): free, no account, iOS + Android apps."""
from __future__ import annotations

import urllib.request

from .flights import _CTX, UA


def send(server: str, topic: str, title: str, body: str, click: str | None = None, high: bool = False) -> None:
    server = (server or "https://ntfy.sh").rstrip("/")
    headers = {**UA, "Title": title.encode("utf-8"), "Tags": "airplane", "Priority": "high" if high else "default"}
    if click:
        headers["Click"] = click
    req = urllib.request.Request(f"{server}/{topic}", data=body.encode("utf-8"), headers=headers, method="POST")
    urllib.request.urlopen(req, timeout=30, context=_CTX).read()
