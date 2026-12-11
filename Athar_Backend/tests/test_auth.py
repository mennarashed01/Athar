PW = "Password123"
STRONG = "A-very-strong-pass-1"


def signup(client, email="menna@example.com", role="business_owner"):
    return client.post("/api/auth/signup", json={"full_name": "Menna Gamal", "email": email, "password": PW, "role": role})


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_me(client):
    r = signup(client)
    assert r.status_code == 201
    r = client.post("/api/auth/login", json={"email": "MENNA@example.com", "password": PW, "role": "business_owner"})
    assert r.status_code == 200
    token = r.json()["access_token"]
    me = client.get("/api/users/me", headers=auth(token)).json()
    assert me["email"] == "menna@example.com" and me["role"] == "business_owner"
    assert "password_hash" not in me


def test_duplicate_and_bad_login(client):
    signup(client)
    assert signup(client).status_code == 409
    assert client.post("/api/auth/login", json={"email": "menna@example.com", "password": "nope"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "menna@example.com", "password": PW, "role": "marketing"}).status_code == 401


def test_me_requires_token(client):
    assert client.get("/api/users/me").status_code == 401
    assert client.get("/api/users/me", headers=auth("garbage")).status_code == 401


def test_forgot_and_reset(client):
    signup(client)
    ghost = client.post("/api/auth/forgot-password", json={"email": "ghost@example.com"}).json()
    assert ghost["dev_reset_token"] is None
    tok = client.post("/api/auth/forgot-password", json={"email": "menna@example.com"}).json()["dev_reset_token"]
    r = client.post("/api/auth/reset-password", json={"token": tok, "new_password": STRONG, "confirm_password": STRONG})
    assert r.status_code == 200
    assert client.post("/api/auth/login", json={"email": "menna@example.com", "password": STRONG}).status_code == 200
    access = client.post("/api/auth/login", json={"email": "menna@example.com", "password": STRONG}).json()["access_token"]
    r = client.post("/api/auth/reset-password", json={"token": access, "new_password": STRONG, "confirm_password": STRONG})
    assert r.status_code == 400   # an access token must not work as a reset token


def test_change_password(client):
    token = signup(client).json()["access_token"]
    r = client.post("/api/auth/change-password", headers=auth(token),
                    json={"current_password": "wrong", "new_password": STRONG, "confirm_password": STRONG})
    assert r.status_code == 400
    r = client.post("/api/auth/change-password", headers=auth(token),
                    json={"current_password": PW, "new_password": STRONG, "confirm_password": "different-one-123"})
    assert r.status_code == 422
    r = client.post("/api/auth/change-password", headers=auth(token),
                    json={"current_password": PW, "new_password": STRONG, "confirm_password": STRONG})
    assert r.status_code == 200


def test_update_profile(client):
    token = signup(client).json()["access_token"]
    signup(client, email="other@example.com")
    r = client.patch("/api/users/me", headers=auth(token), json={"full_name": "Menna G.", "about": "Hello"})
    assert r.status_code == 200 and r.json()["full_name"] == "Menna G."
    assert client.patch("/api/users/me", headers=auth(token), json={"email": "other@example.com"}).status_code == 409
