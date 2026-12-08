"""KeepIt — бэкенд бота (FastAPI на Vercel).

Что делает:
  • /api/feedback       — отзыв из приложения админу (только с подписью Telegram, текст экранируется);
  • /api/reminders      — приложение присылает расписание напоминаний, вопросы «Пришла? / Оплатил?»
                          и готовую сводку дня (тексты собирает приложение на языке пользователя);
  • /api/inbox(/ack)    — приложение забирает то, что пользователь сделал в чате, и подтверждает получение;
  • /api/cron           — утром (Vercel Cron): напоминания и вопросы с кнопками;
  • /api/cron/lunch     — каждый день после обеда: «можно ещё …» или шуточный совет записать траты;
  • /api/cron/evening   — вечером: «Итоги дня» или «сегодня ничего не записано»;
  • /api/cron/week      — в понедельник утром: итоги прошлой недели и платежи этой;
  • /webhook            — обновления от Telegram (только с секретным заголовком):
                          /start, /help, траты текстом («обед 50 тыс»), кнопки под сообщениями, ответ админа;
  • /health             — проверка, что сервис жив.

Данные (решение 0.4): деньги и операции живут в Telegram CloudStorage и на телефоне.
На сервере — только короткие тексты расписания и «входящие» из чата, пока приложение их не забрало.

Безопасность (TODO 6.3–6.5):
  • пользователь берётся ТОЛЬКО из подписанного initData (заголовок X-Telegram-Init-Data), а не из тела запроса;
  • вебхук принимает запросы только с X-Telegram-Bot-Api-Secret-Token == WEBHOOK_SECRET;
  • cron — только с Authorization: Bearer CRON_SECRET (так его вызывает Vercel);
  • CORS — только для адреса приложения (WEBAPP_URL / ALLOWED_ORIGINS);
  • все пользовательские тексты экранируются для HTML; ошибка Telegram возвращается честно, а не «Спасибо».
"""

from __future__ import annotations

import hashlib
import os
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal
from urllib.parse import quote, urlsplit

import httpx
from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from bot import category_name, fmt_money, lunch_text, parse_expense, pick_lang, tr
from security import InvalidInitData, esc, verify_init_data
from store import USERS_KEY, Store, inbox_key, make_store, reminders_key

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
        # Ташкент: UTC+5. «Сегодня» для напоминаний и трат из чата считается по этому часовому поясу.
        self.tz_offset_minutes = int(os.getenv("TZ_OFFSET_MINUTES", "300"))
        origins = [o.strip() for o in os.getenv("ALLOWED_ORIGINS", "").split(",") if o.strip()]
        if self.webapp_url:
            parts = urlsplit(self.webapp_url)
            origins.append(f"{parts.scheme}://{parts.netloc}")
        self.allowed_origins = sorted(set(origins))


settings = Settings()


class Telegram:
    """Вызовы Bot API. В тестах подменяется заглушкой."""

    async def _call(self, method: str, payload: dict) -> dict:
        if not settings.bot_token:
            raise TelegramError("BOT_TOKEN не задан на сервере")
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(f"https://api.telegram.org/bot{settings.bot_token}/{method}", json=payload)
        data = resp.json()
        if not data.get("ok"):
            raise TelegramError(data.get("description", f"HTTP {resp.status_code}"))
        return data["result"]

    async def send_message(self, chat_id: int | str, text: str, reply_markup: dict | None = None) -> dict:
        payload = {"chat_id": chat_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}
        if reply_markup:
            payload["reply_markup"] = reply_markup
        return await self._call("sendMessage", payload)

    async def edit_message(self, chat_id: int | str, message_id: int, text: str, reply_markup: dict | None = None) -> dict:
        payload = {"chat_id": chat_id, "message_id": message_id, "text": text, "parse_mode": "HTML", "disable_web_page_preview": True}
        if reply_markup:
            payload["reply_markup"] = reply_markup
        return await self._call("editMessageText", payload)

    async def answer_callback(self, callback_id: str, text: str | None = None) -> dict:
        payload = {"callback_query_id": callback_id}
        if text:
            payload["text"] = text
        return await self._call("answerCallbackQuery", payload)

    async def get_webhook_info(self) -> dict:
        return await self._call("getWebhookInfo", {})


class TelegramError(Exception):
    @property
    def user_gone(self) -> bool:
        """Пользователь остановил или удалил бота — это не сбой, админу об этом не пишем."""
        text = str(self).lower()
        return any(w in text for w in ("blocked", "deactivated", "chat not found", "kicked"))


telegram = Telegram()
store: Store = make_store()

app = FastAPI(title="KeepIt bot", version="3.1.0")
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


def app_url(**params: str) -> str:
    """Адрес приложения с параметром: ?tx=… (открыть операцию), ?plan=… (подтвердить другой суммой)."""
    if not params:
        return settings.webapp_url
    sep = "&" if "?" in settings.webapp_url else "?"
    return settings.webapp_url + sep + "&".join(f"{k}={quote(v, safe='')}" for k, v in params.items())


def open_app_button(text: str = "Открыть KeepIt") -> dict | None:
    if not settings.webapp_url:
        return None
    return {"inline_keyboard": [[{"text": text, "web_app": {"url": settings.webapp_url}}]]}


def local_today() -> str:
    now = datetime.now(timezone.utc) + timedelta(minutes=settings.tz_offset_minutes)
    return now.date().isoformat()


def ask_token(key: str) -> str:
    """Короткий ключ для кнопки: в callback_data влезает только 64 байта, а ключ плана длиннее."""
    return hashlib.sha256(key.encode()).hexdigest()[:10]


# ── Сбои — сразу админу ───────────────────────────────────────────────────────
ALERT_COOLDOWN = timedelta(hours=3)
WEBHOOK_OK_KEY = "webhook:ok"


async def alert_admin(kind: str, text: str) -> None:
    """Написать админу о сбое. Одно и то же — не чаще раза в 3 часа, чтобы не засыпать сообщениями.
    Если сообщить не удалось — основной запрос всё равно не роняем."""
    if not settings.admin_chat_id:
        return
    try:
        key = f"alert:{kind}"
        now = datetime.now(timezone.utc)
        last = await store.get_json(key)
        if last and now - datetime.fromisoformat(last["at"]) < ALERT_COOLDOWN:
            return
        await store.set_json(key, {"at": now.isoformat()})
        await telegram.send_message(settings.admin_chat_id, f"⚠️ <b>KeepIt · {esc(kind)}</b>\n\n{esc(text)[:1500]}")
    except Exception:  # noqa: BLE001 — о сбое при сообщении о сбое сообщить уже некому
        pass


async def check_webhook() -> None:
    """Telegram не может достучаться до /webhook (сменился секрет, сервер падает) — бот молчит. Пишем админу."""
    try:
        info = await telegram.get_webhook_info()
    except Exception as exc:  # noqa: BLE001
        await alert_admin("бот", f"Не удалось спросить Telegram о вебхуке: {exc}")
        return
    if not info.get("url"):
        await alert_admin("вебхук", "Вебхук не установлен — бот не получает сообщения. Нужно снова вызвать setWebhook.")
        return
    # Telegram помнит последнюю ошибку и после того, как всё починили. Если после неё сообщения
    # уже доходили (/webhook принял запрос с верным секретом) — это старая ошибка, не тревожим.
    error_at = info.get("last_error_date") or 0
    last_ok = (await store.get_json(WEBHOOK_OK_KEY) or {}).get("at", 0)
    if error_at and error_at > last_ok and datetime.now(timezone.utc).timestamp() - error_at < 6 * 3600:
        await alert_admin(
            "вебхук",
            f"Telegram не может доставить сообщения боту: {info.get('last_error_message', '?')}\n"
            f"Ждут в очереди: {info.get('pending_update_count', 0)}. Проверь WEBHOOK_SECRET в Vercel и setWebhook.",
        )


async def report_failures(job: str, errors: list[str], total: int) -> None:
    """После рассылки: что-то не дошло не потому, что человек остановил бота, — это сбой."""
    if errors:
        await alert_admin(f"рассылка {job}", f"Не доставлено {len(errors)} из {total}.\nПоследняя ошибка: {errors[-1]}")


@app.exception_handler(Exception)
async def on_server_error(request: Request, exc: Exception):
    await alert_admin("ошибка сервера", f"{request.method} {request.url.path}\n{type(exc).__name__}: {exc}")
    return JSONResponse({"ok": False, "detail": "server error"}, status_code=500)


@app.get("/health")
async def health():
    missing = [name for name, value in (
        ("BOT_TOKEN", settings.bot_token), ("WEBHOOK_SECRET", settings.webhook_secret),
        ("CRON_SECRET", settings.cron_secret), ("WEBAPP_URL", settings.webapp_url),
    ) if not value]
    return {"status": "ok" if not missing else "degraded", "missing": missing}


# ── Вход только через Telegram ─────────────────────────────────────────────────
@app.post("/api/session")
async def session(user: User):
    """Приложение при запуске проверяет, что его открыл именно Telegram и именно наш бот.
    Подделать подпись без токена бота нельзя — в обычном браузере здесь будет 401."""
    return {"ok": True, "user_id": user["id"]}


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


# ── Напоминания, вопросы и сводка дня ──────────────────────────────────────────
DATE = r"^\d{4}-\d{2}-\d{2}$"


class ReminderItem(BaseModel):
    key: str = Field(max_length=120)
    date: str = Field(pattern=DATE)
    text: str = Field(min_length=1, max_length=300)


class AskItem(BaseModel):
    """«Сегодня зарплата — пришла?» / «Сегодня платёж — оплатил?» с кнопками."""
    key: str = Field(max_length=160)
    date: str = Field(pattern=DATE)
    kind: Literal["income", "payment"]
    title: str = Field(min_length=1, max_length=80)
    amount: str = Field(min_length=1, max_length=40)  # уже отформатировано приложением: «150 000 UZS»


class Digest(BaseModel):
    """Сводка дня, собранная приложением: на что потрачено сегодня и сколько осталось."""
    date: str = Field(pattern=DATE)
    text: str = Field(min_length=1, max_length=1500)
    empty: bool = False  # сегодня ничего не записано


class Week(BaseModel):
    """Итоги недели (пн–вс), собранные приложением. start — понедельник."""
    start: str = Field(pattern=DATE)
    text: str = Field(min_length=1, max_length=1500)
    empty: bool = False


class RemindersIn(BaseModel):
    enabled: bool = True
    title: str = Field(default="KeepIt", max_length=80)
    button: str = Field(default="Открыть KeepIt", max_length=40)
    lang: str = Field(default="ru", max_length=5)
    currency: str = Field(default="UZS", max_length=5)
    items: list[ReminderItem] = Field(default_factory=list, max_length=60)
    asks: list[AskItem] = Field(default_factory=list, max_length=30)
    digest: Digest | None = None
    evening: bool = True
    limit: Limit | None = None
    nudge: bool = True  # каждый день после обеда: «сегодня можно ещё …» / «запиши траты»
    weekly: bool = True
    weeks: list[Week] = Field(default_factory=list, max_length=3)  # прошлая и текущая недели


class Limit(BaseModel):
    """Снимок «сколько можно сегодня» после последней записи в приложении (в копейках/тийинах).
    cats — категории ежедневных трат (обед, транспорт): они отложены отдельно и лимит не уменьшают."""
    date: str = Field(pattern=DATE)
    left: int
    cats: list[str] = Field(default_factory=list, max_length=20)


RemindersIn.model_rebuild()


def left_today(data: dict, inbox: dict, today: str) -> int | None:
    """Сколько можно сегодня сейчас: снимок приложения минус траты из чата, которые приложение ещё не забрало.
    None — приложение сегодня не открывали, точной цифры нет."""
    lim = data.get("limit") or {}
    if lim.get("date") != today:
        return None
    cats = set(lim.get("cats", []))
    chat = sum(
        r["amount"] for r in inbox.get("recent", [])
        if r["date"] == today and not r.get("acked") and not r.get("income") and r.get("category") not in cats
    )
    return lim["left"] - chat


async def maybe_over_alert(user_id: int | str, data: dict | None = None) -> None:
    """Вышел за лимит на сегодня — сразу сообщение в чат. Один раз в день, чтобы не надоедать."""
    key = reminders_key(int(user_id))
    data = data if data is not None else await store.get_json(key)
    today = local_today()
    if not data or data.get("over_alert") == today:
        return
    left = left_today(data, await store.get_json(inbox_key(user_id)) or {}, today)
    if left is None or left >= 0:
        return
    lang = data.get("lang", "ru")
    try:
        await telegram.send_message(
            data.get("chat_id", user_id),
            tr(lang, "over_alert", amount=fmt_money(-left / 100, data.get("currency", "UZS"))),
            open_app_button(tr(lang, "open")),
        )
    except TelegramError as exc:
        if not exc.user_gone:
            await alert_admin("предупреждение о лимите", str(exc))
        return
    data["over_alert"] = today
    await store.set_json(key, data)


async def ensure_member(user_id: int, lang: str) -> dict:
    """Запись пользователя (создаётся и тем, кто только пишет боту, не открывая приложение)."""
    key = reminders_key(user_id)
    data = await store.get_json(key)
    if data is None:
        data = {"chat_id": user_id, "lang": lang, "currency": "UZS", "items": [], "sent": [], "asks": [], "asked": [], "evening": True}
        await store.set_json(key, data)
        await store.add_member(USERS_KEY, str(user_id))
    return data


@app.post("/api/reminders")
async def save_reminders(body: RemindersIn, user: User):
    """Приложение присылает расписание на 2 недели вперёд — целиком, заменяя прежнее."""
    key = reminders_key(user["id"])
    if not body.enabled:
        await store.delete(key)
        await store.remove_member(USERS_KEY, str(user["id"]))
        return {"ok": True, "count": 0}
    old = await store.get_json(key) or {}
    data = {
        "chat_id": user["id"],
        "title": body.title,
        "button": body.button,
        "lang": pick_lang(body.lang),
        "currency": body.currency,
        "items": [i.model_dump() for i in body.items],
        "asks": [a.model_dump() for a in body.asks],
        "digest": body.digest.model_dump() if body.digest else None,
        "evening": body.evening,
        "limit": body.limit.model_dump() if body.limit else None,
        "nudge": body.nudge,
        "weekly": body.weekly,
        "weeks": [w.model_dump() for w in body.weeks],
        "sent": old.get("sent", []),  # ключи уже отправленных — чтобы не повторяться
        "asked": old.get("asked", []),
        "evening_sent": old.get("evening_sent"),
        "over_alert": old.get("over_alert"),
        "nudge_sent": old.get("nudge_sent"),
        "week_sent": old.get("week_sent"),
    }
    await store.set_json(key, data)
    await store.add_member(USERS_KEY, str(user["id"]))
    await maybe_over_alert(user["id"], data)  # трата в приложении вывела за лимит — сразу в чат
    return {"ok": True, "count": len(body.items) + len(body.asks)}


def ask_markup(ask: dict, lang: str) -> dict:
    tok = ask_token(ask["key"])
    income = ask["kind"] == "income"
    first = [
        {"text": tr(lang, "btn_income_yes" if income else "btn_paid"), "callback_data": f"c:{tok}"},
        {"text": tr(lang, "btn_income_no" if income else "btn_skip"), "callback_data": f"s:{tok}"},
    ]
    rows = [first]
    if settings.webapp_url:
        rows.append([{"text": tr(lang, "btn_other"), "web_app": {"url": app_url(plan=ask["key"])}}])
    return {"inline_keyboard": rows}


def require_cron(authorization: str) -> None:
    if not settings.cron_secret or authorization != f"Bearer {settings.cron_secret}":
        raise HTTPException(status_code=401, detail="cron secret")


@app.get("/api/cron")
async def cron(authorization: Annotated[str, Header()] = ""):
    """Утро: одно сообщение со всеми напоминаниями на сегодня + по сообщению с кнопками на каждый вопрос."""
    require_cron(authorization)
    await check_webhook()
    today = local_today()
    sent_to, failed = 0, 0
    errors: list[str] = []
    members = await store.members(USERS_KEY)
    for member in members:
        key = reminders_key(int(member))
        data = await store.get_json(key)
        if not data:
            await store.remove_member(USERS_KEY, member)
            continue
        lang = data.get("lang", "ru")
        sent = set(data.get("sent", []))
        asked = set(data.get("asked", []))
        due = [i for i in data.get("items", []) if i["date"] == today and i["key"] not in sent]
        asks = [a for a in data.get("asks", []) if a["date"] == today and a["key"] not in asked]
        try:
            if due:
                lines = "\n".join(f"• {esc(i['text'])}" for i in due)
                text = f"🔔 <b>{esc(data.get('title', 'KeepIt'))}</b>\n\n{lines}"
                await telegram.send_message(data["chat_id"], text, open_app_button(data.get("button", "Открыть KeepIt")))
                sent.update(i["key"] for i in due)
            for ask in asks:
                text = tr(lang, "ask_income" if ask["kind"] == "income" else "ask_payment", title=esc(ask["title"]), amount=esc(ask["amount"]))
                await telegram.send_message(data["chat_id"], text, ask_markup(ask, lang))
                asked.add(ask["key"])
            if due or asks:
                sent_to += 1
        except TelegramError as exc:
            failed += 1  # например, пользователь остановил бота — попробуем завтра
            if not exc.user_gone:
                errors.append(str(exc))
        # прошедшее больше не нужно
        data["items"] = [i for i in data.get("items", []) if i["date"] >= today]
        data["sent"] = sorted(k for k in sent if any(i["key"] == k for i in data["items"]))
        recent_asks = [a for a in data.get("asks", []) if a["date"] >= (datetime.fromisoformat(today) - timedelta(days=7)).date().isoformat()]
        data["asks"] = recent_asks  # вчерашние оставляем на неделю — кнопки под старым сообщением ещё работают
        data["asked"] = sorted(k for k in asked if any(a["key"] == k for a in recent_asks))
        await store.set_json(key, data)
    await report_failures("утро", errors, len(members))
    return {"ok": True, "date": today, "sent": sent_to, "failed": failed}


@app.get("/api/cron/evening")
async def cron_evening(authorization: Annotated[str, Header()] = ""):
    """Вечер: «Итоги дня» из сводки приложения + траты из чата, которые приложение ещё не забрало.
    Ничего не записано — мягкое напоминание «напиши сюда, например: обед 35000»."""
    require_cron(authorization)
    await check_webhook()
    today = local_today()
    sent_to, failed = 0, 0
    errors: list[str] = []
    members = await store.members(USERS_KEY)
    for member in members:
        key = reminders_key(int(member))
        data = await store.get_json(key)
        if not data or not data.get("evening", True) or data.get("evening_sent") == today:
            continue
        lang = data.get("lang", "ru")
        currency = data.get("currency", "UZS")
        inbox = await store.get_json(inbox_key(member)) or {}
        chat_today = [r for r in inbox.get("recent", []) if r["date"] == today and not r.get("acked") and not r.get("income")]
        digest = data.get("digest") or {}
        has_digest = digest.get("date") == today and not digest.get("empty")
        if has_digest or chat_today:
            parts = [tr(lang, "evening_title")]
            if has_digest:
                parts.append(esc(digest["text"]))
            if chat_today:
                lines = "\n".join(f"• {esc(r['note'] or category_name(lang, r['category']))} — {fmt_money(r['amount'] / 100, currency)}" for r in chat_today)
                parts.append(f"{tr(lang, 'evening_chat')}\n{lines}")
            text = "\n\n".join(parts)
            markup = open_app_button(tr(lang, "open"))
        else:
            text = tr(lang, "evening_nudge")
            markup = None
        try:
            await telegram.send_message(data["chat_id"], text, markup)
            data["evening_sent"] = today
            await store.set_json(key, data)
            sent_to += 1
        except TelegramError as exc:
            failed += 1
            if not exc.user_gone:
                errors.append(str(exc))
    await report_failures("вечер", errors, len(members))
    return {"ok": True, "date": today, "sent": sent_to, "failed": failed}


# ── Каждый день после обеда ───────────────────────────────────────────────────
@app.get("/api/cron/lunch")
async def cron_lunch(authorization: Annotated[str, Header()] = ""):
    """«Сегодня можно ещё 120 000», если приложение сегодня открывали; иначе — короткий совет записать траты.
    Кто уже за лимитом, получает поддержку, а не цифру «можно ещё». Тексты меняются каждый день."""
    require_cron(authorization)
    await check_webhook()
    today = local_today()
    day_number = datetime.fromisoformat(today).toordinal()
    sent_to = 0
    errors: list[str] = []
    members = await store.members(USERS_KEY)
    for member in members:
        key = reminders_key(int(member))
        data = await store.get_json(key)
        if not data or not data.get("nudge", True) or data.get("nudge_sent") == today:
            continue
        lang = data.get("lang", "ru")
        left = left_today(data, await store.get_json(inbox_key(member)) or {}, today)
        kind = "left" if left and left > 0 else "over" if left and left < 0 else "tip"  # ровно 0 — тоже просто совет
        text = lunch_text(lang, kind, day_number, fmt_money(abs(left or 0) / 100, data.get("currency", "UZS")))
        try:
            await telegram.send_message(data["chat_id"], text, open_app_button(tr(lang, "open")))
            data["nudge_sent"] = today
            await store.set_json(key, data)
            sent_to += 1
        except TelegramError as exc:
            if not exc.user_gone:
                errors.append(str(exc))
    await report_failures("после обеда", errors, len(members))
    return {"ok": True, "date": today, "sent": sent_to}


# ── Отчёт за неделю ───────────────────────────────────────────────────────────
def week_message(data: dict, inbox: dict, today: str) -> tuple[str, str]:
    """Отчёт за прошлую неделю (пн–вс) и её начало. Основное собрало приложение; здесь добавляем траты
    из чата, которые оно ещё не забрало, и напоминание о платежах наступившей недели."""
    lang, currency = data.get("lang", "ru"), data.get("currency", "UZS")
    now = datetime.fromisoformat(today).date()
    monday = now - timedelta(days=now.weekday())
    start, end = monday - timedelta(days=7), monday - timedelta(days=1)
    week = next((w for w in data.get("weeks") or [] if w["start"] == start.isoformat()), None)
    chat = sum(
        i["tx"]["amount"] for i in inbox.get("items", [])
        if i.get("type") == "add" and i["tx"]["type"] == "expense" and start.isoformat() <= i["tx"]["date"] <= end.isoformat()
    )
    parts = [tr(lang, "week_title", dates=f"{start:%d.%m}–{end:%d.%m}")]
    if week and not week["empty"]:
        parts.append(esc(week["text"]))
    elif not chat:
        parts.append(tr(lang, "week_empty" if week else "week_unknown"))
    if chat:
        parts.append(tr(lang, "week_chat", amount=fmt_money(chat / 100, currency)))
    sunday = (monday + timedelta(days=6)).isoformat()
    soon = [a for a in data.get("asks", []) if a["kind"] == "payment" and today <= a["date"] <= sunday]
    if soon:
        lines = [f"• {a['date'][8:]}.{a['date'][5:7]} — {esc(a['title'])}, {esc(a['amount'])}" for a in soon[:8]]
        parts.append("\n".join([tr(lang, "week_soon"), *lines]))
    return "\n\n".join(parts), start.isoformat()


@app.get("/api/cron/week")
async def cron_week(authorization: Annotated[str, Header()] = ""):
    """Понедельник утром: итоги прошлой недели. Одна неделя — одно сообщение, даже если запуск повторится."""
    require_cron(authorization)
    today = local_today()
    sent_to = 0
    errors: list[str] = []
    members = await store.members(USERS_KEY)
    for member in members:
        key = reminders_key(int(member))
        data = await store.get_json(key)
        if not data or not data.get("weekly", True):
            continue
        text, start = week_message(data, await store.get_json(inbox_key(member)) or {}, today)
        if data.get("week_sent") == start:
            continue
        try:
            await telegram.send_message(data["chat_id"], text, open_app_button(tr(data.get("lang", "ru"), "open")))
            data["week_sent"] = start
            await store.set_json(key, data)
            sent_to += 1
        except TelegramError as exc:
            if not exc.user_gone:
                errors.append(str(exc))
    await report_failures("за неделю", errors, len(members))
    return {"ok": True, "date": today, "sent": sent_to}


# ── Входящие из чата для приложения ───────────────────────────────────────────
MAX_INBOX = 200
RECENT_DAYS = 3


async def push_command(user_id: int | str, command: dict, recent: dict | None = None) -> None:
    key = inbox_key(user_id)
    inbox = await store.get_json(key) or {"items": [], "recent": []}
    command = {"id": "c" + secrets.token_hex(6), **command}
    inbox["items"] = (inbox.get("items", []) + [command])[-MAX_INBOX:]
    if recent:
        cutoff = (datetime.fromisoformat(local_today()) - timedelta(days=RECENT_DAYS)).date().isoformat()
        inbox["recent"] = [r for r in inbox.get("recent", []) if r["date"] >= cutoff] + [recent]
    await store.set_json(key, inbox)


@app.post("/api/inbox")
async def get_inbox(user: User):
    """Что пользователь сделал в чате, пока приложение было закрыто. Приложение применяет и вызывает /ack."""
    inbox = await store.get_json(inbox_key(user["id"])) or {}
    return {"ok": True, "items": inbox.get("items", [])}


class AckIn(BaseModel):
    ids: list[str] = Field(default_factory=list, max_length=MAX_INBOX)


@app.post("/api/inbox/ack")
async def ack_inbox(body: AckIn, user: User):
    key = inbox_key(user["id"])
    inbox = await store.get_json(key) or {"items": [], "recent": []}
    done = set(body.ids)
    acked_tx = {i["tx"]["id"] for i in inbox.get("items", []) if i["id"] in done and i.get("type") == "add"}
    inbox["items"] = [i for i in inbox.get("items", []) if i["id"] not in done]
    for r in inbox.get("recent", []):
        if r["id"] in acked_tx:
            r["acked"] = True  # уже в приложении — в вечерней сводке её посчитает само приложение
    await store.set_json(key, inbox)
    return {"ok": True, "left": len(inbox["items"])}


# ── Вебхук бота ────────────────────────────────────────────────────────────────
WELCOME = {
    "ru": ("👋 <b>Привет{name}!</b>\n"
           "Я — <b>KeepIt</b>, твой бюджет прямо в Telegram.\n\n"
           "💸 Покажу, сколько можно потратить <b>сегодня</b>\n"
           "🔔 Напомню о зарплате, платежах и долгах\n"
           "🌙 Вечером пришлю итоги дня\n\n"
           "✍️ Траты можно писать прямо сюда:\n<code>обед 35 тыс</code> · <code>такси 20к</code>\n\n"
           "Жми кнопку — настройка займёт минуту 👇", "🚀 Открыть KeepIt"),
    "uz": ("👋 <b>Salom{name}!</b>\n"
           "Men — <b>KeepIt</b>, Telegramdagi budjetingiz.\n\n"
           "💸 <b>Bugun</b> qancha sarflash mumkinligini ko'rsataman\n"
           "🔔 Maosh, to'lovlar va qarzlarni eslataman\n"
           "🌙 Kechqurun kun yakunini yuboraman\n\n"
           "✍️ Xarajatlarni shu yerga yozing:\n<code>tushlik 35 ming</code> · <code>taksi 20k</code>\n\n"
           "Tugmani bosing — sozlash bir daqiqa oladi 👇", "🚀 KeepIt ni ochish"),
    "en": ("👋 <b>Hi{name}!</b>\n"
           "I'm <b>KeepIt</b>, your budget right inside Telegram.\n\n"
           "💸 I'll show how much you can spend <b>today</b>\n"
           "🔔 Remind you about salary, bills and debts\n"
           "🌙 Send a summary of the day every evening\n\n"
           "✍️ Write expenses right here:\n<code>lunch 35k</code> · <code>taxi 20k</code>\n\n"
           "Tap the button — setup takes a minute 👇", "🚀 Open KeepIt"),
}


def welcome_text(lang: str, first_name: str | None) -> tuple[str, str]:
    """Приветствие на /start: по имени, если Telegram его прислал (имя экранируем — это чужой текст)."""
    body, button = WELCOME[lang]
    name = (first_name or "").strip()[:32]
    return body.replace("{name}", f", {esc(name)}" if name else ""), button

FEEDBACK_ID = re.compile(r"\(ID: (\d+)\)")


async def handle_text(chat_id: int, user_id: int, text: str, lang_code: str | None) -> None:
    """Трата текстом: «обед 50 тыс» → во входящие + ответ с «Изменить» / «Удалить»."""
    profile = await ensure_member(user_id, pick_lang(lang_code))
    lang = profile.get("lang") or pick_lang(lang_code)
    currency = profile.get("currency", "UZS")
    if text.startswith("/help"):
        await telegram.send_message(chat_id, tr(lang, "help"))
        return
    parsed = parse_expense(text)
    if not parsed:
        await telegram.send_message(chat_id, tr(lang, "not_understood"))
        return
    tx_id = "b" + secrets.token_hex(6)
    today = local_today()
    minor = parsed.amount * 100
    note = parsed.note or category_name(lang, parsed.category_id)
    await push_command(
        user_id,
        {"type": "add", "tx": {"id": tx_id, "type": "income" if parsed.income else "expense", "amount": minor,
                               "categoryId": parsed.category_id, "note": parsed.note, "date": today}},
        recent={"id": tx_id, "date": today, "amount": minor, "note": parsed.note, "category": parsed.category_id, "income": parsed.income},
    )
    amount = fmt_money(parsed.amount, currency)
    reply = (tr(lang, "saved_income", note=esc(note), amount=amount) if parsed.income
             else tr(lang, "saved", note=esc(note), amount=amount, category=esc(category_name(lang, parsed.category_id))))
    row = []
    if settings.webapp_url:
        row.append({"text": tr(lang, "edit"), "web_app": {"url": app_url(tx=tx_id)}})
    row.append({"text": tr(lang, "delete"), "callback_data": f"d:{tx_id}"})
    await telegram.send_message(chat_id, reply, {"inline_keyboard": [row]})
    if not parsed.income:
        await maybe_over_alert(user_id)  # трата из чата вывела за лимит — предупредить сразу


async def handle_callback(cb: dict) -> None:
    """Кнопки под сообщениями: d:<tx> — удалить трату из чата; c:<tok> / s:<tok> — ответ на вопрос."""
    data = cb.get("data") or ""
    user_id = (cb.get("from") or {}).get("id")
    msg = cb.get("message") or {}
    chat_id = (msg.get("chat") or {}).get("id")
    if not user_id:
        return
    profile = await store.get_json(reminders_key(user_id)) or {}
    lang = profile.get("lang") or pick_lang((cb.get("from") or {}).get("language_code"))
    kind, _, arg = data.partition(":")

    if kind == "d":
        inbox = await store.get_json(inbox_key(user_id)) or {"items": [], "recent": []}
        entry = next((r for r in inbox.get("recent", []) if r["id"] == arg), None)
        if not entry or entry.get("deleted"):
            await telegram.answer_callback(cb["id"], tr(lang, "already"))
            return
        pending = [i for i in inbox.get("items", []) if i.get("type") == "add" and i["tx"]["id"] == arg]
        if pending:  # приложение ещё не забрало — просто убираем из входящих
            inbox["items"] = [i for i in inbox["items"] if i not in pending]
        else:  # уже в приложении — пусть удалит у себя
            inbox["items"].append({"id": "c" + secrets.token_hex(6), "type": "delete", "txId": arg})
        entry["deleted"] = True
        entry["acked"] = True
        await store.set_json(inbox_key(user_id), inbox)
        note = entry["note"] or category_name(lang, entry["category"])
        text = tr(lang, "deleted", note=esc(note), amount=fmt_money(entry["amount"] / 100, profile.get("currency", "UZS")))
        await telegram.answer_callback(cb["id"])
        if chat_id and msg.get("message_id"):
            await telegram.edit_message(chat_id, msg["message_id"], text)
        return

    if kind in ("c", "s"):
        ask = next((a for a in profile.get("asks", []) if ask_token(a["key"]) == arg), None)
        if not ask:
            await telegram.answer_callback(cb["id"], tr(lang, "already"))
            return
        income = ask["kind"] == "income"
        if kind == "c":
            await push_command(user_id, {"type": "confirm", "key": ask["key"], "date": local_today()})
            done = tr(lang, "done_income" if income else "done_paid")
        else:
            await push_command(user_id, {"type": "skip", "key": ask["key"]})
            done = tr(lang, "done_no" if income else "done_skip")
        await telegram.answer_callback(cb["id"], done)
        if chat_id and msg.get("message_id"):
            original = tr(lang, "ask_income" if income else "ask_payment", title=esc(ask["title"]), amount=esc(ask["amount"])).split("\n")[0]
            await telegram.edit_message(chat_id, msg["message_id"], f"{original}\n\n{done}")
        return

    await telegram.answer_callback(cb["id"])


@app.post("/webhook")
async def webhook(request: Request, x_telegram_bot_api_secret_token: Annotated[str, Header()] = ""):
    if not settings.webhook_secret or x_telegram_bot_api_secret_token != settings.webhook_secret:
        raise HTTPException(status_code=401, detail="webhook secret")
    await mark_webhook_ok()
    try:
        update = await request.json()
    except ValueError:
        return {"ok": True}

    if update.get("callback_query"):
        try:
            await handle_callback(update["callback_query"])
        except Exception as exc:  # noqa: BLE001
            await webhook_failed(exc)
        return {"ok": True}

    message = update.get("message") or {}
    chat = message.get("chat") or {}
    chat_id = chat.get("id")
    sender = message.get("from") or {}
    text = (message.get("text") or "").strip()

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

    if not chat_id or not text:
        return {"ok": True}

    try:
        if text.startswith("/start"):
            body, button = welcome_text(pick_lang(sender.get("language_code")), sender.get("first_name"))
            await telegram.send_message(chat_id, body, open_app_button(button))
        elif chat.get("type") == "private" and sender.get("id"):
            # Траты текстом — только в личке с ботом и только от самого пользователя.
            await handle_text(chat_id, sender["id"], text, sender.get("language_code"))
    except Exception as exc:  # noqa: BLE001
        await webhook_failed(exc)
    return {"ok": True}


async def mark_webhook_ok() -> None:
    """Запомнить, что Telegram достучался до вебхука. Не чаще раза в минуту — лишние записи в KV ни к чему."""
    try:
        now = int(datetime.now(timezone.utc).timestamp())
        last = (await store.get_json(WEBHOOK_OK_KEY) or {}).get("at", 0)
        if now - last >= 60:
            await store.set_json(WEBHOOK_OK_KEY, {"at": now})
    except Exception:  # noqa: BLE001 — отметка не важнее ответа пользователю
        pass


async def webhook_failed(exc: Exception) -> None:
    """Ошибка при ответе боту. Telegram всё равно отвечаем «ok» — иначе он будет слать то же сообщение снова и снова.
    Пользователь остановил бота — не сбой; всё остальное — админу."""
    if isinstance(exc, TelegramError) and exc.user_gone:
        return
    await alert_admin("бот не ответил", f"{type(exc).__name__}: {exc}")
