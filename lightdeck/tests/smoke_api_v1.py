#!/usr/bin/env python3
# Rauchtest der vorhandenen QLC+-Web-API (v1) gegen ein laufendes, headless gestartetes QLC+:
# WebSocket verbinden, Projekt-Status und Kanalwerte abfragen. Die API v1 muss im Fork unverändert funktionieren.
import sys
import websocket

URL = sys.argv[1] if len(sys.argv) > 1 else "ws://127.0.0.1:9999/qlcplusWS"


def ask(ws, cmd):
    prefix = "|".join(cmd.split("|")[:2]) + "|"
    ws.send(cmd)
    for _ in range(50):  # QLC+ 5 schickt zwischendurch eigene Meldungen
        msg = ws.recv()
        if msg.startswith(prefix) or msg == prefix[:-1]:
            return msg
    raise RuntimeError("keine Antwort auf " + cmd)


ws = websocket.create_connection(URL, timeout=10)
loaded = ask(ws, "QLC+API|isProjectLoaded")
values = ask(ws, "QLC+API|getChannelsValues|1|1|4")
ws.close()
print(loaded)
print(values)
assert loaded.startswith("QLC+API|isProjectLoaded|"), loaded
fields = values.split("|")[2:]
assert len(fields) in (12, 16), values  # 4 Kanäle × 3 (QLC+ 4) oder × 4 (QLC+ 5) Felder
print("API v1 ok")
