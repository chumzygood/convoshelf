"""Capture the four review pages in headless Chrome. Run from any directory."""
import os
import subprocess
import tempfile
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

SHOTS=Path(__file__).resolve().parent
ROOT=SHOTS.parents[1]
PAGES={'home':'/','feature':'/features/folders/','comparison':'/compare.html','guide':'/chatgpt-device-limit-reached/'}
SIZES=[(390,844),(1280,800)]


def capture():
    handler=partial(SimpleHTTPRequestHandler,directory=str(ROOT))
    with ThreadingHTTPServer(('127.0.0.1',0),handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        try:
            for label,route in PAGES.items():
                for w,h in SIZES:
                    dest=SHOTS/f'{label}-{w}x{h}.png'
                    with tempfile.TemporaryDirectory(dir=SHOTS) as profile:
                        subprocess.run(['google-chrome','--headless=new','--no-sandbox','--disable-gpu',
                            '--disable-background-networking','--disable-dev-shm-usage','--disable-crashpad-for-testing',
                            '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost','--hide-scrollbars',
                            '--force-device-scale-factor=1',f'--window-size={w},{h}',f'--user-data-dir={profile}',
                            '--virtual-time-budget=1500',f'--screenshot={dest}',
                            f'http://127.0.0.1:{server.server_port}{route}'],check=True,timeout=30,
                            env={**os.environ,'TMPDIR':profile})
                    with Image.open(dest) as img:
                        assert img.size==(w,h) and img.convert('L').getextrema()[0]!=img.convert('L').getextrema()[1],dest
        finally:
            server.shutdown()


if __name__=='__main__':
    capture()
