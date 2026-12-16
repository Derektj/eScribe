from fastapi import FastAPI, APIRouter, HTTPException, Header, Request
from fastapi.responses import HTMLResponse
from fastapi.staticfiles import StaticFiles
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
import os
import logging
import uuid
import httpx
from pathlib import Path
from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime, timezone, timedelta

from fonts_data import CURATED_FONTS, LICENSE_INFO
from extra_fonts import EXTRA_FONTS
from resume_cover_samples import RESUME_SAMPLES
from templates_data import TEMPLATES
from template_localization import localize
from thumbnail_render import (
    THUMB_DIR,
    ensure_thumbnail,
    generate_all_in_background,
)


ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

mongo_url = os.environ['MONGO_URL']
client = AsyncIOMotorClient(mongo_url)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="FreeType Document Editor API")
api_router = APIRouter(prefix="/api")


# ---------- Startup / indexes ----------
@app.on_event("startup")
async def startup_indexes():
    try:
        await db.users.create_index("email", unique=True)
        await db.users.create_index("user_id", unique=True)
        await db.user_sessions.create_index("session_token", unique=True)
        await db.user_sessions.create_index("user_id")
        # TTL: remove docs whose expires_at is in the past.
        await db.user_sessions.create_index("expires_at", expireAfterSeconds=0)
    except Exception as e:
        logging.warning("Index creation failed (may already exist): %s", e)
    # Kick off cover/monogram thumbnail generation in the background so
    # the Settings Preview Gallery's first visit has real art ready.
    # Won't block startup — the worker thread runs independently and
    # each thumbnail is cached on disk by content hash.
    try:
        generate_all_in_background(TEMPLATES)
    except Exception as e:
        logging.warning("Thumbnail pre-render failed to start: %s", e)


# ---------- Models ----------
class DocumentBase(BaseModel):
    title: str = "Untitled document"
    content_html: str = ""
    content_text: str = ""
    font_family: str = "Fraunces"
    font_size: int = 16


class DocumentCreate(DocumentBase):
    pass


class DocumentUpdate(BaseModel):
    title: Optional[str] = None
    content_html: Optional[str] = None
    content_text: Optional[str] = None
    font_family: Optional[str] = None
    font_size: Optional[int] = None


class Document(DocumentBase):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class DocumentListItem(BaseModel):
    id: str
    title: str
    updated_at: datetime
    created_at: datetime
    font_family: str
    content_preview: str = ""
    word_count: int = 0


class Font(BaseModel):
    family: str
    license: str
    license_name: str
    category: str
    description: str
    ttf: str
    min_tier: str = "blueprint"


class TemplateSummary(BaseModel):
    id: str
    name: str
    category: str
    # Pending-design placeholder slots carry `min_tier=None` until the
    # product owner designates each slot's tier (see memory/plans.md
    # M5). The frontend ignores entries where `pending_design=True`
    # outside the Preview Gallery.
    min_tier: Optional[str] = None
    icon: str
    description: str
    type: Optional[str] = None
    attribution: Optional[str] = None
    recreate_forward: Optional[bool] = None
    orientation: str = "portrait"
    legacy_ids: Optional[List[str]] = None
    # ----- Preview-Gallery metadata -----
    # 1-based slot number within its type's 7×7 grid (covers 1-49,
    # monograms 1-49, plus a V6 overflow row below). Always present on
    # covers and monograms; absent on body templates.
    slot: Optional[int] = None
    pending_design: bool = False
    archetype: Optional[str] = None
    palette: Optional[str] = None
    # Theme-grouping key — same string across the original and all its
    # variants (e.g., "book" for cover_book, cover_book_v2, …).
    theme: Optional[str] = None
    # 1-based variant index within a theme. Variant 1 is the hand-
    # authored original; 2-7 (covers) or 2-8 (monograms) are procedural.
    variant: Optional[int] = None


class TemplateFull(TemplateSummary):
    html: str


class TrialIn(BaseModel):
    device_id: str
    tier: str


class TrialOut(BaseModel):
    tier: str
    started_at: datetime
    ends_at: datetime
    already_used: bool = False


class LicenseDetail(BaseModel):
    code: str
    name: str
    description: str
    url: str


class SessionExchangeIn(BaseModel):
    session_id: str


class AuthUser(BaseModel):
    user_id: str
    email: str
    name: str
    picture: Optional[str] = None


class SessionExchangeOut(BaseModel):
    session_token: str
    user: AuthUser


# ---------- Auth helpers ----------
async def get_current_user(authorization: Optional[str] = Header(default=None)) -> Optional[dict]:
    """Return the user dict if the request has a valid session token,
    else None. Never raises — anonymous access is allowed for most
    endpoints, and each endpoint decides whether to require auth."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization[len("Bearer "):].strip()
    if not token:
        return None
    session = await db.user_sessions.find_one({"session_token": token}, {"_id": 0})
    if not session:
        return None
    expires_at = session.get("expires_at")
    if isinstance(expires_at, datetime):
        if expires_at.tzinfo is None:
            expires_at = expires_at.replace(tzinfo=timezone.utc)
        if expires_at < datetime.now(timezone.utc):
            return None
    user = await db.users.find_one({"user_id": session["user_id"]}, {"_id": 0})
    return user


async def require_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    user = await get_current_user(authorization)
    if not user:
        raise HTTPException(status_code=401, detail="Not authenticated")
    return user


# ---------- Documents CRUD (user-scoped when authenticated) ----------
def _to_document(doc: dict) -> Document:
    doc.pop("_id", None)
    return Document(**{k: v for k, v in doc.items() if k in Document.model_fields})


import re as _re

_TAG_RE = _re.compile(r"<[^>]*>")

def _preview_from_html(html: str) -> str:
    """Strip HTML tags for a short preview snippet."""
    if not html:
        return ""
    stripped = _TAG_RE.sub(" ", html)
    return " ".join(stripped.split())[:140]


def _to_list_item(doc: dict) -> DocumentListItem:
    text = (doc.get("content_text") or "").strip()
    preview = text[:140]
    word_count = len(text.split()) if text else 0
    return DocumentListItem(
        id=doc["id"],
        title=doc.get("title") or "Untitled document",
        updated_at=doc.get("updated_at") or datetime.now(timezone.utc),
        created_at=doc.get("created_at") or datetime.now(timezone.utc),
        font_family=doc.get("font_family") or "Fraunces",
        content_preview=preview,
        word_count=word_count,
    )


def _owner_filter(user: Optional[dict]) -> dict:
    if user:
        return {"user_id": user["user_id"]}
    # Anonymous documents (no user_id or explicit None).
    return {"$or": [{"user_id": None}, {"user_id": {"$exists": False}}]}


@api_router.get("/")
async def root():
    return {"message": "FreeType Document Editor API", "status": "ok"}


@api_router.get("/documents", response_model=List[DocumentListItem])
async def list_documents(authorization: Optional[str] = Header(default=None)):
    user = await get_current_user(authorization)
    query = {"deleted_at": {"$in": [None, False]}, **_owner_filter(user)}
    cursor = db.documents.find(query, {"_id": 0}).sort("updated_at", -1)
    docs = await cursor.to_list(1000)
    return [_to_list_item(d) for d in docs]


@api_router.post("/documents", response_model=Document)
async def create_document(payload: DocumentCreate, authorization: Optional[str] = Header(default=None)):
    user = await get_current_user(authorization)
    document = Document(**payload.model_dump())
    doc_dict = document.model_dump()
    doc_dict["deleted_at"] = None
    doc_dict["user_id"] = user["user_id"] if user else None
    await db.documents.insert_one(doc_dict.copy())
    return document


@api_router.get("/documents/{document_id}", response_model=Document)
async def get_document(document_id: str, authorization: Optional[str] = Header(default=None)):
    user = await get_current_user(authorization)
    doc = await db.documents.find_one(
        {"id": document_id, "deleted_at": {"$in": [None, False]}, **_owner_filter(user)},
        {"_id": 0},
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    return _to_document(doc)


@api_router.put("/documents/{document_id}", response_model=Document)
async def update_document(
    document_id: str,
    payload: DocumentUpdate,
    authorization: Optional[str] = Header(default=None),
):
    user = await get_current_user(authorization)
    existing = await db.documents.find_one(
        {"id": document_id, "deleted_at": {"$in": [None, False]}, **_owner_filter(user)},
        {"_id": 0},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Document not found")

    updates = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    updates["updated_at"] = datetime.now(timezone.utc)

    # Snapshot the PREVIOUS state into `document_versions` if enough
    # time has passed since the last snapshot for this doc AND the
    # content actually changed. 60-second throttle keeps a rapid
    # autosave burst from producing dozens of near-identical
    # snapshots.
    content_changing = (
        "content_html" in updates and updates["content_html"] != existing.get("content_html")
    ) or (
        "title" in updates and updates["title"] != existing.get("title")
    )
    if content_changing:
        latest = await db.document_versions.find_one(
            {"document_id": document_id},
            sort=[("created_at", -1)],
        )
        should_snapshot = True
        if latest and latest.get("created_at"):
            last = latest["created_at"]
            if last.tzinfo is None:
                last = last.replace(tzinfo=timezone.utc)
            if (datetime.now(timezone.utc) - last).total_seconds() < 60:
                should_snapshot = False
        if should_snapshot:
            snap_id = str(uuid.uuid4())
            preview_text = _preview_from_html(existing.get("content_html", ""))
            await db.document_versions.insert_one({
                "id": snap_id,
                "document_id": document_id,
                "user_id": existing.get("user_id"),
                "title": existing.get("title", ""),
                "content_html": existing.get("content_html", ""),
                "content_text": existing.get("content_text", ""),
                "font_family": existing.get("font_family", "Fraunces"),
                "content_preview": preview_text,
                "word_count": len((existing.get("content_text") or "").split()),
                "created_at": datetime.now(timezone.utc),
            })

    await db.documents.update_one({"id": document_id}, {"$set": updates})
    existing.update(updates)
    return _to_document(existing)


class DocumentVersionSummary(BaseModel):
    id: str
    document_id: str
    title: str
    font_family: str
    content_preview: str
    word_count: int
    created_at: datetime


class DocumentVersionFull(DocumentVersionSummary):
    content_html: str
    content_text: str


def _to_version_summary(v: dict) -> DocumentVersionSummary:
    return DocumentVersionSummary(
        id=v["id"],
        document_id=v["document_id"],
        title=v.get("title", ""),
        font_family=v.get("font_family", "Fraunces"),
        content_preview=v.get("content_preview", ""),
        word_count=v.get("word_count", 0),
        created_at=v["created_at"],
    )


@api_router.get(
    "/documents/{document_id}/versions",
    response_model=List[DocumentVersionSummary],
)
async def list_versions(
    document_id: str,
    authorization: Optional[str] = Header(default=None),
):
    user = await get_current_user(authorization)
    # Ownership guard — 404 if the doc isn't the writer's.
    owned = await db.documents.find_one(
        {"id": document_id, **_owner_filter(user)},
        {"_id": 0, "id": 1},
    )
    if not owned:
        raise HTTPException(status_code=404, detail="Document not found")
    cursor = db.document_versions.find(
        {"document_id": document_id},
        {"_id": 0, "content_html": 0, "content_text": 0},
    ).sort("created_at", -1).limit(200)
    versions = await cursor.to_list(length=200)
    return [_to_version_summary(v) for v in versions]


@api_router.get(
    "/documents/{document_id}/versions/{version_id}",
    response_model=DocumentVersionFull,
)
async def get_version(
    document_id: str,
    version_id: str,
    authorization: Optional[str] = Header(default=None),
):
    user = await get_current_user(authorization)
    owned = await db.documents.find_one(
        {"id": document_id, **_owner_filter(user)},
        {"_id": 0, "id": 1},
    )
    if not owned:
        raise HTTPException(status_code=404, detail="Document not found")
    v = await db.document_versions.find_one(
        {"id": version_id, "document_id": document_id},
        {"_id": 0},
    )
    if not v:
        raise HTTPException(status_code=404, detail="Version not found")
    return DocumentVersionFull(
        id=v["id"],
        document_id=v["document_id"],
        title=v.get("title", ""),
        font_family=v.get("font_family", "Fraunces"),
        content_preview=v.get("content_preview", ""),
        word_count=v.get("word_count", 0),
        created_at=v["created_at"],
        content_html=v.get("content_html", ""),
        content_text=v.get("content_text", ""),
    )


@api_router.post(
    "/documents/{document_id}/versions/{version_id}/restore",
    response_model=Document,
)
async def restore_version(
    document_id: str,
    version_id: str,
    authorization: Optional[str] = Header(default=None),
):
    """Restore a version onto the document. Current state is snapshotted first."""
    user = await get_current_user(authorization)
    doc = await db.documents.find_one(
        {"id": document_id, "deleted_at": {"$in": [None, False]}, **_owner_filter(user)},
        {"_id": 0},
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")
    v = await db.document_versions.find_one(
        {"id": version_id, "document_id": document_id},
        {"_id": 0},
    )
    if not v:
        raise HTTPException(status_code=404, detail="Version not found")
    # Snapshot current before we overwrite so a wrong-restore is reversible.
    snap_id = str(uuid.uuid4())
    await db.document_versions.insert_one({
        "id": snap_id,
        "document_id": document_id,
        "user_id": doc.get("user_id"),
        "title": doc.get("title", ""),
        "content_html": doc.get("content_html", ""),
        "content_text": doc.get("content_text", ""),
        "font_family": doc.get("font_family", "Fraunces"),
        "content_preview": _preview_from_html(doc.get("content_html", "")),
        "word_count": len((doc.get("content_text") or "").split()),
        "created_at": datetime.now(timezone.utc),
    })
    updates = {
        "title": v.get("title", doc.get("title", "")),
        "content_html": v.get("content_html", ""),
        "content_text": v.get("content_text", ""),
        "font_family": v.get("font_family", doc.get("font_family", "Fraunces")),
        "updated_at": datetime.now(timezone.utc),
    }
    await db.documents.update_one({"id": document_id}, {"$set": updates})
    doc.update(updates)
    return _to_document(doc)


@api_router.delete("/documents/{document_id}")
async def delete_document(document_id: str, authorization: Optional[str] = Header(default=None)):
    user = await get_current_user(authorization)
    result = await db.documents.update_one(
        {"id": document_id, "deleted_at": {"$in": [None, False]}, **_owner_filter(user)},
        {"$set": {"deleted_at": datetime.now(timezone.utc)}},
    )
    if result.matched_count == 0:
        raise HTTPException(status_code=404, detail="Document not found")
    return {"success": True}


@api_router.post("/documents/{document_id}/duplicate", response_model=Document)
async def duplicate_document(
    document_id: str,
    payload: Optional[dict] = None,
    authorization: Optional[str] = Header(default=None),
):
    """Save As — clone the document under a new title. Body: {title?: str}."""
    user = await get_current_user(authorization)
    existing = await db.documents.find_one(
        {"id": document_id, "deleted_at": {"$in": [None, False]}, **_owner_filter(user)},
        {"_id": 0},
    )
    if not existing:
        raise HTTPException(status_code=404, detail="Document not found")

    new_title = (payload or {}).get("title") if payload else None
    if not new_title:
        base = existing.get("title") or "Untitled"
        new_title = f"Copy of {base}"
    # Soft cap on title length (matches frontend input)
    new_title = str(new_title)[:120]

    clone = Document(
        title=new_title,
        content_html=existing.get("content_html", ""),
        content_text=existing.get("content_text", ""),
        font_family=existing.get("font_family", "Fraunces"),
        font_size=existing.get("font_size", 16),
    )
    doc_dict = clone.model_dump()
    doc_dict["deleted_at"] = None
    doc_dict["user_id"] = user["user_id"] if user else None
    await db.documents.insert_one(doc_dict.copy())
    return clone


# ---------- Fonts ----------
def _all_fonts():
    result = []
    for f in CURATED_FONTS:
        result.append({**f, "min_tier": "blueprint"})
    for f in EXTRA_FONTS:
        result.append(f)
    return result


@api_router.get("/fonts", response_model=List[Font])
async def list_fonts(license: Optional[str] = None, category: Optional[str] = None):
    fonts = _all_fonts()
    if license and license.upper() != "ALL":
        fonts = [f for f in fonts if f["license"] == license.upper()]
    if category and category.lower() != "all":
        fonts = [f for f in fonts if f["category"] == category.lower()]
    return [
        Font(
            family=f["family"],
            license=f["license"],
            license_name=LICENSE_INFO[f["license"]]["name"],
            category=f["category"],
            description=f["description"],
            ttf=f["ttf"],
            min_tier=f.get("min_tier", "blueprint"),
        )
        for f in fonts
    ]


@api_router.get("/fonts/licenses", response_model=List[LicenseDetail])
async def list_licenses():
    return [LicenseDetail(**info) for info in LICENSE_INFO.values()]


# ---------- Font TTF proxy ----------
#
# Resolves the current Google Fonts TTF for a family and streams the
# TrueType bytes back to the mobile client. We do this server-side for
# two reasons:
#   1. React Native's `fetch` on Android has an unreliable track record
#      with overriding the `User-Agent` header — and Google Fonts uses
#      UA sniffing to decide whether to serve WOFF2 (modern browsers),
#      EOT (IE), or plain TTF (Safari 4 / iOS 4). Here we control the
#      request headers in Python so the UA actually lands.
#   2. The gstatic `/v39/....ttf` URLs are version-pinned and go 404
#      when Google bumps the version. Resolving through the CSS API
#      every time is self-healing.
#
# The response is a static .ttf download that the mobile app saves to
# its sandbox with expo-file-system.

import re  # noqa: E402 — local import keeps the module-level block tidy

from fastapi.responses import StreamingResponse  # noqa: E402

# Safari 4 on Mac OS X 10.5 — Google Fonts answers with plain TTF for
# this UA (modern browsers get WOFF2, IE gets EOT; this is the Goldilocks UA).
_LEGACY_UA = (
    "Mozilla/5.0 (Macintosh; U; Intel Mac OS X 10_5_7; en-us) "
    "AppleWebKit/530.19 (KHTML, like Gecko) Version/4.0.2 Safari/530.19"
)

_ttf_url_cache: dict[str, str] = {}


async def _resolve_google_ttf_url(family: str) -> Optional[str]:
    """Hits the Google Fonts CSS API with a Safari-4 UA and returns the
    first `url(...)` in the stylesheet. Cached per-family per-process.
    """
    if family in _ttf_url_cache:
        return _ttf_url_cache[family]
    css_url = f"https://fonts.googleapis.com/css?family={family.replace(' ', '+')}"
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=True) as c:
            r = await c.get(css_url, headers={"User-Agent": _LEGACY_UA})
            if r.status_code != 200:
                return None
            match = re.search(r"url\(([^)]+)\)", r.text)
            if not match:
                return None
            resolved = match.group(1).strip().strip("'\"")
            _ttf_url_cache[family] = resolved
            return resolved
    except Exception:
        return None


@api_router.get("/fonts/ttf")
async def get_font_ttf(family: str):
    """Stream the current TrueType bytes for a Google Font family."""
    data = await _fetch_ttf_bytes(family)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Font '{family}' not available")
    safe_name = re.sub(r"[^A-Za-z0-9_-]", "_", family)
    return StreamingResponse(
        iter([data]),
        media_type="font/ttf",
        headers={
            "Content-Disposition": f'inline; filename="{safe_name}.ttf"',
            "Cache-Control": "public, max-age=2592000",  # 30d
        },
    )


# ---------- Font preview PNG ----------
#
# React Native's `Text` on Expo Go Android does not reliably pick up
# fonts registered at runtime via `Font.loadAsync({ uri })` — the TTF
# downloads and registers, but the text engine keeps rendering in the
# system fallback. That's a well-known Expo Go limitation (fixed only
# in a dev/production build).
#
# To let writers actually SEE the fonts in the picker without forcing
# a native build, we render a preview PNG server-side using Pillow +
# the real TTF, and the mobile app displays the image. Pixel-perfect,
# works in every environment, no client-side font magic needed.

from io import BytesIO  # noqa: E402

from PIL import Image, ImageDraw, ImageFont  # noqa: E402

_ttf_bytes_cache: dict[str, bytes] = {}


async def _fetch_ttf_bytes(family: str) -> Optional[bytes]:
    """Resolves current Google TTF, downloads, verifies and caches."""
    if family in _ttf_bytes_cache:
        return _ttf_bytes_cache[family]
    url = await _resolve_google_ttf_url(family)
    if not url:
        return None
    try:
        async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as c:
            r = await c.get(url, headers={"User-Agent": _LEGACY_UA})
            if r.status_code != 200 or not r.content:
                return None
            head = r.content[:4]
            if head != b"\x00\x01\x00\x00" and head != b"OTTO":
                _ttf_url_cache.pop(family, None)
                return None
            _ttf_bytes_cache[family] = r.content
            return r.content
    except Exception:
        return None


# A small set of colors parsed from hex strings. Keeps styles aligned
# with the app's cream canvas by default.
def _parse_hex(hex_str: str, default: tuple) -> tuple:
    try:
        s = hex_str.lstrip("#")
        if len(s) == 6:
            return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))
    except Exception:
        pass
    return default


@api_router.get("/fonts/preview.png")
async def font_preview_png(
    family: str,
    text: str = "Aa Gg Qq Rr & — The quick brown fox",
    size: int = 48,
    width: int = 900,
    height: int = 120,
    fg: str = "#1B0F02",
    bg: str = "#FBF6E9",
):
    """Render `text` in `family` as a PNG and stream it back."""
    ttf_bytes = await _fetch_ttf_bytes(family)
    if not ttf_bytes:
        raise HTTPException(status_code=404, detail=f"Font '{family}' not available")

    # Clamp parameters to safe bounds — these are query strings from
    # mobile clients so defend against absurd values.
    size = max(10, min(200, int(size)))
    width = max(80, min(1600, int(width)))
    height = max(32, min(400, int(height)))
    text = text[:180]

    fg_rgb = _parse_hex(fg, (27, 15, 2))
    bg_rgb = _parse_hex(bg, (251, 246, 233))

    try:
        pil_font = ImageFont.truetype(BytesIO(ttf_bytes), size=size)
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not load TTF: {e}")

    # 2x supersample for sharper edges on high-DPI phone screens.
    scale = 2
    img = Image.new("RGB", (width * scale, height * scale), bg_rgb)
    draw = ImageDraw.Draw(img)
    try:
        scaled_font = ImageFont.truetype(BytesIO(ttf_bytes), size=size * scale)
    except Exception:
        scaled_font = pil_font

    # Vertically centre the baseline. Pillow 10+ returns bbox; older
    # Pillow has getsize. Try the new API first.
    try:
        bbox = draw.textbbox((0, 0), text, font=scaled_font)
        text_h = bbox[3] - bbox[1]
        y_offset = (height * scale - text_h) // 2 - bbox[1]
    except Exception:
        _, text_h = draw.textsize(text, font=scaled_font)  # type: ignore[attr-defined]
        y_offset = (height * scale - text_h) // 2

    draw.text((16 * scale, y_offset), text, fill=fg_rgb, font=scaled_font)

    # Downscale with Lanczos for a sharp, anti-aliased final image.
    img = img.resize((width, height), Image.Resampling.LANCZOS)

    buf = BytesIO()
    img.save(buf, format="PNG", optimize=True)
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="image/png",
        headers={
            "Cache-Control": "public, max-age=2592000",  # 30d
        },
    )


@api_router.get("/fonts/search", response_model=List[Font])
async def search_fonts(q: str = ""):
    query = q.strip().lower()
    all_fonts = _all_fonts()
    if not query:
        matches = all_fonts
    else:
        matches = [
            f for f in all_fonts
            if query in f["family"].lower()
            or query in f["category"].lower()
            or query in f["description"].lower()
        ]
    return [
        Font(
            family=f["family"],
            license=f["license"],
            license_name=LICENSE_INFO[f["license"]]["name"],
            category=f["category"],
            description=f["description"],
            ttf=f["ttf"],
            min_tier=f.get("min_tier", "blueprint"),
        )
        for f in matches
    ]


# ---------- Templates ----------
def _template_to_summary(t: dict) -> TemplateSummary:
    """Compact mapper used by every list endpoint — the three list routes
    propagate the exact same field set."""
    return TemplateSummary(
        id=t["id"],
        name=t["name"],
        category=t["category"],
        min_tier=t.get("min_tier"),
        icon=t["icon"],
        description=t["description"],
        type=t.get("type"),
        attribution=t.get("attribution"),
        recreate_forward=t.get("recreate_forward"),
        orientation=t.get("orientation", "portrait"),
        legacy_ids=t.get("legacy_ids"),
        slot=t.get("slot"),
        pending_design=bool(t.get("pending_design", False)),
        archetype=t.get("archetype"),
        palette=t.get("palette"),
        theme=t.get("theme"),
        variant=t.get("variant"),
    )


@api_router.get("/templates", response_model=List[TemplateSummary])
async def list_templates(locale: Optional[str] = None):
    """Writer-facing list — HIDES pending_design placeholder slots so
    the generic Import rail stays clean. The Settings Preview Gallery
    uses /templates/gallery to see every slot.

    Pass `?locale=xx` (es/fr/de/pt/ru/hi/zh) to receive localized
    `name` + `description`; unknown or `en` locales return English."""
    return [
        _template_to_summary(localize(t, locale))
        for t in TEMPLATES
        if not t.get("pending_design")
    ]


@api_router.get("/templates/gallery", response_model=List[TemplateSummary])
async def list_templates_gallery(locale: Optional[str] = None):
    """Settings Preview Gallery — returns every cover + monogram
    including pending_design placeholders. Body templates are omitted
    since the Gallery only displays covers/monograms."""
    return [
        _template_to_summary(localize(t, locale))
        for t in TEMPLATES
        if t.get("type") in ("cover", "monogram_paper")
    ]


@api_router.get("/papers/{template_id}.svg")
async def get_paper_svg(template_id: str):
    """Full-page SVG of a monogram paper, drawn natively by the app so
    the paper picker shows exactly what lands in the document."""
    from fastapi.responses import Response
    from paper_art import paper_svg, parse_paper_id

    parsed = parse_paper_id(template_id)
    if not parsed:
        raise HTTPException(status_code=404, detail="Paper not found")
    return Response(
        content=paper_svg(*parsed),
        media_type="image/svg+xml",
        headers={"Cache-Control": "public, max-age=86400"},
    )


@api_router.get("/templates/{template_id}/thumbnail.png")
async def get_template_thumbnail(template_id: str):
    """Chromium-rendered PNG preview of a cover or monogram slot.
    Served to the Preview Gallery so writers see the actual art,
    not an abstract palette swatch. Rendering is lazy + cached by
    content hash — regenerates only when the slot's HTML changes."""
    from fastapi.responses import FileResponse

    tpl = None
    for t in TEMPLATES:
        if t["id"] == template_id or template_id in (t.get("legacy_ids") or []):
            tpl = t
            break
    if not tpl:
        raise HTTPException(status_code=404, detail="Template not found")
    if tpl.get("type") not in ("cover", "monogram_paper"):
        raise HTTPException(status_code=400, detail="Only covers and monograms have thumbnails")
    out = ensure_thumbnail(tpl)
    if not out or not out.exists():
        raise HTTPException(status_code=503, detail="Thumbnail renderer unavailable")
    return FileResponse(out, media_type="image/png")


@api_router.get("/templates/{template_id}", response_model=TemplateFull)
async def get_template(template_id: str, locale: Optional[str] = None):
    for t in TEMPLATES:
        if t["id"] == template_id:
            return TemplateFull(**localize(t, locale))
        # Legacy-id fallback — any document saved before the Oct 2026
        # monogram-rename still references `cover_resume_quill`, etc.
        # We resolve the current entry so saved docs keep rendering.
        legacy = t.get("legacy_ids") or []
        if template_id in legacy:
            return TemplateFull(**localize(t, locale))
    raise HTTPException(status_code=404, detail="Template not found")


@api_router.get("/templates-full", response_model=List[TemplateFull])
async def list_templates_full(locale: Optional[str] = None):
    """Return every template INCLUDING its full HTML. Used by the editor's
    Import dropdown so each cover tile can render a live thumbnail
    without issuing one /templates/{id} round-trip per card.

    `pending_design` placeholder slots are hidden here too — the editor
    Import rail should not expose undesignated covers to the writer.

    Pass `?locale=xx` to receive localized name, description, and
    HTML content (if cached translations exist)."""
    return [
        TemplateFull(**localize(t, locale))
        for t in TEMPLATES
        if not t.get("pending_design")
    ]


# ---------- Server-side trials ----------
@api_router.post("/trials", response_model=TrialOut)
async def start_trial(payload: TrialIn, authorization: Optional[str] = Header(default=None)):
    tier = payload.tier.strip().lower()
    if tier not in {"blueprint", "author", "studio", "carpet"}:
        raise HTTPException(status_code=400, detail="Invalid tier")
    device_id = payload.device_id.strip()
    if not device_id:
        raise HTTPException(status_code=400, detail="Missing device_id")

    user = await get_current_user(authorization)
    scope = {"device_id": device_id}
    if user:
        scope["user_id"] = user["user_id"]

    existing = await db.trials.find_one(scope, {"_id": 0})
    if existing:
        started = existing["started_at"]
        if isinstance(started, datetime) and started.tzinfo is None:
            started = started.replace(tzinfo=timezone.utc)
        return TrialOut(
            tier=existing["tier"],
            started_at=started,
            ends_at=started + timedelta(days=7),
            already_used=True,
        )

    now = datetime.now(timezone.utc)
    doc = {**scope, "tier": tier, "started_at": now}
    await db.trials.insert_one(doc.copy())
    return TrialOut(tier=tier, started_at=now, ends_at=now + timedelta(days=7), already_used=False)


@api_router.get("/trials/mine", response_model=Optional[TrialOut])
async def get_trial(device_id: str, authorization: Optional[str] = Header(default=None)):
    device_id = device_id.strip()
    if not device_id:
        raise HTTPException(status_code=400, detail="Missing device_id")

    user = await get_current_user(authorization)
    query = {"device_id": device_id}
    if user:
        query = {"$or": [{"device_id": device_id}, {"user_id": user["user_id"]}]}

    doc = await db.trials.find_one(query, {"_id": 0})
    if not doc:
        return None
    started = doc["started_at"]
    if isinstance(started, datetime) and started.tzinfo is None:
        started = started.replace(tzinfo=timezone.utc)
    return TrialOut(
        tier=doc["tier"],
        started_at=started,
        ends_at=started + timedelta(days=7),
        already_used=True,
    )


# ---------- Auth (retired Sep 2026) ----------
# The Emergent Google OAuth session-exchange / me / logout routes
# were removed in the offline-first cleanup. MEE is device-local
# only; every document lives on the writer's phone. The auth
# middleware `get_current_user` / `require_current_user` stays in
# place as a safety net — with no auth headers ever sent, every
# request naturally falls back to the anonymous document pool.


app.include_router(api_router)


# ---------- Résumé cover sample preview (one-off picker page) ----------
@app.get("/api/resume-cover-samples/{sample_id}", response_class=HTMLResponse)
async def resume_cover_sample_single(sample_id: str):
    for s in RESUME_SAMPLES:
        if s["id"] == sample_id:
            # Fixed 8.5x11 paper-ratio preview container for consistent
            # screenshots across all 5 samples.
            return (
                '<!doctype html><html><head><meta charset="utf-8"/><style>'
                "html,body{margin:0;background:#F5F1E8;}"
                ".page{width:816px;height:1056px;margin:0 auto;background:#FFFDF7;"
                "box-shadow:0 10px 40px rgba(0,0,0,0.15);}"
                ".page > section{box-sizing:border-box;width:100%;height:100%;}"
                "</style></head><body>"
                '<div class="page">' + s["html"] + "</div></body></html>"
            )
    raise HTTPException(status_code=404, detail="sample not found")


@app.get("/api/resume-cover-samples", response_class=HTMLResponse)
async def resume_cover_sample_grid():
    cards = []
    for s in RESUME_SAMPLES:
        cards.append(
            f'<div class="card"><h2>{s["label"]}</h2>'
            f'<div class="paper">{s["html"]}</div>'
            f'<p class="id">id: <code>{s["id"]}</code></p></div>'
        )
    return (
        '<!doctype html><html><head><meta charset="utf-8"/>'
        "<title>Résumé Cover Samples</title><style>"
        "body{font-family:-apple-system,Georgia,serif;background:#1C1C1A;"
        "color:#FBF6E9;margin:0;padding:32px;}"
        "h1{margin:0 0 24px;font-size:26px;}"
        ".grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(360px,1fr));gap:24px;}"
        ".card{background:#28261F;border-radius:14px;padding:16px;}"
        ".card h2{margin:0 0 12px;font-size:18px;color:#FFB74D;}"
        ".paper{aspect-ratio:8.5/11;width:100%;background:#FFFDF7;overflow:hidden;"
        "transform-origin:top left;position:relative;}"
        ".paper > section{box-sizing:border-box;width:816px;height:1056px;"
        "transform:scale(0.43);transform-origin:top left;}"
        ".id{color:#999;font-size:11px;margin:8px 0 0;}"
        "code{background:#000;padding:2px 6px;border-radius:4px;}"
        "</style></head><body><h1>🎨 Résumé Cover Samples</h1>"
        '<div class="grid">' + "".join(cards) + "</div></body></html>"
    )


# ---------- Crucible art gallery (one-off asset drop) ----------
# Serves the generated art directly under /api/art/ so the user can
# right-click → Save As on each PNG from a browser. The gallery page at
# /api/art lists every image with a download button.
_ART_DIRS = {
    "no-worker": Path("/app/frontend/public_art"),
    "with-worker": Path("/app/frontend/public_art_with_worker"),
}
for _ in _ART_DIRS.values():
    _.mkdir(parents=True, exist_ok=True)
app.mount("/api/art/files/no-worker",
          StaticFiles(directory=str(_ART_DIRS["no-worker"])),
          name="art-no-worker")
app.mount("/api/art/files/with-worker",
          StaticFiles(directory=str(_ART_DIRS["with-worker"])),
          name="art-with-worker")


@app.get("/api/art", response_class=HTMLResponse)
async def art_gallery():
    """One-page browsable gallery of the crucible art drop."""
    sections = []
    for key, base in _ART_DIRS.items():
        label = "Without Steelworker" if key == "no-worker" else "With Steelworker"
        concept_blocks = []
        if not base.exists():
            continue
        for concept_dir in sorted(base.iterdir()):
            if not concept_dir.is_dir():
                continue
            cards = []
            for f in sorted(concept_dir.iterdir()):
                if f.suffix.lower() != ".png":
                    continue
                rel = f"/api/art/files/{key}/{concept_dir.name}/{f.name}"
                cards.append(
                    f'<figure class="card"><a href="{rel}" download>'
                    f'<img src="{rel}" loading="lazy" alt="{f.name}"/></a>'
                    f'<figcaption>{f.name}'
                    f'<a class="dl" href="{rel}" download>⬇ download</a>'
                    f'</figcaption></figure>'
                )
            concept_blocks.append(
                f'<h3>{concept_dir.name.replace("_", " ").title()}</h3>'
                f'<div class="grid">{"".join(cards)}</div>'
            )
        sections.append(f'<section><h2>{label}</h2>{"".join(concept_blocks)}</section>')
    body = "".join(sections) or "<p>No art generated yet.</p>"
    return f"""<!doctype html><html><head><meta charset="utf-8"/>
<title>Crucible Art Gallery</title>
<style>
 body {{ font-family: -apple-system, Georgia, serif; background: #0F0F10;
         color: #FBF6E9; margin: 0; padding: 32px; }}
 h1 {{ font-size: 28px; margin: 0 0 8px; }}
 h2 {{ font-size: 20px; margin: 32px 0 12px; color: #FFB74D; }}
 h3 {{ font-size: 15px; margin: 20px 0 8px; opacity: 0.75;
       text-transform: uppercase; letter-spacing: 1px; }}
 .grid {{ display: grid; gap: 16px;
          grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }}
 .card {{ margin: 0; background: #1C1C1A; border-radius: 12px;
          overflow: hidden; border: 1px solid #333; }}
 .card img {{ width: 100%; aspect-ratio: 1 / 1; object-fit: cover; display: block; }}
 figcaption {{ padding: 10px 12px; font-size: 12px;
               display: flex; justify-content: space-between; align-items: center; gap: 8px; }}
 .dl {{ color: #FFB74D; text-decoration: none; font-weight: 600; }}
 .dl:hover {{ text-decoration: underline; }}
 p.intro {{ opacity: 0.75; max-width: 70ch; line-height: 1.5; margin: 0 0 16px; }}
</style></head><body>
<h1>🔥 Crucible Art Drop</h1>
<p class="intro">Three concepts (lightbulb · question mark · obscured) ×
three variants (a/b/c) × two engines (Gemini Nano Banana · OpenAI GPT
Image 1) × two scenes (crucible-only, crucible-with-steelworker).
Click any thumbnail or ⬇ to download the full-resolution PNG.</p>
{body}
</body></html>"""



app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

logging.basicConfig(
    level=logging.INFO,
    format='%(asctime)s - %(name)s - %(levelname)s - %(message)s'
)
logger = logging.getLogger(__name__)


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
