"""Explicit trusted origins shared by settings and legacy wildcard fallback."""

TRUSTED_ORIGINS = (
    "http://localhost:5173", "http://127.0.0.1:5173",
    "http://localhost:5174", "http://127.0.0.1:5174",
    "https://staging.news-con-seen.com", "https://news-con-seen.com",
    "https://www.news-con-seen.com",
)


def resolve_allowed_origins(value):
    origins = [origin.strip().rstrip("/") for origin in value.split(",") if origin.strip()]
    if not origins:
        raise RuntimeError("CORS_ALLOWED_ORIGINS must contain at least one trusted origin")
    return list(TRUSTED_ORIGINS) if "*" in origins else origins
