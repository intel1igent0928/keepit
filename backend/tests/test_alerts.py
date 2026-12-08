"""Фаза 9: предупреждение о превышении лимита, сообщение после обеда, отчёт за неделю, сбои — админу."""

import main
from bot import TEXTS_LUNCH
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


# ── Каждый день после обеда ───────────────────────────────────────────────────
def lunch(client):
    return client.get("/api/cron/lunch", headers=CRON).json()["sent"]


def test_lunch_once_a_day_with_new_text_each_day(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client)
    assert client.get("/api/cron/lunch").status_code == 401
    assert lunch(client) == 1
    assert lunch(client) == 0  # повторно в тот же день — нет
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    assert lunch(client) == 1
    first, second = to_user(fake)
    assert first["reply_markup"]["inline_keyboard"][0][0]["web_app"]
    tips = TEXTS_LUNCH["ru"]["tip"]  # приложение сегодня не открывали — совет
    assert first["text"] in tips and second["text"] in tips and first["text"] != second["text"]


def test_lunch_shows_left_supports_when_over_and_can_be_off(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: TODAY)
    sync(client, limit={"date": TODAY, "left": 120_000_00, "cats": []})
    lunch(client)
    assert "120 000 UZS" in to_user(fake)[0]["text"]

    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    sync(client, limit={"date": "2026-12-05", "left": -7_000_00, "cats": []})
    assert lunch(client) == 1
    day = main.datetime.fromisoformat("2026-12-05").toordinal()
    assert to_user(fake)[-1]["text"] == main.lunch_text("ru", "over", day, "7 000 UZS")

    monkeypatch.setattr(main, "local_today", lambda: "2026-12-06")
    sync(client, nudge=False)
    assert lunch(client) == 0


def test_lunch_texts_exist_in_every_language():
    for lang in ("ru", "uz", "en"):
        assert {k: len(v) for k, v in TEXTS_LUNCH[lang].items()} == {k: len(v) for k, v in TEXTS_LUNCH["ru"].items()}
        assert all("{amount}" in text for text in TEXTS_LUNCH[lang]["left"])


# ── Отчёт за неделю ───────────────────────────────────────────────────────────
MONDAY = "2026-12-07"
WEEKS = [{"start": "2026-11-30", "text": "Потрачено: 120 000 UZS <еда>"}, {"start": MONDAY, "text": "Новая", "empty": True}]


def week(client):
    return client.get("/api/cron/week", headers=CRON).json()["sent"]


def test_week_report_once_with_payments_of_the_new_week(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: MONDAY)
    ask = {"kind": "payment", "amount": "150 000 UZS"}
    sync(client, weeks=WEEKS, asks=[
        {"key": "a", "date": "2026-12-09", "title": "Интернет", **ask},
        {"key": "b", "date": "2026-12-14", "title": "Позже", **ask},
    ])
    assert client.get("/api/cron/week").status_code == 401
    assert week(client) == 1
    assert week(client) == 0
    sync(client, weeks=WEEKS)
    assert week(client) == 0  # новая синхронизация не присылает отчёт второй раз
    text = to_user(fake)[0]["text"]
    assert "30.11–06.12" in text and "120 000 UZS &lt;еда&gt;" in text and "Новая" not in text
    assert "09.12 — Интернет, 150 000 UZS" in text and "Позже" not in text


def test_week_report_counts_chat_expenses_not_yet_in_app(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-02")
    say(client, "такси 20к")
    say(client, "+500000 подработка")
    monkeypatch.setattr(main, "local_today", lambda: MONDAY)
    say(client, "обед 35000")  # уже новая неделя
    fake.sent.clear()
    assert week(client) == 1
    text = to_user(fake)[0]["text"]
    assert "20 000 UZS" in text and "35 000" not in text and "500 000" not in text


def test_week_report_without_records_and_turned_off(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: MONDAY)
    sync(client, weekly=False)
    assert week(client) == 0
    sync(client, weeks=[{"start": "2026-11-30", "text": "0", "empty": True}])
    assert week(client) == 1
    assert "без записей" in to_user(fake)[0]["text"]
    # Приложение неделю не открывали — не утверждаем, что трат не было.
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-14")
    assert week(client) == 1
    assert "новая неделя" in to_user(fake)[1]["text"] and "без записей" not in to_user(fake)[1]["text"]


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
