"""Хранилище расписаний напоминаний.

На сервере лежит только то, что нужно боту: короткие тексты напоминаний и дата отправки.
Сами деньги, операции и планы остаются в Telegram CloudStorage и на телефоне (решение 0.4).

Продакшн — Vercel KV / Upstash Redis через REST (переменные KV_REST_API_URL и KV_REST_API_TOKEN).
Локально и в тестах — память процесса.
"""

from __future__ import annotations

import json
import os
from typing import Protocol

import httpx

USERS_KEY = "rem:users"


def reminders_key(user_id: int) -> str:
    return f"rem:{user_id}"


class Store(Protocol):
    async def get_json(self, key: str) -> dict | None: ...
    async def set_json(self, key: str, value: dict) -> None: ...
    async def delete(self, key: str) -> None: ...
    async def add_member(self, key: str, member: str) -> None: ...
    async def remove_member(self, key: str, member: str) -> None: ...
    async def members(self, key: str) -> list[str]: ...


class MemoryStore:
    def __init__(self) -> None:
        self.data: dict[str, str] = {}
        self.sets: dict[str, set[str]] = {}

    async def get_json(self, key: str) -> dict | None:
        raw = self.data.get(key)
        return json.loads(raw) if raw else None

    async def set_json(self, key: str, value: dict) -> None:
        self.data[key] = json.dumps(value, ensure_ascii=False)

    async def delete(self, key: str) -> None:
        self.data.pop(key, None)

    async def add_member(self, key: str, member: str) -> None:
        self.sets.setdefault(key, set()).add(member)

    async def remove_member(self, key: str, member: str) -> None:
        self.sets.get(key, set()).discard(member)

    async def members(self, key: str) -> list[str]:
        return sorted(self.sets.get(key, set()))


class UpstashStore:
    """Upstash Redis REST API: POST {url} с телом ["CMD", ...args]."""

    def __init__(self, url: str, token: str) -> None:
        self.url = url.rstrip("/")
        self.headers = {"Authorization": f"Bearer {token}"}

    async def _cmd(self, *args: str):
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(self.url, headers=self.headers, json=list(args))
        resp.raise_for_status()
        return resp.json().get("result")

    async def get_json(self, key: str) -> dict | None:
        raw = await self._cmd("GET", key)
        return json.loads(raw) if raw else None

    async def set_json(self, key: str, value: dict) -> None:
        await self._cmd("SET", key, json.dumps(value, ensure_ascii=False))

    async def delete(self, key: str) -> None:
        await self._cmd("DEL", key)

    async def add_member(self, key: str, member: str) -> None:
        await self._cmd("SADD", key, member)

    async def remove_member(self, key: str, member: str) -> None:
        await self._cmd("SREM", key, member)

    async def members(self, key: str) -> list[str]:
        return sorted(await self._cmd("SMEMBERS", key) or [])


def make_store() -> Store:
    url = os.getenv("KV_REST_API_URL") or os.getenv("UPSTASH_REDIS_REST_URL")
    token = os.getenv("KV_REST_API_TOKEN") or os.getenv("UPSTASH_REDIS_REST_TOKEN")
    if url and token:
        return UpstashStore(url, token)
    return MemoryStore()


def inbox_key(user_id: int | str) -> str:
    """Входящие из чата для приложения: траты, удаления, ответы на «Пришла? / Оплатил?»."""
    return f"inbox:{user_id}"
