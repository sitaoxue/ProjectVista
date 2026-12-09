#!/usr/bin/env bash
set -euo pipefail
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd -- "$root"
case ${1:-} in
  migrate|start) ;;
  *) echo 'Usage: backend/dev.sh migrate|start' >&2; exit 1 ;;
esac
source ./dev-env.sh
MAVEN_USER_HOME="$root/.tools/maven-wrapper" backend/mvnw -B -q -f backend/pom.xml \
  -Dmaven.repo.local="$root/.tools/maven-repository" package

exec node --env-file=.env --input-type=module - "$1" <<'JS'
import { spawn } from 'node:child_process'

const { MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER, MYSQL_PASSWORD } = process.env
if (!MYSQL_PORT || !MYSQL_DATABASE || !MYSQL_USER || !MYSQL_PASSWORD) {
  throw new Error('Set MYSQL_PORT, MYSQL_DATABASE, MYSQL_USER and MYSQL_PASSWORD in .env')
}

const args = ['-jar', 'backend/target/projectvista-0.3.0.jar']
if (process.argv[2] === 'migrate') args.push('--projectvista.migrate-only')
const child = spawn('java', args, {
  env: {
    ...process.env,
    SERVER_ADDRESS: '127.0.0.1',
    SERVER_PORT: '3101',
    SPRING_DATASOURCE_URL: `jdbc:mysql://127.0.0.1:${MYSQL_PORT}/${MYSQL_DATABASE}`,
    SPRING_DATASOURCE_USERNAME: MYSQL_USER,
    SPRING_DATASOURCE_PASSWORD: MYSQL_PASSWORD,
  },
  stdio: 'inherit',
})
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal))
child.on('exit', code => { process.exitCode = code ?? 1 })
JS
