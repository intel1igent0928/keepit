"""Бот в чате: траты текстом, «Изменить / Удалить», вопросы «Пришла? / Оплатил?», вечерняя сводка, входящие."""

import pytest

import main
from bot import guess_category, parse_amount, parse_expense
from test_api import api, init_data  # noqa: F401 — фикстура и подпись из основных тестов

HOOK = {"X-Telegram-Bot-Api-Secret-Token": "hook-secret"}
CRON = {"Authorization": "Bearer cron-secret"}


def say(client, text, user_id=42, lang="ru"):
    update = {"message": {"chat": {"id": user_id, "type": "private"}, "from": {"id": user_id, "language_code": lang}, "text": text}}
    return client.post("/webhook", json=update, headers=HOOK)


def press(client, data, user_id=42, message_id=1):
    update = {"callback_query": {"id": "cb1", "data": data, "from": {"id": user_id},
                                 "message": {"message_id": message_id, "chat": {"id": user_id}}}}
    return client.post("/webhook", json=update, headers=HOOK)


def inbox(client, user_id=42):
    return client.post("/api/inbox", headers={"X-Telegram-Init-Data": init_data(user_id)}).json()["items"]


# ── Разбор текста ─────────────────────────────────────────────────────────────
@pytest.mark.parametrize("text, amount", [
    ("обед 50000", 50_000),
    ("обед 50 000", 50_000),
    ("обед 50.000", 50_000),
    ("обед 50 тыс", 50_000),
    ("обед 50тыс", 50_000),
    ("такси 20к", 20_000),
    ("taxi 20k", 20_000),
    ("tushlik 35 ming", 35_000),
    ("телефон 1,5 млн", 1_500_000),
    ("2 кофе 30000", 30_000),
    ("50000 сум обед", 50_000),
])
def test_amounts(text, amount):
    assert parse_expense(text).amount == amount


def test_note_and_category():
    p = parse_expense("в обед потратил 60 тыс")
    assert (p.note, p.category_id, p.income) == ("В обед потратил", "lunch", False)
    assert parse_expense("такси 20к").category_id == "transport"
    assert parse_expense("korzinka 120000").category_id == "groceries"
    assert parse_expense("что-то 5000").category_id == "other"
    assert guess_category("Netflix") == "subscriptions"


def test_income_and_garbage():
    p = parse_expense("+500000 подработка")
    assert p.income and p.amount == 500_000 and p.category_id == "extra"
    assert parse_expense("зарплата 5 млн").category_id == "salary"
    assert parse_expense("привет") is None
    assert parse_expense("/start") is None
    assert parse_amount("обед ноль") is None


# ── Трата в чате → входящие → приложение ─────────────────────────────────────
def test_chat_expense_goes_to_inbox_with_edit_and_delete(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-04")
    say(client, "обед 50 тыс")
    reply = fake.sent[-1]
    assert "50 000 UZS" in reply["text"] and "Обед" in reply["text"]
    edit, delete = reply["reply_markup"]["inline_keyboard"][0]
    items = inbox(client)
    tx = items[0]["tx"]
    assert tx == {"id": tx["id"], "type": "expense", "amount": 5_000_000, "categoryId": "lunch", "note": "Обед", "date": "2026-12-04"}
    assert edit["web_app"]["url"] == f"https://keepit.example.app?tx={tx['id']}"
    assert delete["callback_data"] == f"d:{tx['id']}" and len(delete["callback_data"]) <= 64

    # Удалить до того, как приложение забрало, — просто исчезает из входящих
    press(client, delete["callback_data"])
    assert inbox(client) == []
    assert "Удалено" in fake.edited[-1]["text"]
    press(client, delete["callback_data"])
    assert fake.answers[-1]["text"] == "Уже удалено"


def test_delete_after_app_took_it_sends_delete_command(api, monkeypatch):
    client, _ = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-04")
    h = {"X-Telegram-Init-Data": init_data()}
    say(client, "кофе 15к")
    items = inbox(client)
    assert client.post("/api/inbox/ack", json={"ids": [items[0]["id"]]}, headers=h).json()["left"] == 0
    press(client, f"d:{items[0]['tx']['id']}")
    left = inbox(client)
    assert left[0]["type"] == "delete" and left[0]["txId"] == items[0]["tx"]["id"]


def test_inbox_is_per_user_and_signed(api):
    client, _ = api
    say(client, "обед 35000", user_id=42)
    assert client.post("/api/inbox").status_code == 401
    assert inbox(client, user_id=7) == []
    assert len(inbox(client, user_id=42)) == 1


def test_text_without_amount_gets_help_and_groups_are_ignored(api):
    client, fake = api
    say(client, "привет")
    assert "Не нашёл сумму" in fake.sent[-1]["text"]
    say(client, "/help")
    assert "обед 35000" in fake.sent[-1]["text"]
    group = {"message": {"chat": {"id": -5, "type": "group"}, "from": {"id": 42}, "text": "обед 35000"}}
    n = len(fake.sent)
    client.post("/webhook", json=group, headers=HOOK)
    assert len(fake.sent) == n


# ── Вопросы утром ─────────────────────────────────────────────────────────────
def sync(client, **extra):
    body = {"lang": "ru", "currency": "UZS", "items": [], **extra}
    return client.post("/api/reminders", json=body, headers={"X-Telegram-Init-Data": init_data()})


def test_morning_asks_with_buttons_and_answers_go_to_inbox(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    key = "installment:9f1c2d3e-aaaa-bbbb-cccc-1234567890ab:5e6f7a8b-dddd-eeee-ffff-1234567890ab"
    sync(client, asks=[
        {"key": "income:job:2026-12-05", "date": "2026-12-05", "kind": "income", "title": "Зарплата", "amount": "5 000 000 UZS"},
        {"key": key, "date": "2026-12-05", "kind": "payment", "title": "Ноутбук <рассрочка>", "amount": "500 000 UZS"},
        {"key": "recurring:net:2026-12", "date": "2026-12-09", "kind": "payment", "title": "Интернет", "amount": "150 000 UZS"},
    ])
    assert client.get("/api/cron", headers=CRON).json()["sent"] == 1
    salary, laptop = fake.sent[-2], fake.sent[-1]
    assert "Пришла?" in salary["text"]
    assert "&lt;рассрочка&gt;" in laptop["text"] and "завтра спишу сам" in laptop["text"]
    yes, skip = laptop["reply_markup"]["inline_keyboard"][0]
    other = laptop["reply_markup"]["inline_keyboard"][1][0]
    assert len(yes["callback_data"]) <= 64
    assert other["web_app"]["url"].startswith("https://keepit.example.app?plan=installment%3A")

    # Повторный утренний запуск — без повторов
    n = len(fake.sent)
    client.get("/api/cron", headers=CRON)
    assert len(fake.sent) == n

    press(client, yes["callback_data"], message_id=2)
    press(client, salary["reply_markup"]["inline_keyboard"][0][1]["callback_data"], message_id=1)
    cmds = inbox(client)
    assert [(c["type"], c["key"]) for c in cmds] == [("confirm", key), ("skip", "income:job:2026-12-05")]
    assert cmds[0]["date"] == "2026-12-05"
    assert "оплачено" in fake.edited[0]["text"] and "не пришла" in fake.edited[1]["text"]
    # Повторное синхронизирование тех же вопросов не задаёт их снова
    sync(client, asks=[{"key": key, "date": "2026-12-05", "kind": "payment", "title": "Ноутбук", "amount": "500 000 UZS"}])
    n = len(fake.sent)
    client.get("/api/cron", headers=CRON)
    assert len(fake.sent) == n


# ── Вечерняя сводка ───────────────────────────────────────────────────────────
def test_evening_digest_with_chat_items(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    sync(client, digest={"date": "2026-12-05", "text": "Потрачено сегодня: 85 000 UZS\n• Обед — 35 000 UZS"})
    say(client, "такси 20к")
    assert client.get("/api/cron/evening").status_code == 401
    assert client.get("/api/cron/evening", headers=CRON).json()["sent"] == 1
    msg = fake.sent[-1]["text"]
    assert "Итоги дня" in msg and "Обед — 35 000 UZS" in msg and "Из чата:" in msg and "Такси — 20 000 UZS" in msg
    # Второй раз за вечер — тишина
    assert client.get("/api/cron/evening", headers=CRON).json()["sent"] == 0


def test_evening_chat_items_already_in_app_are_not_doubled(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    say(client, "такси 20к")
    items = inbox(client)
    client.post("/api/inbox/ack", json={"ids": [i["id"] for i in items]}, headers={"X-Telegram-Init-Data": init_data()})
    sync(client, digest={"date": "2026-12-05", "text": "Потрачено сегодня: 20 000 UZS\n• Такси — 20 000 UZS"})
    client.get("/api/cron/evening", headers=CRON)
    assert "Из чата" not in fake.sent[-1]["text"]


def test_evening_nudge_when_nothing_recorded_and_switch_off(api, monkeypatch):
    client, fake = api
    monkeypatch.setattr(main, "local_today", lambda: "2026-12-05")
    sync(client, digest={"date": "2026-12-04", "text": "вчера"})
    client.get("/api/cron/evening", headers=CRON)
    assert "ничего не записано" in fake.sent[-1]["text"]

    monkeypatch.setattr(main, "local_today", lambda: "2026-12-06")
    sync(client, evening=False)
    n = len(fake.sent)
    client.get("/api/cron/evening", headers=CRON)
    assert len(fake.sent) == n
