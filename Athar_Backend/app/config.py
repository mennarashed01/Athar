import os

from dotenv import load_dotenv

load_dotenv()      # reads a local .env file if there is one (on a server you set real environment variables instead)

SECRET_KEY = os.getenv("SECRET_KEY", "dev-secret-change-me-please-use-a-long-one")


def normalize_db_url(url: str) -> str:
    """Hosts give 'postgres://...' or 'postgresql://...'; SQLAlchemy needs to be told to use the psycopg driver."""
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


DATABASE_URL = normalize_db_url(os.getenv("DATABASE_URL", "sqlite:///./data/athar.db"))
DEBUG = os.getenv("DEBUG", "true").lower() == "true"
CORS_ORIGINS = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")]

ACCESS_TOKEN_MINUTES = 60 * 24      # 24h: fine for a course project
RESET_TOKEN_MINUTES = 30
SIGNUP_MIN_PASSWORD = 8
STRONG_MIN_PASSWORD = 12            # used for change / reset password (per the UI text)
ALGORITHM = "HS256"

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "data/uploads")
MAX_UPLOAD_MB = 50
CURRENCY = "EGP"

DEMO_ENABLED = os.getenv("DEMO_ENABLED", "true").lower() == "true"
DEMO_EMAIL = "demo@athar.example"
DEMO_WORKSPACE = "Athar demo"
DEMO_CUSTOMERS = int(os.getenv("DEMO_CUSTOMERS", "1500"))


def check_production_config() -> None:
    """On a real server (DEBUG=false) refuse to start with the public default secret: anyone could forge login tokens."""
    if not DEBUG and SECRET_KEY.startswith("dev-secret"):
        raise RuntimeError("Set the SECRET_KEY environment variable to a long random string before running with DEBUG=false.")
