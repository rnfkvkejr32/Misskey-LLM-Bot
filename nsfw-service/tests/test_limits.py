"""Exercise the ASGI request budget without waiting for real network timeouts."""
import asyncio
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.guard import MAX_IN_FLIGHT, RequestLimits


class RequestTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.scope = {"type": "http", "method": "POST", "path": "/predict/paths", "headers": []}
        self.status = []

    async def send(self, message):
        if message["type"] == "http.response.start":
            self.status.append(message["status"])

    async def test_busy_and_recovery(self):
        ready, release = asyncio.Event(), asyncio.Event()
        entered = 0

        async def app(scope, receive, send):
            nonlocal entered
            entered += 1
            if entered == MAX_IN_FLIGHT:
                ready.set()
            await release.wait()

        guard = RequestLimits(app)
        tasks = [asyncio.create_task(guard(self.scope, None, self.send)) for _ in range(MAX_IN_FLIGHT)]
        try:
            await asyncio.wait_for(ready.wait(), 2)
            await asyncio.wait_for(guard(self.scope, None, self.send), 2)
            self.assertEqual(self.status, [429])
        finally:
            release.set()
            await asyncio.gather(*tasks)
        await guard(self.scope, None, self.send)
        self.assertEqual(entered, MAX_IN_FLIGHT + 1)
        self.assertEqual(guard.active, 0)

    async def test_receive_timeout_releases_slot(self):
        async def app(scope, receive, send):
            await receive()

        guard = RequestLimits(app)
        immediate = asyncio.timeout(0)
        with patch("app.guard.asyncio.timeout_at", return_value=immediate):
            with self.assertRaises(HTTPException) as error:
                await guard(self.scope, asyncio.Event().wait, self.send)
        self.assertEqual(error.exception.status_code, 408)
        self.assertEqual(guard.active, 0)
