#!/usr/bin/env python3
"""
Air Draw Companion Server
Bridges browser hand-gesture events to OS-level actions via WebSocket.
Run:  pip install pyautogui websockets pygetwindow
      python bridge.py
"""

import asyncio
import json
import secrets
import sys

import pyautogui
import websockets

# Safety: small pause so pyautogui doesn't fire too fast
pyautogui.PAUSE = 0.02
pyautogui.FAILSAFE = True  # move mouse to top-left corner to abort

HOST = "localhost"
PORT = 9765
AUTH_TOKEN = secrets.token_urlsafe(24)

authenticated_clients = set()


def get_active_window_title():
    """Return the title of the currently focused window."""
    try:
        import pygetwindow as gw
        win = gw.getActiveWindow()
        return win.title if win else ""
    except Exception:
        return ""


def handle_action(msg):
    """Execute an OS-level action from a JSON message."""
    action = msg.get("action")

    if action == "key":
        key = msg.get("key", "")
        if key:
            pyautogui.press(key)

    elif action == "hotkey":
        keys = msg.get("keys", [])
        if keys:
            pyautogui.hotkey(*keys)

    elif action == "type":
        text = msg.get("text", "")
        if text:
            pyautogui.write(text, interval=0.02)

    elif action == "mouse":
        x = msg.get("x", 0)
        y = msg.get("y", 0)
        pyautogui.moveTo(int(x), int(y), _pause=False)

    elif action == "click":
        button = msg.get("button", "left")
        pyautogui.click(button=button)

    elif action == "scroll":
        amount = msg.get("amount", 0)
        pyautogui.scroll(int(amount))

    elif action == "getWindow":
        return {"type": "activeWindow", "title": get_active_window_title()}

    return None


async def send_window_updates(ws):
    """Periodically send active-window title to the client."""
    last_title = ""
    while True:
        try:
            title = get_active_window_title()
            if title != last_title:
                last_title = title
                await ws.send(json.dumps({
                    "type": "activeWindow",
                    "title": title,
                }))
            await asyncio.sleep(0.5)
        except websockets.ConnectionClosed:
            break
        except Exception:
            await asyncio.sleep(1)


async def handler(ws):
    """Handle a single WebSocket connection."""
    # First message must be auth token
    try:
        first = await asyncio.wait_for(ws.recv(), timeout=10)
        msg = json.loads(first)
        if msg.get("token") != AUTH_TOKEN:
            await ws.send(json.dumps({"type": "error", "message": "invalid token"}))
            await ws.close()
            return
    except Exception:
        await ws.close()
        return

    await ws.send(json.dumps({"type": "auth", "status": "ok"}))
    authenticated_clients.add(ws)
    print(f"[+] Client connected ({len(authenticated_clients)} active)")

    # Start window-title updater in background
    window_task = asyncio.create_task(send_window_updates(ws))

    try:
        async for raw in ws:
            try:
                msg = json.loads(raw)
                response = handle_action(msg)
                if response:
                    await ws.send(json.dumps(response))
            except json.JSONDecodeError:
                pass
            except Exception as e:
                print(f"[!] Action error: {e}")
    except websockets.ConnectionClosed:
        pass
    finally:
        window_task.cancel()
        authenticated_clients.discard(ws)
        print(f"[-] Client disconnected ({len(authenticated_clients)} active)")


async def main():
    print("=" * 50)
    print("  Air Draw Companion Server")
    print("=" * 50)
    print(f"  WebSocket: ws://{HOST}:{PORT}")
    print(f"  Auth Token: {AUTH_TOKEN}")
    print()
    print("  Paste this token into Air Draw's settings")
    print("  to connect the browser to this server.")
    print()
    print("  Press Ctrl+C to stop.")
    print("=" * 50)

    async with websockets.serve(handler, HOST, PORT):
        await asyncio.Future()  # run forever


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[*] Server stopped.")
        sys.exit(0)
