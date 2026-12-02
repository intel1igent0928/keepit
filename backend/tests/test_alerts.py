"""Фаза 9: предупреждение о превышении лимита, дневное напоминание в разное время, сбои — админу."""

import main
from test_api import api, init_data  # noqa: F401 — фикстура и подпись из основных тестов
from test_bot import CRON, say, sync

TODAY = "2026-12-04"
ADMIN = "-100500"


def to_user(fake):
    return [m for m in fake.sent if m["chat_id"] == 42]


def to_admin(fake):
    return [m for m in fake.sent if m["chat_id"] == ADMIN]


# ── Предупреждение о превышении лимита ────────────────────────────────────────
def test_app_sync_over_limit_alerts_once_a_day(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client, limit={"date": TODAY, "left": 5_000_00, "cats": []})
    assert to_user(fake) == []  # в лимите — молчим
    sync(client, limit={"date": TODAY, "left": -20_000_00, "cats": []})
    alerts = to_user(fake)
    assert len(alerts) == 1 and "20 000 UZS" in alerts[0]["text"] and "Лимит" in alerts[0]["text"]
    sync(client, limit={"date": TODAY, "left": -40_000_00, "cats": []})
    assert len(to_user(fake)) == 1  # второй раз за день не пишем


def test_yesterdays_snapshot_does_not_alert(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client, limit={"date": "2026-12-03", "left": -20_000_00, "cats": []})
    assert to_user(fake) == []


def test_chat_expense_over_limit_alerts_but_daily_categories_do_not_count(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client, limit={"date": TODAY, "left": 30_000_00, "cats": ["lunch"]})
    say(client, "обед 50000")  # обед отложен отдельно — лимит не трогает
    assert not any("Лимит" in m["text"] for m in to_user(fake))
    say(client, "такси 40000")  # 30 000 − 40 000 = −10 000
    over = [m for m in to_user(fake) if "Лимит" in m["text"]]
    assert len(over) == 1 and "10 000 UZS" in over[0]["text"]


# ── Дневное напоминание ───────────────────────────────────────────────────────
def run_all_slots(client):
    return [client.get(f"/api/cron/nudge/{s}", headers=CRON).json()["sent"] for s in range(main.NUDGE_SLOTS)]


def test_nudge_once_a_day_in_one_slot(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client)
    assert client.get("/api/cron/nudge/0").status_code == 401
    sent = run_all_slots(client)
    assert sum(sent) == 1 and sent.index(1) == main.nudge_slot(42, TODAY)
    assert sum(run_all_slots(client)) == 0  # повторно в тот же день — нет
    msg = to_user(fake)[0]
    assert msg["reply_markup"]["inline_keyboard"][0][0]["web_app"]
    assert any(tip == msg["text"] for tip in main.TEXTS_NUDGE["ru"])  # приложение сегодня не открывали — совет


def test_nudge_time_differs_between_days():
    slots = {main.nudge_slot(42, f"2026-12-{d:02d}") for d in range(1, 29)}
    assert len(slots) > 1


def test_nudge_shows_left_today_and_skips_when_over_or_off(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client, limit={"date": TODAY, "left": 120_000_00, "cats": []})
    run_all_slots(client)
    assert "120 000 UZS" in to_user(fake)[0]["text"]

    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    sync(client, limit={"date": "2026-12-05", "left": -1_00, "cats": []})
    before = len(to_user(fake))  # здесь пришло предупреждение о лимите
    run_all_slots(client)
    assert len(to_user(fake)) == before  # за лимитом — дневное не шлём

    monkeypatch.setattr(main, "local_today", lambda: "2026-12-06")
    sync(client, nudge=False)
    run_all_slots(client)
    assert len(to_user(fake)) == before


# ── Сбои — админу ─────────────────────────────────────────────────────────────
def test_broken_webhook_is_reported_to_admin_once(api, monkeypatch):
    client, fake = api
    fake.webhook_info = {"url": "https://bot.example/webhook", "pending_update_count": 7,
                         "last_error_date": int(main.datetime.now(main.timezone.utc).timestamp()) - 60,
                         "last_error_message": "Wrong response from the webhook: 401 Unauthorized"}
    client.get("/api/cron/evening", headers=CRON)
    client.get("/api/cron", headers=CRON)
    admin = to_admin(fake)
    assert len(admin) == 1 and "401" in admin[0]["text"] and "вебхук" in admin[0]["text"]


def test_old_webhook_error_and_healthy_webhook_are_quiet(api):
    client, fake = api
    fake.webhook_info = {"url": "https://bot.example/webhook", "last_error_date": 1_000_000, "last_error_message": "old"}
    client.get("/api/cron", headers=CRON)
    assert to_admin(fake) == []


def test_fixed_webhook_error_is_quiet(api):
    """Ошибка 401 была, но после неё Telegram уже достучался с верным секретом — значит, починили."""
    client, fake = api
    fake.webhook_info = {"url": "https://bot.example/webhook", "pending_update_count": 0,
                         "last_error_date": int(main.datetime.now(main.timezone.utc).timestamp()) - 600,
                         "last_error_message": "Wrong response from the webhook: 401 Unauthorized"}
    # Чужой запрос без секрета успехом не считается
    client.post("/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"})
    client.get("/api/cron", headers=CRON)
    assert len(to_admin(fake)) == 1
    # Сообщение от Telegram с верным секретом — ошибка старая, больше не тревожим
    main.store.data.pop("alert:вебхук")  # снять паузу между тревогами, чтобы проверка была честной
    client.post("/webhook", json={}, headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"})
    fake.sent.clear()
    client.get("/api/cron/evening", headers=CRON)
    assert to_admin(fake) == []


def test_missing_webhook_reported(api):
    client, fake = api
    fake.webhook_info = {"url": ""}
    client.get("/api/cron", headers=CRON)
    assert "не установлен" in to_admin(fake)[0]["text"]


def test_delivery_failure_reported_but_blocked_users_are_not(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client)
    real_send = fake.send_message

    async def blocked(chat_id, text, reply_markup=None):
        if chat_id == 42:
            raise main.TelegramError("Forbidden: bot was blocked by the user")
        return await real_send(chat_id, text, reply_markup)

    monkeypatch.setattr(fake, "send_message", blocked)
    client.get("/api/cron/evening", headers=CRON)
    assert to_admin(fake) == []

    async def broken(chat_id, text, reply_markup=None):
        if chat_id == 42:
            raise main.TelegramError("Bad Request: can't parse entities")
        return await real_send(chat_id, text, reply_markup)

    monkeypatch.setattr(fake, "send_message", broken)
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    client.get("/api/cron/evening", headers=CRON)
    admin = to_admin(fake)
    assert len(admin) == 1 and "can't parse entities" in admin[0]["text"] and "вечер" in admin[0]["text"]


def test_crash_in_chat_handler_reported_and_telegram_gets_ok(api, monkeypatch):
    client, fake = api

    async def boom(*args, **kwargs):
        raise RuntimeError("store is down")

    monkeypatch.setattr(main, "handle_text", boom)
    assert say(client, "обед 35000").json() == {"ok": True}
    assert "store is down" in to_admin(fake)[0]["text"]
