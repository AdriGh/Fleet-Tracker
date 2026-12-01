# -*- coding: utf-8 -*-
"""Invitaciones de choferes a la app móvil (v2.23 — docs/APP-MOVIL.md §3).

El taller (el cliente que paga) conecta a SUS choferes con la app. El chofer
no paga ni crea una cuenta con contraseña: su identidad es su teléfono,
verificado con un código por SMS. Dos caminos de entrada que conviven:

A) Link por SMS desde el roster. Alguien con `tms.edit` elige un chofer del
   roster y su teléfono → SMS con un link (7 días). El chofer abre la app,
   confirma el número con el código SMS y queda conectado a ese chofer del
   roster (sus unidades salen de ahí). Sin aprobación: lo invitó el taller.
   El link no es imprescindible: si el chofer instala la app desde la tienda
   y entra con su número, la invitación pendiente de ese número lo encuentra.

B) Código del taller + aprobación. El taller tiene un código fijo (p. ej.
   BRAZ-7K4QM) para pegar en la pared o mandar por el grupo de choferes. El
   chofer lo escribe con su nombre y su teléfono, lo verifica por SMS y queda
   ESPERANDO aprobación: el taller lo empareja con un chofer del roster (o lo
   rechaza). Hasta entonces no ve unidades.

Volver a entrar (teléfono nuevo, sesión cerrada) es el mismo código por SMS.

Seguridad:
- el token del link y el código SMS viven como HMAC (auth.keyed_hash), nunca
  en claro, y el link solo sirve con el teléfono al que se mandó;
- código SMS: 6 dígitos, 10 minutos, 5 intentos; pedirlos y probarlos tiene
  además límite por IP y por teléfono (rutas + core/ratelimit.py);
- el chofer tiene rol 'driver' y una contraseña aleatoria que nadie conoce:
  solo entra por SMS y el middleware lo limita a /api/me/*;
- entrar solo con el número no dice si ese teléfono es chofer de alguien
  (misma respuesta con o sin cuenta: sin enumeración).

Las rutas públicas (/api/driver/join y /api/driver/verify) no tienen tenant
en el contexto: acá cada fila nueva lleva su org_id a mano y las búsquedas
por teléfono, token o código cruzan organizaciones a propósito.
"""

from __future__ import annotations

import hmac
import json
import re
import secrets
from contextlib import contextmanager
from datetime import datetime, timedelta

from sqlalchemy import select

from .. import config
from ..db import DriverInvite, Organization, OrgSetting, SessionLocal, User
from . import auth, org_config, sms_service, tenant

INVITE_TTL = timedelta(days=7)
OTP_TTL = timedelta(minutes=10)
OTP_MAX_ATTEMPTS = 5
JOIN_SETTING = "driver_join"           # OrgSetting: {"code", "enabled"}
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"   # sin 0/O ni 1/I
_CODE_LEN = 5

# DriverInvite.status
PENDING = "pending"        # link sin usar / pedido sin verificar
VERIFIED = "verified"      # pedido con código del taller: espera aprobación
ACCEPTED = "accepted"
REVOKED = "revoked"
REJECTED = "rejected"


class InviteError(ValueError):
    """Error para mostrarle al usuario, con el status HTTP que corresponde."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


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


@contextmanager
def _as_org(org_id: int):
    """Fija el tenant del contexto (leer la config de ESA org desde una ruta
    pública) y restaura el anterior al salir."""
    token = tenant.set_current_org(org_id)
    try:
        yield
    finally:
        tenant.reset_current_org(token)


def shop_name(org_id: int) -> str:
    """Nombre del taller para los SMS y la app: Settings → Company (shop)
    o, si está vacío, el nombre de la organización."""
    try:
        with _as_org(org_id):
            name = str(org_config.shop().get("name") or "").strip()
    except Exception:  # noqa: BLE001 — un SMS no se cae por la config
        name = ""
    if not name:
        with SessionLocal() as session:
            org = session.get(Organization, org_id)
            name = (org.name or "").strip() if org else ""
    return name or "Your shop"


def _send_sms(phone: str, body: str) -> dict:
    """Manda (o simula) un SMS. Simulado = Twilio sin configurar o en
    dry_run: el texto va al log del server para poder probar en desarrollo.
    Con Twilio real nunca se loguea (el texto lleva el código)."""
    res = sms_service.send_sms(sms_service.load_settings(), phone, body)
    if res.get("simulated"):
        line = (f"[driver-app] simulated SMS to ...{phone[-4:]}: {body}")
        try:
            print(line, flush=True)
        except (UnicodeError, OSError):   # consola sin UTF-8 (Windows)
            print(line.encode("ascii", "replace").decode("ascii"),
                  flush=True)
    return {"ok": bool(res.get("ok")), "simulated": bool(res.get("simulated")),
            "error": str(res.get("error") or "")}


def sms_status() -> dict:
    s = sms_service.load_settings()
    return {"configured": s.configured, "dry_run": s.dry_run}


def invite_link(token: str = "", code: str = "") -> str:
    base = config.DRIVER_APP_LINK
    sep = "&" if "?" in base else "?"
    return f"{base}{sep}t={token}" if token else f"{base}{sep}code={code}"


def driver_status(user: User) -> str:
    """'active' si el taller ya lo emparejó con un chofer del roster;
    'pending_approval' mientras espera (camino B)."""
    return "active" if (user.driver_key or "").strip() else "pending_approval"


def user_dict(user: User) -> dict:
    return {"id": user.id, "username": user.username, "name": user.name,
            "role": user.role, "org_id": user.org_id}


def _invite_dict(inv: DriverInvite, mask: bool) -> dict:
    return {
        "id": inv.id, "kind": inv.kind, "status": inv.status,
        "roster_name": inv.roster_name, "name": inv.name,
        "phone": mask_phone(inv.phone) if mask else inv.phone,
        "created_at": inv.created_at.isoformat(),
        "expires_at": inv.expires_at.isoformat() if inv.expires_at else None,
        "expired": bool(inv.expires_at and inv.expires_at < _now()),
    }


def _close_otp(inv: DriverInvite) -> None:
    inv.otp_hash, inv.otp_expires_at = "", None


# ----- Código del taller (camino B) -----------------------------------------

def _norm_code(code: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", (code or "").upper())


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


def _new_code(session, prefix: str) -> str:
    taken = _all_codes(session)
    while True:
        code = prefix + "-" + "".join(
            secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LEN))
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


def join_settings(org_id: int) -> dict:
    """{code, enabled, link} del taller. El código se crea la primera vez
    que alguien lo mira (habilitado: sin aprobación nadie entra igual)."""
    prefix = _code_prefix(org_id)
    with SessionLocal() as session:
        data = _read_join(session, org_id)
        if not data.get("code"):
            data = {"code": _new_code(session, prefix), "enabled": True}
            _write_join(session, org_id, data)
            session.commit()
    return {"code": data["code"], "enabled": bool(data.get("enabled", True)),
            "link": invite_link(code=data["code"])}


def update_join(org_id: int, *, enabled: bool | None = None,
                rotate: bool = False) -> dict:
    """Prende/apaga el código o lo cambia por uno nuevo (el viejo deja de
    servir; los choferes ya conectados no se enteran)."""
    current = join_settings(org_id)
    prefix = _code_prefix(org_id)
    with SessionLocal() as session:
        if rotate:
            current["code"] = _new_code(session, prefix)
        if enabled is not None:
            current["enabled"] = bool(enabled)
        _write_join(session, org_id, current)
        session.commit()
    return {"code": current["code"], "enabled": current["enabled"],
            "link": invite_link(code=current["code"])}


def _org_for_code(session, code: str) -> int | None:
    want = _norm_code(code)
    if len(want) < 4:
        return None
    hit = _all_codes(session).get(want)
    if hit is None or not hit[1]:
        return None
    org = session.get(Organization, hit[0])
    return hit[0] if org is not None and org.active else None


# ----- Usuarios chofer ---------------------------------------------------------

def _driver_user(session, org_id: int, phone: str) -> User | None:
    return session.scalar(select(User).where(
        User.org_id == org_id, User.role == auth.DRIVER_ROLE,
        User.phone == phone))


def _username(session, phone: str, org_id: int) -> str:
    base = f"drv-{re.sub(r'[^0-9]', '', phone)}-{org_id}"[:34]
    name = base
    while session.scalar(select(User.id).where(User.username == name)):
        name = f"{base}-{secrets.token_hex(2)}"
    return name


def _upsert_driver(session, org_id: int, phone: str, name: str,
                   driver_key: str) -> User:
    """El usuario chofer de (org, teléfono): lo crea o lo reactiva. Sin
    contraseña usable — solo entra por SMS."""
    user = _driver_user(session, org_id, phone)
    if user is None:
        user = User(org_id=org_id, username=_username(session, phone, org_id),
                    name=name[:120], role=auth.DRIVER_ROLE,
                    pw_hash=auth.hash_password(secrets.token_urlsafe(32)),
                    active=True, token_version=0, created_at=_now(),
                    phone=phone, driver_key=driver_key[:128])
        session.add(user)
        session.flush()
        return user
    if not user.active:
        # Vuelve después de que lo desconectaran o rechazaran: arranca de
        # nuevo con lo que diga ESTA invitación.
        user.active = True
        user.driver_key = driver_key[:128]
    elif driver_key:
        user.driver_key = driver_key[:128]
    if name:
        user.name = name[:120]
    return user


def _retire_others(session, org_id: int, roster_name: str,
                   keep_user: int) -> None:
    """Un teléfono por chofer del roster: si ya había otro conectado (cambió
    de teléfono) se desconecta, y se cierran sus otras invitaciones."""
    for other in session.scalars(select(User).where(
            User.org_id == org_id, User.role == auth.DRIVER_ROLE,
            User.driver_key == roster_name, User.id != keep_user)).all():
        if other.active:
            other.active = False
            other.token_version = (other.token_version or 0) + 1
    for inv in session.scalars(select(DriverInvite).where(
            DriverInvite.org_id == org_id, DriverInvite.kind == "link",
            DriverInvite.status == PENDING,
            DriverInvite.roster_name == roster_name)).all():
        inv.status = REVOKED
        _close_otp(inv)


def _login_invite(session, user: User) -> DriverInvite:
    inv = session.scalar(select(DriverInvite).where(
        DriverInvite.kind == "login", DriverInvite.status == PENDING,
        DriverInvite.user_id == user.id))
    if inv is None:
        inv = DriverInvite(org_id=user.org_id, kind="login", status=PENDING,
                           roster_name=user.driver_key, phone=user.phone,
                           name=user.name, user_id=user.id,
                           created_at=_now())
        session.add(inv)
    return inv


# ----- Lado del taller (Settings → Driver app) -------------------------------

def create_invite(org_id: int, roster_name: str, phone: str,
                  created_by: int | None = None) -> dict:
    """Camino A: invita a un chofer del roster. Manda el SMS con el link y
    devuelve el link también (para mandarlo por otro lado si hace falta)."""
    roster_name = re.sub(r"\s+", " ", roster_name or "").strip()[:128]
    if not roster_name:
        raise InviteError("Pick a driver from the roster.")
    phone = normalize_phone(phone)
    now = _now()
    token = secrets.token_urlsafe(24)
    with SessionLocal() as session:
        connected = session.scalar(select(User).where(
            User.org_id == org_id, User.role == auth.DRIVER_ROLE,
            User.active.is_(True), User.driver_key == roster_name))
        if connected is not None and connected.phone == phone:
            raise InviteError(
                f"{roster_name} is already connected with this phone.", 409)
        for old in session.scalars(select(DriverInvite).where(
                DriverInvite.org_id == org_id, DriverInvite.kind == "link",
                DriverInvite.status == PENDING,
                DriverInvite.roster_name == roster_name)).all():
            old.status = REVOKED
            _close_otp(old)
        inv = DriverInvite(
            org_id=org_id, kind="link", status=PENDING,
            roster_name=roster_name, phone=phone, name=roster_name[:120],
            token_hash=auth.keyed_hash("driver-invite", token),
            created_by=created_by, created_at=now,
            expires_at=now + INVITE_TTL)
        session.add(inv)
        session.commit()
        out = _invite_dict(inv, mask=False)
        replaces = connected is not None
    link = invite_link(token=token)
    shop = shop_name(org_id)
    sms = _send_sms(phone, (
        f"{shop} invited you to the Rigsmith driver app to report truck "
        f"problems and see your PM schedule. Get started: {link} "
        f"(expires in {INVITE_TTL.days} days). Reply STOP to opt out."))
    return {"invite": out, "link": link, "sms": sms, "replaces": replaces}


def approve(org_id: int, invite_id: int, roster_name: str) -> dict:
    """Camino B: el taller acepta un pedido verificado y lo empareja con un
    chofer del roster (de ahí salen sus unidades)."""
    roster_name = re.sub(r"\s+", " ", roster_name or "").strip()[:128]
    if not roster_name:
        raise InviteError("Pick the roster driver this person is.")
    with SessionLocal() as session:
        inv = session.get(DriverInvite, invite_id)
        if inv is None or inv.org_id != org_id or inv.kind != "code":
            raise InviteError("Request not found.", 404)
        if inv.status != VERIFIED:
            raise InviteError(
                "This request isn't waiting for approval anymore.", 409)
        user = session.get(User, inv.user_id) if inv.user_id else None
        if user is None or user.org_id != org_id \
                or user.role != auth.DRIVER_ROLE:
            raise InviteError("Request not found.", 404)
        user.active = True
        user.driver_key = roster_name
        _retire_others(session, org_id, roster_name, keep_user=user.id)
        inv.status, inv.roster_name = ACCEPTED, roster_name
        session.commit()
        phone, out = user.phone, _invite_dict(inv, mask=False)
    _send_sms(phone, f"{shop_name(org_id)} approved you in the Rigsmith "
                     f"driver app. Open the app to see your truck.")
    return {"invite": out}


def decline(org_id: int, invite_id: int) -> dict:
    """Cancela un link pendiente (revoked) o rechaza un pedido (rejected).
    Si el pedido ya tenía usuario esperando aprobación, queda desactivado."""
    with SessionLocal() as session:
        inv = session.get(DriverInvite, invite_id)
        if inv is None or inv.org_id != org_id or inv.kind == "login":
            raise InviteError("Invite not found.", 404)
        if inv.status not in (PENDING, VERIFIED):
            raise InviteError("This invite isn't open anymore.", 409)
        if inv.kind == "code" and inv.user_id:
            user = session.get(User, inv.user_id)
            if user is not None and user.org_id == org_id \
                    and user.role == auth.DRIVER_ROLE \
                    and not (user.driver_key or "").strip():
                user.active = False
                user.token_version = (user.token_version or 0) + 1
        inv.status = REVOKED if inv.kind == "link" else REJECTED
        _close_otp(inv)
        session.commit()
        return {"invite": _invite_dict(inv, mask=False)}


def disconnect(org_id: int, user_id: int) -> dict:
    """Saca a un chofer de la app: desactiva el usuario e invalida su
    sesión en el teléfono (token_version). Puede volver con otra invitación."""
    with SessionLocal() as session:
        user = session.get(User, user_id)
        if user is None or user.org_id != org_id \
                or user.role != auth.DRIVER_ROLE:
            raise InviteError("Driver not found.", 404)
        user.active = False
        user.token_version = (user.token_version or 0) + 1
        for inv in session.scalars(select(DriverInvite).where(
                DriverInvite.user_id == user.id,
                DriverInvite.status.in_((PENDING, VERIFIED)))).all():
            inv.status = REVOKED
            _close_otp(inv)
        session.commit()
    return {"ok": True}


def overview(org_id: int, mask: bool = True) -> dict:
    """Todo lo de la tarjeta Settings → Driver app: código del taller,
    links pendientes, pedidos por aprobar y choferes conectados."""
    join = join_settings(org_id)
    with SessionLocal() as session:
        invs = session.scalars(select(DriverInvite).where(
            DriverInvite.org_id == org_id,
            DriverInvite.kind.in_(("link", "code")),
            DriverInvite.status.in_((PENDING, VERIFIED)))
            .order_by(DriverInvite.id.desc())).all()
        users = session.scalars(select(User).where(
            User.org_id == org_id, User.role == auth.DRIVER_ROLE,
            User.active.is_(True)).order_by(User.name)).all()
        invites = [_invite_dict(i, mask) for i in invs if i.kind == "link"]
        requests = [_invite_dict(i, mask) for i in invs
                    if i.kind == "code" and i.status == VERIFIED]
        drivers = [{
            "id": u.id, "name": u.name, "roster_name": u.driver_key,
            "phone": mask_phone(u.phone) if mask else u.phone,
            "since": u.created_at.isoformat(),
        } for u in users if (u.driver_key or "").strip()]
    return {"join": join, "invites": invites, "requests": requests,
            "drivers": drivers, "sms": sms_status(),
            "invite_days": INVITE_TTL.days, "pii_masked": mask}


# ----- Lado del chofer (rutas públicas) ---------------------------------------

def _invite_for_token(session, token: str, phone: str) -> DriverInvite:
    inv = session.scalar(select(DriverInvite).where(
        DriverInvite.token_hash == auth.keyed_hash("driver-invite", token),
        DriverInvite.kind == "link"))
    if inv is None or inv.status != PENDING:
        raise InviteError("This invite link isn't valid anymore. Ask your "
                          "shop to send a new one.", 410)
    if inv.expires_at and inv.expires_at < _now():
        raise InviteError("This invite expired. Ask your shop to send a "
                          "new one.", 410)
    if inv.phone != phone:
        raise InviteError("This invite was sent to a different phone "
                          "number. Use the number your shop has on file.")
    return inv


def _invite_for_code(session, code: str, phone: str,
                     name: str) -> DriverInvite:
    org_id = _org_for_code(session, code)
    if org_id is None:
        raise InviteError("That shop code isn't valid. Check it with your "
                          "shop.", 404)
    user = _driver_user(session, org_id, phone)
    if user is not None and user.active:
        return _login_invite(session, user)      # ya es chofer de ese taller
    name = re.sub(r"\s+", " ", name or "").strip()[:120]
    if len(name) < 2:
        raise InviteError("Enter your full name so the shop knows who you "
                          "are.")
    inv = session.scalar(select(DriverInvite).where(
        DriverInvite.org_id == org_id, DriverInvite.kind == "code",
        DriverInvite.status == PENDING, DriverInvite.phone == phone))
    if inv is None:
        inv = DriverInvite(org_id=org_id, kind="code", status=PENDING,
                           phone=phone, created_at=_now())
        session.add(inv)
    inv.name = name
    return inv


def _invite_for_phone(session, phone: str) -> DriverInvite | None:
    """Solo el número: una invitación del taller sin usar (el chofer
    instaló la app desde la tienda sin pasar por el link) o una cuenta que
    ya existe. None = nada para ese número."""
    inv = session.scalar(select(DriverInvite).where(
        DriverInvite.kind == "link", DriverInvite.status == PENDING,
        DriverInvite.phone == phone, DriverInvite.expires_at > _now())
        .order_by(DriverInvite.id.desc()))
    if inv is not None:
        return inv
    users = session.scalars(select(User).where(
        User.role == auth.DRIVER_ROLE, User.active.is_(True),
        User.phone == phone)).all()
    if len(users) > 1:
        raise InviteError("This number is connected to more than one shop. "
                          "Enter your shop's code to pick one.", 409)
    return _login_invite(session, users[0]) if users else None


def start_join(*, phone: str, token: str = "", code: str = "",
               name: str = "") -> dict:
    """Primer paso del chofer: manda el código SMS. Con `token` (link del
    SMS), con `code` (código del taller, pide `name`) o solo con el número
    (invitación sin abrir o volver a entrar)."""
    phone = normalize_phone(phone)
    token, code = (token or "").strip(), (code or "").strip()
    with SessionLocal() as session:
        if token:
            inv = _invite_for_token(session, token, phone)
        elif code:
            inv = _invite_for_code(session, code, phone, name)
        else:
            inv = _invite_for_phone(session, phone)
            if inv is None:
                # Misma respuesta que con cuenta: no revela si el número
                # es chofer de algún taller.
                return {"sent": True, "phone": mask_phone(phone),
                        "shop": None}
        session.flush()                       # id para el HMAC del código
        otp = _gen_otp()
        inv.otp_hash = auth.keyed_hash(f"driver-otp:{inv.id}", otp)
        inv.otp_expires_at = _now() + OTP_TTL
        inv.otp_attempts = 0
        session.commit()
        org_id = inv.org_id
    shop = shop_name(org_id)
    sms = _send_sms(phone, (
        f"{otp} is your Rigsmith code for {shop}. It expires in "
        f"{int(OTP_TTL.total_seconds() // 60)} minutes. Don't share it."))
    if not sms["ok"]:
        raise InviteError("We couldn't send the text message. Try again in "
                          "a minute.", 502)
    # Solo número: no se dice de qué taller es (el SMS sí lo dice).
    return {"sent": True, "phone": mask_phone(phone),
            "shop": shop if (token or code) else None}


def verify(phone: str, code: str) -> dict:
    """Segundo paso: el código SMS. Devuelve la sesión del chofer
    ({token, user, status, shop}); status 'pending_approval' si entró con el
    código del taller y todavía no lo aprobaron."""
    phone = normalize_phone(phone)
    otp = re.sub(r"\D", "", code or "")
    if len(otp) != 6:
        raise InviteError("Enter the 6-digit code we texted you.")
    with SessionLocal() as session:
        cands = session.scalars(select(DriverInvite).where(
            DriverInvite.phone == phone, DriverInvite.status == PENDING,
            DriverInvite.otp_hash != "", DriverInvite.otp_expires_at > _now())
            .order_by(DriverInvite.id.desc())).all()
        if not cands:
            raise InviteError("That code expired. Ask for a new one.", 410)
        inv = next((c for c in cands if hmac.compare_digest(
            c.otp_hash, auth.keyed_hash(f"driver-otp:{c.id}", otp))), None)
        if inv is None:
            for c in cands:
                c.otp_attempts = (c.otp_attempts or 0) + 1
                if c.otp_attempts >= OTP_MAX_ATTEMPTS:
                    _close_otp(c)             # hay que pedir uno nuevo
            session.commit()
            raise InviteError("That code isn't right. Check the text message "
                              "and try again.")
        _close_otp(inv)
        if inv.kind == "login":
            user = session.get(User, inv.user_id) if inv.user_id else None
            if user is None or not user.active \
                    or user.role != auth.DRIVER_ROLE:
                inv.status = REVOKED
                session.commit()
                raise InviteError("Your shop disconnected this account. Ask "
                                  "them to invite you again.", 403)
            inv.status = ACCEPTED
        elif inv.kind == "link":
            user = _upsert_driver(session, inv.org_id, phone,
                                  inv.roster_name, inv.roster_name)
            _retire_others(session, inv.org_id, inv.roster_name,
                           keep_user=user.id)
            inv.status, inv.user_id = ACCEPTED, user.id
        else:                                  # code: espera aprobación
            user = _upsert_driver(session, inv.org_id, phone, inv.name, "")
            inv.status, inv.user_id = VERIFIED, user.id
        session.commit()
        out = {"token": auth.issue_token(user.id, user.token_version or 0),
               "user": user_dict(user), "status": driver_status(user)}
        org_id = user.org_id
    out["shop"] = shop_name(org_id)
    return out
