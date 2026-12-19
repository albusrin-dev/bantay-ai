"""Single-user launcher. Rebuild after source changes and supervise both children."""

import os
import subprocess
import sys
import time
import webbrowser
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
UI = "http://127.0.0.1:3000"
API = "http://127.0.0.1:8741/api/library"


def ready(url, marker):
    try:
        with urlopen(url, timeout=2) as r:
            return marker in r.read()
    except OSError:
        return False


def main():
    children = []
    try:
        if not Path("assets/demo.ready.json").exists():
            subprocess.run([sys.executable, "-m", "scripts.prepare"], check=True)
        if not ready(API, b'"items"'):
            children.append(
                subprocess.Popen(
                    [
                        sys.executable,
                        "-m",
                        "uvicorn",
                        "backend.app:app",
                        "--host",
                        "127.0.0.1",
                        "--port",
                        "8741",
                        "--no-access-log",
                    ]
                )
            )
        if not ready(UI, b"BANTAY AI"):
            target = Path(".next/BUILD_ID")
            inputs = [
                *Path("app").rglob("*"),
                Path("package-lock.json"),
                Path("next.config.mjs"),
                Path("postcss.config.mjs"),
            ]
            next_cmd = ["node", "node_modules/next/dist/bin/next"]
            if not target.exists() or any(
                p.stat().st_mtime > target.stat().st_mtime for p in inputs
            ):
                subprocess.run(next_cmd + ["build", "--webpack"], check=True)
            children.append(
                subprocess.Popen(
                    next_cmd + ["start", "--hostname", "127.0.0.1", "-p", "3000"]
                )
            )
        for _ in range(120):
            if any(p.poll() is not None for p in children):
                raise RuntimeError("A server exited. Check ports 3000 and 8741.")
            if ready(UI, b"BANTAY AI") and ready(API, b'"items"'):
                break
            time.sleep(0.45)
        else:
            raise RuntimeError("The local servers did not respond.")
        print("BANTAY AI is ready at", UI, flush=True)
        if not os.getenv("BANTAY_SKIP_BROWSER"):
            webbrowser.open(UI)
        if children:
            print("Keep this window open. Press Ctrl+C to stop.", flush=True)
            while all(p.poll() is None for p in children):
                time.sleep(1)
    except KeyboardInterrupt:
        pass
    finally:
        for p in children:
            if p.poll() is None:
                p.terminate()
        for p in children:
            p.wait()


if __name__ == "__main__":
    main()
