"""KeepIt — бэкенд бота (FastAPI на Vercel).

Что делает:
  • /api/feedback   — отзыв из приложения админу (только с подписью Telegram, текст экранируется);
  • /api/reminders  — приложение присылает расписание напоминаний на 2 недели вперёд;
  • /api/cron       — раз в день утром (Vercel Cron) бот рассылает напоминания на сегодня;
  • /webhook        — обновления от Telegram (только с секретным заголовком): /start, ответ админа на отзыв;
  • /health         — проверка, что сервис жив.

Безопасность (TODO 6.3–6.5):
  • пользователь берётся ТОЛЬКО из подписанного initData (заголовок X-Telegram-Init-Data), а не из тела запроса;
  • вебхук принимает запросы только с X-Telegram-Bot-Api-Secret-Token == WEBHOOK_SECRET;
  • cron — только с Authorization: Bearer CRON_SECRET (так его вызывает Vercel);
  • CORS — только для адреса приложения (WEBAPP_URL / ALLOWED_ORIGINS);
  • все пользовательские тексты экранируются для HTML; ошибка Telegram возвращается честно, а не «Спасибо».
Открытых /notify больше нет: раньше любой мог слать сообщения от имени бота.
"""

from __future__ import annotations

import os
import re
from datetime import datetime, timedelta, timezone
from typing import Annotated
from urllib.parse import urlsplit

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from security import InvalidInitData, esc, verify_init_data
from store import USERS_KEY, Store, make_store, reminders_key

try:  # локально удобно держать переменные в .env; на Vercel они уже в окружении
    from dotenv import load_dotenv

    load_dotenv()
except ImportError:  # pragma: no cover
    pass


class Settings:
    def __init__(self) -> None:
        self.bot_token = os.getenv("BOT_TOKEN", "")
        self.webhook_secret = os.getenv("WEBHOOK_SECRET", "")
        self.cron_secret = os.getenv("CRON_SECRET", "")
        self.admin_chat_id = os.getenv("ADMIN_CHAT_ID", "")  # больше никаких «зашитых» ID в коде
        self.webapp_url = os.getenv("WEBAPP_URL", "")
        self.init_data_max_age = int(os.getenv("INIT_DATA_MAX_AGE", "86400"))
        # Ташкент: UTC+5. Напоминания «на сегодня» считаются по этому часовому поясу.
        self.tz_offset_minutes = int(os.getenv("TZ_OFFSET_MINUTES", "300"))
        origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
        if self.webapp_url:
            parts = urlsplit(self.webapp_url)
            origins.append(f"{parts.scheme}://{parts.netloc}")
        self.allowed_origins = sorted(set(origins))


settings = Settings()


class Telegram:
    """Отправка сообщений ботом. В тестах подменяется заглушкой."""

    async def send_message(self, chat_id: int | str, text: str, reply_markup: dict | None = None) -> dict:
        if not settings.bot_token:
            raise TelegramError("BOT_TOKEN не задан на сервере")
        payload = {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}
        if reply_markup:
            payload["reply_markup"] = reply_markup
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(f"https://api.telegram.org/bot{settings.bot_token}/sendMessage", json=payload)
        data = resp.json()
        if not data.get("ok"):
            raise TelegramError(data.get("description", f"HTTP {resp.status_code}"))
        return data["result"]


class TelegramError(Exception):
    pass


telegram = Telegram()
store: Store = make_store()

app = FastAPI(title="KeepIt bot", version="3.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "X-Telegram-Init-Data"],
)


# ── Кто пишет: пользователь из подписанного initData ──────────────────────────
def current_user(x_telegram_init_data: Annotated[str, Header()] = "") -> dict:
    try:
        return verify_init_data(x_telegram_init_data, settings.bot_token, settings.init_data_max_age)
    except InvalidInitData as exc:
        raise HTTPException(status_code=401, detail=f"initData: {exc}") from exc


User = Annotated[dict, Depends(current_user)]


def open_app_button(text: str = "Открыть KeepIt") -> dict | None:
    if not settings.webapp_url:
        return None
    return {"inline_keyboard": [[{"text": text, "web_app": {"url": settings.webapp_url}}]]}


def local_today() -> str:
    now = datetime.now(timezone.utc) + timedelta(minutes=settings.tz_offset_minutes)
    return now.date().isoformat()


@app.get("/health")
async def health():
    missing = [name for name, value in (
        ("BOT_TOKEN", settings.bot_token), ("WEBHOOK_SECRET", settings.webhook_secret),
        ("CRON_SECRET", settings.cron_secret), ("WEBAPP_URL", settings.webapp_url),
    ) if not value]
    return {"status": "ok" if not missing else "degraded", "missing": missing}


# ── Отзывы ─────────────────────────────────────────────────────────────────────
class FeedbackIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)


@app.post("/api/feedback")
async def feedback(body: FeedbackIn, user: User):
    if not settings.admin_chat_id:
        raise HTTPException(status_code=503, detail="ADMIN_CHAT_ID не задан на сервере")
    who = f"@{user['username']}" if user.get("username") else user.get("first_name", "")
    msg = (
        "💡 <b>Отзыв из KeepIt</b>\n\n"
        f"От: {esc(who)} (ID: {user['id']})\n\n"
        f"{esc(body.text.strip())}"
    )
    try:
        await telegram.send_message(settings.admin_chat_id, msg)
    except TelegramError as exc:
        # Честная ошибка вместо «Спасибо» (баг #6)
        raise HTTPException(status_code=502, detail=f"Telegram: {exc}") from exc
    return {"ok": True}


# ── Напоминания ────────────────────────────────────────────────────────────────
class ReminderItem(BaseModel):
    key: str = Field(max_length=120)
    date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    text: str = Field(min_length=1, max_length=300)


class RemindersIn(BaseModel):
    enabled: bool = True
    title: str = Field(default="KeepIt", max_length=80)
    button: str = Field(default="Открыть KeepIt", max_length=40)
    items: list[ReminderItem] = Field(default_factory=list, max_length=60)


@app.post("/api/reminders")
async def save_reminders(body: RemindersIn, user: User):
    """Приложение присылает расписание на 2 недели вперёд — целиком, заменяя прежнее."""
    key = reminders_key(user["id"])
    if not body.enabled or not body.items:
        await store.delete(key)
        await store.remove_member(USERS_KEY, str(user["id"]))
        return {"ok": True, "count": 0}
    old = await store.get_json(key) or {}
    await store.set_json(key, {
        "chat_id": user["id"],
        "title": body.title,
        "button": body.button,
        "items": [i.model_dump() for i in body.items],
        "sent": old.get("sent", []),  # ключи уже отправленных — чтобы не повторяться
    })
    await store.add_member(USERS_KEY, str(user["id"]))
    return {"ok": True, "count": len(body.items)}


@app.get("/api/cron")
async def cron(authorization: Annotated[str, Header()] = ""):
    """Vercel Cron: раз в день утром. Каждому — одно сообщение со всеми напоминаниями на сегодня."""
    if not settings.cron_secret or authorization != f"Bearer {settings.cron_secret}":
        raise HTTPException(status_code=401, detail="cron secret")
    today = local_today()
    sent_to, failed = 0, 0
    for member in await store.members(USERS_KEY):
        key = reminders_key(int(member))
        data = await store.get_json(key)
        if not data:
            await store.remove_member(USERS_KEY, member)
            continue
        sent = set(data.get("sent", []))
        due = [i for i in data["items"] if i["date"] == today and i["key"] not in sent]
        if due:
            lines = "\n".join(f"• {esc(i['text'])}" for i in due)
            text = f"🔔 <b>{esc(data.get('title', 'KeepIt'))}</b>\n\n{lines}"
            try:
                await telegram.send_message(data["chat_id"], text, open_app_button(data.get("button", "Открыть KeepIt")))
                sent.update(i["key"] for i in due)
                sent_to += 1
            except TelegramError:
                failed += 1  # например, пользователь остановил бота — попробуем завтра
        # прошедшие напоминания больше не нужны
        data["items"] = [i for i in data["items"] if i["date"] >= today]
        data["sent"] = sorted(k for k in sent if any(i["key"] == k for i in data["items"]))
        await store.set_json(key, data)
    return {"ok": True, "date": today, "sent": sent_to, "failed": failed}


# ── Вебхук бота ────────────────────────────────────────────────────────────────
WELCOME = {
    "ru": ("👋 <b>Привет! Это KeepIt</b> — бюджет в Telegram.\n\n"
           "Скажу, сколько можно тратить каждый день, напомню о зарплате, платежах и долгах.\n\n"
           "Нажми кнопку ниже, чтобы начать.", "Открыть KeepIt"),
    "uz": ("👋 <b>Salom! Bu KeepIt</b> — Telegramdagi budjet.\n\n"
           "Har kuni qancha sarflash mumkinligini aytaman, maosh, to'lovlar va qarzlarni eslataman.\n\n"
           "Boshlash uchun pastdagi tugmani bosing.", "KeepIt ni ochish"),
    "en": ("👋 <b>Hi! This is KeepIt</b> — a budget in Telegram.\n\n"
           "I'll tell you how much you can spend each day and remind you about salary, bills and debts.\n\n"
           "Tap the button below to start.", "Open KeepIt"),
}

FEEDBACK_ID = re.compile(r"\(ID: (\d+)\)")


@app.post("/webhook")
async def webhook(request: Request, x_telegram_bot_api_secret_token: Annotated[str, Header()] = ""):
    if not settings.webhook_secret or x_telegram_bot_api_secret_token != settings.webhook_secret:
        raise HTTPException(status_code=401, detail="webhook secret")
    try:
        update = await request.json()
    except ValueError:
        return {"ok": True}
    message = update.get("message") or {}
    chat_id = (message.get("chat") or {}).get("id")
    text = message.get("text") or ""

    # Админ отвечает реплаем на отзыв — ответ уходит пользователю.
    original = (message.get("reply_to_message") or {}).get("text") or ""
    if text and original and settings.admin_chat_id and str(chat_id) == str(settings.admin_chat_id):
        match = FEEDBACK_ID.search(original)
        if match:
            try:
                await telegram.send_message(int(match.group(1)), f"📩 <b>Ответ от команды KeepIt</b>\n\n{esc(text)}")
                await telegram.send_message(chat_id, "✅ Ответ отправлен")
            except TelegramError as exc:
                await telegram.send_message(chat_id, f"❌ Не отправилось: {esc(exc)}")
            return {"ok": True}

    if text.startswith("/start") and chat_id:
        lang = ((message.get("from") or {}).get("language_code") or "ru")[:2]
        body, button = WELCOME.get(lang, WELCOME["en"] if lang not in ("ru", "uz", "be", "kk", "uk") else WELCOME["ru"])
        try:
            await telegram.send_message(chat_id, body, open_app_button(button))
        except TelegramError:
            pass
    return {"ok": True}
