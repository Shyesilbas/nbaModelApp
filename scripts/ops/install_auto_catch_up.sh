#!/usr/bin/env bash
# Install (or remove) a macOS launchd agent that runs scripts/ops/local_catch_up.py every 30 minutes
# and at login, so this machine pulls the cloud morning sync and rebuilds the local frontend store
# even when the app is not running. Missed runs during sleep fire on wake.
# The API's own catch-up (NBA_AUTO_CATCH_UP=1) can run alongside it: the script holds a file lock.
#
# Usage: scripts/ops/install_auto_catch_up.sh            install or refresh the agent
#        scripts/ops/install_auto_catch_up.sh --uninstall remove it
#        scripts/ops/install_auto_catch_up.sh --status    show whether it is loaded
set -euo pipefail

LABEL="com.nbamodelapp.catch-up"
REPO_ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"
PYTHON="$REPO_ROOT/.venv/bin/python"
LOG="$REPO_ROOT/logs/local_catch_up.log"

case "${1:-}" in
  --uninstall)
    launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    echo "Removed $LABEL"
    exit 0
    ;;
  --status)
    if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
      launchctl print "$DOMAIN/$LABEL" | grep -E "state|last exit code|run interval" || true
    else
      echo "$LABEL is not loaded"
    fi
    exit 0
    ;;
  "") ;;
  *) echo "Unknown option: $1" >&2; exit 2 ;;
esac

if [ "$(uname)" != "Darwin" ]; then
  echo "launchd is macOS only" >&2
  exit 1
fi
if [ ! -x "$PYTHON" ]; then
  echo "Missing $PYTHON; run scripts/start_all.sh once to create the venv" >&2
  exit 1
fi

mkdir -p "$HOME/Library/LaunchAgents" "$REPO_ROOT/logs"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>$PYTHON</string>
    <string>$REPO_ROOT/scripts/ops/local_catch_up.py</string>
  </array>
  <key>WorkingDirectory</key><string>$REPO_ROOT</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PYTHONPATH</key><string>$REPO_ROOT</string>
    <key>PATH</key><string>/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Background</string>
  <key>LowPriorityIO</key><true/>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF

launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"
echo "Installed $LABEL: runs local_catch_up.py at login and every 30 minutes (log: logs/local_catch_up.log)"
