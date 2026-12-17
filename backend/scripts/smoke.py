"""HTTP acceptance check against a running demo backend; uses only Python stdlib."""
import datetime as dt
import json
import os
import urllib.error
import urllib.request
import uuid

BASE = os.getenv("API_BASE", "http://localhost:3000/api/v1")
TOKEN = None


def call(method, path, payload=None, headers=None):
    body = None if payload is None else json.dumps(payload, ensure_ascii=False).encode()
    common = {"Content-Type": "application/json"}
    if TOKEN:
        common["Authorization"] = "Bearer " + TOKEN
    common.update(headers or {})
    request = urllib.request.Request(BASE + path, body, common, method=method)
    try:
        with urllib.request.urlopen(request) as response:
            return response.status, json.load(response)
    except urllib.error.HTTPError as error:
        return error.code, json.load(error)


status, health = call("GET", "/health")
assert status == 200 and health["status"] == "ok"
status, login = call("POST", "/auth/login", {"login": "m.1", "password": "mgr2026"})
assert status == 200, login
TOKEN = login["accessToken"]
status, cars = call("GET", "/catalog/cars")
assert status == 200 and cars, cars
car = cars[0]
key = str(uuid.uuid4())
payload = {"client": {"fullName": "Spring Smoke " + key[:8], "phone": "+998 90 555 22 11"},
           "source": "Телефон", "interestedCarId": car["id"]}
status, deal = call("POST", "/deals", payload, {"Idempotency-Key": key})
assert status == 201, deal
status, replay = call("POST", "/deals", payload, {"Idempotency-Key": key})
assert status == 201 and replay["id"] == deal["id"], replay
deal_id = deal["id"]
status, conflict = call("POST", "/deals", {**payload, "pinned": True}, {"Idempotency-Key": key})
assert status == 409 and conflict["error"]["code"] == "CONFLICT", conflict
status, conflict = call("POST", f"/deals/{deal_id}/actions/schedule-meeting", {"at": "2035-01-01T00:00:00Z"},
                        {"If-Match": "999"})
assert status == 412 and conflict["error"]["code"] == "VERSION_CONFLICT", conflict


def act(name, payload=None, key=None):
    global deal
    headers = {"If-Match": str(deal["version"]), "Idempotency-Key": key or str(uuid.uuid4())}
    status, result = call("POST", f"/deals/{deal_id}/actions/{name}", payload or {}, headers)
    assert status == 200, (name, status, result)
    deal = result
    return headers


offset = dt.timedelta(days=90, seconds=uuid.uuid4().int % 10_000_000)
meeting_time = dt.datetime.now(dt.timezone.utc) + offset
at = meeting_time.isoformat().replace("+00:00", "Z")
at_test_drive = (meeting_time + dt.timedelta(hours=2)).isoformat().replace("+00:00", "Z")
at_handover = (meeting_time + dt.timedelta(days=1)).isoformat().replace("+00:00", "Z")
act("schedule-meeting", {"at": at})
act("book-test-drive", {"at": at_test_drive, "carId": car["id"], "trimId": car["trims"][0]["id"]})
act("complete-test-drive")
act("start-processing", {"trimId": car["trims"][0]["id"], "colorId": car["colors"][0]["id"], "price": car["trims"][0]["price"]})
finance_key = str(uuid.uuid4())
old_version = deal["version"]
act("check-finance", {"paymentType": "cash"}, finance_key)
status, replay = call("POST", f"/deals/{deal_id}/actions/check-finance", {"paymentType": "cash"},
                      {"If-Match": str(old_version), "Idempotency-Key": finance_key})
assert status == 200 and replay["version"] == deal["version"]
act("sign-contract", {"method": "salon"})
act("confirm-payment")
for _ in range(4):
    act("advance-delivery")
act("schedule-handover", {"at": at_handover})
act("complete-handover", {"rating": {"deal": 5, "manager": 5, "process": 5}})
assert deal["stage"] == "SOLD"
status, history = call("GET", f"/deals/{deal_id}/history")
assert status == 200 and len(history) >= 10
print("PASS: login, catalog, idempotency, version conflict, complete deal lifecycle, history")
