#!/usr/bin/env bash
set -euo pipefail
version=${1:-}
[[ $EUID == 0 && $# == 1 && $version =~ ^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$ ]] || exit 2
jar="/opt/projectvista/releases/$version/projectvista.jar"
env=/etc/projectvista.env
[[ -s $jar && ! -L $jar && -f $env && ! -L $env && $(stat -c '%U:%a' "$env") == root:600 ]] || exit 2
exec 9>/run/lock/projectvista-release.lock
flock -n 9
install -d -o root -g root -m 0700 /var/lib/projectvista/backups
systemd-run --quiet --collect --wait --pipe -p EnvironmentFile="$env" /usr/bin/python3 -I - "$version" <<'PY'
import gzip
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone

os.umask(0o077)
assert os.environ["SPRING_DATASOURCE_URL"].split("?")[0] == "jdbc:mysql://127.0.0.1:3306/projectvista"
assert os.environ["SPRING_DATASOURCE_USERNAME"] == "projectvista"
secret = os.environ.pop("SPRING_DATASOURCE_PASSWORD").replace("\\","\\\\").replace('"','\\"')
stamp=datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
destination=Path("/var/lib/projectvista/backups") / f"projectvista-{sys.argv[1]}-{stamp}.sql.gz"
with tempfile.TemporaryDirectory(dir="/run", prefix="pv-backup-") as temp:
    config=Path(temp,"client.cnf")
    config.write_text(f'[client]\nhost=127.0.0.1\nport=3306\nuser=projectvista\npassword="{secret}"\n')
    partial=destination.with_suffix(".partial")
    try:
        with subprocess.Popen(["/usr/bin/mysqldump","--defaults-file="+str(config),"--no-login-paths",
                "--single-transaction","--quick","--no-tablespaces","--set-gtid-purged=OFF","projectvista"],
                stdout=subprocess.PIPE) as dump, gzip.open(partial,"xb") as out:
            shutil.copyfileobj(dump.stdout,out)
            if dump.wait(timeout=15): raise RuntimeError("Database backup failed")
        with gzip.open(partial,"rb") as archived:
            if not archived.read(100).startswith(b"-- MySQL dump"): raise RuntimeError("Invalid database backup")
        partial.replace(destination)
    finally:
        partial.unlink(missing_ok=True)
with destination.open("rb") as backup:
    print("Database backup:",destination,"SHA-256",hashlib.file_digest(backup,"sha256").hexdigest(),flush=True)
PY
systemd-run --quiet --collect --wait --pipe \
  -p User=projectvista -p Group=projectvista -p EnvironmentFile="$env" \
  -p NoNewPrivileges=yes -p TimeoutStartSec=90 -p WorkingDirectory=/var/lib/projectvista \
  /usr/bin/java -Xms64m -Xmx384m -jar "$jar" --projectvista.migrate-only
