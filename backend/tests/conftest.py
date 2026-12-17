import os
from pathlib import Path

TEST_DB = Path(__file__).with_name("test_platform.db")
if TEST_DB.exists():
    TEST_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"
os.environ.setdefault("JWT_SECRET", "test-secret-only")
