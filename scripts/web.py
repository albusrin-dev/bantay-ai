"""Launch a separately paired loopback worker for the hosted dashboard."""
import os
import secrets
import socket
import threading
import webbrowser
from pathlib import Path

import uvicorn

if __name__ == "__main__":
    pair, view = secrets.token_hex(32), secrets.token_hex(32)
    os.environ.update(BANTAY_PAIRING=pair, BANTAY_VIEW=view,
                      BANTAY_DATA=str(Path("data/web").resolve()))
    from backend.app import app

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 8742))
        sock.listen()
        url = f"https://bantay-ai-tau.vercel.app/?connect=1#{pair}.{view}"
        print("Connected dashboard can access your web library and use Codex. Ctrl+C disconnects.")
        threading.Timer(1, webbrowser.open, args=[url]).start()
        uvicorn.Server(uvicorn.Config(app, access_log=False)).run(sockets=[sock])
