"""Проверка подписи Telegram Mini App (initData) и экранирование текста.

Алгоритм — из документации Telegram (Validating data received via the Mini App):
  secret_key = HMAC_SHA256(key="WebAppData", msg=bot_token)
  hash       = HMAC_SHA256(key=secret_key, msg=data_check_string)
где data_check_string — все поля, кроме hash, отсортированные по ключу, в виде "key=value" через \\n.
"""

from __future__ import annotations

import hashlib
import hmac
import html
import json
import time
from urllib.parse import parse_qsl


class InvalidInitData(Exception):
    """Подпись не сошлась, данные устарели или в них нет пользователя."""


def verify_init_data(init_data: str, bot_token: str, max_age: int = 86400, now: float | None = None) -> dict:
    """Возвращает пользователя Telegram ({id, first_name, username, language_code, ...}) или бросает InvalidInitData."""
    if not init_data or not bot_token:
        raise InvalidInitData("empty")
    pairs = dict(parse_qsl(init_data, keep_blank_values=True, strict_parsing=False))
    received_hash = pairs.pop("hash", None)
    if not received_hash:
        raise InvalidInitData("no hash")

    check_string = "\n".join(f"{k}={v}" for k, v in sorted(pairs.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        raise InvalidInitData("bad hash")

    try:
        auth_date = int(pairs.get("auth_date", "0"))
    except ValueError as exc:
        raise InvalidInitData("bad auth_date") from exc
    current = time.time() if now is None else now
    if max_age and (auth_date <= 0 or current - auth_date > max_age):
        raise InvalidInitData("expired")

    try:
        user = json.loads(pairs.get("user", ""))
    except json.JSONDecodeError as exc:
        raise InvalidInitData("no user") from exc
    if not isinstance(user, dict) or not isinstance(user.get("id"), int):
        raise InvalidInitData("no user")
    return user


def esc(value: object) -> str:
    """Экранирование для parse_mode=HTML: «<», «>», «&» больше не ломают сообщение (баг #6)."""
    return html.escape(str(value), quote=False)


def sign_init_data(fields: dict, bot_token: str) -> str:
    """Подписать initData как это делает Telegram — для тестов и локальной отладки."""
    from urllib.parse import urlencode

    check_string = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    signature = hmac.new(secret_key, check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode({**fields, "hash": signature})
