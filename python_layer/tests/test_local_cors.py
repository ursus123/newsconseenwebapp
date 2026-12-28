import pytest
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.testclient import TestClient
from security.cors import resolve_allowed_origins


@pytest.mark.parametrize("origin", ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:5174", "http://127.0.0.1:5174"])
def test_local_authenticated_preflight(origin):
    app = FastAPI()
    app.add_middleware(CORSMiddleware, allow_origins=resolve_allowed_origins("*"),
                       allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
    response = TestClient(app).options("/tenant-context/operational-structure", headers={
        "Origin": origin, "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "authorization,content-type"})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == origin


def test_explicit_origins_are_not_expanded_and_wildcards_do_not_grant_every_origin():
    assert resolve_allowed_origins("https://example.com/") == ["https://example.com"]
    assert "*" not in resolve_allowed_origins("*")
    with pytest.raises(RuntimeError):
        resolve_allowed_origins(" , ")
