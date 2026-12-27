import threading
from contextlib import asynccontextmanager
import logging
import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from .routes import router
from .rate_limit import RateLimitMiddleware
from .etag import ETagMiddleware
from .services.win_prediction import init_model
import uvicorn

logger = logging.getLogger(__name__)


def _warm_caches() -> None:
    """Prime caches after the server is already accepting requests (a request that beats a
    warmup step just computes the same cached value itself)."""
    try:
        # First: the Model Takibi page (paper trading) is the heaviest cold compute.
        from datetime import datetime
        from src.core.season_utils import get_default_season
        from .services.injury_history import injuries_payload
        from .services.paper_trading import paper_trading_report
        from src.ingestion.nba_injury_report import ET
        season = get_default_season()
        paper_trading_report(season)
        injuries_payload(season, datetime.now(ET).strftime("%Y-%m-%d"))
    except Exception as e:
        logger.warning("Paper trading / injuries warmup failed on startup: %s", e)

    try:
        from .services.frontend_data import warm_up_cache
        warm_up_cache()
    except Exception as e:
        logger.warning("Frontend cache warmup failed on startup: %s", e)

    try:
        # The first lineup request would otherwise spend ~6 s reading the season's player data.
        from src.core.season_utils import get_default_season
        from .services.player_projection import warm_player_history
        warm_player_history(get_default_season())
    except Exception as e:
        logger.warning("Player data warmup failed on startup: %s", e)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        init_model()
    except Exception as e:
        logger.warning("Model load failed on startup: %s", e)

    threading.Thread(target=_warm_caches, name="cache-warmup", daemon=True).start()

    if os.environ.get("NBA_AUTO_CATCH_UP") == "1":
        from .services.data_sync import start_background_catch_up
        start_background_catch_up()

    try:
        from .services.slate_warmup import start_background_warmup
        start_background_warmup()
    except Exception as e:
        logger.warning("Slate warmup could not start: %s", e)

    yield


app = FastAPI(title="NBA Win Probability ML Service", lifespan=lifespan)

def _parse_allowed_origins() -> list[str]:
    raw = os.environ.get("ALLOWED_ORIGINS", "").strip()
    if not raw:
        return [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:5174",
            "http://127.0.0.1:5174",
        ]
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


def _local_origin_regex() -> str | None:
    if os.environ.get("ALLOWED_ORIGINS", "").strip():
        return None
    return r"^https?://(localhost|127\.0\.0\.1):51\d\d$"


# Allow local frontend connections during development
app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_allowed_origins(),
    allow_origin_regex=_local_origin_regex(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(ETagMiddleware)
app.add_middleware(RateLimitMiddleware)
# Store documents are JSON of 0.1-1.3 MB; gzip cuts them by roughly 85% on the wire.
app.add_middleware(GZipMiddleware, minimum_size=1024, compresslevel=5)
app.include_router(router)


if __name__ == '__main__':
    uvicorn.run("app.main:app", host="127.0.0.1", port=8001, reload=False)
