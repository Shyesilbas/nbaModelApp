#!/usr/bin/env bash
set -euo pipefail

# Start FastAPI ML service, then frontend (Vite).
# ML service runs in background; frontend runs in foreground.

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"

ML_PID=""
FE_PID=""
FE_PORT=""
CLEANED_UP=0

# Kill a process and all of its descendants (npm -> vite -> esbuild, uvicorn reloader -> worker).
kill_tree() {
  local pid="$1" sig="${2:-TERM}" child
  for child in $(pgrep -P "$pid" 2>/dev/null); do
    kill_tree "$child" "$sig"
  done
  kill "-$sig" "$pid" 2>/dev/null || true
}

stop_service() {
  local name="$1" pid="$2"
  [ -n "$pid" ] || return 0
  kill -0 "$pid" 2>/dev/null || return 0
  echo "Stopping $name (PID $pid)"
  kill_tree "$pid" TERM
  for _ in $(seq 1 50); do
    kill -0 "$pid" 2>/dev/null || return 0
    sleep 0.1
  done
  kill_tree "$pid" KILL
}

on_exit() {
  [ "$CLEANED_UP" = 1 ] && return
  CLEANED_UP=1
  trap - INT TERM HUP
  printf '\nShutting down services...\n'
  stop_service "frontend" "$FE_PID"
  stop_service "ML service" "$ML_PID"
  # last resort: anything still holding the ML port
  lsof -ti :8001 -sTCP:LISTEN 2>/dev/null | xargs kill -9 2>/dev/null || true
}
trap on_exit EXIT
trap 'exit 130' INT
trap 'exit 143' TERM HUP

# 1) Start FastAPI ML service
if command -v python3 >/dev/null 2>&1; then
  echo "Starting ML service..."
  if [ -f "requirements.txt" ]; then
    # create venv if missing
    if [ ! -d ".venv" ]; then
      echo "Creating .venv..."
      python3 -m venv .venv
      .venv/bin/pip install --upgrade pip >/dev/null
      .venv/bin/pip install -r requirements.txt >/dev/null
    else
      # pick up dependencies added since the venv was created (quick when nothing changed)
      .venv/bin/pip install -q -r requirements.txt >/dev/null 2>&1 || echo "Warning: could not sync requirements.txt"
    fi

    # free port 8001 if already bound by an orphan process
    lsof -ti :8001 | xargs kill -9 2>/dev/null || true

    # start uvicorn from REPO_ROOT without --reload: no file watcher, so no idle CPU
    # Background catch-up (scripts/ops/local_catch_up.py) is off by default locally;
    # opt in with NBA_AUTO_CATCH_UP=1 ./scripts/start_all.sh when needed.
    .venv/bin/python -m uvicorn src.api.main:app --host 127.0.0.1 --port 8001 &
    ML_PID=$!
    echo "ML service started (PID $ML_PID) on port 8001"
  else
    echo "requirements.txt not found — skipping ML service start"
  fi
else
  echo "python3 not found — cannot start ML service"
fi

# Wait until the API answers (model + cache warmup takes ~15 s) so the first page load succeeds
if [ -n "$ML_PID" ]; then
  echo "Waiting for ML service to become ready..."
  for _ in $(seq 1 90); do
    curl -fs -o /dev/null http://127.0.0.1:8001/health 2>/dev/null && break
    kill -0 "$ML_PID" >/dev/null 2>&1 || break
    sleep 1
  done
fi

# 2) Start frontend (Vite)
if command -v npm >/dev/null 2>&1 && [ -f "frontend/package.json" ]; then
  echo "Starting frontend (Vite)..."
  cd frontend
  if [ ! -d node_modules ]; then
    echo "Installing frontend dependencies (npm install) — this may take a while..."
    npm install --silent
  fi
  # no dev server / file watcher: serve the production build (rebuilt only when src/ changed)
  if [ ! -f dist/index.html ] || [ -n "$(find src index.html package.json -newer dist/index.html -type f -print -quit 2>/dev/null)" ]; then
    echo "Building frontend (npm run build)..."
    npm run build --silent
  fi
  is_port_free() {
    local port="$1"
    node -e '
      const net = require("node:net");
      const port = Number(process.argv[1]);
      const canConnect = (host) => new Promise((r) => {
        const c = net.createConnection({ host, port });
        c.setTimeout(150);
        c.once("connect", () => { c.destroy(); r(true); });
        c.once("error", () => { c.destroy(); r(false); });
        c.once("timeout", () => { c.destroy(); r(false); });
      });
      const canBind = (host) => new Promise((r) => {
        const s = net.createServer();
        s.unref();
        s.once("error", () => r(false));
        s.listen({ host, port, exclusive: true }, () => s.close(() => r(true)));
      });
      (async () => {
        const [c4, c6] = await Promise.all([canConnect("127.0.0.1"), canConnect("::1")]);
        if (c4 || c6) process.exit(1);
        const [b4, b6] = await Promise.all([canBind("127.0.0.1"), canBind("::1")]);
        process.exit(b4 && b6 ? 0 : 1);
      })();
    ' "$port" >/dev/null 2>&1
  }

  FE_PORT=5173
  while ! is_port_free "$FE_PORT"; do
    echo "Port $FE_PORT is in use, trying $((FE_PORT + 1))..."
    FE_PORT=$((FE_PORT + 1))
  done
  echo "Serving frontend build (vite preview) on http://localhost:$FE_PORT — press Ctrl+C to stop everything"
  # run in background + wait so INT/TERM/HUP traps fire immediately (bash defers traps
  # while a foreground child runs) and cleanup can kill the whole vite process tree
  npm run preview -- --port "$FE_PORT" --strictPort &
  FE_PID=$!
  wait "$FE_PID" || true
else
  echo "npm not found or frontend/package.json missing — cannot start frontend"
fi

# If frontend exits, script will reach here and on_exit trap will run
exit 0
