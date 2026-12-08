# KeepIt — бэкенд бота

FastAPI на Vercel. Принимает отзывы, хранит расписание напоминаний, утром рассылает напоминания и вопросы с кнопками, вечером — итоги дня, а траты, написанные боту в чат, складывает во «входящие» для приложения. Деньги, операции и планы на сервер **не попадают** — они в Telegram CloudStorage и на телефоне; на сервере только короткие тексты и входящие, пока приложение их не забрало.

```
Mini App ──(initData, подпись Telegram)──► /api/feedback, /api/reminders (расписание, вопросы, сводка дня)
Mini App ──(initData)────────────────────► /api/inbox, /api/inbox/ack (забрать траты и ответы из чата)
Vercel Cron 08:00 Ташкент ───────────────► /api/cron ──► «🔔 На сегодня…», «Оплатил?» с кнопками
Vercel Cron 14:00 Ташкент ───────────────► /api/cron/lunch ──► «🍽 Обед позади, ещё …» (каждый день, тексты меняются)
Vercel Cron 20:00 Ташкент ───────────────► /api/cron/evening ──► «🌙 Итоги дня» / «ничего не записано»
Vercel Cron пн 10:00 Ташкент ────────────► /api/cron/week ──► «📊 Итоги недели» + платежи этой недели
Трата сверх дневного лимита (в приложении или в чате) ──► сразу «⚠️ Лимит на сегодня превышен» (раз в день)
Сбой рассылки / вебхука / сервера ──► сообщение админу в ADMIN_CHAT_ID (не чаще раза в 3 часа на вид)
Telegram ──(secret_token)────────────────► /webhook: /start, /help, «обед 50 тыс», кнопки, ответ админа
```

Разбор трат из текста — `bot.py` (суммы «50 000», «50к», «50 тыс», «1,5 млн», «35 ming»; категория по словам; «+» в начале — доход).

## Безопасность
- Пользователь определяется **только** по подписанному `initData` (заголовок `X-Telegram-Init-Data`). Подделать `user_id` в теле запроса нельзя.
- `/webhook` принимает запросы только с заголовком `X-Telegram-Bot-Api-Secret-Token`, равным `WEBHOOK_SECRET`.
- `/api/cron`, `/api/cron/lunch`, `/api/cron/evening` и `/api/cron/week` — только с `Authorization: Bearer CRON_SECRET` (так их вызывает Vercel).
- Траты текстом принимаются только в личном чате с ботом и только от самого пользователя; кнопки — короткие ключи, не данные.
- CORS открыт только для адреса приложения (`WEBAPP_URL`, `ALLOWED_ORIGINS`).
- Все тексты экранируются для HTML: `<` и `&` в отзыве больше не ломают сообщение.
- Старых открытых `/notify…` больше нет.

## Переменные окружения
Все — в `.env.example` с пояснениями. Обязательные: `BOT_TOKEN`, `WEBHOOK_SECRET`, `CRON_SECRET`, `ADMIN_CHAT_ID`, `WEBAPP_URL`, `KV_REST_API_URL`, `KV_REST_API_TOKEN`.
`GET /health` показывает, каких переменных не хватает.

## Деплой на Vercel
1. Новый проект из этого репозитория, **Root Directory = `backend`**.
2. Storage → подключи **Upstash Redis / Vercel KV** — переменные `KV_REST_API_*` появятся сами.
3. Settings → Environment Variables — заполни остальные переменные из `.env.example`.
4. Deploy. Cron из `vercel.json` (`0 3 * * *` = 08:00 по Ташкенту) включится автоматически.
5. Подключи вебхук (один раз, подставь свои значения):
   ```
   https://api.telegram.org/bot<BOT_TOKEN>/setWebhook?url=https://<backend>.vercel.app/webhook&secret_token=<WEBHOOK_SECRET>
   ```
6. В @BotFather → Bot Settings → Menu Button укажи адрес фронта (`WEBAPP_URL`).

## Фронт
В проекте фронта создай `.env` с адресом бэкенда:
```
VITE_BACKEND_URL=https://<backend>.vercel.app
```
Без него приложение работает полностью, только не отправляет отзывы и напоминания.

## Локально и тесты
```powershell
cd backend
uv run --no-project --python 3.12 --with-requirements requirements-dev.txt python -m pytest -q
uv run --no-project --python 3.12 --with-requirements requirements.txt --with uvicorn python -m uvicorn main:app --reload
```
Без `KV_REST_API_*` расписания хранятся в памяти процесса — для разработки этого достаточно.
