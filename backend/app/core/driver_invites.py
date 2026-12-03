# -*- coding: utf-8 -*-
"""Choferes en la app móvil: cuentas, talleres y códigos (v2.23 —
docs/APP-MOVIL.md §3 y §5).

Decisiones del dueño (2026-12-01):
- la app de chofer viene en Fleet y Premium (plans.py, función 'driver_app');
- el chofer tiene UNA cuenta y puede estar en varios talleres que usen
  Rigsmith;
- el taller genera los códigos en la app y los manda con el botón de
  compartir (WhatsApp, mensajes, email…). Twilio es opcional: con SMS
  configurado además se verifica el número y se puede entrar por texto;
- las invitaciones cerradas se borran a los N días (purge).

Modelo:
- DriverAccount = la persona: una por teléfono, con su propia sesión
  (auth.issue_driver_token), que solo sirve en /api/me/*.
- Membresía = una fila User con rol 'driver' por (cuenta, taller): org_id,
  driver_key (el chofer del roster del que salen sus unidades; vacío
  mientras espera aprobación) y active. Cada request del chofer elige el
  taller con el header X-Rigsmith-Shop (main.py).

Entradas:
A) Código de invitación (8 caracteres, un solo uso, 7 días): el taller elige
   un chofer del roster y comparte el código. Conecta directo con ese chofer
   del roster (lo invitó el taller). Sirve también para volver a entrar en
   un teléfono nuevo.
B) Código del taller (fijo, p. ej. BRAZ-7K4QM, con QR): el chofer lo escribe
   con su nombre y queda ESPERANDO aprobación; el taller lo empareja con un
   chofer del roster o lo rechaza.
C) Con SMS: entrar solo con el número (código de 6 dígitos por texto).
Con sesión, el chofer suma otro taller con un código de A o de B.

Seguridad:
- los códigos viven como HMAC (auth.keyed_hash), nunca en claro;
- un código de un taller da acceso a los datos de ESE taller y nada más.
  Con SMS, entrar con un código además verifica el número (la cuenta es de
  quien tiene el teléfono). Sin SMS, el código del taller (público) no abre
  una cuenta que ya está en algún taller; una invitación (secreta, de un
  solo uso) sí, pero solo con ESE taller: los demás talleres de la cuenta
  se desconectan en ese teléfono y el chofer los vuelve a sumar con un
  código de cada uno. Así se recupera quien cambió de teléfono, y lo peor
  que puede hacer un código ajeno es obligarlo a pedir códigos de nuevo;
- un teléfono a la vez: cada inicio de sesión nuevo (código o SMS) cierra
  la sesión de los demás (token_version);
- límites por IP, por teléfono y por cuenta en las rutas (routes.py); el
  código SMS vence a los 10 minutos y aguanta 5 intentos;
- entrar con un número sin cuenta no revela nada (misma respuesta y sin SMS).

Las rutas públicas no tienen tenant en el contexto, y las del chofer tienen
el del taller elegido: lo que cruza talleres corre con `_no_tenant()`, cada
fila nueva lleva su org_id a mano y las búsquedas por código o teléfono
cruzan organizaciones a propósito.
"""

from __future__ import annotations

import asyncio
import hmac
import json
import re
import secrets
import unicodedata
from contextlib import contextmanager
from datetime import datetime, timedelta

from sqlalchemy import and_, delete, or_, select

from .. import config
from ..db import (
    DriverAccount, DriverInvite, DriverOtp, Organization, OrgSetting,
    SessionLocal, TmsDriver, User,
)
from . import auth, org_config, plans, sms_service, tenant

FEATURE = "driver_app"                 # plans.py: Fleet y Premium
INVITE_TTL = timedelta(days=7)
OTP_TTL = timedelta(minutes=10)
OTP_MAX_ATTEMPTS = 5
JOIN_SETTING = "driver_join"           # OrgSetting: {"code", "enabled"}
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   # sin 0/O ni 1/I
_SHOP_CODE_LEN = 5
_INVITE_CODE_LEN = 8                   # 40 bits, un solo uso, 7 días
_NO_LOGIN = "!driver"                  # pw_hash que nunca valida

# DriverInvite.kind
INVITE = "invite"        # A: código de un solo uso para un chofer del roster
REQUEST = "request"      # B: pedido con el código del taller
SHOP = "shop"            # (solo en memoria) el código fijo del taller

# DriverInvite.status
PENDING = "pending"      # invitación sin usar
WAITING = "waiting"      # pedido: espera que el taller lo apruebe
ACCEPTED = "accepted"
REVOKED = "revoked"
REJECTED = "rejected"
_CLOSED = (ACCEPTED, REVOKED, REJECTED)


class InviteError(ValueError):
    """Error para mostrarle al usuario: status HTTP y, si la app tiene que
    reaccionar, un `code` (account_exists, name_required, plan_required…)."""

    def __init__(self, message: str, status: int = 400, code: str = ""):
        super().__init__(message)
        self.status = status
        self.code = code


# ----- Utilidades ------------------------------------------------------------

def _now() -> datetime:
    return datetime.now()


def _gen_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def normalize_phone(raw: str) -> str:
    phone = sms_service.to_e164(raw or "")
    if not phone or len(phone) > 20:
        raise InviteError("Enter a valid mobile number (10 digits).")
    return phone


def mask_phone(phone: str) -> str:
    digits = re.sub(r"\D", "", phone or "")
    return ("•••-" + digits[-4:]) if len(digits) >= 4 else ""


def _clean_name(name: str) -> str:
    return re.sub(r"\s+", " ", name or "").strip()[:120]


@contextmanager
def _as_org(org_id: int | None):
    """Fija el tenant del contexto (None = ninguno) y restaura el anterior."""
    token = tenant.set_current_org(org_id)
    try:
        yield
    finally:
        tenant.reset_current_org(token)


def _no_tenant():
    """Para lo que cruza talleres desde una ruta del chofer, que corre con
    el tenant del taller elegido (si no, las consultas OrgScoped quedan
    acotadas a ese taller y un código de otro no aparece)."""
    return _as_org(None)


def shop_name(org_id: int) -> str:
    """Nombre del taller para la app y los mensajes: Settings → Company
    (shop) o, si está vacío, el nombre de la organización."""
    try:
        with _as_org(org_id):
            name = str(org_config.shop().get("name") or "").strip()
    except Exception:  # noqa: BLE001 — un mensaje no se cae por la config
        name = ""
    if not name:
        with SessionLocal() as session:
            org = session.get(Organization, org_id)
            name = (org.name or "").strip() if org else ""
    return name or "Your shop"


def app_included(org_id: int) -> bool:
    return plans.has_feature(org_id, FEATURE)


def _require_app(org_id: int) -> None:
    if not app_included(org_id):
        raise InviteError(
            f"{shop_name(org_id)} doesn't have the Rigsmith driver app on "
            f"its plan.", 403, "plan_required")


# ----- SMS (opcional) --------------------------------------------------------

def sms_mode() -> str:
    """'live' (Twilio configurado y enviando), 'test' (configurado en
    dry_run: nada sale, el texto va al log) u 'off' (sin Twilio)."""
    s = sms_service.load_settings()
    if not s.configured:
        return "off"
    return "test" if s.dry_run else "live"


def sms_on() -> bool:
    """Hay SMS de verdad: solo entonces se verifica el número y se puede
    entrar con un código por texto. En 'test' los textos no le llegan a
    nadie, así que la app se comporta como sin SMS (códigos del taller)."""
    return sms_mode() == "live"


def _send_sms(phone: str, body: str) -> dict:
    """Manda un SMS (en dry_run, el texto va al log del server para poder
    probar). Con Twilio enviando nunca se loguea: el texto lleva códigos."""
    res = sms_service.send_sms(sms_service.load_settings(), phone, body)
    if res.get("simulated"):
        line = f"[driver-app] simulated SMS to ...{phone[-4:]}: {body}"
        try:
            print(line, flush=True)
        except (UnicodeError, OSError):   # consola sin UTF-8 (Windows)
            print(line.encode("ascii", "replace").decode("ascii"),
                  flush=True)
    return {"ok": bool(res.get("ok")), "simulated": bool(res.get("simulated")),
            "error": str(res.get("error") or "")}


# ----- Códigos y mensajes para compartir ------------------------------------

def _norm_code(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (code or "").upper())


def _fmt_invite_code(raw: str) -> str:
    return f"{raw[:4]}-{raw[4:]}"


def _code_hash(code: str) -> str:
    return auth.keyed_hash("driver-invite", _norm_code(code))


def invite_link(invite_code: str = "", shop_code: str = "") -> str:
    """Link que abre la app con el código cargado. Por defecto es el deep
    link `rigsmith://join` (FLEET_DRIVER_APP_LINK para uno https)."""
    base = config.DRIVER_APP_LINK
    sep = "&" if "?" in base else "?"
    return (f"{base}{sep}invite={invite_code}" if invite_code
            else f"{base}{sep}code={shop_code}")


def _tappable(link: str) -> str:
    """El link solo va en el mensaje si es http(s): WhatsApp y la app de
    mensajes no abren `rigsmith://` (con el código alcanza)."""
    return f" {link}" if link.startswith(("https://", "http://")) else ""


def invite_message(shop: str, code: str, link: str) -> str:
    return (f"{shop} invited you to the Rigsmith driver app to report truck "
            f"problems and see your PM schedule. Get Rigsmith and enter code "
            f"{code} (expires in {INVITE_TTL.days} days).{_tappable(link)}")


def shop_message(shop: str, code: str, link: str) -> str:
    return (f"Join {shop} on the Rigsmith driver app to report truck "
            f"problems and see your PM schedule. Get Rigsmith and enter the "
            f"shop code {code}.{_tappable(link)}")


# ----- Código del taller (camino B) -----------------------------------------

def _all_codes(session) -> dict[str, tuple[int, bool]]:
    """código normalizado → (org_id, habilitado), de TODAS las orgs."""
    out: dict[str, tuple[int, bool]] = {}
    for row in session.scalars(select(OrgSetting).where(
            OrgSetting.key == JOIN_SETTING)).all():
        try:
            data = json.loads(row.value_json) or {}
        except ValueError:
            continue
        code = _norm_code(str(data.get("code", "")))
        if code:
            out[code] = (row.org_id, bool(data.get("enabled", True)))
    return out


def _new_shop_code(session, prefix: str) -> str:
    taken = _all_codes(session)
    while True:
        code = prefix + "-" + "".join(
            secrets.choice(_CODE_ALPHABET) for _ in range(_SHOP_CODE_LEN))
        if _norm_code(code) not in taken:
            return code


def _code_prefix(org_id: int) -> str:
    letters = re.sub(r"[^A-Z]", "", shop_name(org_id).upper())
    return letters[:4] or "SHOP"


def _read_join(session, org_id: int) -> dict:
    row = session.get(OrgSetting, (org_id, JOIN_SETTING))
    if row is None:
        return {}
    try:
        return json.loads(row.value_json) or {}
    except ValueError:
        return {}


def _write_join(session, org_id: int, data: dict) -> None:
    blob = json.dumps({"code": data["code"],
                       "enabled": bool(data.get("enabled", True))})
    row = session.get(OrgSetting, (org_id, JOIN_SETTING))
    if row is None:
        session.add(OrgSetting(org_id=org_id, key=JOIN_SETTING,
                               value_json=blob))
    else:
        row.value_json = blob


def _join_out(org_id: int, data: dict) -> dict:
    link = invite_link(shop_code=data["code"])
    return {"code": data["code"], "enabled": bool(data.get("enabled", True)),
            "link": link,
            "message": shop_message(shop_name(org_id), data["code"], link)}


def join_settings(org_id: int) -> dict:
    """{code, enabled, link, message} del taller. El código se crea la
    primera vez que alguien lo mira (habilitado: sin aprobación nadie entra
    igual)."""
    prefix = _code_prefix(org_id)
    with SessionLocal() as session:
        data = _read_join(session, org_id)
        if not data.get("code"):
            data = {"code": _new_shop_code(session, prefix), "enabled": True}
            _write_join(session, org_id, data)
            session.commit()
    return _join_out(org_id, data)


def update_join(org_id: int, *, enabled: bool | None = None,
                rotate: bool = False) -> dict:
    """Prende/apaga el código o lo cambia por uno nuevo (el viejo deja de
    servir; los choferes ya conectados no se enteran)."""
    current = join_settings(org_id)
    prefix = _code_prefix(org_id)
    with SessionLocal() as session:
        if rotate:
            current["code"] = _new_shop_code(session, prefix)
        if enabled is not None:
            current["enabled"] = bool(enabled)
        _write_join(session, org_id, current)
        session.commit()
    return _join_out(org_id, current)


def _org_for_shop_code(session, norm: str) -> int | None:
    hit = _all_codes(session).get(norm)
    if hit is None or not hit[1]:
        return None
    org = session.get(Organization, hit[0])
    return hit[0] if org is not None and org.active else None


def _lookup_code(session, code: str) -> tuple[str, DriverInvite | int]:
    """(INVITE, la invitación) o (SHOP, org_id) para lo que escribió el
    chofer. Los dos tipos se distinguen solos: la invitación se busca por
    HMAC y el del taller por su texto."""
    norm = _norm_code(code)
    if len(norm) < 4:
        raise InviteError("Enter the code from your shop.", 400, "bad_code")
    inv = session.scalar(select(DriverInvite).where(
        DriverInvite.kind == INVITE,
        DriverInvite.token_hash == auth.keyed_hash("driver-invite", norm)))
    if inv is not None:
        if inv.status != PENDING or (inv.expires_at
                                     and inv.expires_at < _now()):
            raise InviteError("This code was already used or expired. Ask "
                              "your shop for a new one.", 410, "code_used")
        return INVITE, inv
    org_id = _org_for_shop_code(session, norm)
    if org_id is None:
        raise InviteError("That code isn't valid. Check it with your shop.",
                          404, "bad_code")
    return SHOP, org_id


# ----- Cuentas y membresías --------------------------------------------------

def driver_status(user: User) -> str:
    """'active' si el taller ya lo emparejó con un chofer del roster;
    'pending_approval' mientras espera (camino B)."""
    return "active" if (user.driver_key or "").strip() else "pending_approval"


def _account_by_phone(session, phone: str) -> DriverAccount | None:
    return session.scalar(select(DriverAccount).where(
        DriverAccount.phone == phone))


def _new_account(session, phone: str, name: str) -> DriverAccount:
    acc = DriverAccount(phone=phone, name=_clean_name(name), token_version=0,
                        active=True, created_at=_now())
    session.add(acc)
    session.flush()
    return acc


def _memberships(session, account_id: int) -> list[User]:
    """Talleres en los que la cuenta está (activos o esperando)."""
    return list(session.scalars(select(User).where(
        User.role == auth.DRIVER_ROLE, User.driver_account_id == account_id,
        User.active.is_(True)).order_by(User.id)).all())


def _membership(session, account_id: int, org_id: int) -> User | None:
    return session.scalar(select(User).where(
        User.role == auth.DRIVER_ROLE, User.driver_account_id == account_id,
        User.org_id == org_id))


def _username(session, account_id: int, org_id: int) -> str:
    base = f"drv-{account_id}-{org_id}"
    name = base
    while session.scalar(select(User.id).where(User.username == name)):
        name = f"{base}-{secrets.token_hex(2)}"
    return name


def _attach(session, account: DriverAccount, org_id: int, *, name: str,
            driver_key: str | None) -> User:
    """La membresía de la cuenta en el taller: la crea o la reactiva.
    `driver_key` None = conservar la que tiene (o pendiente si es nueva)."""
    m = _membership(session, account.id, org_id)
    if m is None:
        m = User(org_id=org_id, username=_username(session, account.id,
                                                    org_id),
                 name=(name or account.name)[:120], role=auth.DRIVER_ROLE,
                 pw_hash=_NO_LOGIN, active=True, token_version=0,
                 created_at=_now(), driver_key=(driver_key or "")[:128],
                 driver_account_id=account.id)
        session.add(m)
        session.flush()
        return m
    if not m.active:
        # Vuelve después de que lo desconectaran, rechazaran o se fuera:
        # arranca de nuevo con lo que diga ESTA entrada.
        m.active = True
        m.driver_key = (driver_key or "")[:128]
        m.created_at = _now()
    elif driver_key is not None:
        m.driver_key = driver_key[:128]
    if name:
        m.name = name[:120]
    return m


def roster_key(name: str) -> str:
    """Clave para comparar nombres del roster: el mismo nombre con otras
    mayúsculas, con espacios de más o con los acentos en otra forma Unicode
    (al pegarlo desde otro programa) es el mismo. Los acentos sí cuentan.
    (No es contacts.name_key, que además quita acentos y signos.)"""
    name = unicodedata.normalize("NFKC", name or "")
    return re.sub(r"\s+", " ", name).strip().casefold()


def _roster_name(session, org_id: int, raw: str) -> str:
    """Cómo escribe el taller el nombre de un chofer del roster.

    Las unidades del chofer salen del perfil del roster con ese nombre
    (driver_portal._roster_profile). Por eso lo que llega escrito a mano
    ("james  carter") se guarda con la escritura del perfil (TmsDriver) que
    coincide según roster_key: si hay un perfil escrito igual, queda así; si
    hay uno solo y está escrito distinto, se usa la escritura del perfil; si
    hay varios que solo difieren en eso, no se adivina y queda como vino. Un
    nombre sin perfil se acepta tal cual, con los espacios colapsados (el
    texto libre es una decisión de diseño). Solo mira los perfiles
    guardados: el roster vivo del ELD no se consulta."""
    name = re.sub(r"\s+", " ", raw or "").strip()[:128]
    key = roster_key(name)
    if not key:
        return ""
    hits = {n for n in session.scalars(select(TmsDriver.name).where(
                TmsDriver.org_id == org_id)).all()
            if roster_key(n) == key}
    return hits.pop() if len(hits) == 1 and name not in hits else name


def _same_driver(session, org_id: int, roster_name: str) -> list[User]:
    """Choferes ACTIVOS del taller conectados como ese chofer del roster,
    esté escrito como esté: el mismo nombre con otras mayúsculas o espacios
    es el mismo chofer (así dos escrituras nunca son dos teléfonos)."""
    key = roster_key(roster_name)
    if not key:
        return []
    return [u for u in session.scalars(select(User).where(
                User.org_id == org_id, User.role == auth.DRIVER_ROLE,
                User.active.is_(True))).all()
            if roster_key(u.driver_key) == key]


def _unused_invites(session, org_id: int,
                    roster_name: str) -> list[DriverInvite]:
    """Invitaciones (camino A) sin usar para ese chofer del roster, esté
    escrito como esté."""
    key = roster_key(roster_name)
    return [i for i in session.scalars(select(DriverInvite).where(
                DriverInvite.org_id == org_id, DriverInvite.kind == INVITE,
                DriverInvite.status == PENDING)).all()
            if roster_key(i.roster_name) == key]


def _retire_roster(session, org_id: int, roster_name: str,
                   keep_user: int) -> None:
    """Una cuenta por chofer del roster: si otra ya era ese chofer (cambió
    de teléfono) deja de serlo en este taller, y se cierran las otras
    invitaciones abiertas para ese chofer."""
    for other in _same_driver(session, org_id, roster_name):
        if other.id != keep_user:
            other.active = False
    for inv in _unused_invites(session, org_id, roster_name):
        inv.status = REVOKED


def _close_requests(session, member: User, status: str) -> None:
    for req in session.scalars(select(DriverInvite).where(
            DriverInvite.org_id == member.org_id,
            DriverInvite.kind == REQUEST, DriverInvite.status == WAITING,
            DriverInvite.user_id == member.id)).all():
        req.status = status


def _accept_invite(session, inv: DriverInvite,
                   account: DriverAccount) -> User:
    """Camino A: la cuenta queda conectada con el chofer del roster."""
    member = _attach(session, account, inv.org_id,
                     name=account.name or inv.roster_name,
                     driver_key=inv.roster_name)
    inv.status, inv.user_id = ACCEPTED, member.id
    _retire_roster(session, inv.org_id, inv.roster_name, keep_user=member.id)
    _close_requests(session, member, ACCEPTED)
    return member


def _open_request(session, org_id: int, account: DriverAccount,
                  name: str) -> User:
    """Camino B: membresía pendiente + pedido para que el taller apruebe.
    Si ya estaba conectado a ese taller, no cambia nada."""
    m = _membership(session, account.id, org_id)
    if m is not None and m.active:
        return m
    m = _attach(session, account, org_id, name=name, driver_key="")
    req = session.scalar(select(DriverInvite).where(
        DriverInvite.org_id == org_id, DriverInvite.kind == REQUEST,
        DriverInvite.status == WAITING, DriverInvite.user_id == m.id))
    if req is None:
        session.add(DriverInvite(
            org_id=org_id, kind=REQUEST, status=WAITING,
            phone=account.phone, name=(name or account.name)[:120],
            user_id=m.id, created_at=_now()))
    return m


def _issue_session(account: DriverAccount) -> str:
    """Sesión nueva para la cuenta. Un teléfono a la vez: sube
    token_version, así la sesión de cualquier otro teléfono se cierra (y
    quien hubiera entrado antes con un código, también)."""
    account.token_version = (account.token_version or 0) + 1
    account.last_seen_at = _now()
    return auth.issue_driver_token(account.id, account.token_version)


def _shop_dict(member: User) -> dict:
    return {"id": member.org_id, "name": shop_name(member.org_id),
            "status": driver_status(member),
            "roster_name": member.driver_key,
            "available": app_included(member.org_id)}


def account_dict(account: DriverAccount) -> dict:
    return {"id": account.id, "name": account.name,
            "phone": mask_phone(account.phone),
            "phone_verified": account.phone_verified_at is not None}


def shops_for(account_id: int) -> list[dict]:
    with _no_tenant(), SessionLocal() as session:
        return [_shop_dict(m) for m in _memberships(session, account_id)]


def _session_out(session, account: DriverAccount, token: str,
                 org_id: int | None) -> dict:
    shops = [_shop_dict(m) for m in _memberships(session, account.id)]
    return {"token": token, "account": account_dict(account),
            "shops": shops, "shop_id": org_id}


def member_for(account_id: int, shop_header: str | None) -> dict | None:
    """La membresía de la request de un chofer (main.py). Con el header
    X-Rigsmith-Shop, la de ese taller; sin header, la única que tenga.
    None si el header no es de un taller suyo o tiene varios y no eligió."""
    with _no_tenant(), SessionLocal() as session:
        live = _memberships(session, account_id)
        if shop_header:
            try:
                org_id = int(shop_header)
            except ValueError:
                return None
            m = next((x for x in live if x.org_id == org_id), None)
        else:
            m = live[0] if len(live) == 1 else None
        if m is None:
            return None
        return {"id": m.id, "username": m.username, "name": m.name,
                "role": m.role, "org_id": m.org_id}


def refresh_token(account_id: int) -> str | None:
    """Token nuevo con la MISMA versión (sesión deslizante: un chofer que
    usa la app no tiene que volver a entrar). None si la cuenta no sirve."""
    with SessionLocal() as session:
        acc = session.get(DriverAccount, account_id)
        if acc is None or not acc.active:
            return None
        acc.last_seen_at = _now()
        session.commit()
        return auth.issue_driver_token(acc.id, acc.token_version or 0)


def account_info(account_id: int) -> dict:
    with SessionLocal() as session:
        acc = session.get(DriverAccount, account_id)
        if acc is None:
            raise InviteError("Driver account not found.", 404)
        return account_dict(acc)


# ----- Lado del taller (Settings → Driver app) -------------------------------

def _invite_dict(inv: DriverInvite, mask: bool) -> dict:
    return {
        "id": inv.id, "kind": inv.kind, "status": inv.status,
        "roster_name": inv.roster_name, "name": inv.name,
        "phone": mask_phone(inv.phone) if mask else inv.phone,
        "created_at": inv.created_at.isoformat(),
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "expired": bool(inv.expires_at and inv.expires_at < _now()),
    }


def create_invite(org_id: int, roster_name: str, phone: str = "",
                  created_by: int | None = None,
                  send_sms: bool = False) -> dict:
    """Camino A: un código de un solo uso para un chofer del roster. El
    taller lo comparte (WhatsApp, mensajes…) con el mensaje armado, o lo
    manda por SMS si hay Twilio. Si el chofer ya estaba conectado, es su
    código para entrar en un teléfono nuevo (al usarlo, el viejo se
    desconecta). El código se ve solo ahora: después hay que generar otro."""
    roster_name = re.sub(r"\s+", " ", roster_name or "").strip()[:128]
    if not roster_name:
        raise InviteError("Pick a driver from the roster.")
    phone = normalize_phone(phone) if (phone or "").strip() else ""
    if send_sms:
        if not sms_on():
            raise InviteError("Text messages aren't set up. Share the code "
                              "instead.", 409, "sms_off")
        if not phone:
            raise InviteError("Add the driver's mobile number to text the "
                              "invite.")
        _check_textable(phone)
    raw = "".join(secrets.choice(_CODE_ALPHABET)
                  for _ in range(_INVITE_CODE_LEN))
    code = _fmt_invite_code(raw)
    now = _now()
    with SessionLocal() as session:
        roster_name = _roster_name(session, org_id, roster_name)
        replaces = bool(_same_driver(session, org_id, roster_name))
        for old in _unused_invites(session, org_id, roster_name):
            old.status = REVOKED
        inv = DriverInvite(
            org_id=org_id, kind=INVITE, status=PENDING,
            roster_name=roster_name, phone=phone, name=roster_name[:120],
            token_hash=_code_hash(raw), created_by=created_by,
            created_at=now, expires_at=now + INVITE_TTL)
        session.add(inv)
        session.commit()
        out = _invite_dict(inv, mask=False)
    link = invite_link(invite_code=code)
    message = invite_message(shop_name(org_id), code, link)
    sms = None
    if send_sms:
        sms = _send_sms(phone, f"{message} Reply STOP to opt out.")
    return {"invite": out, "code": code, "link": link, "message": message,
            "sms": sms, "replaces": replaces}


def approve(org_id: int, invite_id: int, roster_name: str,
            replace: bool = False) -> dict:
    """Camino B: el taller acepta un pedido y lo empareja con un chofer del
    roster (de ahí salen sus unidades). Si otro teléfono ya está conectado
    como ese chofer, aprobar lo desconecta: sin `replace` no se hace
    (409 roster_connected, para que la app pregunte antes)."""
    roster_name = re.sub(r"\s+", " ", roster_name or "").strip()[:128]
    if not roster_name:
        raise InviteError("Pick the roster driver this person is.")
    with SessionLocal() as session:
        roster_name = _roster_name(session, org_id, roster_name)
        req = session.get(DriverInvite, invite_id)
        if req is None or req.org_id != org_id or req.kind != REQUEST:
            raise InviteError("Request not found.", 404)
        if req.status != WAITING:
            raise InviteError(
                "This request isn't waiting for approval anymore.", 409)
        member = session.get(User, req.user_id) if req.user_id else None
        if member is None or member.org_id != org_id \
                or member.role != auth.DRIVER_ROLE or not member.active:
            raise InviteError("This driver left before you approved them.",
                              409)
        if not replace and any(
                u.id != member.id
                for u in _same_driver(session, org_id, roster_name)):
            raise InviteError(
                f"{roster_name} is already connected on another phone. "
                f"Approving this request disconnects that phone.", 409,
                "roster_connected")
        member.driver_key = roster_name
        _retire_roster(session, org_id, roster_name, keep_user=member.id)
        req.status, req.roster_name = ACCEPTED, roster_name
        account = session.get(DriverAccount, member.driver_account_id)
        verified_phone = (account.phone if account is not None
                          and account.phone_verified_at else "")
        session.commit()
        out = _invite_dict(req, mask=False)
    if verified_phone and sms_on():
        _send_sms(verified_phone, f"{shop_name(org_id)} approved you in the "
                                  f"Rigsmith driver app. Open the app to see "
                                  f"your truck.")
    return {"invite": out}


def decline(org_id: int, invite_id: int) -> dict:
    """Cancela una invitación sin usar (revoked) o rechaza un pedido
    (rejected: su membresía pendiente se cierra)."""
    with SessionLocal() as session:
        inv = session.get(DriverInvite, invite_id)
        if inv is None or inv.org_id != org_id:
            raise InviteError("Invite not found.", 404)
        if inv.status not in (PENDING, WAITING):
            raise InviteError("This invite isn't open anymore.", 409)
        if inv.kind == REQUEST and inv.user_id:
            member = session.get(User, inv.user_id)
            if member is not None and member.org_id == org_id \
                    and member.role == auth.DRIVER_ROLE \
                    and not (member.driver_key or "").strip():
                member.active = False
        inv.status = REVOKED if inv.kind == INVITE else REJECTED
        session.commit()
        return {"invite": _invite_dict(inv, mask=False)}


def disconnect(org_id: int, user_id: int) -> dict:
    """Saca a un chofer de ESTE taller: su cuenta sigue en los demás. La
    app deja de ver las unidades del taller en el acto."""
    with SessionLocal() as session:
        member = session.get(User, user_id)
        if member is None or member.org_id != org_id \
                or member.role != auth.DRIVER_ROLE:
            raise InviteError("Driver not found.", 404)
        member.active = False
        _close_requests(session, member, REVOKED)
        session.commit()
    return {"ok": True}


def overview(org_id: int, mask: bool = True) -> dict:
    """Todo lo de la tarjeta Settings → Driver app: código del taller,
    invitaciones abiertas, pedidos por aprobar y choferes conectados."""
    join = join_settings(org_id)
    with SessionLocal() as session:
        invs = session.scalars(select(DriverInvite).where(
            DriverInvite.org_id == org_id,
            or_(and_(DriverInvite.kind == INVITE,
                     DriverInvite.status == PENDING),
                and_(DriverInvite.kind == REQUEST,
                     DriverInvite.status == WAITING)))
            .order_by(DriverInvite.id.desc())).all()
        members = session.scalars(select(User).where(
            User.org_id == org_id, User.role == auth.DRIVER_ROLE,
            User.active.is_(True)).order_by(User.name)).all()
        accounts = {a.id: a for a in session.scalars(select(DriverAccount)
                    .where(DriverAccount.id.in_(
                        [m.driver_account_id for m in members
                         if m.driver_account_id]))).all()} if members else {}
        verified = {m.id: bool(accounts.get(m.driver_account_id)
                               and accounts[m.driver_account_id]
                               .phone_verified_at) for m in members}
        invites = [_invite_dict(i, mask) for i in invs if i.kind == INVITE]
        requests = [{**_invite_dict(i, mask),
                     "phone_verified": verified.get(i.user_id, False)}
                    for i in invs if i.kind == REQUEST]
        drivers = []
        for m in members:
            if not (m.driver_key or "").strip():
                continue
            acc = accounts.get(m.driver_account_id)
            phone = acc.phone if acc else ""
            drivers.append({
                "id": m.id, "name": m.name, "roster_name": m.driver_key,
                "phone": mask_phone(phone) if mask else phone,
                "phone_verified": verified[m.id],
                "since": m.created_at.isoformat(),
            })
    return {"join": join, "invites": invites, "requests": requests,
            "drivers": drivers,
            "sms": {"mode": sms_mode(), "on": sms_on()},
            "invite_days": INVITE_TTL.days, "pii_masked": mask}


# ----- Lado del chofer: entrar (rutas públicas) ------------------------------

ACCOUNT_EXISTS = (
    "This number already has a Rigsmith driver account. To add this shop, "
    "open Rigsmith on the phone you use and tap Add a shop. New phone? Ask "
    "one of your shops for an invite code.")


def driver_config() -> dict:
    """Lo que la pantalla de entrada necesita saber antes de empezar."""
    return {"sms": sms_on(), "invite_days": INVITE_TTL.days}


def _arm_otp(session, phone: str, purpose: str, *, invite_id: int | None = None,
             org_id: int | None = None, name: str = "") -> str:
    """Código de 6 dígitos para `phone` (reemplaza al anterior)."""
    session.execute(delete(DriverOtp).where(DriverOtp.phone == phone))
    row = DriverOtp(phone=phone, purpose=purpose, invite_id=invite_id,
                    org_id=org_id, name=name, otp_hash="", attempts=0,
                    expires_at=_now() + OTP_TTL, created_at=_now())
    session.add(row)
    session.flush()
    otp = _gen_otp()
    row.otp_hash = auth.keyed_hash(f"driver-otp:{row.id}", otp)
    return otp


def _check_textable(phone: str) -> None:
    """Los SMS van solo a números de EE. UU. y Canadá (+1): cortar el resto
    evita el fraude de SMS a destinos caros con un código público."""
    if not (phone.startswith("+1") and len(phone) == 12):
        raise InviteError("Text messages only go to US and Canada mobile "
                          "numbers.", 400, "not_textable")


def _text_otp(phone: str, otp: str) -> None:
    sms = _send_sms(phone, (
        f"{otp} is your Rigsmith code. It expires in "
        f"{int(OTP_TTL.total_seconds() // 60)} minutes. Don't share it."))
    if not sms["ok"]:
        raise InviteError("We couldn't send the text message. Try again in "
                          "a minute.", 502)


def join(*, code: str, phone: str, name: str = "") -> dict:
    """Entrar con un código (invitación o del taller) sin sesión.

    Con SMS: manda el código de 6 dígitos y la entrada se completa en
    verify() → {"otp": True, …}. Sin SMS: devuelve la sesión ya."""
    phone = normalize_phone(phone)
    name = _clean_name(name)
    with SessionLocal() as session:
        kind, hit = _lookup_code(session, code)
        org_id = hit.org_id if isinstance(hit, DriverInvite) else hit
        _require_app(org_id)
        if kind == SHOP and len(name) < 2:
            raise InviteError("Enter your full name so the shop knows who "
                              "you are.", 400, "name_required")
        if sms_on():
            _check_textable(phone)
            otp = _arm_otp(session, phone, "join",
                           invite_id=hit.id if kind == INVITE else None,
                           org_id=org_id, name=name)
            session.commit()
            _text_otp(phone, otp)
            return {"otp": True, "phone": mask_phone(phone),
                    "shop": shop_name(org_id)}
        account = _account_by_phone(session, phone)
        dropped: list[str] = []
        if account is not None:
            # Sin SMS nada prueba que el teléfono es de quien escribe, así
            # que un código nunca abre los datos de OTRO taller:
            # - el del taller (público) no abre una cuenta que ya ve alguno;
            # - una invitación (secreta, de un solo uso) sí la abre, pero
            #   solo con ESE taller: los demás se desconectan en este
            #   teléfono y el chofer los vuelve a sumar con un código de
            #   cada uno (así se recupera quien cambió de teléfono).
            live = _memberships(session, account.id)
            if not account.active or (kind == SHOP and live):
                raise InviteError(ACCOUNT_EXISTS, 409, "account_exists")
            for m in live:
                if m.org_id != org_id:
                    m.active = False
                    _close_requests(session, m, REVOKED)
                    dropped.append(shop_name(m.org_id))
        else:
            account = _new_account(
                session, phone,
                name or (hit.roster_name if kind == INVITE else ""))
        if kind == INVITE:
            _accept_invite(session, hit, account)
        else:
            _open_request(session, org_id, account, name)
        token = _issue_session(account)
        session.commit()
        out = _session_out(session, account, token, org_id)
        out["dropped"] = dropped
        return out


def login(phone: str) -> dict:
    """Entrar solo con el número (necesita SMS): código de 6 dígitos a una
    cuenta que ya existe. Sin cuenta, la misma respuesta y ningún SMS."""
    if not sms_on():
        raise InviteError("Signing in by text isn't available. Ask your shop "
                          "for a code.", 409, "sms_off")
    phone = normalize_phone(phone)
    _check_textable(phone)
    with SessionLocal() as session:
        account = _account_by_phone(session, phone)
        if account is None or not account.active:
            return {"sent": True, "phone": mask_phone(phone)}
        otp = _arm_otp(session, phone, "login")
        session.commit()
    _text_otp(phone, otp)
    return {"sent": True, "phone": mask_phone(phone)}


def verify(phone: str, code: str) -> dict:
    """El código SMS: completa la entrada con código (join) o con el número
    (login) y devuelve la sesión. El número queda verificado."""
    phone = normalize_phone(phone)
    otp = re.sub(r"\D", "", code or "")
    if len(otp) != 6:
        raise InviteError("Enter the 6-digit code we texted you.")
    with SessionLocal() as session:
        row = session.scalar(select(DriverOtp).where(
            DriverOtp.phone == phone, DriverOtp.expires_at > _now()))
        if row is None:
            raise InviteError("That code expired. Ask for a new one.", 410)
        if not hmac.compare_digest(
                row.otp_hash, auth.keyed_hash(f"driver-otp:{row.id}", otp)):
            row.attempts = (row.attempts or 0) + 1
            if row.attempts >= OTP_MAX_ATTEMPTS:
                session.delete(row)            # hay que pedir uno nuevo
            session.commit()
            raise InviteError("That code isn't right. Check the text message "
                              "and try again.")
        purpose, invite_id = row.purpose, row.invite_id
        org_id, name = row.org_id, row.name
        session.delete(row)
        account = _account_by_phone(session, phone)
        if purpose == "login":
            if account is None or not account.active:
                session.commit()
                raise InviteError("That code expired. Ask for a new one.",
                                  410)
        else:
            if org_id is not None:
                _require_app(org_id)
            if account is None:
                account = _new_account(session, phone, name)
            elif not account.active:
                session.commit()
                raise InviteError("This driver account is turned off.", 403)
            if invite_id is not None:
                inv = session.get(DriverInvite, invite_id)
                if inv is None or inv.status != PENDING or (
                        inv.expires_at and inv.expires_at < _now()):
                    session.commit()
                    raise InviteError("This code was already used or "
                                      "expired. Ask your shop for a new "
                                      "one.", 410, "code_used")
                _accept_invite(session, inv, account)
            elif org_id is not None:
                _open_request(session, org_id, account, name or account.name)
        account.phone_verified_at = account.phone_verified_at or _now()
        token = _issue_session(account)
        session.commit()
        return _session_out(session, account, token, org_id)


# ----- Lado del chofer: con sesión (/api/me/shops) ---------------------------

def add_shop(account_id: int, code: str, name: str = "") -> dict:
    """Suma un taller a la cuenta con un código (invitación o del taller).
    Con sesión no hace falta SMS: la cuenta ya es suya."""
    name = _clean_name(name)
    with _no_tenant(), SessionLocal() as session:
        account = session.get(DriverAccount, account_id)
        if account is None or not account.active:
            raise InviteError("Driver account not found.", 404)
        kind, hit = _lookup_code(session, code)
        org_id = hit.org_id if isinstance(hit, DriverInvite) else hit
        _require_app(org_id)
        if kind == INVITE:
            _accept_invite(session, hit, account)
        else:
            current = _membership(session, account.id, org_id)
            if current is not None and current.active:
                raise InviteError(f"You're already connected to "
                                  f"{shop_name(org_id)}.", 409,
                                  "already_member")
            _open_request(session, org_id, account, name or account.name)
        session.commit()
        shops = [_shop_dict(m) for m in _memberships(session, account.id)]
    return {"shop_id": org_id, "shops": shops}


def leave_shop(account_id: int, org_id: int) -> dict:
    """El chofer se va de un taller (sus otros talleres siguen igual)."""
    with _no_tenant(), SessionLocal() as session:
        member = _membership(session, account_id, org_id)
        if member is None or not member.active:
            raise InviteError("You're not connected to this shop.", 404)
        member.active = False
        _close_requests(session, member, REVOKED)
        session.commit()
        shops = [_shop_dict(m) for m in _memberships(session, account_id)]
    return {"shops": shops}


# ----- Retención (decisión del dueño: se borran a los N días) -----------------

def purge(now: datetime | None = None, days: int | None = None) -> int:
    """Borra las invitaciones y pedidos cerrados hace más de N días
    (FLEET_DRIVER_INVITE_RETENTION_DAYS, 90 por defecto; 0 = nunca) y las
    invitaciones que vencieron hace más de N días. Los códigos SMS vencidos
    se borran siempre. Devuelve cuántas invitaciones borró."""
    now = now or _now()
    days = config.DRIVER_INVITE_RETENTION_DAYS if days is None else days
    with _no_tenant(), SessionLocal() as session:
        session.execute(delete(DriverOtp).where(DriverOtp.expires_at < now))
        n = 0
        if days > 0:
            cutoff = now - timedelta(days=days)
            n = session.execute(delete(DriverInvite).where(or_(
                and_(DriverInvite.status.in_(_CLOSED),
                     DriverInvite.created_at < cutoff),
                and_(DriverInvite.kind == INVITE,
                     DriverInvite.status == PENDING,
                     DriverInvite.expires_at < cutoff)))).rowcount or 0
        session.commit()
    return n


async def purge_loop(every_s: int = 6 * 3600) -> None:
    """Corre la purga al arrancar (con un minuto de margen) y cada 6 horas.
    Nunca tumba el server."""
    await asyncio.sleep(60)
    while True:
        try:
            await asyncio.to_thread(purge)
        except Exception:  # noqa: BLE001
            pass
        await asyncio.sleep(every_s)
