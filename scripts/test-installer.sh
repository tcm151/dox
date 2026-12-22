#!/usr/bin/env bash

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"

if [ "$EUID" -ne 0 ]; then
    echo "Run installer behavior tests as root; CI invokes this script with sudo." >&2
    exit 1
fi

for tool in flock node tar sha256sum realpath script; do
    if ! command -v "$tool" >/dev/null 2>&1; then
        echo "$tool is required to test the release installer." >&2
        exit 1
    fi
done

NODE_BINARY="$(command -v node)"
TEST_ROOT="$(mktemp -d)"
SERVICE_NAME="classicforum-installer-test-$$"
SERVICE_FILE="/etc/systemd/system/$SERVICE_NAME.service"
SERVICE_FILE_CREATED=false
SECOND_DEPLOYMENT_ROOT=""
SECOND_SERVICE_FILE=""
SECOND_SERVICE_FILE_CREATED=false
NVM_TEST_HOME=""
UNINSTALL_SERVICE_FILE=""
UNINSTALL_SERVICE_FILE_CREATED=false
cleanup_test_files() {
    rm -rf -- "$TEST_ROOT"
    if [ -n "$NVM_TEST_HOME" ]; then
        rm -rf -- "$NVM_TEST_HOME"
    fi
    if [ "$SERVICE_FILE_CREATED" = true ]; then
        rm -f -- "$SERVICE_FILE"
    fi
    if [ "$SECOND_SERVICE_FILE_CREATED" = true ]; then
        rm -f -- "$SECOND_SERVICE_FILE"
    fi
    if [ "$UNINSTALL_SERVICE_FILE_CREATED" = true ]; then
        rm -f -- "$UNINSTALL_SERVICE_FILE"
    fi
}
trap cleanup_test_files EXIT

if [ -e "$SERVICE_FILE" ] || [ -L "$SERVICE_FILE" ]; then
    echo "Refusing to overwrite an existing test service file: $SERVICE_FILE" >&2
    exit 1
fi
if ! (set -o noclobber; : > "$SERVICE_FILE"); then
    echo "Unable to create test service file: $SERVICE_FILE" >&2
    exit 1
fi
SERVICE_FILE_CREATED=true

MOCK_BIN="$TEST_ROOT/bin"
FIXTURE="$TEST_ROOT/fixture"
DEPLOYMENT_ROOT="$TEST_ROOT/forum-installer-test-$$"
CURRENT_RELEASE="$DEPLOYMENT_ROOT/2026.6.3"
ENV_FILE="$TEST_ROOT/.env"
LOCK_FILE="$DEPLOYMENT_ROOT/.classicforum-deployment.lock"
CURL_LOG="$FIXTURE/curl.log"
mkdir -p "$MOCK_BIN" "$FIXTURE" "$CURRENT_RELEASE/server/node_modules"

cat > "$ENV_FILE" <<ENVIRONMENT
PORT=8001
NUXT_DATA_PATH=$(printf '%q' "$TEST_ROOT/data")
NUXT_PUBLIC_BASE_URL=https://forum.example.test
NUXT_PUBLIC_SITE_TITLE="Installer Test"
NUXT_PUBLIC_SITE_TITLE_SHORT=Test
NUXT_SURREAL_INFO_TYPE=remote
NUXT_SURREAL_INFO_URL=https://db.example.test/rpc
NUXT_SURREAL_INFO_NAMESPACE=installer_test
NUXT_SURREAL_INFO_DATABASE=installer_test
NUXT_SURREAL_INFO_USERNAME=installer_test
NUXT_SURREAL_INFO_PASSWORD=installer_test
ENVIRONMENT

create_release() {
    local release_directory="$1"
    mkdir -p "$release_directory/server/node_modules"
    cp "$REPO_ROOT/scripts/installer.sh" "$release_directory/installer.sh"
    chmod +x "$release_directory/installer.sh"
    printf 'process.exit(0);\n' > "$release_directory/server/index.mjs"
    cp "$REPO_ROOT/scripts/release.env" "$release_directory/.env.example"
}

create_placeholder_release() {
    local release_directory="$1"
    mkdir -p "$release_directory/server"
    printf '#!/usr/bin/env bash\nexit 0\n' > "$release_directory/installer.sh"
    chmod +x "$release_directory/installer.sh"
    printf 'placeholder\n' > "$release_directory/server/index.mjs"
}

create_release "$CURRENT_RELEASE"
for version in 2026.6.2 2026.6.1 2026.6.0 2026.6.5; do
    create_placeholder_release "$DEPLOYMENT_ROOT/$version"
done

cat > "$MOCK_BIN/systemctl" <<'SYSTEMCTL'
#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
    is-active)
        if [[ " $* " == *' nginx '* ]]; then
            if [ "${INSTALLER_TEST_NGINX_ACTIVE:-true}" = true ]; then
                [ "${2:-}" = "--quiet" ] || echo active
                exit 0
            fi
            [ "${2:-}" = "--quiet" ] || echo inactive
            exit 3
        fi
        if [ "${INSTALLER_TEST_SERVICE_ACTIVE:-false}" = true ]; then
            [ "${2:-}" = "--quiet" ] || echo active
            exit 0
        fi
        [ "${2:-}" = "--quiet" ] || echo inactive
        exit 3
        ;;
    show)
        if [ "${INSTALLER_TEST_FAIL_SHOW:-false}" = true ]; then
            echo "Mock systemd is unavailable." >&2
            exit 1
        fi
        if [ "${3:-}" = "--property=LoadState" ]; then
            printf '%s' "${INSTALLER_TEST_LOAD_STATE:-not-found}"
        elif [ "${3:-}" = "--property=Environment" ]; then
            service_file="/etc/systemd/system/$SERVICE_NAME.service"
            while IFS= read -r line; do
                case "$line" in Environment=*) printf '%s ' "${line#Environment=}" ;; esac
            done < "$service_file"
        else
            printf '%s' "${INSTALLER_TEST_SERVICE_DIR:-}"
        fi
        ;;
    status) printf 'Service status: %s\n' "$2" ;;
    cat)
        [ "${2:-}" = certbot.timer ] || exit 1
        ;;
    start|stop|reload|restart)
        if [ -n "${INSTALLER_TEST_SYSTEMCTL_LOG:-}" ]; then
            printf '%s\n' "$*" >> "$INSTALLER_TEST_SYSTEMCTL_LOG"
        fi
        if [ "${1:-}" = restart ] && [ "${INSTALLER_TEST_FAIL_APP_RESTART:-false}" = true ]; then
            if [ ! -e "$INSTALLER_TEST_RESTART_FAILED" ]; then
                : > "$INSTALLER_TEST_RESTART_FAILED"
                exit 1
            fi
        fi
        if [ "${1:-}" = reload ] && [ "${2:-}" = nginx ] && [ "${INSTALLER_TEST_FAIL_NGINX_RELOAD:-false}" = true ]; then
            if [ ! -e "$INSTALLER_TEST_NGINX_RELOAD_FAILED" ]; then
                : > "$INSTALLER_TEST_NGINX_RELOAD_FAILED"
                exit 1
            fi
        fi
        exit 0
        ;;
    daemon-reload) exit 0 ;;
    disable)
        if [ "$#" -ne 3 ] || [ "$2" != "--now" ] || [ "$3" != "$SERVICE_NAME" ]; then
            echo "Unexpected systemctl disable command: $*" >&2
            exit 1
        fi
        if [ -n "${INSTALLER_TEST_SYSTEMCTL_LOG:-}" ]; then
            printf '%s\n' "$*" >> "$INSTALLER_TEST_SYSTEMCTL_LOG"
        fi
        if [ "${INSTALLER_TEST_FAIL_DISABLE:-false}" = true ]; then
            exit 1
        fi
        ;;
    enable)
        if [ "$#" -eq 3 ] && [ "$2" = "--now" ] && [ "$3" = certbot.timer ]; then
            if [ -n "${INSTALLER_TEST_SYSTEMCTL_LOG:-}" ]; then
                printf '%s\n' "$*" >> "$INSTALLER_TEST_SYSTEMCTL_LOG"
            fi
            exit 0
        fi
        if [ "$#" -eq 3 ] && [ "$2" = "--now" ] && [ "$3" = "$SERVICE_NAME" ]; then
            echo "Mock systemd enabled $SERVICE_NAME.service"
        elif [ "$#" -ne 4 ] || [ "$2" != "--quiet" ] || [ "$3" != "--now" ] || [ "$4" != "$SERVICE_NAME" ]; then
            printf 'Unexpected systemctl enable command: %s\n' "$*" >&2
            exit 1
        fi
        service_file="/etc/systemd/system/$SERVICE_NAME.service"
        expected_release="${INSTALLER_TEST_EXPECTED_SERVICE_DIR:?}"
        if ! grep -Fxq "WorkingDirectory=$expected_release" "$service_file" ||
            ! grep -Fxq "Environment=SERVICE_NAME=$SERVICE_NAME" "$service_file" ||
            ! grep -Fxq "ExecStart=$expected_release/installer.sh run" "$service_file"; then
            echo "Systemd unit does not point to the expected release." >&2
            exit 1
        fi
        app_log_file="$(dirname "$ENV_FILE")/logs/$SERVICE_NAME.log"
        mkdir -p "$(dirname "$app_log_file")"
        printf 'Mock application startup output\n' >> "$app_log_file"
        printf '%s\n' "$expected_release" > "$INSTALLER_TEST_ACTIVE_RELEASE"
        if [ "${INSTALLER_TEST_FAIL_ENABLE:-false}" = true ]; then
            exit 1
        fi
        ;;
    *)
        printf 'Unexpected systemctl command: %s\n' "$*" >&2
        exit 1
        ;;
esac
SYSTEMCTL

cat > "$MOCK_BIN/curl" <<'CURL'
#!/usr/bin/env bash
set -euo pipefail
url="${!#}"
printf '%s\n' "$url" >> "$INSTALLER_TEST_CURL_LOG"

copy_download() {
    local source="$1" output_file="" argument
    while [ "$#" -gt 1 ]; do
        argument="$1"
        if [ "$argument" = "--output" ]; then
            output_file="$2"
            shift 2
        else
            shift
        fi
    done
    if [ -z "$output_file" ]; then
        echo "curl download did not specify --output." >&2
        exit 1
    fi
    cp "$source" "$output_file"
}

case "$url" in
    https://api.github.com/repos/tcm151/dox/releases/tags/v2026.6.4)
        cat "$INSTALLER_TEST_FIXTURE/release.json"
        ;;
    https://github.com/tcm151/dox/releases/download/v2026.6.4/forum-2026.6.4-linux-x64.tar.gz.sha256)
        copy_download "$INSTALLER_TEST_FIXTURE/forum-2026.6.4-linux-x64.tar.gz.sha256" "$@"
        ;;
    https://github.com/tcm151/dox/releases/download/v2026.6.4/forum-2026.6.4-linux-x64.tar.gz)
        copy_download "$INSTALLER_TEST_FIXTURE/forum-2026.6.4-linux-x64.tar.gz" "$@"
        ;;
    http://127.0.0.1:8001/api/health)
        if [ "${INSTALLER_TEST_FAIL_HEALTH:-false}" = true ]; then
            echo "Mock health check failed." >&2
            exit 1
        fi
        if [ ! -f "$INSTALLER_TEST_ACTIVE_RELEASE" ] ||
            [ "$(cat "$INSTALLER_TEST_ACTIVE_RELEASE")" != "$INSTALLER_TEST_EXPECTED_SERVICE_DIR" ]; then
            echo "Mock service was not enabled with the expected release." >&2
            exit 1
        fi
        printf '{"app":"ready","database":"ready","version":"2026.6.4"}\n'
        ;;
    *)
        printf 'Unexpected curl URL: %s\n' "$url" >&2
        exit 1
        ;;
esac
CURL

cat > "$MOCK_BIN/ss" <<'SS'
#!/usr/bin/env bash
set -euo pipefail
if [ -n "${INSTALLER_TEST_BUSY_PORT:-}" ] && [[ "$*" == *":$INSTALLER_TEST_BUSY_PORT"* ]]; then
    printf 'LISTEN 0 128 127.0.0.1:%s 0.0.0.0:*\n' "$INSTALLER_TEST_BUSY_PORT"
fi
SS

cat > "$MOCK_BIN/nginx" <<'NGINX'
#!/usr/bin/env bash
set -euo pipefail
if [ -n "${INSTALLER_TEST_NGINX_LOG:-}" ]; then
    printf '%s\n' "$*" >> "$INSTALLER_TEST_NGINX_LOG"
fi
if [ "${INSTALLER_TEST_FAIL_NGINX:-false}" = true ]; then
    echo "Mock Nginx validation failed." >&2
    exit 1
fi
if [ -n "${INSTALLER_TEST_NGINX_CONFLICT:-}" ]; then
    if [ -z "${INSTALLER_TEST_NGINX_TLS_SITE:-}" ]; then
        printf 'nginx: [warn] conflicting server name "%s" on 0.0.0.0:80, ignored\n' "$INSTALLER_TEST_NGINX_CONFLICT" >&2
    elif [ -f "$INSTALLER_TEST_NGINX_TLS_SITE" ] && grep -Fxq '    listen [::]:443 ssl;' "$INSTALLER_TEST_NGINX_TLS_SITE"; then
        printf 'nginx: [warn] conflicting server name "%s" on [::]:443, ignored\n' "$INSTALLER_TEST_NGINX_CONFLICT" >&2
    fi
fi
NGINX

cat > "$MOCK_BIN/certbot" <<'CERTBOT'
#!/usr/bin/env bash
set -euo pipefail
if [ -n "${INSTALLER_TEST_CERTBOT_LOG:-}" ]; then
    printf '%s\n' "$*" >> "$INSTALLER_TEST_CERTBOT_LOG"
    if [ -n "${INSTALLER_TEST_CERTBOT_SITE:-}" ]; then
        cp -- "$INSTALLER_TEST_CERTBOT_SITE" "${INSTALLER_TEST_CERTBOT_LOG}.site"
    fi
fi
if [ "${INSTALLER_TEST_FAIL_CERTBOT:-false}" = true ]; then
    echo "Mock certificate issuance failed." >&2
    exit 1
fi
config_dir="" name=""
while [ "$#" -gt 0 ]; do
    case "$1" in
        --config-dir) config_dir="$2"; shift 2 ;;
        --cert-name) name="$2"; shift 2 ;;
        *) shift ;;
    esac
done
mkdir -p "$config_dir/live/$name"
printf 'mock certificate\n' > "$config_dir/live/$name/fullchain.pem"
printf 'mock key\n' > "$config_dir/live/$name/privkey.pem"
CERTBOT

chmod +x "$MOCK_BIN/systemctl" "$MOCK_BIN/curl" "$MOCK_BIN/ss" "$MOCK_BIN/nginx" "$MOCK_BIN/certbot"

run_success() {
    local output_file="$1"
    shift
    if ! "$@" > "$output_file" 2>&1; then
        cat "$output_file" >&2
        echo "Expected command to succeed: $*" >&2
        return 1
    fi
}

create_archive() {
    local archive_root="$1"
    shift
    tar -czf "$FIXTURE/$ARCHIVE_NAME" -C "$archive_root" "$@"
    (cd "$FIXTURE" && sha256sum "$ARCHIVE_NAME" > "$ARCHIVE_NAME.sha256")
}

expect_upgrade_rejection() {
    local output_file="$1" expected_message="$2"
    if env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" upgrade 2026.6.4 > "$output_file" 2>&1; then
        cat "$output_file" >&2
        echo "Expected upgrade to reject the release fixture." >&2
        return 1
    fi
    if ! grep -Fq "$expected_message" "$output_file"; then
        cat "$output_file" >&2
        echo "Upgrade failed without reporting the expected error: $expected_message" >&2
        return 1
    fi
    if [ -e "$DEPLOYMENT_ROOT/2026.6.4" ] || [ -L "$DEPLOYMENT_ROOT/2026.6.4" ]; then
        echo "Rejected upgrade left a release directory behind." >&2
        return 1
    fi
}

expect_lock_conflict() {
    local output_file="$1"
    shift
    if flock -n "$LOCK_FILE" "$@" > "$output_file" 2>&1; then
        cat "$output_file" >&2
        echo "Expected command to be rejected by the deployment lock: $*" >&2
        return 1
    fi
    if ! grep -Fq "Another deployment operation is already running" "$output_file"; then
        cat "$output_file" >&2
        echo "Command failed without reporting a deployment lock conflict: $*" >&2
        return 1
    fi
}

TEST_PATH="$MOCK_BIN:$PATH"
mkdir -p "$TEST_ROOT/help"
printf 'SERVICE_NAME=invalid/name\n' > "$TEST_ROOT/help/.env"
for help_args in '--help' '--version' 'install --help' 'service status --help' 'restore --help'; do
    read -r -a help_words <<< "$help_args"
    env -u SERVICE_NAME -u INSTANCE_NAME "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/help/.env" \
        "$CURRENT_RELEASE/installer.sh" "${help_words[@]}" > "$TEST_ROOT/help-output" 2> "$TEST_ROOT/help-error"
    [ -s "$TEST_ROOT/help-output" ] && [ ! -s "$TEST_ROOT/help-error" ]
done
[ ! -e "$TEST_ROOT/help/logs" ]
if env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/help/.env" \
    "$CURRENT_RELEASE/installer.sh" backup unexpected > "$TEST_ROOT/invalid-output" 2> "$TEST_ROOT/invalid-error"; then
    echo "Backup accepted an unexpected argument." >&2
    exit 1
fi
[ ! -s "$TEST_ROOT/invalid-output" ]
grep -Fq 'Usage:' "$TEST_ROOT/invalid-error"
if env "PATH=$TEST_PATH" "ENV_FILE=$ENV_FILE" "SERVICE_NAME=$SERVICE_NAME" \
    "$CURRENT_RELEASE/installer.sh" service status --service-name different > "$TEST_ROOT/name-option-output" 2> "$TEST_ROOT/name-option-error"; then
    echo "A non-install command accepted --service-name." >&2
    exit 1
fi
grep -Fq -- '--service-name is only supported by install' "$TEST_ROOT/name-option-error"
mkdir -p "$TEST_ROOT/inspect"
printf 'SERVICE_NAME=%s\n' "$SERVICE_NAME" > "$TEST_ROOT/inspect/.env"
mkdir -p "$TEST_ROOT/inspect-bin"
printf '#!/usr/bin/env bash\nif [ "$1" = -u ]; then echo 1000; else exec /usr/bin/id "$@"; fi\n' > "$TEST_ROOT/inspect-bin/id"
chmod +x "$TEST_ROOT/inspect-bin/id"
run_success "$TEST_ROOT/inspect-output" env "PATH=$TEST_ROOT/inspect-bin:$TEST_PATH" "ENV_FILE=$TEST_ROOT/inspect/.env" \
    "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE" "$CURRENT_RELEASE/installer.sh" service status
[ ! -e "$TEST_ROOT/inspect/logs" ]
grep -Fxq "SERVICE_NAME=$SERVICE_NAME" "$TEST_ROOT/inspect/.env"
sed 's/^NUXT_PUBLIC_SITE_TITLE=.*/NUXT_PUBLIC_SITE_TITLE=/' "$ENV_FILE" > "$TEST_ROOT/invalid-config.env"
if env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/invalid-config.env" "SERVICE_NAME=$SERVICE_NAME" "NODE_BIN=$NODE_BINARY" \
    "$CURRENT_RELEASE/installer.sh" install --no-service > "$TEST_ROOT/config-output" 2> "$TEST_ROOT/config-error"; then
    echo "Installer accepted missing configuration." >&2
    exit 1
fi
grep -Fq 'Set NUXT_PUBLIC_SITE_TITLE' "$TEST_ROOT/config-error"
if grep -Fq 'Set NUXT_PUBLIC_SITE_TITLE' "$TEST_ROOT/config-output"; then
    echo "Configuration error was printed on stdout." >&2
    exit 1
fi
if env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/no-input.env" "SERVICE_NAME=$SERVICE_NAME" \
    "$CURRENT_RELEASE/installer.sh" install --env --non-interactive > "$TEST_ROOT/no-input-output" 2> "$TEST_ROOT/no-input-error"; then
    echo "Non-interactive guided setup accepted a prompt." >&2
    exit 1
fi
grep -Fq 'requires interactive input' "$TEST_ROOT/no-input-error"
[ ! -s "$TEST_ROOT/no-input-output" ] && [ ! -e "$TEST_ROOT/no-input.env" ]
grep -Fq 'requires interactive input' "$TEST_ROOT/logs/$SERVICE_NAME-installer.log"
if printf '3\n' | env "PATH=$TEST_PATH" "ENV_FILE=$ENV_FILE" "SERVICE_NAME=$SERVICE_NAME" \
    "$CURRENT_RELEASE/installer.sh" proxy setup --server-name example.test --non-interactive > "$TEST_ROOT/proxy-no-input.log" 2>&1; then
    echo "Non-interactive proxy activation accepted a prompt." >&2
    exit 1
fi
grep -Fq 'requires all TLS choices' "$TEST_ROOT/proxy-no-input.log"
DEFAULT_RELEASE="$TEST_ROOT/deployment-parent-$$/forum-default-fixture-$$/2026.6.3"
create_release "$DEFAULT_RELEASE"
run_success "$TEST_ROOT/default-service.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/default-service.env" "INSTALLER_TEST_SERVICE_DIR=" \
    "$DEFAULT_RELEASE/installer.sh" service status
grep -Fq "Service status: deployment-parent-$$" "$TEST_ROOT/default-service.log"
printf 'SERVICE_NAME="quoted-name" # configured unit\n' > "$DEFAULT_RELEASE/.env"
run_success "$TEST_ROOT/relative-service.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=.env" "INSTALLER_TEST_SERVICE_DIR=" \
    "$DEFAULT_RELEASE/installer.sh" service status
grep -Fq 'Service status: quoted-name' "$TEST_ROOT/relative-service.log"

GUIDED_ENV="$TEST_ROOT/guided.env"
GUIDED_PASSWORD="test \$(touch '$TEST_ROOT/injected-file') \"quoted\" \\ password"
if ! printf '%s\n' \
    '0' '8080' 'https://forum.example.test' 'A Forum $Title' 'A Forum' '127.0.0.1' \
    'admin@example.test' 'Forum Admin' 'mismatch' 'different' 'admin123' 'admin123' "$GUIDED_PASSWORD" "$GUIDED_PASSWORD" |
    env "PATH=$TEST_PATH" "ENV_FILE=$GUIDED_ENV" "SERVICE_NAME=$SERVICE_NAME" "NODE_BIN=$NODE_BINARY" \
    "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE" "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$CURRENT_RELEASE" \
    "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/guided-active-release" \
    "$CURRENT_RELEASE/installer.sh" install --env > "$TEST_ROOT/guided.log" 2>&1; then
    cat "$TEST_ROOT/guided.log" >&2
    echo "Expected guided setup to succeed." >&2
    exit 1
fi
grep -Fxq 'Your settings are saved. You can change more options later in the shared .env file.' "$TEST_ROOT/guided.log"
grep -Fxq 'ClassicForum is starting.' "$TEST_ROOT/guided.log"
grep -Fxq 'Open in your browser: https://forum.example.test' "$TEST_ROOT/guided.log"
grep -Fq 'If your site uses a proxy' "$TEST_ROOT/guided.log"
if grep -Eq 'Node.js executable:|Service unit:|Mock systemd enabled|Mock application startup output|Recent application log output|is not running|Follow logs with:' "$TEST_ROOT/guided.log"; then
    echo "Successful installation included unnecessary service diagnostics." >&2
    exit 1
fi
[ "$(cat "$TEST_ROOT/guided-active-release")" = "$CURRENT_RELEASE" ]
grep -Fxq "Environment=NODE_BIN=$NODE_BINARY" "$SERVICE_FILE"
grep -Fq 'Enter a TCP port between 1 and 65535.' "$TEST_ROOT/guided.log"
grep -Fq 'Passwords do not match.' "$TEST_ROOT/guided.log"
grep -Fq 'not a known placeholder' "$TEST_ROOT/guided.log"
if grep -Fq "$GUIDED_PASSWORD" "$TEST_ROOT/guided.log"; then
    echo "Guided setup exposed the administrator password in its output." >&2
    exit 1
fi
if [ "$(stat -c '%a' "$GUIDED_ENV")" != 600 ]; then
    echo "Guided setup did not protect the environment file." >&2
    exit 1
fi
(
    . "$GUIDED_ENV"
    [ "$PORT" = 8080 ]
    [ "$NUXT_PUBLIC_BASE_URL" = 'https://forum.example.test' ]
    [ "$NUXT_PUBLIC_SITE_TITLE" = 'A Forum $Title' ]
    [ "$NUXT_PUBLIC_SITE_TITLE_SHORT" = 'A Forum' ]
    [ "$NUXT_TRUSTED_PROXIES" = '127.0.0.1' ]
    [ "$NUXT_SURREAL_ADMIN_EMAIL" = 'admin@example.test' ]
    [ "$NUXT_SURREAL_ADMIN_NAME" = 'Forum Admin' ]
    [ "$NUXT_SURREAL_ADMIN_PASSWORD" = "$GUIDED_PASSWORD" ]
    [ "$NUXT_SURREAL_INFO_URL" = 'rocksdb://../data/database/default.db' ]
)
if [ -e "$TEST_ROOT/injected-file" ]; then
    echo "Guided setup allowed environment values to execute shell commands." >&2
    exit 1
fi
printf '%s\n' '' '' '' '' '' 'admin@example.test' 'Admin' 'good-password' 'good-password' |
    env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/defaults.env" "$CURRENT_RELEASE/installer.sh" install --env --no-service > "$TEST_ROOT/guided-defaults.log" 2>&1
grep -Fq 'Prepared deployment without installing a systemd service' "$TEST_ROOT/guided-defaults.log"
if grep -Fq 'Open in your browser:' "$TEST_ROOT/guided-defaults.log"; then
    echo "Install without a service reported a running site." >&2
    exit 1
fi
(
    . "$TEST_ROOT/defaults.env"
    [ "$PORT" = 8001 ]
    [ "$NUXT_PUBLIC_BASE_URL" = 'http://localhost:8001' ]
    [ "$NUXT_PUBLIC_SITE_TITLE" = Forum ]
    [ "$NUXT_PUBLIC_SITE_TITLE_SHORT" = Forum ]
    [ -z "$NUXT_TRUSTED_PROXIES" ]
)
printf '%s\n' '' '' '' '' '' 'admin@example.test' 'Admin' 'good-password' 'good-password' |
    env -u SERVICE_NAME -u INSTANCE_NAME "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/named-guided.env" \
    "$CURRENT_RELEASE/installer.sh" install --no-service --debug --env --service-name guided-custom > "$TEST_ROOT/guided-named.log" 2>&1
grep -Fxq 'SERVICE_NAME=guided-custom' "$TEST_ROOT/named-guided.env"
grep -Fxq "Environment file: $TEST_ROOT/named-guided.env" "$TEST_ROOT/guided-named.log"
grep -Fxq "Node.js executable: $NODE_BINARY" "$TEST_ROOT/guided-named.log"
if grep -Eq 'Service unit:|Recent application log output|good-password' "$TEST_ROOT/guided-named.log"; then
    echo "Debug output exposed a password or reported a service for --no-service." >&2
    exit 1
fi
cp "$GUIDED_ENV" "$TEST_ROOT/guided-original.env"
if env "PATH=$TEST_PATH" "ENV_FILE=$GUIDED_ENV" "$CURRENT_RELEASE/installer.sh" install --env > "$TEST_ROOT/guided-existing.log" 2>&1; then
    echo "Guided setup overwrote an existing environment file." >&2
    exit 1
fi
grep -Fq 'Environment file already exists' "$TEST_ROOT/guided-existing.log"
cmp "$GUIDED_ENV" "$TEST_ROOT/guided-original.env"
if printf '%s\n' '8001' | env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/cancelled.env" \
    "$CURRENT_RELEASE/installer.sh" install --env > "$TEST_ROOT/guided-cancelled.log" 2>&1; then
    echo "Incomplete guided setup unexpectedly succeeded." >&2
    exit 1
fi
grep -Fq 'Configuration cancelled' "$TEST_ROOT/guided-cancelled.log"
if [ -e "$TEST_ROOT/cancelled.env" ]; then
    echo "Incomplete guided setup left an environment file behind." >&2
    exit 1
fi
if env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/duplicate-option.env" \
    "$CURRENT_RELEASE/installer.sh" install --env --env > "$TEST_ROOT/duplicate-option.log" 2>&1; then
    echo "Install accepted a duplicate --env option." >&2
    exit 1
fi
[ ! -e "$TEST_ROOT/duplicate-option.env" ]
if env "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/duplicate-debug.env" \
    "$CURRENT_RELEASE/installer.sh" install --debug --debug --env > "$TEST_ROOT/duplicate-debug.log" 2>&1; then
    echo "Install accepted a duplicate --debug option." >&2
    exit 1
fi
[ ! -e "$TEST_ROOT/duplicate-debug.env" ]

LOCAL_ENV="$TEST_ROOT/local.env"
sed 's|^NUXT_PUBLIC_BASE_URL=.*|NUXT_PUBLIC_BASE_URL=http://localhost:8001|' "$ENV_FILE" > "$LOCAL_ENV"
printf '\nINSTALL_DEBUG=true\n' >> "$LOCAL_ENV"
run_success "$TEST_ROOT/local-install.log" env "PATH=$TEST_PATH" "ENV_FILE=$LOCAL_ENV" \
    "SERVICE_NAME=$SERVICE_NAME" "NODE_BIN=$NODE_BINARY" "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$CURRENT_RELEASE" "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/nvm-active-release" \
    "$CURRENT_RELEASE/installer.sh" install
grep -Fxq 'Open in your browser: http://localhost:8001' "$TEST_ROOT/local-install.log"
grep -Fq 'This address opens on this computer.' "$TEST_ROOT/local-install.log"
if grep -Eq 'Node.js executable:|Service unit:|Mock systemd enabled|Recent application log output' "$TEST_ROOT/local-install.log"; then
    echo "Environment settings enabled debug output without --debug." >&2
    exit 1
fi

run_success "$TEST_ROOT/debug-install.log" env "PATH=$TEST_PATH" "ENV_FILE=$LOCAL_ENV" \
    "SERVICE_NAME=$SERVICE_NAME" "NODE_BIN=$NODE_BINARY" "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$CURRENT_RELEASE" "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/nvm-active-release" \
    "$CURRENT_RELEASE/installer.sh" install --debug
grep -Fxq "Release directory: $CURRENT_RELEASE" "$TEST_ROOT/debug-install.log"
grep -Fxq "Environment file: $LOCAL_ENV" "$TEST_ROOT/debug-install.log"
grep -Fxq "Node.js executable: $NODE_BINARY" "$TEST_ROOT/debug-install.log"
grep -Fxq "Service unit: $SERVICE_FILE" "$TEST_ROOT/debug-install.log"
grep -Fxq 'App port: 8001' "$TEST_ROOT/debug-install.log"
grep -Fxq "$SERVICE_NAME.service is not running" "$TEST_ROOT/debug-install.log"
grep -Fxq "Mock systemd enabled $SERVICE_NAME.service" "$TEST_ROOT/debug-install.log"
grep -Fq 'Mock application startup output' "$TEST_ROOT/debug-install.log"
grep -Fxq 'Open in your browser: http://localhost:8001' "$TEST_ROOT/debug-install.log"

NVM_TEST_HOME="$(mktemp -d /tmp/classicforum-nvm-test.XXXXXX)"
chmod 755 "$NVM_TEST_HOME"
mkdir -p "$NVM_TEST_HOME/.nvm/versions/node/v24.18.0/bin" "$NVM_TEST_HOME/.nvm/versions/node/v24.19.0/bin" "$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin"
NVM_NODE="$NVM_TEST_HOME/.nvm/versions/node/v24.18.0/bin/node"
UPDATED_NVM_NODE="$NVM_TEST_HOME/.nvm/versions/node/v24.19.0/bin/node"
ln -s "$NODE_BINARY" "$NVM_NODE"
ln -s "$NODE_BINARY" "$UPDATED_NVM_NODE"
cat > "$NVM_TEST_HOME/.nvm/nvm.sh" <<'NVM'
nvm() {
    if [ "$(id -u)" -eq 0 ] || [ "$1" != which ] || [ "$2" != default ]; then
        echo "nvm was not invoked as the unprivileged user." >&2
        return 1
    fi
    cat "$NVM_DIR/selected"
}
NVM
cat > "$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin/node" <<'OLD_NODE'
#!/usr/bin/env bash
echo v22.14.0
OLD_NODE
chmod 755 "$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin/node"
printf '%s\n' "$NVM_NODE" > "$NVM_TEST_HOME/.nvm/selected"
NVM_TOOLS="$TEST_ROOT/nvm-tools"
mkdir -p "$NVM_TOOLS"
for tool in bash basename cat chmod cmp cp cut date dirname env flock getent grep gzip head id ln mkdir mktemp mv readlink realpath rm runuser sed sha256sum sleep sort stat tail tar tee touch tr wc; do
    ln -s "$(command -v "$tool")" "$NVM_TOOLS/$tool"
done
rm "$NVM_TOOLS/getent"
cat > "$NVM_TOOLS/getent" <<'GETENT'
#!/usr/bin/env bash
if [ "$1" = passwd ] && [ "$2" = nobody ]; then
    printf 'nobody:x:65534:65534:nobody:%s:/usr/sbin/nologin\n' "$INSTALLER_TEST_NVM_HOME"
else
    exit 1
fi
GETENT
chmod +x "$NVM_TOOLS/getent"
NVM_PATH="$MOCK_BIN:$NVM_TOOLS"
: > "$SERVICE_FILE"
run_success "$TEST_ROOT/nvm-install.log" env -u NODE_BIN -u INSTANCE_NAME \
    "PATH=$NVM_PATH" "ENV_FILE=$ENV_FILE" "SERVICE_NAME=$SERVICE_NAME" "SUDO_USER=nobody" \
    "INSTALLER_TEST_NVM_HOME=$NVM_TEST_HOME" "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$CURRENT_RELEASE" "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/nvm-active-release" \
    "$CURRENT_RELEASE/installer.sh" install
grep -Fq 'Using Node.js from your nvm installation. The site runs it as root.' "$TEST_ROOT/nvm-install.log"
grep -Fxq "Environment=NODE_BIN=$NVM_NODE" "$SERVICE_FILE"

run_success "$TEST_ROOT/nvm-debug.log" env -u NODE_BIN -u INSTANCE_NAME \
    "PATH=$NVM_PATH" "ENV_FILE=$ENV_FILE" "SERVICE_NAME=unbound-nvm-test-$$" "SUDO_USER=nobody" \
    "INSTALLER_TEST_NVM_HOME=$NVM_TEST_HOME" "$CURRENT_RELEASE/installer.sh" install --debug --no-service
grep -Fxq "Node.js executable: $NVM_NODE" "$TEST_ROOT/nvm-debug.log"

printf '%s\n' "$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin/node" > "$NVM_TEST_HOME/.nvm/selected"
if env -u NODE_BIN -u INSTANCE_NAME "PATH=$NVM_PATH" "ENV_FILE=$ENV_FILE" \
    "SERVICE_NAME=unbound-nvm-test-$$" "SUDO_USER=nobody" "INSTALLER_TEST_NVM_HOME=$NVM_TEST_HOME" \
    "$CURRENT_RELEASE/installer.sh" install --no-service > "$TEST_ROOT/nvm-old.log" 2>&1; then
    echo "Installer accepted an unsupported nvm default." >&2
    exit 1
fi
grep -Fq 'nvm default must be Node.js 24 or newer' "$TEST_ROOT/nvm-old.log"

printf '%s\n' "$NVM_TEST_HOME/.nvm/versions/node/v24.18.0/../v24.18.0/bin/node" > "$NVM_TEST_HOME/.nvm/selected"
if env -u NODE_BIN -u INSTANCE_NAME "PATH=$NVM_PATH" "ENV_FILE=$ENV_FILE" \
    "SERVICE_NAME=unbound-nvm-test-$$" "SUDO_USER=nobody" "INSTALLER_TEST_NVM_HOME=$NVM_TEST_HOME" \
    "$CURRENT_RELEASE/installer.sh" install --no-service > "$TEST_ROOT/nvm-path.log" 2>&1; then
    echo "Installer accepted an unexpected nvm default path." >&2
    exit 1
fi
grep -Fq 'nvm returned an unexpected Node.js path' "$TEST_ROOT/nvm-path.log"

NODE_UPDATE_ENV=(
    "PATH=$NVM_PATH"
    "ENV_FILE=$ENV_FILE"
    "SERVICE_NAME=$SERVICE_NAME"
    "SUDO_USER=nobody"
    "INSTALLER_TEST_NVM_HOME=$NVM_TEST_HOME"
    "INSTALLER_TEST_SERVICE_DIR=$CURRENT_RELEASE"
    "INSTALLER_TEST_SERVICE_ACTIVE=true"
    "INSTALLER_TEST_CURL_LOG=$CURL_LOG"
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$CURRENT_RELEASE"
    "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/nvm-active-release"
    "INSTALLER_TEST_SYSTEMCTL_LOG=$TEST_ROOT/node-systemctl.log"
)
printf '%s\n' "$UPDATED_NVM_NODE" > "$NVM_TEST_HOME/.nvm/selected"
cp -p "$SERVICE_FILE" "$TEST_ROOT/original-node.service"
expect_lock_conflict "$TEST_ROOT/node-lock.log" env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated

if env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" "INSTALLER_TEST_SERVICE_DIR=$TEST_ROOT/foreign/2026.6.3" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated > "$TEST_ROOT/node-foreign.log" 2>&1; then
    echo "Node update modified a service from another deployment." >&2
    exit 1
fi
grep -Fq 'is configured for another deployment' "$TEST_ROOT/node-foreign.log"
cmp -s "$SERVICE_FILE" "$TEST_ROOT/original-node.service"

chmod 666 "$SERVICE_FILE"
if env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated > "$TEST_ROOT/node-unsafe.log" 2>&1; then
    echo "Node update accepted an unsafe service unit." >&2
    exit 1
fi
grep -Fq 'not group- or world-writable' "$TEST_ROOT/node-unsafe.log"
chmod 644 "$SERVICE_FILE"
cmp -s "$SERVICE_FILE" "$TEST_ROOT/original-node.service"

if env "${NODE_UPDATE_ENV[@]}" "NODE_BIN=$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin/node" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated > "$TEST_ROOT/node-old.log" 2>&1; then
    echo "Node update accepted an unsupported runtime." >&2
    exit 1
fi
grep -Fq 'Node.js 24 or newer is required' "$TEST_ROOT/node-old.log"
cmp -s "$SERVICE_FILE" "$TEST_ROOT/original-node.service"

if env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" "INSTALLER_TEST_FAIL_APP_RESTART=true" \
    "INSTALLER_TEST_RESTART_FAILED=$TEST_ROOT/node-restart-failed" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated > "$TEST_ROOT/node-restart-error.log" 2>&1; then
    echo "Node update succeeded despite a failed restart." >&2
    exit 1
fi
if ! grep -Fq 'Restored the previous service unit' "$TEST_ROOT/node-restart-error.log"; then
    cat "$TEST_ROOT/node-restart-error.log" >&2
    echo "Node update did not restore the previous unit after restart failure." >&2
    exit 1
fi
cmp -s "$SERVICE_FILE" "$TEST_ROOT/original-node.service"

rm "$NVM_TOOLS/sleep"
cat > "$NVM_TOOLS/sleep" <<'SLEEP'
#!/usr/bin/env bash
exit 0
SLEEP
chmod +x "$NVM_TOOLS/sleep"
if env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" "INSTALLER_TEST_FAIL_HEALTH=true" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated > "$TEST_ROOT/node-health-error.log" 2>&1; then
    echo "Node update succeeded despite failed readiness checks." >&2
    exit 1
fi
grep -Fq 'Restored the previous service unit' "$TEST_ROOT/node-health-error.log"
cmp -s "$SERVICE_FILE" "$TEST_ROOT/original-node.service"

rm "$NVM_NODE"
run_success "$TEST_ROOT/node-update.log" env -u NODE_BIN "${NODE_UPDATE_ENV[@]}" \
    "$CURRENT_RELEASE/installer.sh" service --node-updated
sed "s|^Environment=NODE_BIN=.*|Environment=NODE_BIN=$UPDATED_NVM_NODE|" \
    "$TEST_ROOT/original-node.service" > "$TEST_ROOT/expected-node.service"
cmp -s "$SERVICE_FILE" "$TEST_ROOT/expected-node.service"
grep -Fq 'Node.js update is healthy' "$TEST_ROOT/node-update.log"
printf '%s\n' "$NVM_TEST_HOME/.nvm/versions/node/v22.14.0/bin/node" > "$NVM_TEST_HOME/.nvm/selected"

SERVICE_RELEASE="$DEPLOYMENT_ROOT/2026.6.2"
EXPECTED_SERVICE_RELEASE="$DEPLOYMENT_ROOT/2026.6.4"
ACTIVE_RELEASE_FILE="$TEST_ROOT/active-release"
LOCK_ENV=(
    "PATH=$TEST_PATH"
    "ENV_FILE=$ENV_FILE"
    "SERVICE_NAME=$SERVICE_NAME"
    "NODE_BIN=$NODE_BINARY"
    "INSTALLER_TEST_SERVICE_DIR=$SERVICE_RELEASE"
    "INSTALLER_TEST_FIXTURE=$FIXTURE"
    "INSTALLER_TEST_CURL_LOG=$CURL_LOG"
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$EXPECTED_SERVICE_RELEASE"
    "INSTALLER_TEST_ACTIVE_RELEASE=$ACTIVE_RELEASE_FILE"
)

: > "$CURL_LOG"
expect_lock_conflict "$TEST_ROOT/install-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" install
expect_lock_conflict "$TEST_ROOT/env-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" install --env
expect_lock_conflict "$TEST_ROOT/upgrade-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" upgrade 2026.6.4
expect_lock_conflict "$TEST_ROOT/cleanup-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" cleanup --yes
expect_lock_conflict "$TEST_ROOT/backup-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" backup
expect_lock_conflict "$TEST_ROOT/restore-lock.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" restore
if [ -s "$CURL_LOG" ]; then
    echo "Upgrade made network requests while the deployment lock was held." >&2
    exit 1
fi

FOREIGN_RELEASE="$TEST_ROOT/other-deployment/2026.6.3"
mkdir -p "$FOREIGN_RELEASE"
if env "${LOCK_ENV[@]}" "INSTALLER_TEST_SERVICE_DIR=$FOREIGN_RELEASE" "$CURRENT_RELEASE/installer.sh" install > "$TEST_ROOT/cross-instance.log" 2>&1; then
    cat "$TEST_ROOT/cross-instance.log" >&2
    echo "Installer replaced a service owned by another deployment." >&2
    exit 1
fi
grep -Fq "$SERVICE_NAME.service is configured for another deployment" "$TEST_ROOT/cross-instance.log"

if [ ! -d "$DEPLOYMENT_ROOT/2026.6.0" ]; then
    echo "Cleanup removed an old release while the deployment lock was held." >&2
    exit 1
fi

run_success "$TEST_ROOT/previous.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" versions --previous
grep -Fq '2026.6.1' "$TEST_ROOT/previous.log"
grep -Fq '2026.6.0' "$TEST_ROOT/previous.log"
if grep -Fq '2026.6.2' "$TEST_ROOT/previous.log" || grep -Fq '2026.6.3' "$TEST_ROOT/previous.log"; then
    echo "Previous-version listing included the service or current release." >&2
    exit 1
fi

cleanup_env_hash="$(sha256sum "$ENV_FILE")"
run_success "$TEST_ROOT/cleanup-preview.log" flock -n "$LOCK_FILE" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" cleanup --keep=1 --dry-run
grep -Fq "$DEPLOYMENT_ROOT/2026.6.0" "$TEST_ROOT/cleanup-preview.log"
[ -d "$DEPLOYMENT_ROOT/2026.6.0" ]
[ "$(sha256sum "$ENV_FILE")" = "$cleanup_env_hash" ]
if printf 'y\n' | env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" cleanup --non-interactive > "$TEST_ROOT/cleanup-no-input.log" 2>&1; then
    echo "Non-interactive cleanup accepted a prompt." >&2
    exit 1
fi
grep -Fq 'pass --yes' "$TEST_ROOT/cleanup-no-input.log"
[ -d "$DEPLOYMENT_ROOT/2026.6.0" ]
run_success "$TEST_ROOT/cleanup.log" env "${LOCK_ENV[@]}" "$CURRENT_RELEASE/installer.sh" cleanup --keep 1 --yes --non-interactive
for version in 2026.6.1 2026.6.2 2026.6.3 2026.6.5; do
    if [ ! -d "$DEPLOYMENT_ROOT/$version" ]; then
        echo "Cleanup removed a release that should have been retained: $version" >&2
        exit 1
    fi
done
if [ -e "$DEPLOYMENT_ROOT/2026.6.0" ]; then
    echo "Cleanup did not remove the unretained previous release." >&2
    exit 1
fi

ARCHIVE_NAME="forum-2026.6.4-linux-x64.tar.gz"
PACKAGE_ROOT="$TEST_ROOT/package/forum/2026.6.4"
create_release "$PACKAGE_ROOT"
create_archive "$TEST_ROOT/package" forum
printf '{"tag_name":"v2026.6.4","draft":false,"prerelease":false,"assets":[{"name":"%s","state":"uploaded"},{"name":"%s.sha256","state":"uploaded"}]}\n' \
    "$ARCHIVE_NAME" "$ARCHIVE_NAME" > "$FIXTURE/release.json"

printf '%064d  %s\n' 0 "$ARCHIVE_NAME" > "$FIXTURE/$ARCHIVE_NAME.sha256"
expect_upgrade_rejection "$TEST_ROOT/bad-checksum.log" "Release checksum verification failed for $ARCHIVE_NAME."
create_archive "$TEST_ROOT/package" forum

UNEXPECTED_PACKAGE="$TEST_ROOT/unexpected-package"
mkdir -p "$UNEXPECTED_PACKAGE/forum/2026.6.4" "$UNEXPECTED_PACKAGE/unexpected"
create_release "$UNEXPECTED_PACKAGE/forum/2026.6.4"
printf 'unexpected\n' > "$UNEXPECTED_PACKAGE/unexpected/file"
create_archive "$UNEXPECTED_PACKAGE" forum unexpected
expect_upgrade_rejection "$TEST_ROOT/unexpected-path.log" "Release archive contains an unexpected path:"

MISSING_PACKAGE="$TEST_ROOT/missing-package"
mkdir -p "$MISSING_PACKAGE/forum/2026.6.4"
create_archive "$MISSING_PACKAGE" forum
expect_upgrade_rejection "$TEST_ROOT/missing-entrypoint.log" "Release archive is missing its installer or server entrypoint."

create_archive "$TEST_ROOT/package" forum
printf '\nSERVICE_NAME=%s\n' "$SERVICE_NAME" >> "$ENV_FILE"
SAVED_NAME_ENV=()
for setting in "${LOCK_ENV[@]}"; do
    case "$setting" in SERVICE_NAME=*|NODE_BIN=*|PATH=*) ;; *) SAVED_NAME_ENV+=("$setting") ;; esac
done
chmod 666 "$SERVICE_FILE"
if env -u SERVICE_NAME -u NODE_BIN -u SUDO_USER \
    "PATH=$NVM_PATH" "${SAVED_NAME_ENV[@]}" "$CURRENT_RELEASE/installer.sh" upgrade 2026.6.4 > "$TEST_ROOT/unsafe-unit.log" 2>&1; then
    echo "Upgrade reused Node.js from an unsafe systemd unit." >&2
    exit 1
fi
grep -Fq 'Cannot reuse Node.js from an unsafe systemd unit' "$TEST_ROOT/unsafe-unit.log"
grep -Fq 'Node.js is required' "$TEST_ROOT/unsafe-unit.log"
chmod 644 "$SERVICE_FILE"
run_success "$TEST_ROOT/upgrade.log" env -u SERVICE_NAME -u NODE_BIN -u SUDO_USER \
    "PATH=$NVM_PATH" "${SAVED_NAME_ENV[@]}" "$CURRENT_RELEASE/installer.sh" upgrade 2026.6.4 --non-interactive
if [ ! -x "$DEPLOYMENT_ROOT/2026.6.4/installer.sh" ]; then
    echo "Upgrade did not install the selected release." >&2
    exit 1
fi
grep -Fq 'Upgrade to 2026.6.4 is healthy' "$TEST_ROOT/upgrade.log"
grep -Fxq "Environment=NODE_BIN=$UPDATED_NVM_NODE" "$SERVICE_FILE"

SECOND_DEPLOYMENT_ROOT="$TEST_ROOT/forum-isolated-$$"
SECOND_SERVICE_NAME="$(basename "$SECOND_DEPLOYMENT_ROOT")"
SECOND_SERVICE_FILE="/etc/systemd/system/$SECOND_SERVICE_NAME.service"
SECOND_RELEASE="$SECOND_DEPLOYMENT_ROOT/2026.6.3"
SECOND_ENV_FILE="$TEST_ROOT/isolated.env"
SECOND_ACTIVE_RELEASE="$TEST_ROOT/isolated-active-release"
mkdir -p "$SECOND_RELEASE"
create_release "$SECOND_RELEASE"
sed \
    -e 's/^PORT=8001$/PORT=8002/' \
    -e "s|^NUXT_DATA_PATH=.*|NUXT_DATA_PATH=$TEST_ROOT/isolated-data|" \
    -e 's/^NUXT_SURREAL_INFO_NAMESPACE=.*/NUXT_SURREAL_INFO_NAMESPACE=installer_test_isolated/' \
    -e 's/^NUXT_SURREAL_INFO_DATABASE=.*/NUXT_SURREAL_INFO_DATABASE=installer_test_isolated/' \
    "$ENV_FILE" > "$SECOND_ENV_FILE"
if [ -e "$SECOND_SERVICE_FILE" ] || [ -L "$SECOND_SERVICE_FILE" ]; then
    echo "Refusing to overwrite an existing second-instance test service: $SECOND_SERVICE_FILE" >&2
    exit 1
fi
SECOND_SERVICE_FILE_CREATED=true
run_success "$TEST_ROOT/isolated-install.log" env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "NODE_BIN=$NODE_BINARY" \
    "INSTALLER_TEST_SERVICE_DIR=" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_ACTIVE_RELEASE=$SECOND_ACTIVE_RELEASE" \
    "$SECOND_RELEASE/installer.sh" install --service-name "$SECOND_SERVICE_NAME"
grep -Fxq 'ClassicForum is starting.' "$TEST_ROOT/isolated-install.log"
grep -Fxq "SERVICE_NAME=$SECOND_SERVICE_NAME" "$SECOND_ENV_FILE"
grep -Fxq "WorkingDirectory=$SECOND_RELEASE" "$SECOND_SERVICE_FILE"
if [ "$(cat "$ACTIVE_RELEASE_FILE")" != "$EXPECTED_SERVICE_RELEASE" ]; then
    echo "Installing the second instance changed the first instance's active release." >&2
    exit 1
fi
if env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "NODE_BIN=$NODE_BINARY" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_ACTIVE_RELEASE=$SECOND_ACTIVE_RELEASE" \
    "INSTALLER_TEST_FAIL_ENABLE=true" \
    "$SECOND_RELEASE/installer.sh" install --service-name "$SECOND_SERVICE_NAME" > "$TEST_ROOT/isolated-install-failure.log" 2>&1; then
    cat "$TEST_ROOT/isolated-install-failure.log" >&2
    echo "Expected installation to report a systemd start failure." >&2
    exit 1
fi
grep -Fq 'Failed to install and start' "$TEST_ROOT/isolated-install-failure.log"
grep -Fq 'Mock application startup output' "$TEST_ROOT/isolated-install-failure.log"
if grep -Fq 'Open in your browser:' "$TEST_ROOT/isolated-install-failure.log"; then
    echo "Failed installation reported a running site." >&2
    exit 1
fi
if env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "NODE_BIN=$NODE_BINARY" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_ACTIVE_RELEASE=$SECOND_ACTIVE_RELEASE" \
    "INSTALLER_TEST_FAIL_ENABLE=true" \
    "$SECOND_RELEASE/installer.sh" install --debug --service-name "$SECOND_SERVICE_NAME" > "$TEST_ROOT/debug-install-failure.log" 2>&1; then
    echo "Debug installation did not report a systemd start failure." >&2
    exit 1
fi
grep -Fq 'Failed to install and start' "$TEST_ROOT/debug-install-failure.log"
grep -Fq 'Mock application startup output' "$TEST_ROOT/debug-install-failure.log"
if grep -Fq 'Open in your browser:' "$TEST_ROOT/debug-install-failure.log"; then
    echo "Failed debug installation reported a running site." >&2
    exit 1
fi

run_success "$TEST_ROOT/saved-service.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$SECOND_ENV_FILE" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" service status
grep -Fq "Service status: $SECOND_SERVICE_NAME" "$TEST_ROOT/saved-service.log"
run_success "$TEST_ROOT/override-service.log" env -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$SECOND_ENV_FILE" "SERVICE_NAME=environment-override" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "$SECOND_RELEASE/installer.sh" service status
grep -Fq 'Service status: environment-override' "$TEST_ROOT/override-service.log"
grep -Fxq "SERVICE_NAME=$SECOND_SERVICE_NAME" "$SECOND_ENV_FILE"

NAMED_ENV="$TEST_ROOT/named-service.env"
cp "$SECOND_ENV_FILE" "$NAMED_ENV"
chmod 600 "$NAMED_ENV"
ln -s "$NAMED_ENV" "$TEST_ROOT/named-service-link.env"
run_success "$TEST_ROOT/change-service.log" env -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/named-service-link.env" "SERVICE_NAME=chosen-name" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "$SECOND_RELEASE/installer.sh" service status
grep -Fq 'Service status: chosen-name' "$TEST_ROOT/change-service.log"
grep -Fxq "SERVICE_NAME=$SECOND_SERVICE_NAME" "$NAMED_ENV"
[ -L "$TEST_ROOT/named-service-link.env" ]
[ "$(stat -c '%a' "$NAMED_ENV")" = 600 ]
run_success "$TEST_ROOT/changed-service.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$NAMED_ENV" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" service status
grep -Fq "Service status: $SECOND_SERVICE_NAME" "$TEST_ROOT/changed-service.log"

LEGACY_ENV="$TEST_ROOT/legacy.env"
sed '/^SERVICE_NAME=/d' "$SECOND_ENV_FILE" > "$LEGACY_ENV"
run_success "$TEST_ROOT/legacy-service.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$LEGACY_ENV" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" service status
grep -Fq "Service status: $SECOND_SERVICE_NAME" "$TEST_ROOT/legacy-service.log"
run_success "$TEST_ROOT/save-legacy.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$LEGACY_ENV" "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" service status
if grep -q '^SERVICE_NAME=' "$LEGACY_ENV"; then
    echo "Service inspection saved a temporary service name." >&2
    exit 1
fi

SECOND_PROXY_CONFIG="$SECOND_DEPLOYMENT_ROOT/nginx/$SECOND_SERVICE_NAME.conf"
run_success "$TEST_ROOT/proxy-setup.log" env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "$SECOND_RELEASE/installer.sh" \
    proxy setup --server-name isolated.example.test --generate-only --ipv6
grep -Fq 'server_name isolated.example.test;' "$SECOND_PROXY_CONFIG"
grep -Fxq '    listen [::]:80;' "$SECOND_PROXY_CONFIG"
grep -Fq 'proxy_pass http://127.0.0.1:8002;' "$SECOND_PROXY_CONFIG"
grep -Fq 'proxy_set_header X-Forwarded-For $remote_addr;' "$SECOND_PROXY_CONFIG"

if env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "$SECOND_RELEASE/installer.sh" \
    proxy setup --server-name replacement.example.test --generate-only > "$TEST_ROOT/proxy-overwrite.log" 2>&1; then
    cat "$TEST_ROOT/proxy-overwrite.log" >&2
    echo "Proxy setup overwrote an existing per-instance config." >&2
    exit 1
fi
grep -Fxq "SERVICE_NAME=$SECOND_SERVICE_NAME" "$SECOND_ENV_FILE"
grep -Fq 'refusing to overwrite' "$TEST_ROOT/proxy-overwrite.log"
grep -Fq 'server_name isolated.example.test;' "$SECOND_PROXY_CONFIG"

if env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "$SECOND_RELEASE/installer.sh" \
    proxy setup --server-name 'isolated.example.test; return 301 /;' --generate-only > "$TEST_ROOT/proxy-invalid-name.log" 2>&1; then
    cat "$TEST_ROOT/proxy-invalid-name.log" >&2
    echo "Proxy setup accepted an unsafe server name." >&2
    exit 1
fi
grep -Fq 'Server name must be a DNS hostname' "$TEST_ROOT/proxy-invalid-name.log"
grep -Fxq "SERVICE_NAME=$SECOND_SERVICE_NAME" "$SECOND_ENV_FILE"

if env "PATH=$TEST_PATH" "ENV_FILE=$SECOND_ENV_FILE" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name 192.0.2.999 --generate-only > "$TEST_ROOT/proxy-invalid-ip.log" 2>&1; then
    echo "Proxy setup accepted an invalid IPv4 address." >&2
    exit 1
fi
grep -Fq 'Enter a valid IPv4 address' "$TEST_ROOT/proxy-invalid-ip.log"

if env \
    "PATH=$TEST_PATH" \
    "ENV_FILE=$SECOND_ENV_FILE" \
    "NODE_BIN=$NODE_BINARY" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$SECOND_RELEASE" \
    "INSTALLER_TEST_ACTIVE_RELEASE=$SECOND_ACTIVE_RELEASE" \
    "INSTALLER_TEST_BUSY_PORT=8002" \
    "$SECOND_RELEASE/installer.sh" install --service-name "$SECOND_SERVICE_NAME" > "$TEST_ROOT/port-conflict.log" 2>&1; then
    cat "$TEST_ROOT/port-conflict.log" >&2
    echo "Installer accepted a port already used by another process." >&2
    exit 1
fi
grep -Fq 'PORT 8002 is already in use' "$TEST_ROOT/port-conflict.log"

NGINX_ROOT="$TEST_ROOT/nginx"
CERTBOT_ROOT="$TEST_ROOT/letsencrypt"
PROXY_ENV="$TEST_ROOT/proxy-managed.env"
CERT_FILE="$TEST_ROOT/site-cert.pem"
KEY_FILE="$TEST_ROOT/site-key.pem"
CERT_LINK="$TEST_ROOT/current-cert.pem"
KEY_LINK="$TEST_ROOT/current-key.pem"
SYSTEMCTL_LOG="$TEST_ROOT/nginx-systemctl.log"
NGINX_LOG="$TEST_ROOT/nginx-validation.log"
mkdir -p "$NGINX_ROOT/sites-available" "$NGINX_ROOT/sites-enabled"
printf 'events {}\n' > "$NGINX_ROOT/nginx.conf"
printf 'test certificate\n' > "$CERT_FILE"
printf 'test key\n' > "$KEY_FILE"
ln -s "$CERT_FILE" "$CERT_LINK"
ln -s "$KEY_FILE" "$KEY_LINK"

IP_ROOT="$TEST_ROOT/ip-proxy-$$"
IP_RELEASE="$IP_ROOT/2026.6.3"
IP_NAME="ip-proxy-$$"
create_release "$IP_RELEASE"
sed 's/^NUXT_TRUSTED_PROXIES=.*/NUXT_TRUSTED_PROXIES=10.1.0.0\/16/' "$REPO_ROOT/scripts/release.env" > "$IP_ROOT/.env"
if ! env -u INSTANCE_NAME "SERVICE_NAME=$IP_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "INSTALLER_TEST_SERVICE_DIR=$IP_RELEASE" \
    "INSTALLER_TEST_SERVICE_ACTIVE=true" "INSTALLER_TEST_SYSTEMCTL_LOG=$SYSTEMCTL_LOG" \
    "$IP_RELEASE/installer.sh" proxy setup --tls http --server-name=192.0.2.10 --non-interactive > "$TEST_ROOT/proxy-ip.log" 2>&1; then
    cat "$TEST_ROOT/proxy-ip.log" >&2
    echo "Expected HTTP setup using an IPv4 address to succeed." >&2
    exit 1
fi
grep -Fq 'HTTP is unencrypted' "$TEST_ROOT/proxy-ip.log"
grep -Fq 'server_name 192.0.2.10;' "$IP_ROOT/nginx/$IP_NAME.conf"
grep -Fq 'listen 80;' "$IP_ROOT/nginx/$IP_NAME.conf"
if grep -Fq 'listen [::]' "$IP_ROOT/nginx/$IP_NAME.conf"; then
    echo "IPv4-only proxy setup enabled IPv6 without an opt-in." >&2
    exit 1
fi
grep -Fxq 'NUXT_PUBLIC_BASE_URL="http://192.0.2.10"' "$IP_ROOT/.env"
grep -Fxq 'NUXT_TRUSTED_PROXIES="10.1.0.0/16,127.0.0.1"' "$IP_ROOT/.env"
grep -Fxq "restart $IP_NAME" "$SYSTEMCTL_LOG"
[ -L "$NGINX_ROOT/sites-enabled/classicforum-$IP_NAME.conf" ]

if ! env -u INSTANCE_NAME "SERVICE_NAME=$IP_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "INSTALLER_TEST_SERVICE_DIR=$IP_RELEASE" \
    "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "$IP_RELEASE/installer.sh" proxy setup --private-key "$KEY_FILE" --tls=existing --server-name later.example.test \
    --certificate="$CERT_FILE" --non-interactive > "$TEST_ROOT/proxy-ip-to-tls.log" 2>&1; then
    cat "$TEST_ROOT/proxy-ip-to-tls.log" >&2
    echo "Expected the IP test site to be upgradeable to HTTPS." >&2
    exit 1
fi
grep -Fq 'server_name later.example.test;' "$IP_ROOT/nginx/$IP_NAME.conf"
grep -Fq 'listen 443 ssl;' "$IP_ROOT/nginx/$IP_NAME.conf"
grep -Fxq 'NUXT_PUBLIC_BASE_URL="https://later.example.test"' "$IP_ROOT/.env"
grep -Fxq 'NUXT_TRUSTED_PROXIES="10.1.0.0/16,127.0.0.1"' "$IP_ROOT/.env"

cp "$IP_ROOT/.env" "$TEST_ROOT/http-hostname-original.env"
if ! printf '%s\n' 3 | env -u INSTANCE_NAME "SERVICE_NAME=$IP_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "$IP_RELEASE/installer.sh" proxy setup --server-name later.example.test > "$TEST_ROOT/proxy-http-hostname.log" 2>&1; then
    cat "$TEST_ROOT/proxy-http-hostname.log" >&2
    echo "Expected HTTP setup using a hostname to succeed." >&2
    exit 1
fi
cmp "$IP_ROOT/.env" "$TEST_ROOT/http-hostname-original.env"
grep -Fq 'HTTP-only setup does not change the app URL or trusted proxies' "$TEST_ROOT/proxy-http-hostname.log"

cp "$SECOND_ENV_FILE" "$PROXY_ENV"
printf '\nNUXT_TRUSTED_PROXIES=10.1.0.0/16\n' >> "$PROXY_ENV"
ln -s "$SECOND_PROXY_CONFIG" "$NGINX_ROOT/sites-available/legacy-site"
ln -s "$NGINX_ROOT/sites-available/legacy-site" "$NGINX_ROOT/sites-enabled/legacy-site"
run_success "$TEST_ROOT/proxy-manual-acme-http.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "INSTALLER_TEST_CERTBOT_LOG=$TEST_ROOT/proxy-manual-acme-certbot.log" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name isolated.example.test --ipv6 \
    --tls http --serve-acme --non-interactive
grep -Fxq '    listen [::]:80;' "$SECOND_PROXY_CONFIG"
grep -Fq "root \"$SECOND_DEPLOYMENT_ROOT/nginx/acme\";" "$SECOND_PROXY_CONFIG"
[ -d "$SECOND_DEPLOYMENT_ROOT/nginx/acme/.well-known/acme-challenge" ]

if ! printf '%s\n' 2 "$CERT_LINK" "$KEY_LINK" | env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_SYSTEMCTL_LOG=$SYSTEMCTL_LOG" "INSTALLER_TEST_NGINX_LOG=$NGINX_LOG" \
    "INSTALLER_TEST_CERTBOT_LOG=$TEST_ROOT/proxy-manual-acme-certbot.log" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name isolated.example.test --ipv6 --serve-acme > "$TEST_ROOT/proxy-managed.log" 2>&1; then
    cat "$TEST_ROOT/proxy-managed.log" >&2
    echo "Expected existing generated site to be adopted." >&2
    exit 1
fi
grep -Fq 'listen 443 ssl;' "$SECOND_PROXY_CONFIG"
grep -Fxq '    listen [::]:443 ssl;' "$SECOND_PROXY_CONFIG"
grep -Fq "ssl_certificate \"$CERT_LINK\";" "$SECOND_PROXY_CONFIG"
grep -Fq "ssl_certificate_key \"$KEY_LINK\";" "$SECOND_PROXY_CONFIG"
sed -n '1,/^}/p' "$SECOND_PROXY_CONFIG" > "$TEST_ROOT/proxy-manual-acme-redirect.conf"
grep -Fxq '    listen [::]:80;' "$TEST_ROOT/proxy-manual-acme-redirect.conf"
grep -Fq "root \"$SECOND_DEPLOYMENT_ROOT/nginx/acme\";" "$TEST_ROOT/proxy-manual-acme-redirect.conf"
grep -Fq 'return 301 https://$host$request_uri;' "$TEST_ROOT/proxy-manual-acme-redirect.conf"
[ ! -e "$TEST_ROOT/proxy-manual-acme-certbot.log" ]
grep -Fxq 'NUXT_PUBLIC_BASE_URL="https://isolated.example.test"' "$PROXY_ENV"
grep -Fxq 'NUXT_TRUSTED_PROXIES="10.1.0.0/16,127.0.0.1"' "$PROXY_ENV"
grep -Fxq "restart $SECOND_SERVICE_NAME" "$SYSTEMCTL_LOG"
grep -Fxq 'reload nginx' "$SYSTEMCTL_LOG"
[ "$(readlink "$NGINX_ROOT/sites-available/legacy-site")" = "$SECOND_PROXY_CONFIG" ]
[ "$(readlink "$NGINX_ROOT/sites-enabled/legacy-site")" = "$NGINX_ROOT/sites-available/legacy-site" ]
[ -f "$SECOND_PROXY_CONFIG.sha256" ]

if ! printf '%s\n' 2 "$CERT_FILE" "$KEY_FILE" | env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_NGINX_CONFLICT=isolated.example.test.other" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name isolated.example.test > "$TEST_ROOT/proxy-repeat.log" 2>&1; then
    cat "$TEST_ROOT/proxy-repeat.log" >&2
    echo "Expected an unchanged managed site to be reusable." >&2
    exit 1
fi
grep -Fq 'conflicting server name "isolated.example.test.other"' "$TEST_ROOT/proxy-repeat.log"
grep -Fxq '    listen [::]:443 ssl;' "$SECOND_PROXY_CONFIG"
sed -n '1,/^}/p' "$SECOND_PROXY_CONFIG" > "$TEST_ROOT/proxy-repeat-redirect.conf"
grep -Fxq '    listen [::]:80;' "$TEST_ROOT/proxy-repeat-redirect.conf"
grep -Fq "root \"$SECOND_DEPLOYMENT_ROOT/nginx/acme\";" "$TEST_ROOT/proxy-repeat-redirect.conf"

cp "$SECOND_PROXY_CONFIG" "$TEST_ROOT/proxy-before-conflict.conf"
cp "$SECOND_PROXY_CONFIG.sha256" "$TEST_ROOT/proxy-before-conflict.sha256"
if env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "INSTALLER_TEST_NGINX_CONFLICT=isolated.example.test" \
    "INSTALLER_TEST_SYSTEMCTL_LOG=$TEST_ROOT/proxy-conflict-systemctl.log" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name Isolated.example.test \
    --tls http --no-ipv6 --no-serve-acme --non-interactive > "$TEST_ROOT/proxy-conflict.log" 2>&1; then
    echo "Proxy setup accepted a conflicting hostname warning." >&2
    exit 1
fi
grep -Fq 'conflicting server name "isolated.example.test" on 0.0.0.0:80, ignored' "$TEST_ROOT/proxy-conflict.log"
grep -Fq 'Run nginx -T' "$TEST_ROOT/proxy-conflict.log"
cmp "$SECOND_PROXY_CONFIG" "$TEST_ROOT/proxy-before-conflict.conf"
cmp "$SECOND_PROXY_CONFIG.sha256" "$TEST_ROOT/proxy-before-conflict.sha256"
[ ! -e "$TEST_ROOT/proxy-conflict-systemctl.log" ]

run_success "$TEST_ROOT/proxy-disable-options.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name isolated.example.test \
    --tls existing --certificate "$CERT_FILE" --private-key "$KEY_FILE" --no-ipv6 --no-serve-acme --non-interactive
if grep -Fq -e 'listen [::]' -e '/.well-known/acme-challenge/' "$SECOND_PROXY_CONFIG"; then
    echo "Proxy setup retained IPv6 or ACME after it was explicitly disabled." >&2
    exit 1
fi

cp "$PROXY_ENV" "$TEST_ROOT/proxy-original.env"
printf '# operator customization\n' >> "$SECOND_PROXY_CONFIG"
if printf '%s\n' 2 "$CERT_FILE" "$KEY_FILE" | env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$PROXY_ENV" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "$SECOND_RELEASE/installer.sh" proxy setup --server-name isolated.example.test > "$TEST_ROOT/proxy-modified.log" 2>&1; then
    echo "Proxy setup replaced an operator-modified site." >&2
    exit 1
fi
grep -Fq 'Nginx config was modified' "$TEST_ROOT/proxy-modified.log"
grep -Fxq '# operator customization' "$SECOND_PROXY_CONFIG"
cmp "$PROXY_ENV" "$TEST_ROOT/proxy-original.env"

FAIL_PROXY_ROOT="$TEST_ROOT/failing-proxy-$$"
FAIL_PROXY_RELEASE="$FAIL_PROXY_ROOT/2026.6.3"
FAIL_PROXY_NAME="failing-proxy-$$"
create_release "$FAIL_PROXY_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$FAIL_PROXY_ROOT/.env"
cp "$FAIL_PROXY_ROOT/.env" "$TEST_ROOT/failing-proxy-original.env"
if printf '%s\n' 3 | env -u INSTANCE_NAME "SERVICE_NAME=$FAIL_PROXY_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "INSTALLER_TEST_FAIL_NGINX=true" \
    "$FAIL_PROXY_RELEASE/installer.sh" proxy setup --server-name failure.example.test > "$TEST_ROOT/proxy-validation-failure.log" 2>&1; then
    echo "Proxy setup accepted an invalid Nginx configuration." >&2
    exit 1
fi
grep -Fq 'Nginx configuration validation failed' "$TEST_ROOT/proxy-validation-failure.log"
[ ! -e "$FAIL_PROXY_ROOT/nginx/$FAIL_PROXY_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-available/classicforum-$FAIL_PROXY_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-enabled/classicforum-$FAIL_PROXY_NAME.conf" ]
cmp "$FAIL_PROXY_ROOT/.env" "$TEST_ROOT/failing-proxy-original.env"

ACME_ROOT="$TEST_ROOT/acme-proxy-$$"
ACME_RELEASE="$ACME_ROOT/2026.6.3"
ACME_NAME="acme-proxy-$$"
create_release "$ACME_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$ACME_ROOT/.env"
if ! printf '%s\n' 1 y | env -u INSTANCE_NAME "SERVICE_NAME=$ACME_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "INSTALLER_TEST_SERVICE_DIR=$ACME_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_SYSTEMCTL_LOG=$SYSTEMCTL_LOG" "INSTALLER_TEST_CERTBOT_LOG=$TEST_ROOT/certbot.log" \
    "INSTALLER_TEST_CERTBOT_SITE=$ACME_ROOT/nginx/$ACME_NAME.conf" \
    "$ACME_RELEASE/installer.sh" proxy setup --server-name acme.example.test --ipv6 > "$TEST_ROOT/proxy-acme.log" 2>&1; then
    cat "$TEST_ROOT/proxy-acme.log" >&2
    echo "Expected Certbot proxy setup to succeed." >&2
    exit 1
fi
grep -Fq -- "--webroot -w $ACME_ROOT/nginx/acme" "$TEST_ROOT/certbot.log"
grep -Fxq '    listen [::]:80;' "$TEST_ROOT/certbot.log.site"
grep -Fq "root \"$ACME_ROOT/nginx/acme\";" "$TEST_ROOT/certbot.log.site"
grep -Fq -- '--deploy-hook systemctl reload nginx' "$TEST_ROOT/certbot.log"
grep -Fxq 'enable --now certbot.timer' "$SYSTEMCTL_LOG"
grep -Fq 'listen 443 ssl;' "$ACME_ROOT/nginx/$ACME_NAME.conf"
grep -Fxq '    listen [::]:80;' "$ACME_ROOT/nginx/$ACME_NAME.conf"
grep -Fxq '    listen [::]:443 ssl;' "$ACME_ROOT/nginx/$ACME_NAME.conf"
grep -Fq "root \"$ACME_ROOT/nginx/acme\";" "$ACME_ROOT/nginx/$ACME_NAME.conf"
grep -Fxq 'NUXT_PUBLIC_BASE_URL="https://acme.example.test"' "$ACME_ROOT/.env"
grep -Fxq 'NUXT_TRUSTED_PROXIES="127.0.0.1"' "$ACME_ROOT/.env"
[ -L "$NGINX_ROOT/sites-enabled/classicforum-$ACME_NAME.conf" ]

AUTO_ACME_ROOT="$TEST_ROOT/auto-acme-$$"
AUTO_ACME_RELEASE="$AUTO_ACME_ROOT/2026.6.3"
AUTO_ACME_NAME="auto-acme-$$"
create_release "$AUTO_ACME_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$AUTO_ACME_ROOT/.env"
if env -u INSTANCE_NAME "SERVICE_NAME=$AUTO_ACME_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "INSTALLER_TEST_CERTBOT_LOG=$TEST_ROOT/auto-certbot.log" \
    "$AUTO_ACME_RELEASE/installer.sh" proxy setup --tls letsencrypt --server-name auto.example.test \
    --email admin@example.test --renewal-timer=no --non-interactive > "$TEST_ROOT/proxy-auto-missing-consent.log" 2>&1; then
    echo "Unattended Certbot accepted missing terms consent." >&2
    exit 1
fi
grep -Fq 'Specify both --email and --agree-tos' "$TEST_ROOT/proxy-auto-missing-consent.log"
[ ! -e "$AUTO_ACME_ROOT/nginx" ] && [ ! -e "$TEST_ROOT/auto-certbot.log" ]
run_success "$TEST_ROOT/proxy-auto-acme.log" env -u INSTANCE_NAME "SERVICE_NAME=$AUTO_ACME_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "INSTALLER_TEST_SERVICE_DIR=$AUTO_ACME_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_CERTBOT_LOG=$TEST_ROOT/auto-certbot.log" "INSTALLER_TEST_SYSTEMCTL_LOG=$TEST_ROOT/auto-systemctl.log" \
    "$AUTO_ACME_RELEASE/installer.sh" proxy setup --renewal-timer=no --agree-tos --email=admin@example.test \
    --server-name=auto.example.test --tls=letsencrypt --non-interactive
grep -Fq -- '--non-interactive --email admin@example.test --agree-tos' "$TEST_ROOT/auto-certbot.log"
grep -Fq 'listen 443 ssl;' "$AUTO_ACME_ROOT/nginx/$AUTO_ACME_NAME.conf"
if grep -Fxq 'enable --now certbot.timer' "$TEST_ROOT/auto-systemctl.log"; then
    echo "Unattended proxy setup enabled the timer despite an explicit no." >&2
    exit 1
fi

ACME_UNSAFE_ROOT="$TEST_ROOT/acme-unsafe-$$"
ACME_UNSAFE_RELEASE="$ACME_UNSAFE_ROOT/2026.6.3"
ACME_UNSAFE_NAME="acme-unsafe-$$"
create_release "$ACME_UNSAFE_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$ACME_UNSAFE_ROOT/.env"
mkdir -p "$ACME_UNSAFE_ROOT/nginx/acme" "$TEST_ROOT/acme-unrelated"
ln -s "$TEST_ROOT/acme-unrelated" "$ACME_UNSAFE_ROOT/nginx/acme/.well-known"
if printf '%s\n' 1 n | env -u INSTANCE_NAME "SERVICE_NAME=$ACME_UNSAFE_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "$ACME_UNSAFE_RELEASE/installer.sh" proxy setup --server-name unsafe.example.test > "$TEST_ROOT/proxy-acme-unsafe.log" 2>&1; then
    echo "Proxy setup accepted a symlinked ACME challenge directory." >&2
    exit 1
fi
grep -Fq 'Refusing an unsafe ACME webroot path' "$TEST_ROOT/proxy-acme-unsafe.log"
[ -L "$ACME_UNSAFE_ROOT/nginx/acme/.well-known" ]
[ ! -e "$ACME_UNSAFE_ROOT/nginx/$ACME_UNSAFE_NAME.conf" ]

ACME_FAIL_ROOT="$TEST_ROOT/acme-failure-$$"
ACME_FAIL_RELEASE="$ACME_FAIL_ROOT/2026.6.3"
ACME_FAIL_NAME="acme-failure-$$"
create_release "$ACME_FAIL_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$ACME_FAIL_ROOT/.env"
cp "$ACME_FAIL_ROOT/.env" "$TEST_ROOT/acme-failure-original.env"
if printf '%s\n' 1 n | env -u INSTANCE_NAME "SERVICE_NAME=$ACME_FAIL_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "INSTALLER_TEST_SERVICE_DIR=$ACME_FAIL_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_SYSTEMCTL_LOG=$SYSTEMCTL_LOG" "INSTALLER_TEST_FAIL_CERTBOT=true" \
    "$ACME_FAIL_RELEASE/installer.sh" proxy setup --server-name acme-failure.example.test > "$TEST_ROOT/proxy-acme-failure.log" 2>&1; then
    echo "Proxy setup accepted a failed certificate issuance." >&2
    exit 1
fi
grep -Fq 'Certbot certificate issuance failed' "$TEST_ROOT/proxy-acme-failure.log"
[ ! -e "$ACME_FAIL_ROOT/nginx/$ACME_FAIL_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-enabled/classicforum-$ACME_FAIL_NAME.conf" ]
cmp "$ACME_FAIL_ROOT/.env" "$TEST_ROOT/acme-failure-original.env"

if env -u INSTANCE_NAME "SERVICE_NAME=$ACME_FAIL_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "CERTBOT_CONFIG_DIR=$CERTBOT_ROOT" \
    "INSTALLER_TEST_NGINX_CONFLICT=acme-failure.example.test" \
    "INSTALLER_TEST_NGINX_TLS_SITE=$ACME_FAIL_ROOT/nginx/$ACME_FAIL_NAME.conf" \
    "$ACME_FAIL_RELEASE/installer.sh" proxy setup --server-name acme-failure.example.test --ipv6 \
    --tls letsencrypt --email admin@example.test --agree-tos --renewal-timer no --non-interactive \
    > "$TEST_ROOT/proxy-acme-tls-conflict.log" 2>&1; then
    echo "Proxy setup accepted a conflicting hostname in the final TLS config." >&2
    exit 1
fi
grep -Fq 'conflicting server name "acme-failure.example.test" on [::]:443, ignored' "$TEST_ROOT/proxy-acme-tls-conflict.log"
grep -Fq 'Nginx TLS validation or reload failed' "$TEST_ROOT/proxy-acme-tls-conflict.log"
[ ! -e "$ACME_FAIL_ROOT/nginx/$ACME_FAIL_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-enabled/classicforum-$ACME_FAIL_NAME.conf" ]
cmp "$ACME_FAIL_ROOT/.env" "$TEST_ROOT/acme-failure-original.env"

RESTART_ROOT="$TEST_ROOT/restart-failure-$$"
RESTART_RELEASE="$RESTART_ROOT/2026.6.3"
RESTART_NAME="restart-failure-$$"
create_release "$RESTART_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$RESTART_ROOT/.env"
cp "$RESTART_ROOT/.env" "$TEST_ROOT/restart-original.env"
if printf '%s\n' 2 "$CERT_FILE" "$KEY_FILE" | env -u INSTANCE_NAME "SERVICE_NAME=$RESTART_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "INSTALLER_TEST_SERVICE_DIR=$RESTART_RELEASE" \
    "INSTALLER_TEST_SERVICE_ACTIVE=true" "INSTALLER_TEST_SYSTEMCTL_LOG=$SYSTEMCTL_LOG" \
    "INSTALLER_TEST_FAIL_APP_RESTART=true" "INSTALLER_TEST_RESTART_FAILED=$TEST_ROOT/restart-failed" \
    "$RESTART_RELEASE/installer.sh" proxy setup --server-name restart.example.test > "$TEST_ROOT/proxy-restart-failure.log" 2>&1; then
    echo "Proxy setup accepted a failed app restart." >&2
    exit 1
fi
grep -Fq 'Could not restart' "$TEST_ROOT/proxy-restart-failure.log"
cmp "$RESTART_ROOT/.env" "$TEST_ROOT/restart-original.env"
[ ! -e "$RESTART_ROOT/nginx/$RESTART_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-enabled/classicforum-$RESTART_NAME.conf" ]

IP_FAIL_ROOT="$TEST_ROOT/ip-restart-failure-$$"
IP_FAIL_RELEASE="$IP_FAIL_ROOT/2026.6.3"
IP_FAIL_NAME="ip-restart-failure-$$"
create_release "$IP_FAIL_RELEASE"
cp "$REPO_ROOT/scripts/release.env" "$IP_FAIL_ROOT/.env"
cp "$IP_FAIL_ROOT/.env" "$TEST_ROOT/ip-restart-original.env"
if printf '%s\n' 3 | env -u INSTANCE_NAME "SERVICE_NAME=$IP_FAIL_NAME" \
    "PATH=$TEST_PATH" "NGINX_CONFIG_DIR=$NGINX_ROOT" "INSTALLER_TEST_SERVICE_DIR=$IP_FAIL_RELEASE" \
    "INSTALLER_TEST_SERVICE_ACTIVE=true" "INSTALLER_TEST_FAIL_APP_RESTART=true" \
    "INSTALLER_TEST_RESTART_FAILED=$TEST_ROOT/ip-restart-failed" \
    "$IP_FAIL_RELEASE/installer.sh" proxy setup --server-name 192.0.2.11 > "$TEST_ROOT/proxy-ip-restart-failure.log" 2>&1; then
    echo "HTTP IP setup accepted a failed app restart." >&2
    exit 1
fi
grep -Fq 'Could not restart' "$TEST_ROOT/proxy-ip-restart-failure.log"
cmp "$IP_FAIL_ROOT/.env" "$TEST_ROOT/ip-restart-original.env"
[ ! -e "$IP_FAIL_ROOT/nginx/$IP_FAIL_NAME.conf" ]
[ ! -e "$NGINX_ROOT/sites-enabled/classicforum-$IP_FAIL_NAME.conf" ]

BACKUP_ENV="$TEST_ROOT/backup.env"
BACKUP_DATABASE="$TEST_ROOT/backup-database"
BACKUP_OUTPUT="$TEST_ROOT/backup-output"
mkdir -p "$BACKUP_DATABASE"
printf 'original data\n' > "$BACKUP_DATABASE/marker"
sed \
    -e "s|^NUXT_DATA_PATH=.*|NUXT_DATA_PATH=$TEST_ROOT/backup-data|" \
    -e "s|^NUXT_SURREAL_INFO_URL=.*|NUXT_SURREAL_INFO_URL=rocksdb://$BACKUP_DATABASE|" \
    "$REPO_ROOT/scripts/release.env" > "$BACKUP_ENV"
printf '\nSERVICE_NAME=old-name\n' >> "$BACKUP_ENV"
if env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$FOREIGN_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "$SECOND_RELEASE/installer.sh" backup > "$TEST_ROOT/foreign-backup.log" 2>&1; then
    echo "Backup accepted a service from another deployment." >&2
    exit 1
fi
grep -Fq 'is configured for another deployment' "$TEST_ROOT/foreign-backup.log"
grep -Fxq 'SERVICE_NAME=old-name' "$BACKUP_ENV"
run_success "$TEST_ROOT/backup-name.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "$SECOND_RELEASE/installer.sh" backup
grep -Fxq "SERVICE_NAME=old-name" "$BACKUP_ENV"
printf 'changed data\n' > "$BACKUP_DATABASE/marker"
printf 'DRY_RUN=false\nNON_INTERACTIVE=false\n' >> "$BACKUP_ENV"
if printf 'yes\n' | env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "$SECOND_RELEASE/installer.sh" restore --non-interactive > "$TEST_ROOT/restore-no-confirmation.log" 2>&1; then
    echo "Restore proceeded without explicit confirmation." >&2
    exit 1
fi
grep -Fq 'pass --yes' "$TEST_ROOT/restore-no-confirmation.log"
grep -Fxq 'changed data' "$BACKUP_DATABASE/marker"
printf -v restore_interactive_command '%q ' env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" restore
printf 'n\n' | script -q -e -c "$restore_interactive_command" /dev/null > "$TEST_ROOT/restore-cancel.log"
grep -Fq 'Restore cancelled' "$TEST_ROOT/restore-cancel.log"
grep -Fxq 'changed data' "$BACKUP_DATABASE/marker"
run_success "$TEST_ROOT/restore-preview.log" flock -n "$SECOND_DEPLOYMENT_ROOT/.classicforum-deployment.lock" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "INSTALLER_TEST_SYSTEMCTL_LOG=$TEST_ROOT/restore-preview-systemctl.log" \
    "$SECOND_RELEASE/installer.sh" restore --dry-run
grep -Fq "Would restore $BACKUP_DATABASE" "$TEST_ROOT/restore-preview.log"
grep -Fxq 'changed data' "$BACKUP_DATABASE/marker"
grep -Fxq "SERVICE_NAME=old-name" "$BACKUP_ENV"
[ ! -s "$TEST_ROOT/restore-preview-systemctl.log" ]
backup_archive="$(find "$BACKUP_OUTPUT" -maxdepth 1 -name 'classicforum-db-*.tar.gz' -print -quit)"
cp "$backup_archive" "$SECOND_RELEASE/-restore.tar.gz"
(cd "$SECOND_RELEASE" && sha256sum -- -restore.tar.gz > ./-restore.tar.gz.sha256)
run_success "$TEST_ROOT/restore-option-path.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" \
    "$SECOND_RELEASE/installer.sh" restore --dry-run -- -restore.tar.gz
grep -Fq 'Would restore' "$TEST_ROOT/restore-option-path.log"
grep -Fxq 'changed data' "$BACKUP_DATABASE/marker"
run_success "$TEST_ROOT/restore-name.log" env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$BACKUP_ENV" "BACKUP_DIR=$BACKUP_OUTPUT" \
    "SERVICE_NAME=$SECOND_SERVICE_NAME" "INSTALLER_TEST_SERVICE_DIR=$SECOND_RELEASE" "INSTALLER_TEST_SERVICE_ACTIVE=true" \
    "$SECOND_RELEASE/installer.sh" restore --non-interactive --yes
grep -Fxq "SERVICE_NAME=old-name" "$BACKUP_ENV"
grep -Fxq 'original data' "$BACKUP_DATABASE/marker"

UNINSTALL_PARENT="$TEST_ROOT/uninstall-instance"
UNINSTALL_ROOT="$UNINSTALL_PARENT/forum"
UNINSTALL_RELEASE="$UNINSTALL_ROOT/2026.6.3"
UNINSTALL_NAME="classicforum-uninstall-test-$$"
UNINSTALL_SERVICE_FILE="/etc/systemd/system/$UNINSTALL_NAME.service"
if [ -e "$UNINSTALL_SERVICE_FILE" ] || [ -L "$UNINSTALL_SERVICE_FILE" ]; then
    echo "Refusing to overwrite an existing uninstall test service." >&2
    exit 1
fi
UNINSTALL_SERVICE_FILE_CREATED=true
create_release "$UNINSTALL_RELEASE"
sed '/^SERVICE_NAME=/d' "$ENV_FILE" > "$UNINSTALL_ROOT/.env"
printf 'SERVICE_NAME=%s\n' "$UNINSTALL_NAME" >> "$UNINSTALL_ROOT/.env"
mkdir -p "$UNINSTALL_ROOT/data" "$UNINSTALL_ROOT/backups" "$TEST_ROOT/uninstall-external"
printf 'database\n' > "$UNINSTALL_ROOT/data/database"
printf 'backup\n' > "$UNINSTALL_ROOT/backups/archive"
printf 'keep\n' > "$UNINSTALL_PARENT/keep"
printf 'external data\n' > "$TEST_ROOT/uninstall-external/keep"
UNINSTALL_ENV=(
    "PATH=$TEST_PATH"
    "ENV_FILE=$UNINSTALL_ROOT/.env"
    "SERVICE_NAME=$UNINSTALL_NAME"
    "NODE_BIN=$NODE_BINARY"
    "NGINX_CONFIG_DIR=$NGINX_ROOT"
    "INSTALLER_TEST_SERVICE_DIR=$UNINSTALL_RELEASE"
    "INSTALLER_TEST_EXPECTED_SERVICE_DIR=$UNINSTALL_RELEASE"
    "INSTALLER_TEST_ACTIVE_RELEASE=$TEST_ROOT/uninstall-active-release"
    "INSTALLER_TEST_SERVICE_ACTIVE=true"
    "INSTALLER_TEST_SYSTEMCTL_LOG=$TEST_ROOT/uninstall-systemctl.log"
    "INSTALLER_TEST_NGINX_LOG=$TEST_ROOT/uninstall-nginx.log"
)
run_success "$TEST_ROOT/uninstall-install.log" env "${UNINSTALL_ENV[@]}" "$UNINSTALL_RELEASE/installer.sh" install
if ! printf '%s\n' 3 | env "${UNINSTALL_ENV[@]}" \
    "$UNINSTALL_RELEASE/installer.sh" proxy setup --server-name 192.0.2.12 > "$TEST_ROOT/uninstall-proxy.log" 2>&1; then
    cat "$TEST_ROOT/uninstall-proxy.log" >&2
    exit 1
fi
UNINSTALL_CONFIG="$UNINSTALL_ROOT/nginx/$UNINSTALL_NAME.conf"
UNINSTALL_AVAILABLE="$NGINX_ROOT/sites-available/classicforum-$UNINSTALL_NAME.conf"
UNINSTALL_ENABLED="$NGINX_ROOT/sites-enabled/classicforum-$UNINSTALL_NAME.conf"
: > "$TEST_ROOT/uninstall-systemctl.log"
run_success "$TEST_ROOT/uninstall-preview.log" flock -n "$UNINSTALL_ROOT/.classicforum-deployment.lock" env "${UNINSTALL_ENV[@]}" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --dry-run
grep -Fq "Would remove $UNINSTALL_ROOT" "$TEST_ROOT/uninstall-preview.log"
[ -f "$UNINSTALL_ROOT/data/database" ] && [ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_ENABLED" ]
[ ! -s "$TEST_ROOT/uninstall-systemctl.log" ]
if printf 'yes\n' | env "${UNINSTALL_ENV[@]}" "$UNINSTALL_RELEASE/installer.sh" uninstall --non-interactive > "$TEST_ROOT/uninstall-no-input.log" 2>&1; then
    echo "Non-interactive uninstall accepted a prompt." >&2
    exit 1
fi
grep -Fq 'pass --yes' "$TEST_ROOT/uninstall-no-input.log"
[ -f "$UNINSTALL_ROOT/data/database" ]
if env "${UNINSTALL_ENV[@]}" "$UNINSTALL_RELEASE/installer.sh" uninstall < /dev/null > "$TEST_ROOT/uninstall-eof.log" 2>&1; then
    echo "Uninstall proceeded without confirmation." >&2
    exit 1
fi
grep -Fq 'Uninstall cancelled' "$TEST_ROOT/uninstall-eof.log"
printf 'n\n' | env "${UNINSTALL_ENV[@]}" "$UNINSTALL_RELEASE/installer.sh" uninstall > "$TEST_ROOT/uninstall-cancel.log" 2>&1
grep -Fq 'Uninstall cancelled' "$TEST_ROOT/uninstall-cancel.log"
[ -f "$UNINSTALL_ROOT/data/database" ] && [ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_ENABLED" ]

if flock -n "$UNINSTALL_ROOT/.classicforum-deployment.lock" env "${UNINSTALL_ENV[@]}" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-lock.log" 2>&1; then
    echo "Uninstall proceeded during another deployment operation." >&2
    exit 1
fi
grep -Fq 'Another deployment operation is already running' "$TEST_ROOT/uninstall-lock.log"

if env "${UNINSTALL_ENV[@]}" "INSTALLER_TEST_SERVICE_DIR=$FOREIGN_RELEASE" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-foreign.log" 2>&1; then
    echo "Uninstall accepted a service from another deployment." >&2
    exit 1
fi
grep -Fq 'is configured for another deployment' "$TEST_ROOT/uninstall-foreign.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_ENABLED" ] && [ -f "$UNINSTALL_ROOT/data/database" ]

cp -p "$UNINSTALL_CONFIG" "$TEST_ROOT/uninstall-original.conf"
printf '# custom site\n' >> "$UNINSTALL_CONFIG"
if env "${UNINSTALL_ENV[@]}" "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-modified.log" 2>&1; then
    echo "Uninstall accepted a modified Nginx site." >&2
    exit 1
fi
grep -Fq 'Nginx site was modified' "$TEST_ROOT/uninstall-modified.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_ENABLED" ] && [ -f "$UNINSTALL_ROOT/data/database" ]
cp -p "$TEST_ROOT/uninstall-original.conf" "$UNINSTALL_CONFIG"

MOUNT_TOOLS="$TEST_ROOT/uninstall-mount-tools"
mkdir -p "$MOUNT_TOOLS"
cat > "$MOUNT_TOOLS/findmnt" <<'FINDMNT'
#!/usr/bin/env bash
printf '%s\n' "$INSTALLER_TEST_MOUNT_TARGET"
FINDMNT
chmod +x "$MOUNT_TOOLS/findmnt"
if env "${UNINSTALL_ENV[@]}" "PATH=$MOUNT_TOOLS:$TEST_PATH" \
    "INSTALLER_TEST_MOUNT_TARGET=$UNINSTALL_ROOT/data\x20volume" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-mount.log" 2>&1; then
    echo "Uninstall accepted mounted deployment data." >&2
    exit 1
fi
grep -Fq 'Unmount data inside the deployment' "$TEST_ROOT/uninstall-mount.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_ENABLED" ] && [ -f "$UNINSTALL_ROOT/data/database" ]

if env "${UNINSTALL_ENV[@]}" "INSTALLER_TEST_FAIL_NGINX=true" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-nginx-failure.log" 2>&1; then
    echo "Uninstall accepted an invalid Nginx configuration." >&2
    exit 1
fi
grep -Fq 'Nginx validation failed; restoring the enabled site' "$TEST_ROOT/uninstall-nginx-failure.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_AVAILABLE" ] && [ -L "$UNINSTALL_ENABLED" ]
[ -f "$UNINSTALL_ROOT/data/database" ]

if env "${UNINSTALL_ENV[@]}" "INSTALLER_TEST_FAIL_NGINX_RELOAD=true" \
    "INSTALLER_TEST_NGINX_RELOAD_FAILED=$TEST_ROOT/uninstall-reload-failed" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-reload-failure.log" 2>&1; then
    echo "Uninstall accepted a failed Nginx reload." >&2
    exit 1
fi
grep -Fq 'Nginx reload failed; restoring the enabled site' "$TEST_ROOT/uninstall-reload-failure.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_AVAILABLE" ] && [ -L "$UNINSTALL_ENABLED" ]
[ -f "$UNINSTALL_ROOT/data/database" ]

if env "${UNINSTALL_ENV[@]}" "INSTALLER_TEST_FAIL_DISABLE=true" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-service-failure.log" 2>&1; then
    echo "Uninstall accepted a failed service removal." >&2
    exit 1
fi
grep -Fq 'Could not stop and disable' "$TEST_ROOT/uninstall-service-failure.log"
[ -f "$UNINSTALL_SERVICE_FILE" ] && [ -L "$UNINSTALL_AVAILABLE" ] && [ -L "$UNINSTALL_ENABLED" ]
[ -f "$UNINSTALL_ROOT/data/database" ]

run_success "$TEST_ROOT/uninstall-success.log" env "${UNINSTALL_ENV[@]}" \
    "$UNINSTALL_RELEASE/installer.sh" uninstall --yes --non-interactive
[ ! -e "$UNINSTALL_ROOT" ] && [ ! -e "$UNINSTALL_SERVICE_FILE" ]
[ ! -e "$UNINSTALL_AVAILABLE" ] && [ ! -L "$UNINSTALL_AVAILABLE" ]
[ ! -e "$UNINSTALL_ENABLED" ] && [ ! -L "$UNINSTALL_ENABLED" ]
[ -f "$UNINSTALL_PARENT/keep" ] && [ -f "$TEST_ROOT/uninstall-external/keep" ]
[ -f "$CERT_FILE" ] && [ -L "$NGINX_ROOT/sites-enabled/legacy-site" ]
grep -Fxq "disable --now $UNINSTALL_NAME" "$TEST_ROOT/uninstall-systemctl.log"
grep -Fxq 'reload nginx' "$TEST_ROOT/uninstall-systemctl.log"
grep -Fq "removed $UNINSTALL_ROOT" "$TEST_ROOT/uninstall-success.log"

UNMANAGED_ROOT="$TEST_ROOT/uninstall-no-service/forum"
UNMANAGED_RELEASE="$UNMANAGED_ROOT/2026.6.3"
create_release "$UNMANAGED_RELEASE"
if env -u SERVICE_NAME -u INSTANCE_NAME "PATH=$TEST_PATH" \
    "ENV_FILE=$TEST_ROOT/uninstall-external/no-service.env" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "SERVICE_NAME=unmanaged-$$" "INSTALLER_TEST_SERVICE_DIR=" "INSTALLER_TEST_FAIL_SHOW=true" \
    "$UNMANAGED_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-systemd-unavailable.log" 2>&1; then
    echo "Uninstall proceeded without being able to inspect systemd." >&2
    exit 1
fi
grep -Fq 'Cannot inspect' "$TEST_ROOT/uninstall-systemd-unavailable.log"
[ -f "$UNMANAGED_RELEASE/server/index.mjs" ]
if env -u SERVICE_NAME -u INSTANCE_NAME "PATH=$TEST_PATH" \
    "ENV_FILE=$TEST_ROOT/uninstall-external/no-service.env" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "SERVICE_NAME=unmanaged-$$" "INSTALLER_TEST_SERVICE_DIR=" "INSTALLER_TEST_LOAD_STATE=loaded" \
    "$UNMANAGED_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-unmanaged-unit.log" 2>&1; then
    echo "Uninstall accepted a service outside its managed unit file." >&2
    exit 1
fi
grep -Fq 'not installed as a managed unit' "$TEST_ROOT/uninstall-unmanaged-unit.log"
[ -f "$UNMANAGED_RELEASE/server/index.mjs" ]
if ! printf 'yes\n' | env -u SERVICE_NAME -u INSTANCE_NAME \
    "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/uninstall-external/no-service.env" "NGINX_CONFIG_DIR=$NGINX_ROOT" \
    "SERVICE_NAME=unmanaged-$$" "INSTALLER_TEST_SERVICE_DIR=" "$UNMANAGED_RELEASE/installer.sh" uninstall > "$TEST_ROOT/uninstall-no-service.log" 2>&1; then
    cat "$TEST_ROOT/uninstall-no-service.log" >&2
    echo "Confirmed uninstall without a service failed." >&2
    exit 1
fi
[ ! -e "$UNMANAGED_ROOT" ]

GIT_ROOT="$TEST_ROOT/uninstall-git"
GIT_RELEASE="$GIT_ROOT/forum/2026.6.3"
mkdir -p "$GIT_ROOT/.git"
create_release "$GIT_RELEASE"
if env -u SERVICE_NAME -u INSTANCE_NAME "PATH=$TEST_PATH" "ENV_FILE=$TEST_ROOT/uninstall-external/git.env" \
    "SERVICE_NAME=git-protect-$$" "$GIT_RELEASE/installer.sh" uninstall --yes > "$TEST_ROOT/uninstall-git.log" 2>&1; then
    echo "Uninstall accepted a Git working tree." >&2
    exit 1
fi
grep -Fq 'Refusing to uninstall a deployment inside a Git working tree' "$TEST_ROOT/uninstall-git.log"
[ -f "$GIT_RELEASE/server/index.mjs" ]

echo "Installer behavior tests passed."