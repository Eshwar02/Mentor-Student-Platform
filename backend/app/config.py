from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "sqlite:///./mentor_platform.db"
    jwt_secret: str = "change-me-before-deploy"
    jwt_algorithm: str = "HS256"
    access_token_minutes: int = 720
    cors_origins: str = "http://localhost:3000"
    code_execution_enabled: bool = True
    code_timeout_seconds: int = 5
    code_max_chars: int = 20000

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")


settings = Settings()
