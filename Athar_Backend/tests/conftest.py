import os
os.environ.setdefault("DATABASE_URL", "sqlite:///./data/test.db")     # set DATABASE_URL yourself to run the tests on Postgres
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.database import Base, engine


@pytest.fixture()
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    with TestClient(app) as c:
        yield c
