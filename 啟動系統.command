#!/bin/bash
cd "$(dirname "$0")"
PORT=8765
URL="http://127.0.0.1:$PORT"

start_fallback() {
  echo "⚠️  Flask 安裝失敗，改用原本的靜態伺服器（資料僅存在此瀏覽器）"
  echo "🍓 正在啟動「莓煩惱 BerryGuard」本地伺服器：$URL"
  echo "（按 Ctrl+C 可關閉伺服器）"
  (sleep 1 && open "$URL") &
  python3 -m http.server "$PORT" --bind 127.0.0.1
}

if [ ! -x ".venv/bin/python" ] || ! ".venv/bin/python" -c "import flask" >/dev/null 2>&1; then
  echo "🔧 第一次啟動：正在建立 .venv 並安裝 Flask..."
  if [ ! -x ".venv/bin/python" ]; then
    python3 -m venv .venv || { start_fallback; exit 0; }
  fi
  ".venv/bin/pip" install --quiet -r requirements.txt || { start_fallback; exit 0; }
fi

echo "🍓 正在啟動「莓煩惱 BerryGuard」本地伺服器：$URL"
echo "（按 Ctrl+C 可關閉伺服器）"
(sleep 1 && open "$URL") &
".venv/bin/python" server.py
