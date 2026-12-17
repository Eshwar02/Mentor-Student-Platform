from urllib.parse import quote, unquote

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings


class Base(DeclarativeBase):
    pass


def _normalize_database_url(raw: str) -> str:
    """Normalize Postgres URLs and safely encode credentials.

    Handles Supabase/Render URLs where the password contains raw special
    characters (for example ``@``), which otherwise get misparsed as part of
    the hostname.
    """
    url = (raw or "").strip()
    if url.startswith("postgres://"):
        url = "postgresql://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        rest = url[len("postgresql://") :]
        if "@" in rest:
            userinfo, hostinfo = rest.rsplit("@", 1)
            if ":" in userinfo:
                user, password = userinfo.split(":", 1)
            else:
                user, password = userinfo, ""
            user = quote(unquote(user), safe="")
            password = quote(unquote(password), safe="")
            url = f"postgresql+psycopg://{user}:{password}@{hostinfo}"
        else:
            url = "postgresql+psycopg://" + rest
    return url


database_url = _normalize_database_url(settings.database_url)
connect_args = (
    {"check_same_thread": False}
    if database_url.startswith("sqlite")
    else {"prepare_threshold": None}
    if database_url.startswith("postgresql+psycopg://")
    else {}
)
engine = create_engine(database_url, pool_pre_ping=True, connect_args=connect_args)
DBSession = sessionmaker(bind=engine, expire_on_commit=False)


def get_db():
    db = DBSession()
    try:
        yield db
    finally:
        db.close()
