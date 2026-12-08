#!/bin/bash
cd "$(dirname "$0")" || exit 1
PORT=8770
if lsof -i :$PORT >/dev/null 2>&1; then
  echo "端口 $PORT 已被占用，直接打开现有页面。"
else
  python3 -m http.server $PORT --bind 127.0.0.1 >/tmp/aurora-card-server.log 2>&1 &
  sleep 1
fi
open "http://127.0.0.1:$PORT"
echo "AURORA CARD: http://127.0.0.1:$PORT"
