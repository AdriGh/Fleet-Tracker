# -*- coding: utf-8 -*-
"""Escáner AI de documentos de taller (fase H2.5).

Sube un invoice/estimate/repair order (PDF o foto) y un modelo de visión
extrae los campos de la work order: unidad, fecha, millaje, issue,
mecánico y las líneas de partes/labor con costos. Salida ESTRUCTURADA
(JSON schema de Pydantic): nunca se parsea texto libre.

Proveedores, elegibles en `backend/docscan.local.json` (gitignored):

- "ollama" (GRATIS): modelo local vía Ollama en la propia PC.
  Setup una sola vez:  winget install Ollama.Ollama
                       ollama pull qwen2.5vl:7b   (~6 GB)
  Corre offline, costo cero, los documentos nunca salen de la máquina.
- "textract" (comercial, $0.008/página): AWS Textract AnalyzeExpense,
  el motor purpose-built de invoices que usan los SaaS grandes. Da
  vendor/fecha/invoice#/line items nativamente; los campos de flota
  (unit, odometer, complaint) se completan con el overlay heurístico
  sobre el texto detectado. Credenciales IAM con permiso
  textract:AnalyzeExpense; el ping usa STS GetCallerIdentity (gratis).
- "anthropic" (pago por uso): Claude vía API. Key de platform.claude.com.
- "groq" (RÁPIDO, free tier): Groq corre un modelo multimodal de Llama 4
  (meta-llama/llama-4-scout-17b-16e-instruct) en su hardware LPU, que hace
  la inferencia de visión en SEGUNDOS (vs ~1m40s del 7B local). API
  OpenAI-compatible: POST /openai/v1/chat/completions con las páginas del
  invoice como image_url base64 + el mismo prompt, salida JSON. Key de
  console.groq.com (groq_api_key en settings, o env GROQ_API_KEY).
- "auto": textract si hay credenciales AWS, si no anthropic si hay
  api_key, si no ollama (offline, default seguro). Groq NO entra en auto:
  se elige explícito con provider:"groq".

Además hay un fallback heurístico sin AI (regex sobre la capa de texto)
cuando el proveedor elegido no está disponible y el PDF es digital.

PDFs: primero se intenta la CAPA DE TEXTO (pypdf) — los PDFs digitales
de Fullbay/talleres casi siempre la tienen y el texto es más preciso y
rápido que la visión. Si es un escaneo sin texto, se renderizan las
primeras páginas a PNG (pypdfium2, licencia permisiva) y van por visión.

El test de conexión nunca factura: models.retrieve (Anthropic) o
GET /api/tags (Ollama).
"""

from __future__ import annotations

import base64
import io
import json
import os
import re
import time
from pathlib import Path

import httpx
from pydantic import BaseModel, Field, ValidationError

from .. import config

try:
    import anthropic
    _HAS_ANTHROPIC = True
except ImportError:                            # dep opcional
    _HAS_ANTHROPIC = False

try:
    from pypdf import PdfReader
    _HAS_PYPDF = True
except ImportError:
    _HAS_PYPDF = False

try:
    import pypdfium2 as pdfium
    _HAS_PDFIUM = True
except ImportError:
    _HAS_PDFIUM = False

try:
    import fitz  # PyMuPDF — render de PDF a PNG para la visión local
    _HAS_FITZ = True
except ImportError:
    _HAS_FITZ = False

try:
    import boto3
    from botocore.exceptions import BotoCoreError, ClientError
    _HAS_BOTO = True
except ImportError:
    _HAS_BOTO = False

SETTINGS_PATH = config.BACKEND_DIR / "docscan.local.json"
# Compat: la primera versión guardaba en anthropic.local.json.
_LEGACY_PATH = config.BACKEND_DIR / "anthropic.local.json"

DEFAULT_CLAUDE_MODEL = "claude-opus-4-8"
DEFAULT_OLLAMA_MODEL = "qwen2.5vl:7b"
DEFAULT_OLLAMA_URL = "http://127.0.0.1:11434"
# Groq: modelo multimodal de Llama 4 confirmado disponible en la key del
# usuario. Corre la visión en segundos en LPU.
DEFAULT_GROQ_MODEL = "meta-llama/llama-4-scout-17b-16e-instruct"
GROQ_BASE_URL = "https://api.groq.com/openai/v1"
_GROQ_TIMEOUT = 60                   # la inferencia tarda segundos, no minutos
_GROQ_MAX_IMAGES = 2                 # cap de páginas como en el camino Ollama

MEDIA_TYPES = {
    "application/pdf": "document",
    "image/jpeg": "image",
    "image/png": "image",
    "image/webp": "image",
    "image/gif": "image",
}
MAX_BYTES = 20 * 1024 * 1024          # 20 MB
_PDF_PAGES = 3                        # páginas a leer/renderizar
_MIN_TEXT = 200                       # chars para confiar en la capa de texto
_OLLAMA_TIMEOUT = 300                 # un 7B local puede tardar 1-2 min
_VISION_DPI = 170                     # DPI de render para la visión local
_VISION_PAGES = 2                     # páginas a mandar por visión (1-2)

_PROMPT = """\
This document is a truck repair shop invoice, estimate, or repair order
for a trucking fleet. One invoice can cover MORE THAN ONE job, sometimes
on different units (e.g. a PM on a tractor AND a tire on its trailer).
Extract the shared invoice fields and ONE complaint per distinct job.

Shared fields:
- vendor: the repair shop / vendor name (e.g. "Love's Truck Care",
  "Sounders Truck Repair"). Not the fleet's own name.
- vendor_city, vendor_state: the shop location (city and 2-letter state).
- service_date: the service / invoice / work order date as YYYY-MM-DD.
- invoice_number: the invoice number, or the work order number if that
  is the only number printed.

complaints: a list, ONE entry per distinct job/repair. If the invoice
shows one tractor job and one trailer job, return TWO complaints.
Each complaint:
- unit: the truck/trailer unit number that THIS job was done on
  (e.g. CF2246, 743451, MEM-1042). Prefer the fleet unit code over the
  VIN or plate. Tractor/Truck # and Trailer # are usually separate units.
- mileage: that unit's odometer / hubometer for this job, integer, no
  commas. Null if absent.
- detail: a SHORT, CLEAR description of the issue and work done, at most
  4 short lines. Plain prose, no part numbers or prices. E.g.
  "PM service - oil change with 10W30 and OEM filters (DD13)" or
  "LFO tire blown - replaced 295/75R22.5, aired to 100 psi".
- is_pm: true only if this job is a preventive maintenance service
  (full/wet service, oil change service, PM A/B).

lines: this is the MOST IMPORTANT field. Return EVERY billed item row in
the line-item table(s), one entry per row. Do NOT return an empty list:
a repair invoice ALWAYS has at least one part or labor line. Look for a
table with columns like DESCRIPTION, QTY/QUANTITY/EA, LIST PRICE,
PRODUCT, LABOR, EXTENSION (or PRICE/AMOUNT/TOTAL). Each row with a
description and a non-zero dollar amount is a line — include it.

For each line:
- kind: "part" for parts/materials/products, "labor" for labor, shop
  time, diagnostic, hook-up, inspection or service-call rows. If a row
  has a non-zero LABOR/SERVICE column it is "labor"; if it has a non-zero
  PRODUCT/PARTS column it is "part". When unsure, use "part".
- description: the item text from the row (e.g.
  "c&a parking lot no start", "J-Pro Hook Up", "Oil filter").
- qty: READ THE QUANTITY COLUMN CAREFULLY. It often comes (under QTY or
  EA) BEFORE the unit price and can be large (39 quarts of oil) or
  fractional (3.5 hours). qty = billed quantity (hours for labor). Never
  default qty to 1 when the document shows a different quantity.
- unit_cost: price per single unit or per hour (the LIST PRICE / unit
  price column, not the extension).
- total: the line total / EXTENSION if printed. The math must hold:
  qty x unit_cost = total.
- part_number: the manufacturer or vendor part number for a part (a
  column labeled PART #, PART NO, SKU, or an alphanumeric code next to
  the description, e.g. 23512595, DBL-7421). Leave it empty for labor
  lines and when no part number is printed.

Include rows even if their unit_cost is 0 but their extension/total is
non-zero. SKIP only summary / non-item rows: Subtotal, Total, Tax,
shop-supplies PERCENTAGE lines, fees, discounts, payments and balances.
A flat "Shop Supplies" charge with a dollar amount IS a part line —
include it.

grand_total: the FINAL printed grand total / amount due / invoice total of
the WHOLE document (the single bottom-line dollar figure the customer pays,
after tax and fees). Read it from the summary block (the line labeled
"Total", "Invoice Total", "Amount Due", "Balance Due" — NOT "Subtotal").
Return it as a number, no currency symbol or commas. Null if not printed.

Use null when a field is not in the document. Do not invent data.
"""


class WoLineExtract(BaseModel):
    kind: str = Field(description="part | labor")
    description: str
    qty: float = 1
    unit_cost: float = 0
    part_number: str = Field(
        default="",
        description="manufacturer/part number for a part line if printed "
                    "(e.g. a SKU like 23512595); empty for labor")
    total: float | None = Field(
        default=None,
        description="line total if printed on the document")


class WoComplaint(BaseModel):
    """Un job del invoice (puede haber varios, en distintas unidades)."""
    unit: str | None = None
    mileage: int | None = None
    detail: str = Field(default="",
                        description="short issue description, max 4 lines")
    is_pm: bool = False


class WoExtract(BaseModel):
    service_date: str | None = None
    vendor: str | None = None
    vendor_city: str | None = None
    vendor_state: str | None = None
    invoice_number: str | None = None
    mechanic: str | None = None
    # Total impreso del invoice (amount due / grand total). Sirve para la
    # reconciliación en el modal: si la suma de las líneas extraídas != este
    # valor, se avisa (el scan local sobre-extrae). Null si no se detecta.
    grand_total: float | None = None
    complaints: list[WoComplaint] = []
    lines: list[WoLineExtract] = []


# ----- Settings -----------------------------------------------------------

def _settings_path() -> Path:
    """Ubicación del docscan.local.json. En contenedores, FLEET_SECRETS_DIR
    (p.ej. /app/secrets, montado y persistente) tiene prioridad: así se
    configura el escaneo sin hornear el archivo en la imagen y sobrevive a los
    redeploys. En dev cae a backend/docscan.local.json (y al legacy)."""
    env_dir = os.environ.get("FLEET_SECRETS_DIR", "").strip()
    if env_dir:
        p = Path(env_dir) / "docscan.local.json"
        if p.exists():
            return p
    return SETTINGS_PATH if SETTINGS_PATH.exists() else _LEGACY_PATH


def load_settings() -> dict:
    path = _settings_path()
    data: dict = {}
    if path.exists():
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            data = {}
    return {
        # provider también por env (DOCSCAN_PROVIDER) para configurar en
        # contenedores sin archivo (p.ej. DOCSCAN_PROVIDER=groq en Dokploy).
        "provider": str(data.get("provider")
                        or os.environ.get("DOCSCAN_PROVIDER") or "auto"),
        "api_key": str(data.get("api_key") or ""),
        "model": str(data.get("model") or DEFAULT_CLAUDE_MODEL),
        "ollama_url": str(data.get("ollama_url") or DEFAULT_OLLAMA_URL),
        "ollama_model": str(data.get("ollama_model")
                            or DEFAULT_OLLAMA_MODEL),
        "aws_access_key_id": str(data.get("aws_access_key_id") or ""),
        "aws_secret_access_key": str(data.get("aws_secret_access_key")
                                     or ""),
        "aws_region": str(data.get("aws_region") or "us-east-1"),
        # Groq: la key sale del settings; si falta, cae al env GROQ_API_KEY.
        # El "model" de Groq es propio (Llama 4) para no pisar el de Claude.
        "groq_api_key": str(data.get("groq_api_key")
                            or os.environ.get("GROQ_API_KEY") or "").strip(),
        "groq_model": str(data.get("groq_model") or DEFAULT_GROQ_MODEL),
    }


def _has_aws(s: dict) -> bool:
    return bool(s["aws_access_key_id"] and s["aws_secret_access_key"])


def resolved_provider(s: dict | None = None) -> str:
    s = s or load_settings()
    if s["provider"] in ("anthropic", "ollama", "textract", "groq"):
        return s["provider"]
    # auto: el motor comercial primero, luego Claude, luego local gratis.
    # Groq NO entra en auto a propósito: se elige explícito (no se cambia el
    # default offline silenciosamente).
    if _has_aws(s):
        return "textract"
    if s["api_key"]:
        return "anthropic"
    return "ollama"


def status() -> tuple[str, str]:
    """(status, detail) para la lista de Connectivity, sin red."""
    s = load_settings()
    prov = resolved_provider(s)
    if prov == "textract":
        if not _has_aws(s):
            return "not_configured", "Configure AWS credentials"
        return "connected", f"AWS Textract · {s['aws_region']}"
    if prov == "anthropic":
        if not s["api_key"]:
            return "not_configured", "Configure an Anthropic API key"
        return "connected", f"Claude · {s['model']}"
    if prov == "groq":
        if not s["groq_api_key"]:
            return "not_configured", "Configure a Groq API key"
        return "connected", f"Groq · {s['groq_model']} (fast)"
    return "connected", f"Local Ollama · {s['ollama_model']} (free)"


# ----- Test de conexión ----------------------------------------------------

def _boto(s: dict, service: str):
    return boto3.client(
        service,
        region_name=s["aws_region"],
        aws_access_key_id=s["aws_access_key_id"],
        aws_secret_access_key=s["aws_secret_access_key"],
    )


async def ping() -> dict:
    """Chequeo vivo del proveedor activo. Nunca factura tokens/páginas."""
    s = load_settings()
    prov = resolved_provider(s)
    if prov == "textract":
        if not _HAS_BOTO:
            return {"ok": False, "detail": "pip install boto3"}
        if not _has_aws(s):
            return {"ok": False, "detail": "Not configured"}

        def sts_check() -> dict:
            t0 = time.monotonic()
            try:
                ident = _boto(s, "sts").get_caller_identity()
                ms = int((time.monotonic() - t0) * 1000)
                acct = ident.get("Account", "")
                return {"ok": True,
                        "detail": f"AWS account …{acct[-4:]} OK ({ms} ms) "
                                  f"· {s['aws_region']}"}
            except ClientError as exc:
                code = exc.response.get("Error", {}).get("Code", "")
                return {"ok": False, "detail": f"AWS: {code}"}
            except BotoCoreError as exc:
                return {"ok": False, "detail": type(exc).__name__}

        import asyncio
        return await asyncio.to_thread(sts_check)

    if prov == "anthropic":
        if not _HAS_ANTHROPIC:
            return {"ok": False, "detail": "pip install anthropic"}
        if not s["api_key"]:
            return {"ok": False, "detail": "Not configured"}
        t0 = time.monotonic()
        try:
            client = anthropic.AsyncAnthropic(api_key=s["api_key"])
            m = await client.models.retrieve(s["model"])
            ms = int((time.monotonic() - t0) * 1000)
            return {"ok": True, "detail": f"{m.display_name} OK ({ms} ms)"}
        except anthropic.AuthenticationError:
            return {"ok": False, "detail": "Invalid API key"}
        except anthropic.NotFoundError:
            return {"ok": False, "detail": f"Unknown model '{s['model']}'"}
        except anthropic.APIError as exc:
            return {"ok": False, "detail": type(exc).__name__}

    if prov == "groq":
        if not s["groq_api_key"]:
            return {"ok": False, "detail": "Not configured"}
        # GET /models con la key: gratis, valida key + disponibilidad.
        t0 = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=8) as client:
                r = await client.get(
                    f"{GROQ_BASE_URL}/models",
                    headers={"Authorization": f"Bearer {s['groq_api_key']}"})
        except httpx.HTTPError as exc:
            return {"ok": False, "detail": type(exc).__name__}
        ms = int((time.monotonic() - t0) * 1000)
        if r.status_code == 401:
            return {"ok": False, "detail": "Invalid Groq API key"}
        if r.status_code != 200:
            return {"ok": False, "detail": f"HTTP {r.status_code}"}
        ids = [m.get("id", "") for m in (r.json().get("data") or [])]
        want = s["groq_model"]
        if want in ids:
            return {"ok": True, "detail": f"{want} ready ({ms} ms) · fast"}
        # La key es válida aunque ese modelo puntual no aparezca listado.
        return {"ok": True,
                "detail": f"Groq OK ({ms} ms) · {len(ids)} models"}

    # Ollama local
    t0 = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=4) as client:
            r = await client.get(f"{s['ollama_url']}/api/tags")
        models = [m.get("name", "") for m in r.json().get("models", [])]
        ms = int((time.monotonic() - t0) * 1000)
        want = s["ollama_model"]
        if any(m == want or m.split(":")[0] == want.split(":")[0]
               for m in models):
            return {"ok": True,
                    "detail": f"{want} ready ({ms} ms) · local, free"}
        return {"ok": False,
                "detail": f"Ollama is running but '{want}' is missing. "
                          f"Run: ollama pull {want}"}
    except (httpx.HTTPError, ValueError):
        return {"ok": False,
                "detail": "Ollama not running. Install it (ollama.com) "
                          "and run: ollama pull " + s["ollama_model"]}


# ----- Preparación del documento -------------------------------------------

def _pdf_text(raw: bytes) -> str:
    if not _HAS_PYPDF:
        return ""
    try:
        reader = PdfReader(io.BytesIO(raw))
        pages = reader.pages[:_PDF_PAGES]
        return "\n".join((p.extract_text() or "") for p in pages).strip()
    except Exception:  # noqa: BLE001 — PDFs corruptos: se cae a visión
        return ""


def _pdf_images_b64(raw: bytes) -> list[str]:
    """Renderiza las primeras páginas a PNG base64 (PDF escaneado)."""
    if not _HAS_PDFIUM:
        raise ValueError(
            "This PDF has no text layer and pypdfium2 is not installed. "
            "Run: pip install pypdfium2 (or upload a photo instead).")
    pdf = pdfium.PdfDocument(raw)
    out: list[str] = []
    for i in range(min(len(pdf), _PDF_PAGES)):
        pil = pdf[i].render(scale=2.0).to_pil()
        buf = io.BytesIO()
        pil.save(buf, format="PNG")
        out.append(base64.standard_b64encode(buf.getvalue()).decode())
    return out


def _pdf_vision_pngs(raw: bytes, pages: int = _VISION_PAGES,
                     dpi: int = _VISION_DPI) -> list[str]:
    """Renderiza las primeras `pages` páginas a PNG base64 a ~170 DPI para
    la VISIÓN local. Los modelos de visión leen las tablas de partes/labor
    mucho mejor desde la imagen que desde la capa de texto aplanada.

    Usa PyMuPDF (fitz) que está en el env; cae a pypdfium2 si no está. La
    matriz fitz escala 72->dpi (zoom = dpi/72)."""
    if _HAS_FITZ:
        doc = fitz.open(stream=raw, filetype="pdf")
        try:
            out: list[str] = []
            zoom = dpi / 72.0
            mat = fitz.Matrix(zoom, zoom)
            for i in range(min(doc.page_count, pages)):
                pix = doc.load_page(i).get_pixmap(matrix=mat, alpha=False)
                out.append(base64.standard_b64encode(
                    pix.tobytes("png")).decode())
            if out:
                return out
        finally:
            doc.close()
    # Fallback: pypdfium2 (escala 2.0 ~= 144 DPI, suficiente para leer).
    if _HAS_PDFIUM:
        pdf = pdfium.PdfDocument(raw)
        out = []
        for i in range(min(len(pdf), pages)):
            pil = pdf[i].render(scale=dpi / 72.0).to_pil()
            buf = io.BytesIO()
            pil.save(buf, format="PNG")
            out.append(base64.standard_b64encode(buf.getvalue()).decode())
        if out:
            return out
    raise ValueError(
        "Could not render the PDF for the local vision model. Install "
        "PyMuPDF (pip install pymupdf) or upload a photo instead.")


# Texto de "modelo" del parser heurístico: el único camino que NO usa IA.
NO_AI_MODEL = "basic text parser (no AI)"


def _normalize(extract: WoExtract, model: str,
               tokens: dict | None = None, ai: bool = True) -> dict:
    """Arma el resultado del escaneo. `ai` dice si lo resolvió un proveedor de
    IA: es lo que cuenta para el uso mensual del plan (core/plans.py)."""
    out = extract.model_dump()
    for ln in out["lines"]:
        ln["kind"] = ("labor"
                      if str(ln["kind"]).lower().startswith("lab")
                      else "part")
        # Reconciliación de cantidades: si el total impreso no cuadra
        # con qty x unitario, la cantidad real es total / unitario
        # (caso Loves: 39 x 3.51 = 136.88 pero el modelo leyó qty=1).
        total = ln.pop("total", None)
        qty = ln.get("qty") or 1
        unit_cost = ln.get("unit_cost") or 0
        if total and unit_cost and abs(qty * unit_cost - total) > 0.05:
            derived = total / unit_cost
            if 0 < derived < 10000:
                ln["qty"] = round(derived, 2)
    return {"extract": out, "model": model, "tokens": tokens or {},
            "ai": ai}


# ----- Scan ----------------------------------------------------------------

async def scan(raw: bytes, media_type: str) -> dict:
    """Extrae los campos de la work order. ValueError = mensaje de UI.

    Cadena de degradación: proveedor AI elegido -> si no está disponible
    y el PDF tiene capa de texto, cae al parser heurístico (sin AI, como
    el software clásico de zonal OCR). Las fotos sí necesitan un modelo
    de visión.
    """
    if media_type not in MEDIA_TYPES:
        raise ValueError("Unsupported file type. Use PDF, JPG, PNG or WEBP.")
    s = load_settings()
    prov = resolved_provider(s)

    # PDFs digitales: la capa de texto le sirve a todos los caminos
    # (más precisa y barata que la visión).
    pdf_text = ""
    if media_type == "application/pdf":
        pdf_text = _pdf_text(raw)

    try:
        if prov == "textract":
            return await _scan_textract(s, raw, media_type)
        if prov == "anthropic":
            return await _scan_anthropic(s, raw, media_type)
        if prov == "groq":
            return await _scan_groq(s, raw, media_type, pdf_text)
        return await _scan_ollama(s, raw, media_type, pdf_text)
    except ValueError:
        if len(pdf_text) >= _MIN_TEXT:
            return _scan_heuristic(pdf_text)
        raise


# ----- Parser heurístico (sin AI, sin instalar nada) ------------------------

_RE_UNIT_INLINE = re.compile(
    r"\bunit\s*[:#]?\s*([A-Z]{1,4}[- ]?\d{3,7}[A-Z]?)", re.IGNORECASE)
# Fila de encabezado de unidad (TRACTOR/TRUCK/TRAILER/UNIT #) seguida de la
# fila de datos cuya primera columna es el código de unidad.
_RE_UNIT_HEADER = re.compile(r"\b(TRACTOR|TRUCK|TRAILER|UNIT)\s*#",
                             re.IGNORECASE)
_RE_UNIT_CODE = re.compile(
    r"^[\W]*([A-Z]{1,4}[- ]?\d{3,7}[A-Z]?|\d{4,7})\b")
_RE_DATE = re.compile(r"\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})\b")
_RE_INVNO = re.compile(
    r"\b(?:invoice|work\s*order|repair\s*order|\bwo\b|\bro\b)\s*#?\s*[:.]?\s*"
    r"(\d[\w-]{3,15}|[A-Z]{2,4}-?\d{2,12})", re.IGNORECASE)
# Layout invertido: el número va ANTES del rótulo (Love's: "4009978541
# WORK ORDER # :").
_RE_INVNO_REV = re.compile(
    r"\b(\d{6,12})\s*(?:work\s*order|invoice|repair\s*order)\s*#",
    re.IGNORECASE)
_RE_CITYST = re.compile(r"([A-Za-z][A-Za-z .'&-]{2,30}?)\s*,\s*([A-Z]{2})\b")
# Sufijos de calle: para quedarnos solo con la ciudad ("482 Tree Farm Rd.
# New Florence" -> "New Florence").
_RE_STREET = re.compile(
    r"^.*\b(?:rd|st|ave|blvd|dr|ln|hwy|pkwy|way|pointe|pike|ct|cir)\.?\s+",
    re.IGNORECASE)
_RE_COMPLAINT = re.compile(
    r"\bcomplaint\s*#?\d*\s*[:\-]?\s*(.+)", re.IGNORECASE)
_RE_CORRECTION = re.compile(
    r"\b(?:correction|service comments?)\s*[:\-]?\s*(.+)", re.IGNORECASE)
# Línea facturable: qty + descripción + precio unitario + total.
_RE_LINE = re.compile(
    r"^\s*(\d+(?:\.\d+)?)\s+(.{3,70}?)\s+\$?([\d,]+\.\d{2})"
    r"\s+\$?([\d,]+\.\d{2})\s*$")
_SKIP_LINE = re.compile(
    r"subtotal|total|tax|shop supplies|qty\b|description",
    re.IGNORECASE)
_LABORISH = re.compile(r"labor|labour|diag|inspect|service call|shop time",
                       re.IGNORECASE)
_PM_RE = re.compile(r"\bPM\b|full (?:wet )?service|oil change|pm service",
                    re.IGNORECASE)
_TIRE_RE = re.compile(
    r"\btires?\b|\bL[FR][OI]?\b|\bR[FR][OI]?\b|\bwheel\b|\brim\b|"
    r"\btread\b|\bblow|\bmount\b", re.IGNORECASE)
_KNOWN_SHOPS = re.compile(
    r"love'?s|speedco|\bta\b|petro|pilot|sounders|fleetpride|truck\s*care|"
    r"truck\s*repair|tire", re.IGNORECASE)

# Cadenas grandes de talleres: el header impreso suele ser genérico
# ("TOTAL TRUCK CARE") y la marca real vive en el logo (imagen) o en otra
# línea. Se detecta la marca por nombre en el ENCABEZADO (no en el pie de
# garantía, que nombra afiliadas: un invoice de Love's cita a Speedco abajo y
# uno de Speedco cita a Love's). El orden importa: Speedco antes que Love's.
_CHAINS: list[tuple[re.Pattern, str]] = [
    (re.compile(r"speedco", re.I), "Speedco"),
    (re.compile(r"love'?s|\bloves\b", re.I), "Love's Truck Care"),
    (re.compile(r"travelcenters|ta\s*truck|ta\s*petro", re.I),
     "TA Truck Service"),
    (re.compile(r"\bpetro\b", re.I), "Petro"),
    (re.compile(r"boss\s*(?:truck\s*)?shop", re.I), "Boss Shop"),
    (re.compile(r"pilot|flying\s*j", re.I), "Pilot / Flying J"),
    (re.compile(r"fleetpride", re.I), "FleetPride"),
    (re.compile(r"sapp\s*bros", re.I), "Sapp Bros"),
]


def _brand(text: str) -> str:
    """Marca de cadena reconocida en el ENCABEZADO del documento, o ''."""
    header = "\n".join(text.splitlines()[:16])
    for rx, name in _CHAINS:
        if rx.search(header):
            return name
    return ""


def _apply_brand(x: "WoExtract", text: str) -> None:
    """Si el doc es de una cadena conocida, normaliza el vendor a la marca
    (vence al header genérico tipo 'TOTAL TRUCK CARE')."""
    b = _brand(text)
    if b:
        x.vendor = b


# Formato columnar de cadenas (Love's/Speedco): una fila de ítem facturable es
#   [descripción]  UOM  qty  list_price  product  labor  extension
# La descripción suele venir en las 1-2 líneas de ARRIBA cuando la fila
# numérica arranca directo con el UOM. product>0 => parte; labor>0 => labor.
_RE_COL_ROW = re.compile(
    r"^(?P<desc>.*?)\b(?P<uom>EA|HRS?|GAL|QTS?|LBS?|FT|PT|KIT|SET|UNIT)\s+"
    r"(?P<qty>\d+(?:\.\d+)?)\s+(?P<list>\d+(?:\.\d+)?)\s+"
    r"(?P<product>\d+(?:\.\d+)?)\s+(?P<labor>\d+(?:\.\d+)?)\s+"
    r"(?P<ext>\d+(?:\.\d+)?)\s*$", re.IGNORECASE)
_RE_COL_HEADER = re.compile(
    r"description.*\buom\b.*(?:quantity|qty).*extension", re.I)

# Bloque RESUMEN del fondo del invoice (Parts/Labor/Tires/Fees/Tax/...). Es
# la fuente de verdad del monto: la suma de estas categorías SIEMPRE cuadra
# con el Total impreso (la suma de los ítems sueltos no, porque se pierden
# fees/impuestos/categorización). Se ignoran descuentos, subtotales y Total.
_SUM_LABELS = (r"parts|labou?r|tires?|shop\s*supplies|fees?|tax(?:es)?|"
               r"sublet|misc|freight|hazmat|environmental|supplies")
# Layout invertido (Love's: "380.00Parts") y normal ("Parts 380.00"). OJO:
# solo whitespace HORIZONTAL ([ \t]); con \s* el regex cruzaba saltos de
# línea y agarraba el rótulo/monto de la fila vecina.
_RE_SUM_INV = re.compile(r"([\d,]+\.\d{2})[ \t]*(" + _SUM_LABELS + r")\b", re.I)
_RE_SUM_NORM = re.compile(
    r"\b(" + _SUM_LABELS + r")\b[ \t]*[:#]?[ \t]*\$?([\d,]+\.\d{2})", re.I)
# Sin frontera inicial: en el layout invertido "1,019.04Total" no hay
# boundary antes de 'Total' (dígito pegado a letra). 'subtotal' se excluye aparte.
_RE_TOTAL_LINE = re.compile(r"total\b", re.I)
_RE_SUBTOTAL = re.compile(r"sub\s*total", re.I)
_RE_DISCOUNTISH = re.compile(r"discount|sub\s*total|balance|payment", re.I)
# Monto de un total impreso (layout normal "Total 1,019.04", "Total Due:
# $1,019.04", "Invoice Total 1,019.04" e invertido "1,019.04Total"). El
# último 'Total' real del documento manda. Entre 'total' y el monto se
# toleran rótulos cortos ("Due", "Amount", ":") sin otro número.
_RE_GRAND_NORM = re.compile(
    r"\btotal\b[ \t]*(?:(?:due|amount|payable|charges?)[ \t]*){0,2}[:#]?[ \t]*"
    r"\$?([\d,]+\.\d{2})", re.I)
_RE_GRAND_INV = re.compile(r"([\d,]+\.\d{2})\s*total\b", re.I)


def _grand_total(text: str) -> float | None:
    """Total final impreso del invoice (amount due). Escanea de abajo hacia
    arriba la última línea 'Total' real (excluyendo Subtotal) con un monto."""
    lines = text.splitlines()
    for ln in reversed(lines):
        if not _RE_TOTAL_LINE.search(ln) or _RE_SUBTOTAL.search(ln):
            continue
        m = _RE_GRAND_NORM.search(ln) or _RE_GRAND_INV.search(ln)
        if m:
            try:
                return float(m.group(1).replace(",", ""))
            except ValueError:
                continue
    return None


def _clean_detail(s: str) -> str:
    """Limpia un texto de complaint: saca metadatos [Nombre - fecha],
    emails, teléfonos y prefijos de categoría; condensa a ~4 líneas."""
    s = re.sub(r"\[[^\]]*\]", "", s)                       # [Keith - fecha]
    s = re.sub(r"\S+@\S+", "", s)                          # emails
    s = re.sub(r"\b\d{3}[-.\s]?\d{3}[-.\s]?\d{4}\b", "", s)  # teléfonos
    # Prefijos de categoría encadenados ("Tractor/Other- PMs- ").
    s = re.sub(
        r"^(?:(?:tractor|trailer|truck|other|pms?|misc|cause|general)"
        r"\s*[/:\-]+\s*)+", "", s, flags=re.IGNORECASE)
    s = " ".join(s.split())
    return s[:240].strip(" ,.-")


def _clean_city(raw: str) -> str:
    """Saca un prefijo de calle ('482 Tree Farm Rd. New Florence')."""
    city = _RE_STREET.sub("", raw).strip()
    return (city or raw).strip()[:60]


def _find_units(text: str) -> list[tuple[str, int | None, str]]:
    """(unit, mileage, kind) por filas encabezado→datos. kind: tractor|
    trailer|unit."""
    lines = text.splitlines()
    out: list[tuple[str, int | None, str]] = []
    seen: set[str] = set()
    for i, ln in enumerate(lines):
        mh = _RE_UNIT_HEADER.search(ln)
        if not mh:
            continue
        kind = mh.group(1).lower()
        kind = "trailer" if kind == "trailer" else (
            "unit" if kind == "unit" else "tractor")
        for j in range(i + 1, min(i + 3, len(lines))):
            data = lines[j].strip()
            if not data:
                continue
            mc = _RE_UNIT_CODE.match(data)
            if not mc:
                break
            unit = mc.group(1).replace(" ", "").upper()
            # Un token puramente numérico de 4 dígitos en rango de año es
            # el AÑO del vehículo, no la unidad (la fila arrancó sin código).
            if unit.isdigit() and len(unit) == 4 and 1990 <= int(unit) <= 2099:
                break
            if unit in seen:
                break
            miles = None
            rest = data[mc.end():]               # tras el código de unidad
            unit_digits = re.sub(r"\D", "", unit)
            for num in re.findall(r"\b(\d{4,7})\b", rest):
                v = int(num)
                # Excluir años y el ECO del propio número de unidad (un
                # layout que repite el código no debe volverse millaje).
                if num == unit_digits or 1990 <= v <= 2099:
                    continue
                if 1000 <= v <= 2_000_000:
                    miles = max(miles or 0, v)
            seen.add(unit)
            out.append((unit, miles, kind))
            break
    if not out:                                  # respaldo: "unit: CODE"
        for m in _RE_UNIT_INLINE.finditer(text):
            u = m.group(1).replace(" ", "").upper()
            if u not in seen:
                seen.add(u)
                out.append((u, None, "unit"))
    return out


def _build_complaints(text: str,
                      units: list[tuple[str, int | None, str]]
                      ) -> list[WoComplaint]:
    """Arma una complaint por unidad, ruteando los textos de detalle por
    palabra clave (llanta→trailer, PM→tractor)."""
    details: list[str] = []
    for rx in (_RE_COMPLAINT, _RE_CORRECTION):
        for m in rx.finditer(text):
            d = _clean_detail(m.group(1))
            if d and d not in details:
                details.append(d)
    if not units:
        joined = " · ".join(details)[:240] or "Service per invoice"
        return [WoComplaint(unit=None, detail=joined,
                            is_pm=bool(_PM_RE.search(text)))]

    # Dos pasadas GLOBALES para no robar el match de otra unidad: primero
    # se asignan todos los type-match (llanta→trailer, resto→tractor/unit),
    # recién después se reparten los detalles sobrantes.
    used: set[int] = set()
    assigned: dict[int, str] = {}
    for ui, (_unit, _miles, kind) in enumerate(units):
        for k, d in enumerate(details):
            if k in used:
                continue
            if (kind == "trailer") == bool(_TIRE_RE.search(d)):
                assigned[ui] = d
                used.add(k)
                break
    for ui in range(len(units)):
        if ui in assigned:
            continue
        for k, d in enumerate(details):
            if k not in used:
                assigned[ui] = d
                used.add(k)
                break
    complaints: list[WoComplaint] = []
    for ui, (unit, miles, _kind) in enumerate(units):
        pick = assigned.get(ui, "")
        complaints.append(WoComplaint(
            unit=unit, mileage=miles,
            detail=pick or "Service per invoice",
            is_pm=bool(_PM_RE.search(pick or ""))))
    return complaints


def _extract_lines_columnar(text: str) -> list[WoLineExtract]:
    """Líneas de invoices columnares de cadena (Love's/Speedco): UOM + qty +
    4 columnas de dinero, con la descripción en las 1-2 líneas de arriba
    cuando la fila numérica arranca con el UOM. product>0 => parte; labor>0
    => labor; la extensión es el total de la línea."""
    out: list[WoLineExtract] = []
    buf: list[str] = []                      # descripción pendiente (rolling)
    for ln in text.splitlines():
        if _RE_COL_HEADER.search(ln):
            buf = []
            continue
        m = _RE_COL_ROW.match(ln.strip())
        if not m:
            t = ln.strip()
            if not t:
                buf = []                     # corte de bloque
            elif not _SKIP_LINE.search(t):
                buf = (buf + [t])[-3:]
            continue
        ext = float(m["ext"])
        if ext <= 0:                         # filas cabecera de servicio (0)
            buf = []
            continue
        lead = (m["desc"] or "").strip(" .-:")
        desc = " ".join((lead or " ".join(buf[-2:])).split())[:160] or "Item"
        buf = []
        qty = float(m["qty"]) or 1.0
        list_price = float(m["list"])
        product = float(m["product"])
        labor = float(m["labor"])
        kind = "labor" if (labor > 0 and product <= 0) else "part"
        unit_cost = list_price if list_price else round(ext / qty, 2)
        out.append(WoLineExtract(kind=kind, description=desc, qty=qty,
                                 unit_cost=unit_cost, total=ext))
    return out


def _summary_lines(text: str) -> list[WoLineExtract]:
    """Líneas a partir del BLOQUE RESUMEN del fondo (Parts/Labor/Tires/Fees/
    Tax/...). Su suma cuadra con el Total impreso del invoice.

    Se ANCLA en la línea del Total final y se escanea hacia arriba el bloque
    CONTIGUO (frenando al salir de las categorías), para no confundir un
    'Shop Supplies' de detalle con el del resumen ni sumar dos veces."""
    lines = text.splitlines()
    total_idx = -1                           # último 'Total' real con monto
    for i, ln in enumerate(lines):
        if (_RE_TOTAL_LINE.search(ln) and not _RE_SUBTOTAL.search(ln)
                and re.search(r"\d\.\d{2}", ln)):
            total_idx = i
    if total_idx < 0:
        return []
    found: dict[str, float] = {}
    for i in range(total_idx - 1, -1, -1):
        ln = lines[i].strip()
        if not ln:
            continue
        mi = _RE_SUM_INV.search(ln)
        mn = _RE_SUM_NORM.search(ln)
        if mi:
            found.setdefault(" ".join(mi.group(2).split()).title(),
                             float(mi.group(1).replace(",", "")))
        elif mn:
            found.setdefault(" ".join(mn.group(1).split()).title(),
                             float(mn.group(2).replace(",", "")))
        elif _RE_DISCOUNTISH.search(ln):
            continue                         # descuento/subtotal: sigue el bloque
        else:
            break                            # fin del bloque resumen
    out: list[WoLineExtract] = []
    for cat, amt in found.items():
        if amt <= 0:
            continue
        kind = "labor" if cat.lower().startswith("lab") else "part"
        out.append(WoLineExtract(kind=kind, description=cat, qty=1.0,
                                 unit_cost=round(amt, 2), total=round(amt, 2)))
    out.reverse()                            # orden natural (Parts..Tax)
    return out


def _scan_heuristic(text: str) -> dict:
    """Extracción por patrones (sin AI). Maneja el layout real de los
    invoices de taller: encabezados de unidad en una fila y datos abajo,
    múltiples unidades por invoice, textos de Complaint #N / Correction.
    El usuario revisa el form antes de crear igual."""
    x = WoExtract()
    # Fecha (cualquier MM/DD/YYYY del documento). Validar de verdad con
    # datetime: una falsa coincidencia tipo 13/45/2026 debe descartarse.
    from datetime import datetime as _dt
    if m := _RE_DATE.search(text):
        mo, da, yr = (int(g) for g in m.groups())
        if yr < 100:
            yr += 2000
        try:
            x.service_date = _dt(yr, mo, da).strftime("%Y-%m-%d")
        except ValueError:
            pass
    # Invoice / work order # (rótulo→número o, en Love's, número→rótulo).
    if m := _RE_INVNO.search(text):
        x.invoice_number = m.group(1)[:30]
    elif m := _RE_INVNO_REV.search(text):
        x.invoice_number = m.group(1)[:30]
    # Shop name: marca de cadena reconocida (vence al header genérico tipo
    # "TOTAL TRUCK CARE"); si no, la primera línea con pinta de taller; si
    # no, la primera línea con texto.
    x.vendor = _brand(text)
    if not x.vendor:
        for ln in text.splitlines():
            if _KNOWN_SHOPS.search(ln) and not _RE_CITYST.search(ln):
                x.vendor = " ".join(ln.split())[:80]
                break
    if not x.vendor:
        for ln in text.splitlines():
            t = ln.strip()
            if t and not re.search(r"\d{3,}", t):
                x.vendor = t[:80]
                break
    if m := _RE_CITYST.search(text):
        x.vendor_city = _clean_city(m.group(1))
        x.vendor_state = m.group(2)
    # Unidades + complaints.
    units = _find_units(text)
    x.complaints = _build_complaints(text, units)
    # Líneas facturables: el BLOQUE RESUMEN del fondo manda (su suma cuadra
    # con el Total impreso). Si no hay resumen, el formato columnar de cadena
    # y, si tampoco, el formato simple "qty desc precio total".
    lines = _summary_lines(text)
    if not lines:
        lines = _extract_lines_columnar(text)
    if not lines:
        for ln in text.splitlines():
            if _SKIP_LINE.search(ln):
                continue
            if m := _RE_LINE.match(ln):
                qty, desc, unit_cost = (m.group(1), m.group(2).strip(),
                                        m.group(3))
                lines.append(WoLineExtract(
                    kind="labor" if _LABORISH.search(desc) else "part",
                    description=desc[:160],
                    qty=float(qty),
                    unit_cost=float(unit_cost.replace(",", "")),
                ))
    x.lines = lines
    # Total impreso del invoice (amount due) para la reconciliación del modal.
    x.grand_total = _grand_total(text)
    return _normalize(x, NO_AI_MODEL, ai=False)


async def _scan_ollama(s: dict, raw: bytes, media_type: str,
                       pdf_text: str) -> dict:
    """Proveedor local gratuito: Ollama (qwen2.5vl) con salida JSON-schema.

    SIEMPRE manda IMÁGENES, no texto: el 7B de visión lee las tablas de
    partes/labor mucho mejor desde el render de la página que desde la capa
    de texto aplanada (que mezcla columnas y le hacía devolver lines: []).
    El PDF se rasteriza a PNG (~170 DPI, 1-2 páginas) con PyMuPDF.

    La capa de texto, si existe, se adjunta SOLO como pista de apoyo y se
    usa para normalizar la marca de la cadena (Speedco/Love's), pero la
    fuente de verdad para el modelo es la imagen."""
    images: list[str] = []
    prompt = _PROMPT
    if media_type == "application/pdf":
        # Render a imagen para visión (camino principal). Si por lo que sea
        # no se puede rasterizar y hay capa de texto, se cae a texto plano.
        try:
            images = _pdf_vision_pngs(raw)
        except ValueError:
            if len(pdf_text) >= _MIN_TEXT:
                prompt = (_PROMPT
                          + "\nThe document text follows:\n\n" + pdf_text)
            else:
                raise
        # Con imagen NO se adjunta el volcado de texto: cada imagen ya cuesta
        # ~1.5-2k tokens y sumarle el texto desbordaba el contexto (error 400
        # 'exceeds available context') haciendo que el modelo devolviera
        # lines: []. La imagen es la fuente de verdad para el layout de la
        # tabla; el texto solo se usa abajo para normalizar la marca.
    else:
        images = [base64.standard_b64encode(raw).decode()]

    msg: dict = {"role": "user", "content": prompt}
    if images:
        msg["images"] = images
    payload = {
        "model": s["ollama_model"],
        "messages": [msg],
        "format": WoExtract.model_json_schema(),
        "stream": False,
        # num_ctx alto: el default de Ollama (~2k) truncaba los tokens de la
        # imagen y el modelo perdía la tabla de líneas. 8192 cubre 1-2 páginas
        # renderizadas + el prompt + el schema con margen.
        "options": {"temperature": 0, "num_ctx": 8192},
    }
    try:
        async with httpx.AsyncClient(timeout=_OLLAMA_TIMEOUT) as client:
            r = await client.post(f"{s['ollama_url']}/api/chat",
                                  json=payload)
    except httpx.ConnectError:
        raise ValueError(
            "Ollama is not running. Install it from ollama.com and run: "
            f"ollama pull {s['ollama_model']}")
    except httpx.HTTPError as exc:
        raise ValueError(f"Local scan failed: {type(exc).__name__}")
    if r.status_code == 404:
        raise ValueError(
            f"Model '{s['ollama_model']}' is not pulled. Run: "
            f"ollama pull {s['ollama_model']}")
    if r.status_code != 200:
        detail = ""
        try:
            detail = r.json().get("error", "")[:80]
        except ValueError:
            pass
        raise ValueError(f"Local scan failed ({r.status_code}). {detail}")

    content = (r.json().get("message") or {}).get("content") or ""
    try:
        extract = WoExtract.model_validate_json(content)
    except ValidationError:
        raise ValueError("The local model returned an unreadable result. "
                         "Try a clearer photo or the original PDF.")
    # Si el PDF traía texto, normaliza la marca de cadena (el modelo 7B
    # suele leer el header genérico y perder el logo).
    if len(pdf_text) >= _MIN_TEXT:
        _apply_brand(extract, pdf_text)
    usage = r.json()
    return _normalize(extract, s["ollama_model"], {
        "input": usage.get("prompt_eval_count", 0),
        "output": usage.get("eval_count", 0),
    })


# Instrucción de forma JSON para el modo response_format=json_object de Groq.
# Groq (OpenAI-compatible) no acepta un JSON Schema en json_object como hace
# Ollama con `format`; hay que describir la forma en el prompt. Las claves y
# tipos espejan WoExtract/WoComplaint/WoLineExtract para que model_validate
# parsee directo.
_GROQ_JSON_SHAPE = """\

Return ONLY a single JSON object (no markdown, no prose) with EXACTLY this shape:
{
  "service_date": string|null,      // YYYY-MM-DD
  "vendor": string|null,
  "vendor_city": string|null,
  "vendor_state": string|null,      // 2-letter
  "invoice_number": string|null,
  "mechanic": string|null,
  "grand_total": number|null,
  "complaints": [
    {"unit": string|null, "mileage": integer|null,
     "detail": string, "is_pm": boolean}
  ],
  "lines": [
    {"kind": "part"|"labor", "description": string, "qty": number,
     "unit_cost": number, "part_number": string, "total": number|null}
  ]
}
Use null (not the string "null") for missing values. Do not wrap the JSON in
code fences."""


async def _scan_groq(s: dict, raw: bytes, media_type: str,
                     pdf_text: str) -> dict:
    """Proveedor rápido: Groq (Llama 4 Scout) por API OpenAI-compatible.

    Igual que el camino Ollama, SIEMPRE manda IMÁGENES: el PDF se rasteriza a
    PNG (~170 DPI, 1-2 páginas) con `_pdf_vision_pngs` y cada página viaja como
    un bloque image_url con data URL base64; las fotos se pasan directo. La
    diferencia es la velocidad: la LPU de Groq resuelve la visión en segundos.

    Salida estructurada vía response_format=json_object + la forma descrita en
    el prompt; se valida/parsea en WoExtract con el mismo `_normalize`."""
    if not s["groq_api_key"]:
        raise ValueError(
            "Groq scan is not configured. Add your Groq API key in "
            "Settings, Connectivity (or set GROQ_API_KEY).")

    # 1) Páginas/foto -> data URLs base64 (PNG para PDF, mime real para foto).
    data_urls: list[str] = []
    if media_type == "application/pdf":
        try:
            pngs = _pdf_vision_pngs(raw, pages=_GROQ_MAX_IMAGES)
        except ValueError:
            # Sin render posible: si hay capa de texto, deja que el scan() la
            # rebote al parser heurístico (mismo contrato que Ollama).
            raise
        data_urls = [f"data:image/png;base64,{b64}" for b64 in pngs]
    else:
        b64 = base64.standard_b64encode(raw).decode()
        data_urls = [f"data:{media_type};base64,{b64}"]
    # Cap de imágenes (espejo del camino Ollama: 1-2 páginas).
    data_urls = data_urls[:_GROQ_MAX_IMAGES]

    # 2) Mensaje multimodal OpenAI-compatible: texto del prompt + N imágenes.
    content: list[dict] = [
        {"type": "text", "text": _PROMPT + _GROQ_JSON_SHAPE}]
    for url in data_urls:
        content.append({"type": "image_url", "image_url": {"url": url}})

    payload = {
        "model": s["groq_model"],
        "messages": [{"role": "user", "content": content}],
        "temperature": 0,
        "max_tokens": 4096,             # salida estructurada acotada
        "response_format": {"type": "json_object"},
    }
    headers = {
        "Authorization": f"Bearer {s['groq_api_key']}",
        "Content-Type": "application/json",
    }
    try:
        async with httpx.AsyncClient(timeout=_GROQ_TIMEOUT) as client:
            r = await client.post(f"{GROQ_BASE_URL}/chat/completions",
                                  headers=headers, json=payload)
    except httpx.HTTPError as exc:
        raise ValueError(f"Groq scan failed: {type(exc).__name__}")
    if r.status_code == 401:
        raise ValueError("Invalid Groq API key. Check Settings, "
                         "Connectivity.")
    if r.status_code == 429:
        raise ValueError("Rate limited by the Groq API. Try again in a "
                         "minute.")
    if r.status_code != 200:
        detail = ""
        try:
            detail = str((r.json().get("error") or {}).get("message")
                         or "")[:120]
        except ValueError:
            pass
        raise ValueError(f"Groq scan failed ({r.status_code}). {detail}")

    try:
        body = r.json()
        content_str = (body["choices"][0]["message"]["content"]) or ""
    except (ValueError, KeyError, IndexError):
        raise ValueError("Groq returned an unreadable response.")
    try:
        data = json.loads(content_str)
    except ValueError:
        raise ValueError("The Groq model returned an unreadable result. "
                         "Try a clearer photo or the original PDF.")
    # Saneo previo a la validación: Llama 4 a veces emite null explícito en
    # qty/unit_cost/part_number de una línea (campos NO opcionales en
    # WoLineExtract, con default). El camino Ollama no lo sufre porque manda
    # un JSON Schema con `format`; aquí, con response_format json_object, hay
    # que colapsar esos null al default para que el model_validate no falle.
    if isinstance(data, dict):
        for ln in data.get("lines") or []:
            if not isinstance(ln, dict):
                continue
            if ln.get("qty") is None:
                ln["qty"] = 1
            if ln.get("unit_cost") is None:
                ln["unit_cost"] = 0
            if ln.get("part_number") is None:
                ln["part_number"] = ""
    try:
        extract = WoExtract.model_validate(data)
    except ValidationError:
        raise ValueError("The Groq model returned an unreadable result. "
                         "Try a clearer photo or the original PDF.")
    # Si el PDF traía texto, normaliza la marca de cadena (igual que Ollama).
    if len(pdf_text) >= _MIN_TEXT:
        _apply_brand(extract, pdf_text)
    usage = body.get("usage") or {}
    return _normalize(extract, s["groq_model"], {
        "input": usage.get("prompt_tokens", 0),
        "output": usage.get("completion_tokens", 0),
    })


async def _scan_anthropic(s: dict, raw: bytes, media_type: str) -> dict:
    """Proveedor cloud (pago por uso): Claude con messages.parse()."""
    if not _HAS_ANTHROPIC:
        raise ValueError("The anthropic package is not installed.")
    if not s["api_key"]:
        raise ValueError(
            "AI document scan is not configured. Add your Anthropic API "
            "key in Settings, Connectivity.")
    data_b64 = base64.standard_b64encode(raw).decode("ascii")
    if MEDIA_TYPES[media_type] == "document":
        block = {"type": "document",
                 "source": {"type": "base64",
                            "media_type": "application/pdf",
                            "data": data_b64}}
    else:
        block = {"type": "image",
                 "source": {"type": "base64",
                            "media_type": media_type,
                            "data": data_b64}}
    client = anthropic.AsyncAnthropic(api_key=s["api_key"])
    try:
        response = await client.messages.parse(
            model=s["model"],
            max_tokens=4096,           # salida estructurada acotada
            thinking={"type": "adaptive"},
            messages=[{
                "role": "user",
                "content": [block, {"type": "text", "text": _PROMPT}],
            }],
            output_format=WoExtract,
        )
    except anthropic.AuthenticationError:
        raise ValueError("Invalid Anthropic API key. Check Settings, "
                         "Connectivity.")
    except anthropic.RateLimitError:
        raise ValueError("Rate limited by the Anthropic API. Try again "
                         "in a minute.")
    except anthropic.APIStatusError as exc:
        raise ValueError(f"Document scan failed ({exc.status_code}).")
    except anthropic.APIConnectionError:
        raise ValueError("Could not reach the Anthropic API. Check the "
                         "internet connection.")

    extract = response.parsed_output
    if extract is None:
        raise ValueError("The document could not be parsed. Try a "
                         "clearer photo or the original PDF.")
    return _normalize(extract, s["model"], {
        "input": response.usage.input_tokens,
        "output": response.usage.output_tokens,
    })


# ----- AWS Textract AnalyzeExpense (motor comercial) ------------------------

_DATE_FMTS = ("%m/%d/%Y", "%m/%d/%y", "%Y-%m-%d", "%b %d, %Y",
              "%B %d, %Y", "%d %b %Y", "%m-%d-%Y")


def _to_iso(text: str) -> str | None:
    from datetime import datetime
    t = (text or "").strip()
    for fmt in _DATE_FMTS:
        try:
            return datetime.strptime(t, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _money(text: str) -> float | None:
    m = re.search(r"-?[\d,]+(?:\.\d+)?", (text or "").replace("$", ""))
    if not m:
        return None
    try:
        return float(m.group(0).replace(",", ""))
    except ValueError:
        return None


def _map_expense(resp: dict) -> WoExtract:
    """AnalyzeExpense -> WoExtract. Los campos de invoice salen nativos;
    los de flota (unit/odometer/complaint) se completan con el overlay
    heurístico sobre todo el texto detectado."""
    x = WoExtract()
    texts: list[str] = []
    for doc in resp.get("ExpenseDocuments", []):
        for blk in doc.get("Blocks") or []:
            if blk.get("BlockType") == "LINE" and blk.get("Text"):
                texts.append(blk["Text"])
        for f in doc.get("SummaryFields", []):
            ftype = ((f.get("Type") or {}).get("Text") or "").upper()
            val = ((f.get("ValueDetection") or {}).get("Text") or "").strip()
            label = ((f.get("LabelDetection") or {}).get("Text") or "")
            if label or val:
                texts.append(f"{label} {val}".strip())
            if not val:
                continue
            if ftype == "VENDOR_NAME" and not x.vendor:
                x.vendor = val[:80]
            elif ftype in ("INVOICE_RECEIPT_DATE", "ORDER_DATE") \
                    and not x.service_date:
                x.service_date = _to_iso(val)
            elif ftype == "INVOICE_RECEIPT_ID" and not x.invoice_number:
                x.invoice_number = val[:30]
            elif ftype in ("TOTAL", "AMOUNT_DUE") and x.grand_total is None:
                x.grand_total = _money(val)
        for grp in doc.get("LineItemGroups", []):
            for li in grp.get("LineItems", []):
                fields: dict[str, str] = {}
                for lf in li.get("LineItemExpenseFields", []):
                    t = ((lf.get("Type") or {}).get("Text") or "").upper()
                    v = ((lf.get("ValueDetection") or {})
                         .get("Text") or "").strip()
                    if t and v:
                        fields[t] = v
                desc = fields.get("ITEM") or fields.get("EXPENSE_ROW") or ""
                desc = " ".join(desc.split())
                if not desc or _SKIP_LINE.search(desc):
                    continue
                qty = _money(fields.get("QUANTITY", "")) or 1.0
                unit_cost = _money(fields.get("UNIT_PRICE", ""))
                total = _money(fields.get("PRICE", ""))
                if unit_cost is None:
                    if total is not None and qty:
                        unit_cost = round(total / qty, 2)
                    else:
                        unit_cost = total if total is not None else 0.0
                x.lines.append(WoLineExtract(
                    kind=("labor" if _LABORISH.search(desc) else "part"),
                    description=desc[:160],
                    qty=qty,
                    unit_cost=unit_cost,
                    total=total,    # _normalize reconcilia qty si no cuadra
                ))
    # Overlay de campos de flota sobre el texto detectado: Textract da
    # vendor/fecha/invoice# nativos; unidades + complaints + ciudad/estado
    # se derivan con los mismos helpers del parser heurístico.
    full = "\n".join(texts)
    if not x.vendor_city and (m := _RE_CITYST.search(full)):
        x.vendor_city = _clean_city(m.group(1))
        x.vendor_state = m.group(2)
    if x.grand_total is None:          # respaldo: total impreso del texto
        x.grand_total = _grand_total(full)
    x.complaints = _build_complaints(full, _find_units(full))
    _apply_brand(x, full)          # normaliza marcas de cadena conocidas
    return x


_TEXTRACT_MAX = int(9.5 * 1024 * 1024)   # límite sync de Textract: 10 MB


def _shrink_image(raw: bytes) -> bytes:
    """Recomprime a JPEG si la foto supera el límite de Textract."""
    if len(raw) <= _TEXTRACT_MAX:
        return raw
    from PIL import Image
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=85, optimize=True)
    return buf.getvalue()


async def _scan_textract(s: dict, raw: bytes, media_type: str) -> dict:
    """Motor comercial: $0.008 por página (AnalyzeExpense)."""
    import asyncio
    if not _HAS_BOTO:
        raise ValueError("boto3 is not installed.")
    if not _has_aws(s):
        raise ValueError("AWS credentials are not configured. Add them in "
                         "Settings, Connectivity.")
    # PDFs: render a PNG por página (el endpoint sync no acepta PDFs
    # multipágina por Bytes de forma fiable); fotos: directo.
    if media_type == "application/pdf":
        pages = [base64.standard_b64decode(b) for b in _pdf_images_b64(raw)]
    else:
        pages = [_shrink_image(raw)]

    def analyze() -> list[dict]:
        client = _boto(s, "textract")
        return [client.analyze_expense(Document={"Bytes": page})
                for page in pages]

    try:
        responses = await asyncio.to_thread(analyze)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("UnrecognizedClientException",
                    "InvalidSignatureException"):
            raise ValueError("Invalid AWS credentials. Check Settings, "
                             "Connectivity.")
        if code == "AccessDeniedException":
            raise ValueError("The AWS key lacks the "
                             "textract:AnalyzeExpense permission.")
        if code in ("UnsupportedDocumentException",
                    "BadDocumentException"):
            raise ValueError("Textract could not read this document. Try "
                             "a clearer photo or the original PDF.")
        if code == "ProvisionedThroughputExceededException":
            raise ValueError("Textract rate limit hit. Try again in a "
                             "minute.")
        raise ValueError(f"Textract error: {code or 'unknown'}")
    except BotoCoreError as exc:
        raise ValueError(f"Could not reach AWS: {type(exc).__name__}")

    merged: dict = {"ExpenseDocuments": []}
    for r in responses:
        merged["ExpenseDocuments"].extend(r.get("ExpenseDocuments", []))
    extract = _map_expense(merged)
    return _normalize(extract, "AWS Textract AnalyzeExpense",
                      {"pages": len(pages)})
