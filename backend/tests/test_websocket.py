import json

import pytest

from tests.conftest import SCRIPT


def _recv_until(ws, kind):
    while True:
        m = ws.receive_json()
        if m["type"] == kind:
            return m
        assert m["type"] in ("partial", "ready"), m


def test_connect_start_stream_stop(client, silence):
    with client.websocket_connect("/ws/transcribe") as ws:
        ws.send_json({"type": "start", "language": "auto", "sample_rate": 16000})
        assert ws.receive_json()["type"] == "ready"
        for _ in range(8):
            ws.send_bytes(silence(1.0))
        ws.send_json({"type": "stop"})
        final = _recv_until(ws, "final")
    assert final["text"].split() == SCRIPT[:16]  # 8 s of audio -> 16 scripted words, once each
    assert final["duration"] == 8.0
    assert final["language"] == "hi"


@pytest.mark.parametrize("payload", [b"", b"\x00\x01\x02", b"\x00" * 70_000])
def test_invalid_audio_is_rejected_without_killing_the_session(client, silence, payload):
    with client.websocket_connect("/ws/transcribe") as ws:
        ws.send_json({"type": "start"})
        assert ws.receive_json()["type"] == "ready"
        ws.send_bytes(payload)
        err = ws.receive_json()
        assert err["type"] == "error" and err["code"] == "invalid_audio" and not err["fatal"]
        ws.send_bytes(silence(1.0))  # session still usable
        ws.send_json({"type": "stop"})
        assert _recv_until(ws, "final")["duration"] == 1.0


def test_audio_before_start_and_malformed_messages(client, silence):
    with client.websocket_connect("/ws/transcribe") as ws:
        ws.send_bytes(silence(0.5))
        assert ws.receive_json()["code"] == "not_started"
        ws.send_text("not json")
        assert ws.receive_json()["code"] == "invalid_message"
        ws.send_text(json.dumps({"type": "explode"}))
        assert ws.receive_json()["code"] == "invalid_message"
        ws.send_json({"type": "start", "sample_rate": 44100})
        assert ws.receive_json()["code"] == "bad_sample_rate"
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["type"] == "pong"


def test_independent_sessions(client, silence):
    with client.websocket_connect("/ws/transcribe") as a, client.websocket_connect("/ws/transcribe") as b:
        for ws in (a, b):
            ws.send_json({"type": "start"})
            assert ws.receive_json()["type"] == "ready"
        for _ in range(2):
            a.send_bytes(silence(1.0))
        for _ in range(4):
            b.send_bytes(silence(1.0))
        a.send_json({"type": "stop"})
        b.send_json({"type": "stop"})
        assert _recv_until(a, "final")["duration"] == 2.0
        assert _recv_until(b, "final")["duration"] == 4.0


def test_disconnect_midway_does_not_crash_server(client, silence):
    with client.websocket_connect("/ws/transcribe") as ws:
        ws.send_json({"type": "start"})
        ws.receive_json()
        ws.send_bytes(silence(2.0))
    assert client.get("/api/health").status_code == 200
