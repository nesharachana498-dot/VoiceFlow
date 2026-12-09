def _create(client, text="hello world", lang="en", duration=2.5):
    return client.post("/api/transcriptions",
                       json={"transcription": text, "language": lang, "duration": duration})


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["database"] == "ok"


def test_create_and_get(client):
    r = _create(client, "नमस्ते hello", "hinglish")
    assert r.status_code == 201
    data = r.json()
    assert data["transcription"] == "नमस्ते hello" and data["language"] == "hinglish"
    assert data["created_at"] and data["updated_at"]
    assert client.get(f"/api/transcriptions/{data['id']}").json()["id"] == data["id"]


def test_create_validation(client):
    assert client.post("/api/transcriptions", json={"transcription": "   "}).status_code == 422
    assert client.post("/api/transcriptions", json={}).status_code == 422
    assert client.post("/api/transcriptions", json={"transcription": "x", "duration": -1}).status_code == 422


def test_history_pagination_search_filter(client):
    for i in range(12):
        _create(client, f"entry number {i}", "en" if i % 2 else "hi")
    page1 = client.get("/api/transcriptions?page_size=5").json()
    assert page1["total"] == 12 and len(page1["items"]) == 5
    assert page1["items"][0]["transcription"] == "entry number 11"  # newest first
    assert client.get("/api/transcriptions?q=number 3").json()["total"] == 1
    assert client.get("/api/transcriptions?language=hi").json()["total"] == 6
    assert client.get("/api/transcriptions?date_from=2999-01-01").json()["total"] == 0
    assert client.get("/api/transcriptions?date_from=2000-01-01&date_to=2999-01-01").json()["total"] == 12


def test_update(client):
    item = _create(client).json()
    r = client.put(f"/api/transcriptions/{item['id']}", json={"transcription": "edited", "language": "hi"})
    assert r.status_code == 200
    assert r.json()["transcription"] == "edited" and r.json()["language"] == "hi"
    assert r.json()["duration"] == 2.5  # untouched field survives a partial update


def test_delete(client):
    item = _create(client).json()
    assert client.delete(f"/api/transcriptions/{item['id']}").status_code == 204
    assert client.get(f"/api/transcriptions/{item['id']}").status_code == 404


def test_invalid_ids(client):
    assert client.get("/api/transcriptions/99999").status_code == 404
    assert client.put("/api/transcriptions/99999", json={"transcription": "x"}).status_code == 404
    assert client.delete("/api/transcriptions/99999").status_code == 404
    assert client.get("/api/transcriptions/abc").status_code == 422
