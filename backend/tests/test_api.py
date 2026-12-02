"""Тесты бэкенда: подпись Telegram, отзывы, напоминания, cron, вебхук.

Запуск (из папки backend):  uv run --with-requirements requirements-dev.txt pytest -q
"""

import json
import time

import pytest
from fastapi.testclient import TestClient

import main
from security import InvalidInitData, esc, sign_init_data, verify_init_data
from store import MemoryStore

TOKEN = "123456:TEST-TOKEN"


def init_data(user_id=42, username="ali", age=0, **extra):
    fields = {
        "auth_date": str(int(time.time()) - age),
        "query_id": "AAH",
        "user": json.dumps({"id": user_id, "first_name": "Али <b>", "username": username}, ensure_ascii=False),
        **extra,
    }
    return sign_init_data(fields, TOKEN)


class FakeTelegram:
    def __init__(self):
        self.sent = []
        self.edited = []
        self.answers = []
        self.fail = False

    async def send_message(self, chat_id, text, reply_markup=None):
        if self.fail:
            raise main.TelegramError("Forbidden: bot was blocked by the user")
        self.sent.append({"chat_id": chat_id, "text": text, "reply_markup": reply_markup})
        return {"message_id": len(self.sent)}

    async def edit_message(self, chat_id, message_id, text, reply_markup=None):
        self.edited.append({"chat_id": chat_id, "message_id": message_id, "text": text, "reply_markup": reply_markup})
        return {"message_id": message_id}

    async def answer_callback(self, callback_id, text=None):
        self.answers.append({"id": callback_id, "text": text})
        return True

    webhook_info = {"url": "https://bot.example/webhook", "pending_update_count": 0}

    async def get_webhook_info(self):
        return self.webhook_info


@pytest.fixture
def api(monkeypatch):
    s = main.settings
    monkeypatch.setattr(s, "bot_token", TOKEN)
    monkeypatch.setattr(s, "webhook_secret", "hook-secret")
    monkeypatch.setattr(s, "cron_secret", "cron-secret")
    monkeypatch.setattr(s, "admin_chat_id", "-100500")
    monkeypatch.setattr(s, "webapp_url", "https://keepit.example.app")
    fake = FakeTelegram()
    monkeypatch.setattr(main, "telegram", fake)
    monkeypatch.setattr(main, "store", MemoryStore())
    return TestClient(main.app), fake


# ── 6.3 подпись initData ──────────────────────────────────────────────────────
def test_valid_init_data_gives_user():
    assert verify_init_data(init_data(), TOKEN)["id"] == 42


def test_tampered_init_data_rejected():
    data = init_data().replace("ali", "eve")
    with pytest.raises(InvalidInitData):
        verify_init_data(data, TOKEN)


def test_other_bot_token_rejected():
    with pytest.raises(InvalidInitData):
        verify_init_data(init_data(), "999:OTHER")


def test_expired_init_data_rejected():
    with pytest.raises(InvalidInitData):
        verify_init_data(init_data(age=2 * 86400), TOKEN, max_age=86400)


def test_api_requires_signature(api):
    client, _ = api
    assert client.post("/api/feedback", json={"text": "hi"}).status_code == 401
    assert client.post("/api/feedback", json={"text": "hi"}, headers={"X-Telegram-Init-Data": "user=1&hash=x"}).status_code == 401


# ── 6.5 экранирование и честные ошибки ────────────────────────────────────────
def test_esc():
    assert esc("<b> & </b>") == "&lt;b&gt; &amp; &lt;/b&gt;"


def test_feedback_escapes_and_takes_user_from_signature(api):
    client, fake = api
    res = client.post("/api/feedback", json={"text": "Сломалось <script> & всё", "user_id": 1}, headers={"X-Telegram-Init-Data": init_data()})
    assert res.status_code == 200
    msg = fake.sent[0]
    assert msg["chat_id"] == "-100500"
    assert "&lt;script&gt; &amp; всё" in msg["text"]
    assert "(ID: 42)" in msg["text"]  # из подписи, а не из тела запроса


def test_feedback_reports_telegram_error(api):
    client, fake = api
    fake.fail = True
    res = client.post("/api/feedback", json={"text": "hi"}, headers={"X-Telegram-Init-Data": init_data()})
    assert res.status_code == 502
    assert "blocked" in res.json()["detail"]


# ── 6.7 напоминания ───────────────────────────────────────────────────────────
def test_reminders_sent_once_on_their_day(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-04")
    body = {
        "title": "KeepIt — сегодня",
        "button": "Открыть KeepIt",
        "items": [
            {"key": "recurring:phone:2026-12", "date": "2026-12-04", "text": "Завтра платёж: Телефон <50 000>"},
            {"key": "event:bd", "date": "2026-12-09", "text": "Через 3 дня: ДР мамы"},
        ],
    }
    assert client.post("/api/reminders", json=body, headers={"X-Telegram-Init-Data": init_data()}).json()["count"] == 2

    assert client.get("/api/cron").status_code == 401
    auth = {"Authorization": "Bearer cron-secret"}
    res = client.get("/api/cron", headers=auth).json()
    assert res["sent"] == 1
    msg = fake.sent[0]
    assert msg["chat_id"] == 42
    assert "Телефон &lt;50 000&gt;" in msg["text"] and "ДР мамы" not in msg["text"]
    assert msg["reply_markup"]["inline_keyboard"][0][0]["web_app"]["url"] == "https://keepit.example.app"

    # Второй запуск в тот же день — без повтора
    assert client.get("/api/cron", headers=auth).json()["sent"] == 0
    # Повторная синхронизация того же расписания тоже не вызывает повтор
    client.post("/api/reminders", json=body, headers={"X-Telegram-Init-Data": init_data()})
    assert client.get("/api/cron", headers=auth).json()["sent"] == 0


def test_reminders_off_removes_schedule(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-04")
    h = {"X-Telegram-Init-Data": init_data()}
    client.post("/api/reminders", json={"items": [{"key": "a", "date": "2026-12-04", "text": "x"}]}, headers=h)
    client.post("/api/reminders", json={"enabled": False, "items": []}, headers=h)
    assert client.get("/api/cron", headers={"Authorization": "Bearer cron-secret"}).json()["sent"] == 0
    assert fake.sent == []


# ── 6.4 вебхук ────────────────────────────────────────────────────────────────
def test_webhook_requires_secret(api):
    client, fake = api
    update = {"message": {"chat": {"id": 7}, "from": {"language_code": "ru"}, "text": "/start"}}
    assert client.post("/webhook", json=update).status_code == 401
    assert client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"}).status_code == 401
    assert fake.sent == []


def test_start_sends_welcome_with_app_button(api):
    client, fake = api
    update = {"message": {"chat": {"id": 7}, "from": {"language_code": "uz", "first_name": "Ali<b>"}, "text": "/start"}}
    res = client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"})
    assert res.status_code == 200
    assert "Salom, Ali&lt;b&gt;!" in fake.sent[0]["text"]  # имя экранировано
    assert "{name}" not in fake.sent[0]["text"]
    button = fake.sent[0]["reply_markup"]["inline_keyboard"][0][0]
    assert button["text"] == "🚀 KeepIt ni ochish" and "web_app" in button


def test_start_without_name(api):
    client, fake = api
    update = {"message": {"chat": {"id": 7}, "from": {"language_code": "ru"}, "text": "/start"}}
    client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"})
    assert "<b>Привет!</b>" in fake.sent[0]["text"]


def test_admin_reply_goes_to_user_escaped(api):
    client, fake = api
    update = {"message": {
        "chat": {"id": -100500}, "text": "Спасибо <3",
        "reply_to_message": {"text": "Отзыв из KeepIt\n\nОт: @ali (ID: 42)\n\nТекст"},
    }}
    client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"})
    assert fake.sent[0]["chat_id"] == 42
    assert "Спасибо &lt;3" in fake.sent[0]["text"]


def test_reply_from_stranger_is_ignored(api):
    client, fake = api
    update = {"message": {"chat": {"id": 999}, "text": "spam", "reply_to_message": {"text": "(ID: 42)"}}}
    client.post("/webhook", json=update, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"})
    assert fake.sent == []


def test_session_only_from_telegram(api):
    client, _ = api
    assert client.post("/api/session").status_code == 401
    forged = "user=%7B%22id%22%3A1%7D&auth_date=1&hash=mock"  # как в имитации Telegram
    assert client.post("/api/session", headers={"X-Telegram-Init-Data": forged}).status_code == 401
    res = client.post("/api/session", headers={"X-Telegram-Init-Data": init_data()})
    assert res.status_code == 200 and res.json()["user_id"] == 42


def test_cors_only_for_app_origin(api):
    client, _ = api
    # Настройки CORS читаются при запуске; проверяем, что «*» больше нет.
    assert "*" not in main.settings.allowed_origins
