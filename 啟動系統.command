#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
echo "🍓 正在啟動「莓煩惱 BerryGuard」本地伺服器：http://localhost:$PORT"
echo "（按 Ctrl+C 可關閉伺服器）"
(sleep 1 && open "http://localhost:$PORT") &
python3 -m http.server "$PORT"
