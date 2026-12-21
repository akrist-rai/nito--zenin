"""Feed fetch retries transient failures with backoff, with no real network or sleeping."""

import pytest

requests = pytest.importorskip("requests")

from india import observe

CITY = "bengaluru"


class Response:
    def __init__(self, status=200, payload=None):
        self.status_code = status
        self.payload = payload if payload is not None else {"ok": True}

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(f"{self.status_code}", response=self)

    def json(self):
        return self.payload


def script(monkeypatch, outcomes):
    calls = []
    queue = list(outcomes)

    def fake_get(url, **kwargs):
        calls.append((url, kwargs))
        outcome = queue.pop(0)
        if isinstance(outcome, BaseException):
            raise outcome
        return outcome

    monkeypatch.setattr(observe.requests, "get", fake_get)
    return calls


def test_retries_connection_error_then_succeeds(monkeypatch):
    calls = script(
        monkeypatch,
        [requests.ConnectionError("a"), requests.ConnectionError("b"), Response(payload={"n": 1})],
    )
    sleeps = []
    assert observe.fetch(CITY, "speeds", sleep=sleeps.append) == {"n": 1}
    assert len(calls) == 3
    assert sleeps == [30, 60]
    assert calls[0][1]["timeout"] == (10, 45)
    assert "User-Agent" in calls[0][1]["headers"]


def test_retries_server_error(monkeypatch):
    calls = script(monkeypatch, [Response(503), Response()])
    sleeps = []
    assert observe.fetch(CITY, "speeds", sleep=sleeps.append) == {"ok": True}
    assert len(calls) == 2
    assert sleeps == [30]


def test_does_not_retry_client_error(monkeypatch):
    calls = script(monkeypatch, [Response(404)])
    sleeps = []
    with pytest.raises(requests.HTTPError):
        observe.fetch(CITY, "speeds", sleep=sleeps.append)
    assert len(calls) == 1
    assert sleeps == []


def test_gives_up_after_attempts(monkeypatch):
    calls = script(monkeypatch, [requests.Timeout("t")] * 4)
    sleeps = []
    with pytest.raises(requests.Timeout):
        observe.fetch(CITY, "speeds", sleep=sleeps.append)
    assert len(calls) == 4
    assert sleeps == [30, 60, 120]


def test_unsupported_city_makes_no_request(monkeypatch):
    calls = script(monkeypatch, [])
    with pytest.raises(ValueError):
        observe.fetch("atlantis", "speeds", sleep=lambda s: None)
    assert calls == []
