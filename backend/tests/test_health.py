import pytest


@pytest.mark.django_db
def test_health_ok(client_api):
    response = client_api.get("/api/v1/health/")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert response["Cache-Control"] == "no-store"
    assert response["Referrer-Policy"] == "no-referrer"
    assert response["X-Content-Type-Options"] == "nosniff"


@pytest.mark.django_db
def test_health_sets_no_cookies(client_api):
    response = client_api.get("/api/v1/health/")
    assert not response.cookies


@pytest.mark.django_db
def test_health_rejects_post(client_api):
    assert client_api.post("/api/v1/health/", {}, format="json").status_code == 405
