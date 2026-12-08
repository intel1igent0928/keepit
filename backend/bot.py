"""Бот в чате: разбор трат из текста и тексты ответов на трёх языках.

Пишешь боту «обед 50 тыс» — он понимает сумму (50 000), подпись («обед») и категорию (обеды).
Запись попадает во «входящие» и появляется в приложении при следующем открытии.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

# ── Сумма ─────────────────────────────────────────────────────────────────────
# «50000», «50 000», «50.000», «1,5 млн», «50к», «50k», «50 тыс», «50 ming», «2 mln».
MULTIPLIERS = {
    "к": 1_000, "k": 1_000, "тыс": 1_000, "тысяч": 1_000, "тысячи": 1_000, "т": 1_000, "ming": 1_000, "минг": 1_000,
    "млн": 1_000_000, "миллион": 1_000_000, "миллиона": 1_000_000, "m": 1_000_000, "mln": 1_000_000, "million": 1_000_000,
}
_MULT_RE = "|".join(sorted((re.escape(m) for m in MULTIPLIERS), key=len, reverse=True))
AMOUNT_RE = re.compile(
    rf"(?<![\w.,])(?P<num>\d{{1,3}}(?:[  .]\d{{3}})+|\d+(?:[.,]\d+)?)\s*(?P<mult>{_MULT_RE})?(?![\w])",
    re.IGNORECASE,
)
CURRENCY_WORDS = re.compile(r"\b(сум|сумов|so'm|som|sum|uzs|usd|\$|руб|rub)\b\.?", re.IGNORECASE)

MAX_AMOUNT = 10_000_000_000  # 10 млрд в основных единицах — больше похоже на опечатку


@dataclass
class Parsed:
    amount: int  # в основных единицах (сумы, доллары), без копеек
    note: str
    category_id: str
    income: bool


def parse_amount(text: str) -> tuple[float, str] | None:
    """Найти сумму. Возвращает (сумма, текст без суммы) или None."""
    best = None
    for m in AMOUNT_RE.finditer(text):
        raw = m.group("num")
        mult = (m.group("mult") or "").lower()
        if re.fullmatch(r"\d{1,3}(?:[  .]\d{3})+", raw):
            value = float(re.sub(r"[  .]", "", raw))
        else:
            value = float(raw.replace(",", "."))
        value *= MULTIPLIERS.get(mult, 1)
        # Берём самое большое число: «2 кофе 30000» → 30 000, а не 2.
        if best is None or value > best[0]:
            best = (value, m)
    if best is None or best[0] <= 0:
        return None
    value, m = best
    rest = (text[: m.start()] + " " + text[m.end():]).strip()
    return value, rest


# ── Категория по словам ───────────────────────────────────────────────────────
KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    ("lunch", ("обед", "ланч", "tushlik", "lunch")),
    ("transport", ("такси", "taxi", "taksi", "метро", "metro", "автобус", "avtobus", "bus", "бензин", "benzin", "заправк", "yandex", "яндекс", "uber", "проезд", "транспорт", "transport", "парковк")),
    ("groceries", ("продукт", "магазин", "супермаркет", "korzinka", "корзинк", "makro", "макро", "bozor", "базар", "rynok", "рынок", "oziq", "grocer", "хлеб", "non ", "молок")),
    ("food", ("кафе", "кофе", "coffee", "qahva", "еда", "ресторан", "ужин", "завтрак", "kechki", "nonushta", "burger", "бургер", "плов", "osh ", "шаурм", "пицц", "pizza", "lavash", "лаваш", "чай", "choy", "доставк", "food", "ovqat", "перекус", "снек")),
    ("phone", ("связь", "телефон", "mobil", "paynet", "пайнет", "баланс", "beeline", "билайн", "ucell", "uzmobile", "mobiuz", "phone")),
    ("internet", ("интернет", "internet", "wifi", "вайфай")),
    ("subscriptions", ("подписк", "obuna", "netflix", "spotify", "youtube", "telegram premium", "premium", "icloud", "subscription")),
    ("health", ("аптек", "dorixona", "лекарств", "dori", "врач", "доктор", "shifokor", "клиник", "анализ", "стоматолог", "health")),
    ("education", ("курс", "kurs", "учеб", "учёб", "o'qish", "книг", "kitob", "репетитор", "school", "школ", "универ", "kontrakt", "контракт")),
    ("fun", ("кино", "kino", "игр", "o'yin", "развлеч", "концерт", "konsert", "боулинг", "клуб", "fun", "game")),
    ("clothes", ("одежд", "kiyim", "обув", "poyabzal", "куртк", "футболк", "джинс", "clothes")),
    ("gifts", ("подар", "sovg'a", "sovga", "gift", "цвет", "gul ")),
    ("home", ("аренд", "ijara", "квартир", "kvartira", "коммунал", "kommunal", "свет", "svet", "газ", "gaz", "вода", "suv ", "ремонт", "remont", "мебел")),
    ("travel", ("поездк", "sayohat", "билет", "chipta", "отель", "mehmonxona", "самолёт", "самолет", "поезд", "poyezd", "travel")),
]
INCOME_WORDS = ("зарплат", "maosh", "salary", "доход", "daromad", "аванс", "премия", "bonus", "кэшбэк", "cashback")


def guess_category(note: str) -> str:
    low = f" {note.lower()} "
    for category, words in KEYWORDS:
        if any(w in low for w in words):
            return category
    return "other"


def parse_expense(text: str) -> Parsed | None:
    """«обед 50 тыс» → 50 000, «обед», lunch. «+500000 зарплата» → доход. Без суммы — None."""
    text = (text or "").strip()
    if not text or text.startswith("/"):
        return None
    income = text.startswith("+")
    body = text[1:] if income else text
    found = parse_amount(body)
    if not found:
        return None
    value, rest = found
    if value > MAX_AMOUNT:
        return None
    rest = CURRENCY_WORDS.sub(" ", rest)
    note = re.sub(r"\s+", " ", re.sub(r"^[\s:—–\-,.]+|[\s:—–\-,.]+$", "", rest)).strip()[:80]
    if not income and any(w in note.lower() for w in INCOME_WORDS):
        income = True
    if income:
        category = "salary" if any(w in note.lower() for w in ("зарплат", "maosh", "salary", "аванс")) else "extra"
    else:
        category = guess_category(note)
    return Parsed(amount=round(value), note=note[:1].upper() + note[1:] if note else "", category_id=category, income=income)


# ── Деньги в тексте ───────────────────────────────────────────────────────────
def fmt_money(amount_major: float, currency: str = "UZS") -> str:
    whole = int(round(amount_major))
    return f"{whole:,}".replace(",", " ") + f" {currency}"


# ── Тексты бота ───────────────────────────────────────────────────────────────
TEXTS = {
    "ru": {
        "saved": "✅ Записал: <b>{note}</b> — {amount}\n<i>{category}</i> · появится в приложении при открытии.",
        "saved_income": "✅ Записал доход: <b>{note}</b> +{amount}",
        "edit": "✏️ Изменить", "delete": "🗑 Удалить", "open": "Открыть KeepIt",
        "deleted": "🗑 Удалено: {note} — {amount}", "already": "Уже удалено",
        "help": ("Пиши траты прямо сюда — я запишу:\n\n"
                 "• <code>обед 35000</code>\n• <code>такси 20 тыс</code>\n• <code>кофе 15к</code>\n"
                 "• <code>+500000 подработка</code> — доход\n\n"
                 "Ошибся — нажми «Изменить» или «Удалить» под ответом."),
        "not_understood": "Не нашёл сумму 🤔 Напиши, например: <code>обед 35000</code>",
        "ask_income": "💰 Сегодня <b>{title}</b>: {amount}. Пришла?",
        "ask_payment": "🧾 Сегодня платёж <b>{title}</b>: {amount}. Оплатил?\n<i>Если не ответишь — завтра спишу сам.</i>",
        "btn_income_yes": "✅ Пришла", "btn_income_no": "❌ Не пришла", "btn_paid": "✅ Оплатил", "btn_skip": "⏭ Пропустить", "btn_other": "✏️ Другая сумма",
        "done_income": "✅ Отмечено: пришла", "done_paid": "✅ Отмечено: оплачено", "done_skip": "⏭ Пропущено", "done_no": "❌ Отмечено: не пришла",
        "evening_title": "🌙 <b>Итоги дня</b>",
        "evening_chat": "Из чата:",
        "evening_nudge": "🌙 Сегодня в KeepIt ничего не записано.\nБыли траты? Напиши сюда, например: <code>обед 35000</code>",
        "cat": {"lunch": "Обеды", "transport": "Транспорт", "groceries": "Продукты", "food": "Еда", "phone": "Связь", "internet": "Интернет",
                "subscriptions": "Подписки", "health": "Здоровье", "education": "Учёба", "fun": "Развлечения", "clothes": "Одежда",
                "gifts": "Подарки", "home": "Дом", "travel": "Путешествия", "other": "Другое", "salary": "Зарплата", "extra": "Доход"},
    },
    "uz": {
        "saved": "✅ Yozildi: <b>{note}</b> — {amount}\n<i>{category}</i> · ilovani ochganda ko'rinadi.",
        "saved_income": "✅ Daromad yozildi: <b>{note}</b> +{amount}",
        "edit": "✏️ O'zgartirish", "delete": "🗑 O'chirish", "open": "KeepIt ni ochish",
        "deleted": "🗑 O'chirildi: {note} — {amount}", "already": "Allaqachon o'chirilgan",
        "help": ("Xarajatlarni shu yerga yozing — men yozib qo'yaman:\n\n"
                 "• <code>tushlik 35000</code>\n• <code>taksi 20 ming</code>\n• <code>qahva 15k</code>\n"
                 "• <code>+500000 qo'shimcha</code> — daromad\n\n"
                 "Xato bo'lsa — javob ostidagi «O'zgartirish» yoki «O'chirish»ni bosing."),
        "not_understood": "Summani topmadim 🤔 Masalan: <code>tushlik 35000</code>",
        "ask_income": "💰 Bugun <b>{title}</b>: {amount}. Keldimi?",
        "ask_payment": "🧾 Bugun to'lov <b>{title}</b>: {amount}. To'ladingizmi?\n<i>Javob bermasangiz — ertaga o'zim yechaman.</i>",
        "btn_income_yes": "✅ Keldi", "btn_income_no": "❌ Kelmadi", "btn_paid": "✅ To'ladim", "btn_skip": "⏭ O'tkazish", "btn_other": "✏️ Boshqa summa",
        "done_income": "✅ Belgilandi: keldi", "done_paid": "✅ Belgilandi: to'landi", "done_skip": "⏭ O'tkazildi", "done_no": "❌ Belgilandi: kelmadi",
        "evening_title": "🌙 <b>Kun yakuni</b>",
        "evening_chat": "Chatdan:",
        "evening_nudge": "🌙 Bugun KeepIt'da hech narsa yozilmadi.\nXarajatlar bo'ldimi? Shu yerga yozing, masalan: <code>tushlik 35000</code>",
        "cat": {"lunch": "Tushliklar", "transport": "Transport", "groceries": "Oziq-ovqat", "food": "Ovqat", "phone": "Aloqa", "internet": "Internet",
                "subscriptions": "Obunalar", "health": "Salomatlik", "education": "O'qish", "fun": "Ko'ngilochar", "clothes": "Kiyim",
                "gifts": "Sovg'alar", "home": "Uy", "travel": "Sayohat", "other": "Boshqa", "salary": "Maosh", "extra": "Daromad"},
    },
    "en": {
        "saved": "✅ Saved: <b>{note}</b> — {amount}\n<i>{category}</i> · shows up in the app when you open it.",
        "saved_income": "✅ Income saved: <b>{note}</b> +{amount}",
        "edit": "✏️ Edit", "delete": "🗑 Delete", "open": "Open KeepIt",
        "deleted": "🗑 Deleted: {note} — {amount}", "already": "Already deleted",
        "help": ("Write your expenses right here — I'll save them:\n\n"
                 "• <code>lunch 35000</code>\n• <code>taxi 20k</code>\n• <code>coffee 15k</code>\n"
                 "• <code>+500000 side job</code> — income\n\n"
                 "Made a mistake? Tap “Edit” or “Delete” under my reply."),
        "not_understood": "I couldn't find an amount 🤔 Try: <code>lunch 35000</code>",
        "ask_income": "💰 <b>{title}</b> is due today: {amount}. Did it arrive?",
        "ask_payment": "🧾 Payment due today: <b>{title}</b> {amount}. Paid?\n<i>If you don't answer, I'll record it tomorrow.</i>",
        "btn_income_yes": "✅ Arrived", "btn_income_no": "❌ Didn't", "btn_paid": "✅ Paid", "btn_skip": "⏭ Skip", "btn_other": "✏️ Other amount",
        "done_income": "✅ Marked: arrived", "done_paid": "✅ Marked: paid", "done_skip": "⏭ Skipped", "done_no": "❌ Marked: didn't arrive",
        "evening_title": "🌙 <b>Today's summary</b>",
        "evening_chat": "From the chat:",
        "evening_nudge": "🌙 Nothing recorded in KeepIt today.\nAny expenses? Write here, e.g.: <code>lunch 35000</code>",
        "cat": {"lunch": "Lunches", "transport": "Transport", "groceries": "Groceries", "food": "Food", "phone": "Phone", "internet": "Internet",
                "subscriptions": "Subscriptions", "health": "Health", "education": "Education", "fun": "Fun", "clothes": "Clothes",
                "gifts": "Gifts", "home": "Home", "travel": "Travel", "other": "Other", "salary": "Salary", "extra": "Income"},
    },
}


TEXTS["ru"].update({
    "over_alert": ("⚠️ <b>Лимит на сегодня превышен</b>\n"
                   "Уже <b>{amount}</b> сверх лимита. Завтра можно будет потратить чуть меньше — "
                   "лучше сегодня больше не тратить."),
    "week_title": "📊 <b>Итоги недели</b> · {dates}",
    "week_chat": "✍️ Ещё из чата (открой приложение, чтобы добавить): {amount}",
    "week_soon": "🔔 <b>На этой неделе платежи:</b>",
    "week_empty": ("Прошлая неделя прошла без записей 🕵️ Либо ты ничего не тратил, либо деньги умеют прятаться.\n"
                   "Давай на этой их поймаем: пиши траты прямо сюда, например <code>обед 35000</code>"),
    "week_unknown": "Началась новая неделя 🚀 Загляни в KeepIt — посчитаю, сколько можно тратить каждый день.",
})
TEXTS["uz"].update({
    "over_alert": ("⚠️ <b>Bugungi limit oshib ketdi</b>\n"
                   "Limitdan <b>{amount}</b> ortiq sarflandi. Ertangi limit biroz kamayadi — "
                   "bugun boshqa sarflamaslikka harakat qiling."),
    "week_title": "📊 <b>Hafta yakuni</b> · {dates}",
    "week_chat": "✍️ Chatdan yana (qo'shish uchun ilovani oching): {amount}",
    "week_soon": "🔔 <b>Bu haftadagi to'lovlar:</b>",
    "week_empty": ("O'tgan hafta yozuvlarsiz o'tdi 🕵️ Yo hech narsa sarflamadingiz, yo pullar yashirinishni biladi.\n"
                   "Bu hafta ularni tutamiz: xarajatlarni shu yerga yozing, masalan <code>tushlik 35000</code>"),
    "week_unknown": "Yangi hafta boshlandi 🚀 KeepIt'ga kiring — har kuni qancha sarflash mumkinligini hisoblayman.",
})
TEXTS["en"].update({
    "over_alert": ("⚠️ <b>Today's limit is exceeded</b>\n"
                   "You're <b>{amount}</b> over. Tomorrow's limit will be a bit smaller — "
                   "better not to spend more today."),
    "week_title": "📊 <b>Your week</b> · {dates}",
    "week_chat": "✍️ Plus from the chat (open the app to add): {amount}",
    "week_soon": "🔔 <b>Payments this week:</b>",
    "week_empty": ("Last week has no records 🕵️ Either you spent nothing, or the money is good at hiding.\n"
                   "Let's catch it this week: write expenses right here, e.g. <code>lunch 35000</code>"),
    "week_unknown": "A new week has started 🚀 Open KeepIt and I'll work out how much you can spend each day.",
})

# Сообщение после обеда — каждый день другое:
#   left — известно, сколько можно ещё сегодня; over — уже за лимитом; tip — приложение сегодня не открывали.
TEXTS_LUNCH = {
    "ru": {
        "left": [
            "🍽 Обед позади, а у тебя ещё <b>{amount}</b> на сегодня. Распорядись с умом 😎",
            "💸 Середина дня, счёт такой: можно ещё <b>{amount}</b>.\nОбед записал? Если нет — напиши сюда: <code>обед 35000</code>",
            "☕️ До вечера можно потратить ещё <b>{amount}</b>. На кофе точно хватит?",
            "🧮 Посчитал за тебя: осталось <b>{amount}</b> на сегодня. Не благодари.",
            "🛡 <b>{amount}</b> — твой запас до конца дня. Не потратишь — завтра будет больше.",
        ],
        "over": [
            "🙈 Лимит на сегодня уже закончился. До вечера играем в «ничего не покупаем»?",
            "🧘 Сегодня уже сверх лимита на <b>{amount}</b>. Ничего страшного: остаток дня отдыхаем от покупок.",
            "🚦 Кошелёк включил красный свет. Завтра снова будет зелёный!",
        ],
        "tip": [
            "🍽 Как обед? Запиши, пока не забыл: <code>обед 35 тыс</code>",
            "👀 Деньги сегодня куда-нибудь убегали? Напиши сюда, например: <code>такси 20к</code>",
            "⏱ Пять секунд — и траты под контролем: <code>кофе 15к</code>",
            "📊 Загляни в KeepIt — покажу, сколько можно потратить до вечера.",
            "🕵️ Расследование дня: куда делись деньги за обед? Жду показания: <code>обед 35000</code>",
        ],
    },
    "uz": {
        "left": [
            "🍽 Tushlik o'tdi, bugunga yana <b>{amount}</b> bor. Aql bilan sarflang 😎",
            "💸 Kun yarmi, hisob shunday: yana <b>{amount}</b> mumkin.\nTushlikni yozdingizmi? Shu yerga yozing: <code>tushlik 35000</code>",
            "☕️ Kechgacha yana <b>{amount}</b> sarflash mumkin. Qahvaga yetadimi?",
            "🧮 Siz uchun hisobladim: bugunga <b>{amount}</b> qoldi.",
            "🛡 <b>{amount}</b> — kun oxirigacha zaxirangiz. Sarflamasangiz, ertaga ko'proq bo'ladi.",
        ],
        "over": [
            "🙈 Bugungi limit tugadi. Kechgacha «hech narsa olmaymiz» o'ynaymizmi?",
            "🧘 Bugun limitdan <b>{amount}</b> ortiq. Hechqisi yo'q: kun oxirigacha xariddan dam olamiz.",
            "🚦 Hamyon qizil chiroqni yoqdi. Ertaga yana yashil bo'ladi!",
        ],
        "tip": [
            "🍽 Tushlik qanday bo'ldi? Unutmasdan yozib qo'ying: <code>tushlik 35 ming</code>",
            "👀 Bugun pullar qayergadir qochdimi? Shu yerga yozing, masalan: <code>taksi 20k</code>",
            "⏱ Besh soniya — va xarajatlar nazoratda: <code>qahva 15k</code>",
            "📊 KeepIt'ga qarang — kechgacha qancha sarflash mumkinligini ko'rsataman.",
            "🕵️ Kun tergovi: tushlik puli qayerga ketdi? Javob kutaman: <code>tushlik 35000</code>",
        ],
    },
    "en": {
        "left": [
            "🍽 Lunch is over and you still have <b>{amount}</b> for today. Spend it wisely 😎",
            "💸 Half-time score: you can still spend <b>{amount}</b>.\nLogged your lunch? If not, write here: <code>lunch 35000</code>",
            "☕️ You have <b>{amount}</b> left until tonight. Enough for a coffee?",
            "🧮 I did the maths for you: <b>{amount}</b> left for today. You're welcome.",
            "🛡 <b>{amount}</b> is your reserve for the rest of the day. Don't spend it and tomorrow gets bigger.",
        ],
        "over": [
            "🙈 Today's limit is gone. Shall we play “buy nothing” until tonight?",
            "🧘 You're <b>{amount}</b> over today. No big deal: take a break from shopping for the rest of the day.",
            "🚦 Your wallet has switched to red. It'll be green again tomorrow!",
        ],
        "tip": [
            "🍽 How was lunch? Log it before you forget: <code>lunch 35k</code>",
            "👀 Did any money run away today? Write here, e.g.: <code>taxi 20k</code>",
            "⏱ Five seconds and your spending is under control: <code>coffee 15k</code>",
            "📊 Take a look at KeepIt — I'll show how much you can spend until tonight.",
            "🕵️ Case of the day: where did the lunch money go? Awaiting your statement: <code>lunch 35000</code>",
        ],
    },
}


def lunch_text(lang: str, kind: str, day_number: int, amount: str = "") -> str:
    """Каждый день следующий текст из списка — два дня подряд одно и то же не приходит."""
    variants = TEXTS_LUNCH.get(lang, TEXTS_LUNCH["ru"])[kind]
    return variants[day_number % len(variants)].replace("{amount}", amount)


def pick_lang(code: str | None) -> str:
    code = (code or "ru")[:2].lower()
    if code in TEXTS:
        return code
    return "ru" if code in ("be", "kk", "uk", "ky", "tg") else "en"


def tr(lang: str, key: str, **params) -> str:
    text = TEXTS.get(lang, TEXTS["ru"])[key]
    return text.format(**params) if params else text


def category_name(lang: str, category_id: str) -> str:
    return TEXTS.get(lang, TEXTS["ru"])["cat"].get(category_id, category_id)
