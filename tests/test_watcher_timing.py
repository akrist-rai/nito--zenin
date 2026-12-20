from scripts.kaggle_resume_watch import sleep_until


def test_sleep_until_returns_immediately_when_deadline_passed():
    calls = []
    sleep_until(100.0, now=lambda: 150.0, sleep=calls.append)
    assert calls == []


def test_sleep_until_slices_and_notices_a_suspend_jump():
    clock = {"t": 0.0}
    slept = []

    def sleep(s):
        slept.append(s)
        clock["t"] += 2000.0 if len(slept) == 2 else s  # second slice spans a suspend longer than the remaining wait

    sleep_until(1000.0, now=lambda: clock["t"], sleep=sleep, slice_s=30.0)
    assert slept == [30.0, 30.0]
    assert clock["t"] >= 1000.0
