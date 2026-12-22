#!/usr/bin/env bash

set -euo pipefail

NAME_ARGUMENT=""
NAME_ARGUMENT_SET=false
NON_INTERACTIVE=false
DRY_RUN=false
PROCESSED_ARGS=()
while [ "$#" -gt 0 ]; do
    case "$1" in
        --service-name)
            if [ "$NAME_ARGUMENT_SET" = true ] || [ "$#" -lt 2 ]; then
                echo "Usage: ./installer.sh [--service-name name] [command]" >&2
                exit 1
            fi
            NAME_ARGUMENT="$2"
            NAME_ARGUMENT_SET=true
            shift 2
            ;;
        --service-name=*)
            if [ "$NAME_ARGUMENT_SET" = true ]; then
                echo "Specify --service-name only once." >&2
                exit 1
            fi
            NAME_ARGUMENT="${1#--service-name=}"
            NAME_ARGUMENT_SET=true
            shift
            ;;
        --non-interactive)
            if [ "$NON_INTERACTIVE" = true ]; then
                echo "Specify --non-interactive only once." >&2
                exit 1
            fi
            NON_INTERACTIVE=true
            shift
            ;;
        --dry-run)
            if [ "$DRY_RUN" = true ]; then
                echo "Specify --dry-run only once." >&2
                exit 1
            fi
            DRY_RUN=true
            shift
            ;;
        --)
            PROCESSED_ARGS+=("$@")
            break
            ;;
        *)
            PROCESSED_ARGS+=("$1")
            shift
            ;;
    esac
done
set -- "${PROCESSED_ARGS[@]}"

usage() {
    case "${1:-}" in
        install)
            echo "Usage: ./installer.sh install [--env] [--no-service] [--debug] [--service-name NAME]"
            echo "Create settings interactively with --env, prepare without systemd with --no-service, or show diagnostics with --debug."
            ;;
        uninstall)
            echo "Usage: ./installer.sh uninstall [--yes] [--dry-run]"
            echo "Remove the deployment, its service, and managed Nginx site. --yes skips confirmation; --dry-run previews."
            ;;
        versions)
            echo "Usage: ./installer.sh versions [--available|--installed|--previous]"
            echo "List available releases by default, or select installed or previous releases."
            ;;
        upgrade) echo "Usage: ./installer.sh upgrade [version]"; echo "Install the latest release or the specified version." ;;
        cleanup)
            echo "Usage: ./installer.sh cleanup [--keep count] [--yes] [--dry-run]"
            echo "Retain one previous release by default; --yes skips confirmation and --dry-run previews removal."
            ;;
        service)
            echo "Usage: ./installer.sh service {status|start|stop|restart|--node-updated}"
            echo "Use --node-updated to select the current Node.js installation and restart the service."
            ;;
        proxy)
            echo "Usage: ./installer.sh proxy setup --server-name host-or-ip [--ipv6|--no-ipv6] [--generate-only] [--tls http|existing|letsencrypt]"
            echo "Set up an Nginx site, or generate an HTTP configuration without enabling it."
            echo "Use --ipv6 to listen on IPv6 as well as IPv4."
            echo "Use --serve-acme with HTTP or existing TLS to serve challenges from ../nginx/acme."
            echo "Setup preserves these settings on rerun; use --no-ipv6 or --no-serve-acme to disable them."
            echo "Existing TLS: --certificate PATH --private-key PATH."
            echo "Unattended Let's Encrypt: --email ADDRESS --agree-tos --renewal-timer yes|no --non-interactive."
            ;;
        restore)
            echo "Usage: ./installer.sh restore [--yes] [--dry-run] [--] [archive]"
            echo "Restore a backup after confirmation; --yes skips confirmation and --dry-run previews."
            ;;
        run|backup|status|start|stop|restart) echo "Usage: ./installer.sh $1" ;;
        *)
            cat <<USAGE
Usage: ./installer.sh [--non-interactive] [COMMAND]

Commands:
    install   Configure, install, and start the app (default).
    uninstall Remove this deployment and its managed service and Nginx site.
    versions  List available, installed, or previous releases.
    upgrade   Install the latest or a selected release.
    cleanup   Remove older installed releases.
    service   Manage the service or update its Node.js runtime.
    proxy     Set up an Nginx site.
    run       Start the app in the foreground.
    backup    Back up the embedded database.
    restore   Restore an embedded database backup.

Use --help or --version for installer information, and COMMAND --help for command
options. Install accepts --service-name to select and save the service name.
--non-interactive fails if an answer is needed. Cleanup, uninstall, and restore
accept --yes to skip confirmation and --dry-run to preview.
USAGE
            ;;
    esac
}

if [ "$NAME_ARGUMENT_SET" = true ] && [ "${1:-install}" != install ]; then
    echo "--service-name is only supported by install; use SERVICE_NAME for a temporary override." >&2
    exit 1
fi
if [ "$#" -eq 1 ] && { [ "$1" = "--help" ] || [ "$1" = "-h" ] || [ "$1" = "help" ]; }; then
    usage
    exit 0
fi
if { [ "$#" -eq 2 ] && { [ "$2" = "--help" ] || [ "$2" = "-h" ]; }; } ||
    { [ "$#" -eq 3 ] && { [ "$1" = "service" ] || [ "$1" = "proxy" ]; } &&
        { [ "$3" = "--help" ] || [ "$3" = "-h" ]; }; }; then
    if [ "$#" -eq 3 ]; then
        case "$1:$2" in
            service:status|service:start|service:stop|service:restart|service:--node-updated|proxy:setup) ;;
            *) usage "$1" >&2; exit 1 ;;
        esac
    fi
    case "$1" in
        install|uninstall|versions|upgrade|cleanup|service|proxy|run|backup|restore|status|start|stop|restart)
            usage "$1"
            exit 0
            ;;
    esac
fi
if [ "$DRY_RUN" = true ]; then
    case "${1:-}" in
        cleanup|uninstall|restore) ;;
        *) echo "--dry-run is supported only for cleanup, uninstall, and restore." >&2; exit 1 ;;
    esac
fi
case "${1:-install}" in
    run|backup|status|start|stop|restart|--version)
        if [ "$#" -gt 1 ]; then usage "${1:-}" >&2; exit 1; fi
        ;;
    install|uninstall|versions|upgrade|cleanup|service|proxy|restore) ;;
    *) usage >&2; exit 1 ;;
esac

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [ "$#" -eq 1 ] && [ "$1" = "--version" ]; then
    release_version="$(basename "$ROOT_DIR")"
    if [[ "$release_version" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        printf 'ClassicForum %s\n' "$release_version"
    else
        printf 'ClassicForum installer (unversioned checkout)\n'
    fi
    exit 0
fi
DEPLOYMENT_ROOT="$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
ENV_FILE="${ENV_FILE:-$ROOT_DIR/../.env}"
ENV_EXAMPLE_FILE="$ROOT_DIR/.env.example"
SERVER_ENTRY="$ROOT_DIR/server/index.mjs"
cd "$ROOT_DIR"

read_saved_service_name() {
    local line value saved=""
    [ -f "$ENV_FILE" ] || return 0
    if [ ! -r "$ENV_FILE" ]; then
        echo "Cannot read environment file: $ENV_FILE" >&2
        return 1
    fi
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?SERVICE_NAME[[:space:]]*= ]]; then
            value="${line#*=}"
            value="${value%%[[:space:]]#*}"
            value="${value#"${value%%[![:space:]]*}"}"
            value="${value%"${value##*[![:space:]]}"}"
            case "$value" in
                \"*\") value="${value:1:${#value}-2}" ;;
                \'*\') value="${value:1:${#value}-2}" ;;
            esac
            if [[ ! "$value" =~ ^[A-Za-z0-9][A-Za-z0-9_.@-]{0,62}$ ]]; then
                echo "Invalid SERVICE_NAME in $ENV_FILE; use a simple systemd service name." >&2
                return 1
            fi
            if [ -n "$saved" ]; then
                echo "Multiple SERVICE_NAME entries in $ENV_FILE; keep only one." >&2
                return 1
            fi
            saved="$value"
        fi
    done < "$ENV_FILE" || {
        echo "Cannot read environment file: $ENV_FILE" >&2
        return 1
    }
    printf '%s' "$saved"
}

legacy_service_name() {
    local name service_release default_name default_release
    name="$(basename "$DEPLOYMENT_ROOT")"
    if [ ! -f "/etc/systemd/system/$name.service" ]; then
        return
    fi
    if ! command -v systemctl >/dev/null 2>&1 ||
        ! service_release="$(systemctl show "$name" --property=WorkingDirectory --value 2>/dev/null)" ||
        [ -z "$service_release" ]; then
        echo "Unable to identify existing $name.service; set SERVICE_NAME explicitly." >&2
        return 1
    fi
    if ! service_release="$(realpath -m -- "$service_release")"; then
        echo "Cannot resolve the working directory for $name.service." >&2
        return 1
    fi
    case "$service_release" in
        "$DEPLOYMENT_ROOT"|"$DEPLOYMENT_ROOT"/*)
            default_name="$(basename "$(dirname "$DEPLOYMENT_ROOT")")"
            if [ "$default_name" != "$name" ] && [ -f "/etc/systemd/system/$default_name.service" ]; then
                if ! default_release="$(systemctl show "$default_name" --property=WorkingDirectory --value 2>/dev/null)" ||
                    [ -z "$default_release" ]; then
                    echo "Unable to identify existing $default_name.service; set SERVICE_NAME explicitly." >&2
                    return 1
                fi
                if ! default_release="$(realpath -m -- "$default_release")"; then
                    echo "Cannot resolve the working directory for $default_name.service." >&2
                    return 1
                fi
                case "$default_release" in
                    "$DEPLOYMENT_ROOT"|"$DEPLOYMENT_ROOT"/*)
                        echo "Multiple services point to this deployment; set SERVICE_NAME explicitly." >&2
                        return 1
                        ;;
                esac
            fi
            printf '%s' "$name"
            ;;
    esac
}

INSTANCE_NAME="${INSTANCE_NAME:-$(basename "$(dirname "$DEPLOYMENT_ROOT")")}"
if [ "$NAME_ARGUMENT_SET" = true ]; then
    INSTANCE_NAME="$NAME_ARGUMENT"
    SERVICE_NAME="$NAME_ARGUMENT"
elif [ -n "${SERVICE_NAME:-}" ]; then
    SERVICE_NAME="$SERVICE_NAME"
else
    saved_service_name="$(read_saved_service_name)"
    if [ -n "$saved_service_name" ]; then
        SERVICE_NAME="$saved_service_name"
    else
        case "${1:-install}" in
            -h|--help|help|--version) SERVICE_NAME="" ;;
            *) SERVICE_NAME="$(legacy_service_name)" ;;
        esac
        SERVICE_NAME="${SERVICE_NAME:-$INSTANCE_NAME}"
    fi
fi
if [[ ! "$INSTANCE_NAME" =~ ^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$ ]]; then
    echo "Instance name must be a simple service-safe name." >&2
    exit 1
fi
if [[ ! "$SERVICE_NAME" =~ ^[A-Za-z0-9][A-Za-z0-9_.@-]{0,62}$ ]]; then
    echo "SERVICE_NAME must be a simple systemd service name." >&2
    exit 1
fi
export INSTANCE_NAME SERVICE_NAME
RELEASE_REPOSITORY="tcm151/dox"
LOG_DIR="$(dirname "$ENV_FILE")/logs"
INSTALLER_LOG_FILE="$LOG_DIR/$SERVICE_NAME-installer.log"
APP_LOG_FILE="$LOG_DIR/$SERVICE_NAME.log"

require_service_access() {
    if [ "$(id -u)" -ne 0 ]; then
        echo "Run this installer as root so it can manage the systemd service." >&2
        exit 1
    fi

    if ! command -v systemctl >/dev/null 2>&1; then
        echo "systemctl is required for service installation." >&2
        exit 1
    fi
}

assert_service_instance() {
    local service_release deployment_root
    service_release="$(systemctl show "$SERVICE_NAME" --property=WorkingDirectory --value 2>/dev/null || true)"
    deployment_root="$(realpath -m -- "$DEPLOYMENT_ROOT")"

    if [ -z "$service_release" ]; then
        if [ -e "/etc/systemd/system/$SERVICE_NAME.service" ]; then
            echo "Unable to verify that $SERVICE_NAME.service belongs to this deployment." >&2
            exit 1
        fi
        return
    fi

    service_release="$(realpath -m -- "$service_release")"
    case "$service_release" in
        "$deployment_root"|"$deployment_root"/*) ;;
        *)
            echo "$SERVICE_NAME.service is configured for another deployment: $service_release" >&2
            echo "Choose a different service name with SERVICE_NAME, or --service-name when installing." >&2
            exit 1
            ;;
    esac
}

service_node() {
    local service_file="/etc/systemd/system/$SERVICE_NAME.service" line node=""
    [ -f "$service_file" ] || return 0
    if [ -L "$service_file" ] || [ "$(stat -c '%u' "$service_file")" != 0 ] ||
        (( (8#$(stat -c '%a' "$service_file") & 8#022) != 0 )); then
        echo "Cannot reuse Node.js from an unsafe systemd unit; checking other installations: $service_file" >&2
        return 0
    fi
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
            Environment=NODE_BIN=*)
                if [ -n "$node" ]; then
                    echo "Multiple NODE_BIN entries in $service_file; inspect the service configuration." >&2
                    return 1
                fi
                node="${line#Environment=NODE_BIN=}"
                ;;
        esac
    done < "$service_file"
    if [ -n "$node" ]; then
        assert_service_instance
        printf '%s' "$node"
    fi
}

resolve_node() {
    local prefer_service="${1:-false}" candidate="" passwd_entry user_name user_uid user_gid user_info user_home user_shell version major nvm_path
    if [ -n "${NODE_BIN:-}" ]; then
        candidate="$NODE_BIN"
    else
        if [ "$prefer_service" = true ]; then
            candidate="$(service_node)"
        fi
        if [ -z "$candidate" ]; then
            candidate="$(command -v node || true)"
        fi
        if [ -z "$candidate" ] && [ "$prefer_service" = false ]; then
            candidate="$(service_node)"
        fi
        if [ -z "$candidate" ] && [ "$(id -u)" -eq 0 ] && [ -n "${SUDO_USER:-}" ] && [ "$SUDO_USER" != root ]; then
            if ! command -v getent >/dev/null 2>&1 || ! command -v runuser >/dev/null 2>&1 ||
                ! passwd_entry="$(getent passwd "$SUDO_USER")" || [ -z "$passwd_entry" ]; then
                echo "Cannot determine the invoking user's home for Node.js discovery." >&2
                return 1
            fi
            IFS=: read -r user_name _ user_uid user_gid user_info user_home user_shell <<< "$passwd_entry"
            if [ "$user_name" != "$SUDO_USER" ] || [[ ! "$user_uid" =~ ^[0-9]+$ ]] ||
                ((10#$user_uid == 0)) || [[ "$user_home" != /* ]]; then
                echo "Cannot safely determine the invoking user's home for Node.js discovery." >&2
                return 1
            fi
            if [ -f "$user_home/.nvm/nvm.sh" ]; then
                if ! candidate="$(runuser -u "$SUDO_USER" -- /usr/bin/env -i HOME="$user_home" PATH=/usr/bin:/bin \
                    NVM_DIR="$user_home/.nvm" /bin/bash --noprofile --norc -c \
                    '. "$NVM_DIR/nvm.sh" --no-use; nvm which default')"; then
                    echo "Cannot resolve the nvm default for $SUDO_USER; install or select a default Node.js version." >&2
                    return 1
                fi
                nvm_path="${candidate#"$user_home"/.nvm/versions/node/}"
                if [ "$nvm_path" = "$candidate" ] ||
                    [[ ! "$nvm_path" =~ ^v[0-9]+[.][0-9]+[.][0-9]+([-+][A-Za-z0-9.-]+)?/bin/node$ ]]; then
                    echo "nvm returned an unexpected Node.js path: $candidate" >&2
                    return 1
                fi
                case "$candidate" in
                    *[[:space:]]*|*'"'*|*"'"*|*'\'*|*'%')
                        echo "The nvm Node.js path contains characters unsupported in the systemd unit: $candidate" >&2
                        return 1
                        ;;
                esac
                if [ ! -x "$candidate" ]; then
                    echo "The nvm default Node.js executable is unavailable: $candidate" >&2
                    return 1
                fi
                echo "Using Node.js from your nvm installation. The site runs it as root." >&2
                if ! version="$("$candidate" --version)" || [[ ! "$version" =~ ^v([0-9]+)[.] ]]; then
                    echo "Cannot determine the nvm default Node.js version: $candidate" >&2
                    return 1
                fi
                major="${BASH_REMATCH[1]}"
                if ((10#$major < 24)); then
                    echo "The nvm default must be Node.js 24 or newer; found $version." >&2
                    return 1
                fi
            fi
        fi
    fi
    if [ -z "$candidate" ]; then
        echo "Node.js is required. Install Node.js 24 or newer, or set an nvm default for the invoking user." >&2
        return 1
    fi
    if [ ! -x "$candidate" ]; then
        echo "Configured Node.js executable is unavailable: $candidate" >&2
        return 1
    fi
    NODE_BIN="$candidate"
    if [ "${INSTALL_DEBUG:-false}" = true ]; then
        printf 'Node.js executable: %s\n' "$NODE_BIN"
    fi
}

assert_port_available() {
    if ! command -v ss >/dev/null 2>&1; then
        echo "ss from iproute2 is required to check whether PORT is already in use." >&2
        exit 1
    fi

    local listeners
    listeners="$(ss -H -ltn "sport = :$PORT")"
    if [ -n "$listeners" ]; then
        echo "PORT $PORT is already in use; choose a different PORT for this instance." >&2
        exit 1
    fi
}

acquire_deployment_lock() {
    local deployment_root="$1"
    local lock_file="$deployment_root/.classicforum-deployment.lock"
    local inherited_lock_file expected_lock_file

    if ! command -v flock >/dev/null 2>&1; then
        echo "flock is required to safely change this deployment." >&2
        exit 1
    fi

    if [ "${CLASSICFORUM_LOCK_FILE:-}" = "$lock_file" ] && [ -e "/proc/self/fd/9" ]; then
        expected_lock_file="$(realpath -m "$lock_file")"
        inherited_lock_file="$(readlink -f /proc/self/fd/9 2>/dev/null || true)"
        if [ "$inherited_lock_file" = "$expected_lock_file" ] && flock -n 9; then
            return
        fi
    fi

    umask 077
    if ! exec 9>>"$lock_file"; then
        echo "Unable to open deployment lock: $lock_file" >&2
        exit 1
    fi
    if ! flock -n 9; then
        echo "Another deployment operation is already running for $deployment_root." >&2
        exit 1
    fi
    CLASSICFORUM_LOCK_FILE="$lock_file"
    export CLASSICFORUM_LOCK_FILE
}

save_service_name() (
    local target temporary_file line replaced=false
    acquire_deployment_lock "$DEPLOYMENT_ROOT"
    if [ ! -f "$ENV_FILE" ]; then
        echo "Cannot save service name: environment file not found: $ENV_FILE" >&2
        exit 1
    fi
    if ! target="$(realpath -e -- "$ENV_FILE")"; then
        echo "Cannot resolve environment file: $ENV_FILE" >&2
        exit 1
    fi
    if ! temporary_file="$(mktemp "$(dirname "$target")/.classicforum-env.XXXXXX")"; then
        echo "Cannot prepare an environment file update in $(dirname "$target")." >&2
        exit 1
    fi
    trap 'rm -f -- "$temporary_file"' EXIT
    if ! cp -p -- "$target" "$temporary_file"; then
        echo "Cannot copy environment file for update: $ENV_FILE" >&2
        exit 1
    fi
    if ! {
        while IFS= read -r line || [ -n "$line" ]; do
            if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?SERVICE_NAME[[:space:]]*= ]]; then
                if [ "$replaced" = false ]; then
                    printf 'SERVICE_NAME=%s\n' "$SERVICE_NAME" || exit 1
                    replaced=true
                fi
            else
                printf '%s\n' "$line" || exit 1
            fi
        done < "$target" || exit 1
        if [ "$replaced" = false ]; then
            printf '\nSERVICE_NAME=%s\n' "$SERVICE_NAME" || exit 1
        fi
    } > "$temporary_file"; then
        echo "Cannot update environment file: $ENV_FILE" >&2
        exit 1
    fi
    if ! mv -fT -- "$temporary_file" "$target"; then
        echo "Cannot replace environment file: $ENV_FILE" >&2
        exit 1
    fi
    echo "Saved service name '$SERVICE_NAME' in $ENV_FILE."
)

stop_running_service() {
    require_service_access
    assert_service_instance

    if systemctl is-active --quiet "$SERVICE_NAME"; then
        if [ "${1:-}" = "--install" ] && [ "${INSTALL_DEBUG:-false}" != true ]; then
            echo "Stopping the running site..."
        else
            echo "Stopping running $SERVICE_NAME.service"
        fi
        systemctl stop "$SERVICE_NAME"
    elif [ "${1:-}" != "--install" ] || [ "${INSTALL_DEBUG:-false}" = true ]; then
        echo "$SERVICE_NAME.service is not running"
    fi
}

restart_service() {
    require_service_access
    assert_service_instance
    if ! systemctl restart "$SERVICE_NAME"; then
        echo "Failed to restart $SERVICE_NAME.service." >&2
        show_recent_app_logs >&2
        return 1
    fi
    echo "Restarted $SERVICE_NAME.service"
    show_recent_app_logs
}

update_service_node() (
    local service_file="/etc/systemd/system/$SERVICE_NAME.service"
    local line configured_env="" old_node="" version major port health_response systemd_environment
    local temporary_file="" backup_file="" installed_copy="" was_active=false in_service=false unit_replaced=false
    local node_seen=false env_seen=false attempt tool

    cleanup_node_update() {
        [ -z "$temporary_file" ] || rm -f -- "$temporary_file"
        [ -z "$installed_copy" ] || rm -f -- "$installed_copy"
        if [ -n "$backup_file" ]; then
            if [ "$unit_replaced" = true ]; then
                echo "Original service unit retained at $backup_file." >&2
            else
                rm -f -- "$backup_file"
            fi
        fi
    }

    rollback_node_update() {
        if ! cmp -s -- "$service_file" "$installed_copy"; then
            echo "Service unit changed or cannot be read; restore it manually from $backup_file." >&2
            return 1
        fi
        if ! mv -fT -- "$backup_file" "$service_file"; then
            echo "Could not restore the previous service unit." >&2
            return 1
        fi
        backup_file=""
        if ! systemctl daemon-reload; then
            echo "Restored the unit file, but could not reload systemd." >&2
            return 1
        fi
        if [ "$was_active" = true ]; then
            if ! systemctl restart "$SERVICE_NAME"; then
                echo "Restored the unit file, but could not restart the previous service." >&2
                return 1
            fi
        elif ! systemctl stop "$SERVICE_NAME"; then
            echo "Restored the unit file, but could not stop the service." >&2
            return 1
        fi
        echo "Restored the previous service unit." >&2
    }

    require_service_access
    acquire_deployment_lock "$DEPLOYMENT_ROOT"
    if [ ! -f "$service_file" ] || [ -L "$service_file" ] ||
        [ "$(stat -c '%u' "$service_file")" != 0 ] ||
        (( (8#$(stat -c '%a' "$service_file") & 8#022) != 0 )); then
        echo "A root-owned unit that is not group- or world-writable is required: $service_file" >&2
        exit 1
    fi
    assert_service_instance
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
            '[Service]') in_service=true ;;
            \[*\]) in_service=false ;;
            Environment=NODE_BIN=*)
                if [ "$in_service" != true ] || [ "$node_seen" = true ]; then
                    echo "Expected exactly one NODE_BIN entry in the service section of $service_file." >&2
                    exit 1
                fi
                node_seen=true
                old_node="${line#Environment=NODE_BIN=}"
                ;;
            Environment=ENV_FILE=*)
                if [ "$in_service" != true ] || [ "$env_seen" = true ]; then
                    echo "Expected exactly one ENV_FILE entry in the service section of $service_file." >&2
                    exit 1
                fi
                env_seen=true
                configured_env="${line#Environment=ENV_FILE=}"
                ;;
        esac
    done < "$service_file"
    if [ -z "$old_node" ] || [ -z "$configured_env" ] || [ ! -f "$configured_env" ]; then
        echo "Service unit must contain NODE_BIN and an existing ENV_FILE: $service_file" >&2
        exit 1
    fi
    case "$configured_env" in
        /*) ;;
        *) echo "Service ENV_FILE must be an absolute path: $configured_env" >&2; exit 1 ;;
    esac
    case "$configured_env" in
        *[[:space:]]*|*'"'*|*"'"*|*'\'*|*'%')
            echo "Service ENV_FILE contains unsupported systemd characters: $configured_env" >&2
            exit 1
            ;;
    esac
    for tool in curl cmp; do
        if ! command -v "$tool" >/dev/null 2>&1; then
            echo "$tool is required to update and verify the service." >&2
            exit 1
        fi
    done
    resolve_node fresh
    case "$NODE_BIN" in
        /*) ;;
        *) echo "Node.js must be an absolute path for systemd: $NODE_BIN" >&2; exit 1 ;;
    esac
    case "$NODE_BIN" in
        *[[:space:]]*|*'"'*|*"'"*|*'\'*|*'%')
            echo "Node.js path contains unsupported systemd characters: $NODE_BIN" >&2
            exit 1
            ;;
    esac
    if ! version="$("$NODE_BIN" --version)" || [[ ! "$version" =~ ^v([0-9]+)[.] ]]; then
        echo "Cannot determine the Node.js version: $NODE_BIN" >&2
        exit 1
    fi
    major="${BASH_REMATCH[1]}"
    if ((10#$major < 24)); then
        echo "Node.js 24 or newer is required; found $version." >&2
        exit 1
    fi
    if ! port="$(ENV_FILE="$configured_env" "$BASH" -c 'set -a; . "$ENV_FILE"; set +a; printf "%s" "${PORT:-8001}"')" ||
        [[ ! "$port" =~ ^[0-9]{1,5}$ ]] || ((10#$port < 1 || 10#$port > 65535)); then
        echo "Invalid application PORT in $configured_env; cannot verify readiness." >&2
        exit 1
    fi
    if systemctl is-active --quiet "$SERVICE_NAME"; then
        was_active=true
    fi

    trap cleanup_node_update EXIT
    temporary_file="$(mktemp "$service_file.new.XXXXXX")"
    backup_file="$(mktemp "$service_file.backup.XXXXXX")"
    installed_copy="$(mktemp "$service_file.expected.XXXXXX")"
    cp -p -- "$service_file" "$temporary_file"
    cp -p -- "$service_file" "$backup_file"
    while IFS= read -r line || [ -n "$line" ]; do
        case "$line" in
            Environment=NODE_BIN=*) printf 'Environment=NODE_BIN=%s\n' "$NODE_BIN" ;;
            *) printf '%s\n' "$line" ;;
        esac
    done < "$service_file" > "$temporary_file"
    cp -p -- "$temporary_file" "$installed_copy"
    mv -fT -- "$temporary_file" "$service_file"
    temporary_file=""
    unit_replaced=true

    echo "Updating $SERVICE_NAME.service Node.js: $old_node -> $NODE_BIN"
    if ! systemctl daemon-reload ||
        ! systemd_environment="$(systemctl show "$SERVICE_NAME" --property=Environment --value)" ||
        [[ " $systemd_environment " != *" NODE_BIN=$NODE_BIN "* ]] ||
        [[ " $systemd_environment " != *" ENV_FILE=$configured_env "* ]] ||
        ! systemctl restart "$SERVICE_NAME"; then
        echo "Could not apply the Node.js update; restoring the previous service unit." >&2
        rollback_node_update || true
        exit 1
    fi
    for attempt in {1..30}; do
        if systemctl is-active --quiet "$SERVICE_NAME" &&
            health_response="$(curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:$port/api/health" 2>/dev/null)" &&
            printf '%s' "$health_response" | "$NODE_BIN" -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
    try {
        const health = JSON.parse(input);
        if (health.app === "ready" && health.database === "ready") process.exit(0);
    } catch {}
    process.exit(1);
});
'; then
            rm -f -- "$backup_file"
            backup_file=""
            echo "Node.js update is healthy; app and database are ready."
            exit 0
        fi
        sleep 2
    done
    echo "Service did not become healthy after the Node.js update; restoring the previous unit." >&2
    show_recent_app_logs >&2
    rollback_node_update || true
    exit 1
)

status_service() {
    if ! command -v systemctl >/dev/null 2>&1; then
        echo "systemctl is required to inspect service status." >&2
        return 1
    fi
    assert_service_instance
    systemctl status "$SERVICE_NAME" --no-pager
}

start_service() {
    require_service_access
    assert_service_instance
    if ! systemctl start "$SERVICE_NAME"; then
        echo "Failed to start $SERVICE_NAME.service." >&2
        show_recent_app_logs >&2
        return 1
    fi
    echo "Started $SERVICE_NAME.service"
    show_recent_app_logs
}

list_available_versions() (
    local current_version node_binary page release_json page_count
    current_version="$(basename "$ROOT_DIR")"
    if [[ ! "$current_version" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        current_version=""
    fi
    resolve_node
    node_binary="$NODE_BIN"
    if ! command -v curl >/dev/null 2>&1; then
        echo "curl is required to list published releases." >&2
        exit 1
    fi

    if [ -n "$current_version" ]; then
        printf 'Stable Linux x64 releases (installed: %s):\n' "$current_version"
    else
        printf 'Stable Linux x64 releases:\n'
    fi
    page=1
    while true; do
        if ! release_json="$(curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --connect-timeout 15 --max-time 60 --retry 3 --header 'Accept: application/vnd.github+json' "https://api.github.com/repos/$RELEASE_REPOSITORY/releases?per_page=100&page=$page")"; then
            echo "Unable to fetch release metadata from GitHub." >&2
            exit 1
        fi

        if ! page_count="$(printf '%s' "$release_json" | "$node_binary" -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
    try {
        const releases = JSON.parse(input);
        if (!Array.isArray(releases)) throw new Error("release list is not an array");
        process.stdout.write(String(releases.length));
    }
    catch (error) {
        console.error(`Invalid release list: ${error.message}`);
        process.exitCode = 1;
    }
});
')"; then
            echo "Unable to parse the GitHub release list." >&2
            exit 1
        fi

        printf '%s' "$release_json" | CURRENT_VERSION="$current_version" "$node_binary" -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
    try {
        const releases = JSON.parse(input);
        for (const release of releases) {
            const match = /^v(\d{4}\.\d+\.\d+)$/.exec(release.tag_name || "");
            if (release.draft || release.prerelease || !match) continue;
            const version = match[1];
            const archive = `forum-${version}-linux-x64.tar.gz`;
            const checksum = `${archive}.sha256`;
            if (![archive, checksum].every(name => release.assets?.some(asset => asset.name === name && asset.state === "uploaded"))) continue;
            let state = "";
            if (process.env.CURRENT_VERSION) {
                if (version === process.env.CURRENT_VERSION) {
                    state = " (installed)";
                }
                else {
                    const compare = (left, right) => {
                        const a = left.split(".").map(Number);
                        const b = right.split(".").map(Number);
                        for (let index = 0; index < a.length; index += 1) {
                            if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
                        }
                        return 0;
                    };
                    state = compare(version, process.env.CURRENT_VERSION) > 0 ? " (upgrade)" : " (older; not upgradeable)";
                }
            }
            process.stdout.write(`${version}${state}\n`);
        }
    }
    catch (error) {
        console.error(`Invalid release list: ${error.message}`);
        process.exitCode = 1;
    }
});
'

        if ((page_count < 100)); then
            break
        fi
        page=$((page + 1))
    done
)

list_installed_versions() (
    local deployment_root current_release service_release candidate version state
    local -a release_directories=()
    deployment_root="$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
    current_release="$(realpath -e -- "$ROOT_DIR")"
    service_release=""
    if command -v systemctl >/dev/null 2>&1; then
        service_release="$(systemctl show "$SERVICE_NAME" --property=WorkingDirectory --value 2>/dev/null || true)"
        if [ -n "$service_release" ] && [ -d "$service_release" ]; then
            service_release="$(realpath -e -- "$service_release")"
        else
            service_release=""
        fi
    fi

    mapfile -t release_directories < <(find_release_directories "$deployment_root")
    if [ "${#release_directories[@]}" -eq 0 ]; then
        echo "No installed release directories found."
        exit 0
    fi

    for candidate in "${release_directories[@]}"; do
        candidate="$(realpath -e -- "$candidate")"
        version="$(basename "$candidate")"
        state=""
        if [ "$candidate" = "$service_release" ]; then
            state=" (service)"
        fi
        if [ "$candidate" = "$current_release" ]; then
            state="${state} (current)"
        fi
        printf '%s%s\n' "$version" "$state"
    done
)

upgrade_release() (
    require_service_access

    local requested_version current_version deployment_root resolved_env_file node_binary release_json release_endpoint latest_version version_relation archive_name checksum_name release_url work_dir archive_path checksum_path checksum_entry checksum_hash checksum_asset_name archive_listing member staged_release target_release health_port health_response attempt configured_release
    local -a install_args=(install)
    if [ "$NON_INTERACTIVE" = true ]; then
        install_args+=(--non-interactive)
    fi
    requested_version="${1:-latest}"
    current_version="$(basename "$ROOT_DIR")"
    if [[ ! "$current_version" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        echo "Run upgrade from an installed versioned release directory." >&2
        exit 1
    fi
    if [ "$requested_version" = "latest" ]; then
        release_endpoint="latest"
    elif [[ "$requested_version" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        release_endpoint="tags/v$requested_version"
    else
        echo "Specify a release version in YYYY.major.patch format, or 'latest'." >&2
        exit 1
    fi

    if [ ! -f "$SERVER_ENTRY" ]; then
        echo "Missing current release server entrypoint: $SERVER_ENTRY" >&2
        exit 1
    fi

    if [ ! -f "$ENV_FILE" ]; then
        echo "Missing shared environment file: $ENV_FILE" >&2
        exit 1
    fi
    resolved_env_file="$(realpath -e -- "$ENV_FILE")"

    if [ ! -f "/etc/systemd/system/$SERVICE_NAME.service" ]; then
        echo "Missing /etc/systemd/system/$SERVICE_NAME.service; install this deployment before upgrading." >&2
        exit 1
    fi
    assert_service_instance

    resolve_node true
    node_binary="$NODE_BIN"
    for tool in curl sha256sum tar realpath mktemp; do
        if ! command -v "$tool" >/dev/null 2>&1; then
            echo "$tool is required to upgrade this deployment." >&2
            exit 1
        fi
    done

    deployment_root="$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
    acquire_deployment_lock "$deployment_root"
    echo "Checking release '$requested_version' from $RELEASE_REPOSITORY"
    if ! release_json="$(curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --connect-timeout 15 --max-time 60 --retry 3 --header 'Accept: application/vnd.github+json' "https://api.github.com/repos/$RELEASE_REPOSITORY/releases/$release_endpoint")"; then
        echo "Unable to fetch release metadata from GitHub." >&2
        exit 1
    fi

    if ! latest_version="$(printf '%s' "$release_json" | REQUESTED_VERSION="$requested_version" "$node_binary" -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
    try {
        const release = JSON.parse(input);
        const match = /^v(\d{4}\.\d+\.\d+)$/.exec(release.tag_name || "");
        if (release.draft || release.prerelease || !match) {
            throw new Error("latest release is not a stable versioned release");
        }

        const version = match[1];
        if (process.env.REQUESTED_VERSION !== "latest" && process.env.REQUESTED_VERSION !== version) {
            throw new Error("release tag does not match the requested version");
        }
        for (const name of [`forum-${version}-linux-x64.tar.gz`, `forum-${version}-linux-x64.tar.gz.sha256`]) {
            if (!release.assets?.some(asset => asset.name === name && asset.state === "uploaded")) {
                throw new Error(`release is missing uploaded asset ${name}`);
            }
        }

        process.stdout.write(version);
    }
    catch (error) {
        console.error(`Invalid latest release metadata: ${error.message}`);
        process.exitCode = 1;
    }
});
')"; then
        echo "Selected release metadata is invalid or does not include the Linux x64 archive and checksum." >&2
        exit 1
    fi

    if ! version_relation="$(CURRENT_VERSION="$current_version" LATEST_VERSION="$latest_version" "$node_binary" -e '
const parse = value => {
    if (!/^\d{4}\.\d+\.\d+$/.test(value)) throw new Error("invalid version");
    return value.split(".").map(Number);
};
const current = parse(process.env.CURRENT_VERSION);
const latest = parse(process.env.LATEST_VERSION);
let comparison = 0;
for (let index = 0; index < current.length; index += 1) {
    if (current[index] !== latest[index]) {
        comparison = current[index] < latest[index] ? -1 : 1;
        break;
    }
}
process.stdout.write(comparison === 0 ? "same" : comparison < 0 ? "older" : "newer");
')"; then
        echo "Unable to compare installed and published release versions." >&2
        exit 1
    fi

    case "$version_relation" in
        same)
            echo "Already running the latest stable release: $current_version"
            exit 0
            ;;
        older) ;;
        newer)
            echo "Refusing to downgrade from $current_version to older published release $latest_version." >&2
            exit 1
            ;;
        *)
            echo "Unable to compare installed and published release versions." >&2
            exit 1
            ;;
    esac

    target_release="$deployment_root/$latest_version"
    if [ -e "$target_release" ] || [ -L "$target_release" ]; then
        echo "Release target already exists; refusing to overwrite it: $target_release" >&2
        exit 1
    fi

    archive_name="forum-$latest_version-linux-x64.tar.gz"
    checksum_name="$archive_name.sha256"
    release_url="https://github.com/$RELEASE_REPOSITORY/releases/download/v$latest_version"
    work_dir="$(mktemp -d "$deployment_root/.classicforum-upgrade.XXXXXX")"
    trap 'rm -rf -- "$work_dir"' EXIT
    archive_path="$work_dir/$archive_name"
    checksum_path="$work_dir/$checksum_name"

    echo "Downloading $archive_name"
    curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --connect-timeout 15 --max-time 300 --retry 3 --output "$archive_path" "$release_url/$archive_name"
    curl --proto '=https' --proto-redir '=https' --fail --location --silent --show-error --connect-timeout 15 --max-time 60 --retry 3 --output "$checksum_path" "$release_url/$checksum_name"

    checksum_entry="$(<"$checksum_path")"
    if [[ "$checksum_entry" == *$'\n'* ]]; then
        echo "Release checksum file must contain one entry." >&2
        exit 1
    fi
    read -r checksum_hash checksum_asset_name <<<"$checksum_entry"
    if [[ ! "$checksum_hash" =~ ^[[:xdigit:]]{64}$ ]] || [ "$checksum_asset_name" != "$archive_name" ]; then
        echo "Release checksum file does not match $archive_name." >&2
        exit 1
    fi
    if ! (cd "$work_dir" && sha256sum -c "$checksum_name"); then
        echo "Release checksum verification failed for $archive_name." >&2
        exit 1
    fi

    if ! archive_listing="$(tar -tzf "$archive_path")" || [ -z "$archive_listing" ]; then
        echo "Unable to read the downloaded release archive." >&2
        exit 1
    fi
    while IFS= read -r member; do
        case "$member" in
            "forum/"|"forum/$latest_version/"|"forum/$latest_version/"*) ;;
            *)
                echo "Release archive contains an unexpected path: $member" >&2
                exit 1
                ;;
        esac
        case "$member" in
            /*|../*|*/../*|*/..|*/./*|*/./|*//* )
                echo "Release archive contains an unsafe path: $member" >&2
                exit 1
                ;;
        esac
    done <<<"$archive_listing"

    mkdir "$work_dir/unpack"
    tar --no-same-owner -xzf "$archive_path" -C "$work_dir/unpack"
    staged_release="$work_dir/unpack/forum/$latest_version"
    if [ ! -x "$staged_release/installer.sh" ] || [ ! -f "$staged_release/server/index.mjs" ]; then
        echo "Release archive is missing its installer or server entrypoint." >&2
        exit 1
    fi

    mv -- "$staged_release" "$target_release"
    echo "Installing release $latest_version"
    rm -rf -- "$work_dir"
    trap - EXIT
    if ! ENV_FILE="$resolved_env_file" SERVICE_NAME="$SERVICE_NAME" NODE_BIN="$node_binary" CLASSICFORUM_LOCK_FILE="$deployment_root/.classicforum-deployment.lock" "$target_release/installer.sh" "${install_args[@]}"; then
        report_upgrade_failure "The installer could not activate release $latest_version."
        exit 1
    fi

    health_port="$(ENV_FILE="$resolved_env_file" "$BASH" -c 'set -a; . "$ENV_FILE"; set +a; printf "%s" "${PORT:-8001}"')"
    if [[ ! "$health_port" =~ ^[0-9]{1,5}$ ]] || (( 10#$health_port < 1 || 10#$health_port > 65535 )); then
        report_upgrade_failure "Invalid application PORT in $resolved_env_file; release $latest_version was installed but readiness could not be checked."
        exit 1
    fi

    for attempt in {1..30}; do
        if health_response="$(curl --fail --silent --show-error --max-time 5 "http://127.0.0.1:$health_port/api/health" 2>/dev/null)" && \
            printf '%s' "$health_response" | EXPECTED_VERSION="$latest_version" "$node_binary" -e '
let input = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => { input += chunk; });
process.stdin.on("end", () => {
    try {
        const health = JSON.parse(input);
        if (health.app === "ready" && health.database === "ready" && health.version === process.env.EXPECTED_VERSION) {
            process.exit(0);
        }
    }
    catch {}
    process.exit(1);
});
'; then
            echo "Upgrade to $latest_version is healthy; app and database are ready."
            exit 0
        fi
        sleep 2
    done

    report_upgrade_failure "Release $latest_version was installed, but readiness did not report the expected app and database version."
    exit 1
)

report_upgrade_failure() {
    local reason="$1" configured_release
    echo "$reason" >&2
    configured_release="$(systemctl show "$SERVICE_NAME" --property=WorkingDirectory --value 2>/dev/null || true)"
    if [ -n "$configured_release" ]; then
        echo "Systemd is configured to run: $configured_release" >&2
    fi
    echo "No automatic rollback was attempted because startup may already have applied database migrations." >&2
    echo "Do not start an older release until the database has been restored to a compatible backup." >&2
    show_recent_app_logs >&2
    echo "For the full service journal, use: journalctl -u $SERVICE_NAME -n 50 --no-pager" >&2
}

version_is_older() {
    local candidate_version="$1" reference_version="$2"
    local candidate_year candidate_major candidate_patch reference_year reference_major reference_patch

    if [[ ! "$candidate_version" =~ ^([0-9]{4})\.([0-9]+)\.([0-9]+)$ ]]; then
        return 1
    fi
    candidate_year="${BASH_REMATCH[1]}"
    candidate_major="${BASH_REMATCH[2]}"
    candidate_patch="${BASH_REMATCH[3]}"

    if [[ ! "$reference_version" =~ ^([0-9]{4})\.([0-9]+)\.([0-9]+)$ ]]; then
        return 1
    fi
    reference_year="${BASH_REMATCH[1]}"
    reference_major="${BASH_REMATCH[2]}"
    reference_patch="${BASH_REMATCH[3]}"

    if ((10#$candidate_year < 10#$reference_year)); then return 0; fi
    if ((10#$candidate_year > 10#$reference_year)); then return 1; fi
    if ((10#$candidate_major < 10#$reference_major)); then return 0; fi
    if ((10#$candidate_major > 10#$reference_major)); then return 1; fi
    ((10#$candidate_patch < 10#$reference_patch))
}

find_release_directories() (
    local deployment_root="$1" candidate release_name
    for candidate in "$deployment_root"/*; do
        [ -d "$candidate" ] && [ ! -L "$candidate" ] || continue
        release_name="$(basename "$candidate")"
        [[ "$release_name" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]] || continue
        [ -x "$candidate/installer.sh" ] && [ -f "$candidate/server/index.mjs" ] || continue
        printf '%s\n' "$candidate"
    done | sort -Vr
)

release_cleanup_context() {
    local deployment_root="$1" service_release

    if [[ ! "$(basename "$ROOT_DIR")" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        echo "Run this command from an installed versioned release directory." >&2
        return 1
    fi

    CURRENT_RELEASE="$(realpath -e -- "$ROOT_DIR")"
    service_release=""
    if command -v systemctl >/dev/null 2>&1; then
        service_release="$(systemctl show "$SERVICE_NAME" --property=WorkingDirectory --value 2>/dev/null || true)"
    fi
    if [ -n "$service_release" ] && [ -d "$service_release" ]; then
        service_release="$(realpath -e -- "$service_release")"
        case "$service_release" in
            "$deployment_root"/*) ;;
            *) service_release="" ;;
        esac
    else
        service_release=""
    fi

    if [ -n "$service_release" ] && [[ "$(basename "$service_release")" =~ ^[0-9]{4}\.[0-9]+\.[0-9]+$ ]]; then
        REFERENCE_RELEASE="$service_release"
    else
        REFERENCE_RELEASE="$CURRENT_RELEASE"
    fi
}

list_previous_versions() (
    local deployment_root candidate candidate_version found=false
    local -a release_directories=()
    deployment_root="$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
    release_cleanup_context "$deployment_root"
    mapfile -t release_directories < <(find_release_directories "$deployment_root")

    for candidate in "${release_directories[@]}"; do
        candidate="$(realpath -e -- "$candidate")"
        if [ "$candidate" = "$CURRENT_RELEASE" ] || [ "$candidate" = "$REFERENCE_RELEASE" ]; then
            continue
        fi
        candidate_version="$(basename "$candidate")"
        if version_is_older "$candidate_version" "$(basename "$REFERENCE_RELEASE")"; then
            printf '%s\n' "$candidate_version"
            found=true
        fi
    done

    if [ "$found" = false ]; then
        echo "No older installed release directories found."
    fi
)

cleanup_versions() (
    local keep_count=1 keep_set=false assume_yes=false deployment_root candidate candidate_version retained_count=0 confirmation
    local -a release_directories=()
    local -a releases_to_remove=()
    while [ "$#" -gt 0 ]; do
        case "$1" in
            --keep)
                if [ "$keep_set" = true ] || [ "$#" -lt 2 ] || [[ ! "$2" =~ ^[0-9]{1,3}$ ]]; then
                    usage cleanup >&2
                    exit 1
                fi
                keep_count=$((10#$2))
                keep_set=true
                shift 2
                ;;
            --keep=*)
                if [ "$keep_set" = true ] || [[ ! "${1#*=}" =~ ^[0-9]{1,3}$ ]]; then
                    usage cleanup >&2
                    exit 1
                fi
                keep_count=$((10#${1#*=}))
                keep_set=true
                shift
                ;;
            --yes)
                if [ "$assume_yes" = true ]; then usage cleanup >&2; exit 1; fi
                assume_yes=true
                shift
                ;;
            *)
                usage cleanup >&2
                exit 1
                ;;
        esac
    done

    deployment_root="$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
    require_service_access
    if [ ! -f "/etc/systemd/system/$SERVICE_NAME.service" ]; then
        echo "Missing /etc/systemd/system/$SERVICE_NAME.service; refusing to remove release directories." >&2
        exit 1
    fi
    assert_service_instance
    if [ "$DRY_RUN" != true ]; then
        acquire_deployment_lock "$deployment_root"
    fi
    release_cleanup_context "$deployment_root"
    mapfile -t release_directories < <(find_release_directories "$deployment_root")

    for candidate in "${release_directories[@]}"; do
        candidate="$(realpath -e -- "$candidate")"
        if [ "$candidate" = "$CURRENT_RELEASE" ] || [ "$candidate" = "$REFERENCE_RELEASE" ]; then
            continue
        fi
        candidate_version="$(basename "$candidate")"
        if ! version_is_older "$candidate_version" "$(basename "$REFERENCE_RELEASE")"; then
            echo "Keeping non-previous release: $candidate_version"
            continue
        fi
        if ((retained_count < keep_count)); then
            echo "Keeping previous release: $candidate"
            retained_count=$((retained_count + 1))
            continue
        fi

        case "$candidate" in
            "$deployment_root"/*) ;;
            *)
                echo "Refusing to remove a path outside the deployment root: $candidate" >&2
                exit 1
                ;;
        esac
        releases_to_remove+=("$candidate")
    done

    if [ "${#releases_to_remove[@]}" -eq 0 ]; then
        echo "No older release directories to remove."
        exit 0
    fi

    printf 'Older release directories to remove:\n'
    printf '  %s\n' "${releases_to_remove[@]}"
    if [ "$DRY_RUN" = true ]; then
        echo "Preview only; no release directories were removed."
        exit 0
    fi
    if [ "$assume_yes" != true ]; then
        if [ "$NON_INTERACTIVE" = true ]; then
            echo "Cleanup needs confirmation; pass --yes to run non-interactively." >&2
            exit 1
        fi
        if [ ! -t 0 ]; then
            echo "Cleanup requires interactive confirmation; pass --yes to run non-interactively." >&2
            exit 1
        fi
        printf 'Remove %s older release(s)? [y/N] ' "${#releases_to_remove[@]}"
        read -r confirmation
        case "$confirmation" in
            y|Y|yes|YES) ;;
            *)
                echo "Cleanup cancelled."
                exit 0
                ;;
        esac
    fi

    for candidate in "${releases_to_remove[@]}"; do
        rm -rf -- "$candidate"
        echo "Removed old release: $candidate"
    done
    if ((keep_count > 0)); then
        echo "Retained $retained_count previous release(s)."
    fi
)

ensure_environment_file() {
    if [ -f "$ENV_FILE" ]; then
        return
    fi

    if [ ! -f "$ENV_EXAMPLE_FILE" ]; then
        echo "Missing environment file: $ENV_FILE" >&2
        echo "Create it from the packaged .env.example file or set ENV_FILE=/path/to/.env." >&2
        exit 1
    fi

    cp "$ENV_EXAMPLE_FILE" "$ENV_FILE"
    echo "Created $ENV_FILE from .env.example"
}

configure_environment() (
    local port base_url title short_title trusted_proxies admin_email admin_name admin_password confirmation
    local input line name value escaped temporary_file
    local -A values

    prompt() {
        if ! IFS= read -r -p "$1" "$2"; then
            echo "Configuration cancelled; no environment file was created." >&2
            exit 1
        fi
    }

    prompt_secret() {
        if ! IFS= read -r -s -p "$1" "$2"; then
            echo "Configuration cancelled; no environment file was created." >&2
            exit 1
        fi
        echo >&2
    }

    acquire_deployment_lock "$DEPLOYMENT_ROOT"
    if [ -e "$ENV_FILE" ] || [ -L "$ENV_FILE" ]; then
        echo "Environment file already exists; edit it instead: $ENV_FILE" >&2
        exit 1
    fi
    if [ ! -f "$ENV_EXAMPLE_FILE" ]; then
        echo "Missing environment example: $ENV_EXAMPLE_FILE" >&2
        exit 1
    fi

    echo "Configure a fresh installation. Press Enter to accept a displayed default."
    while :; do
        prompt "App port [8001]: " input
        port="${input:-8001}"
        if [[ "$port" =~ ^[0-9]{1,5}$ ]] && ((10#$port >= 1 && 10#$port <= 65535)); then
            break
        fi
        echo "Enter a TCP port between 1 and 65535." >&2
    done
    prompt "Public URL [http://localhost:$port]: " input
    base_url="${input:-http://localhost:$port}"
    prompt "Site title [Forum]: " input
    title="${input:-Forum}"
    prompt "Short site title [Forum]: " input
    short_title="${input:-Forum}"
    prompt "Trusted proxy IPs or CIDRs (optional): " trusted_proxies
    while :; do
        prompt "Administrator email: " admin_email
        [ -n "$admin_email" ] && break
        echo "Administrator email is required." >&2
    done
    while :; do
        prompt "Administrator name: " admin_name
        [ -n "$admin_name" ] && break
        echo "Administrator name is required." >&2
    done
    while :; do
        prompt_secret "Administrator password: " admin_password
        prompt_secret "Confirm administrator password: " confirmation
        if [ -z "$admin_password" ] || [ "$admin_password" = "admin123" ] || [ "$admin_password" = "change-this-password" ]; then
            echo "Enter a nonempty password that is not a known placeholder." >&2
        elif [ "$admin_password" != "$confirmation" ]; then
            echo "Passwords do not match." >&2
        else
            break
        fi
    done

    values=(
        [PORT]="$port"
        [NUXT_PUBLIC_BASE_URL]="$base_url"
        [NUXT_PUBLIC_SITE_TITLE]="$title"
        [NUXT_PUBLIC_SITE_TITLE_SHORT]="$short_title"
        [NUXT_TRUSTED_PROXIES]="$trusted_proxies"
        [NUXT_SURREAL_ADMIN_EMAIL]="$admin_email"
        [NUXT_SURREAL_ADMIN_NAME]="$admin_name"
        [NUXT_SURREAL_ADMIN_PASSWORD]="$admin_password"
    )
    temporary_file="$(mktemp "$(dirname "$ENV_FILE")/.classicforum-env.XXXXXX")"
    trap 'rm -f -- "$temporary_file"' EXIT
    while IFS= read -r line || [ -n "$line" ]; do
        if [[ "$line" =~ ^([A-Z][A-Z0-9_]*)= ]]; then
            name="${BASH_REMATCH[1]}"
            if [[ -v "values[$name]" ]]; then
                value="${values[$name]}"
                escaped="${value//\\/\\\\}"
                escaped="${escaped//\"/\\\"}"
                escaped="${escaped//\$/\\\$}"
                escaped="${escaped//\`/\\\`}"
                printf '%s="%s"\n' "$name" "$escaped"
                unset 'values[$name]'
                continue
            fi
        fi
        printf '%s\n' "$line"
    done < "$ENV_EXAMPLE_FILE" > "$temporary_file"
    if [ "${#values[@]}" -ne 0 ]; then
        echo "Environment example is missing required quickstart settings." >&2
        exit 1
    fi
    if ! ln -T -- "$temporary_file" "$ENV_FILE"; then
        echo "Unable to create environment file without replacing an existing file: $ENV_FILE" >&2
        exit 1
    fi
    echo "Your settings are saved. You can change more options later in the shared .env file."
)

require_runtime() {
    resolve_node

    if [ ! -f "$SERVER_ENTRY" ]; then
        echo "Missing server entrypoint: $SERVER_ENTRY" >&2
        echo "Use a staged release artifact that includes server/index.mjs." >&2
        exit 1
    fi

    if [ ! -d "$ROOT_DIR/server/node_modules" ]; then
        echo "Missing bundled runtime dependencies. Use the release artifact built for this platform." >&2
        exit 1
    fi
}

load_environment() {
    local selected_service_name="$SERVICE_NAME" selected_instance_name="$INSTANCE_NAME" selected_install_debug="$INSTALL_DEBUG"
    local selected_dry_run="$DRY_RUN" selected_non_interactive="$NON_INTERACTIVE"
    set -a
    . "$ENV_FILE"
    set +a

    SERVICE_NAME="$selected_service_name"
    INSTANCE_NAME="$selected_instance_name"
    INSTALL_DEBUG="$selected_install_debug"
    DRY_RUN="$selected_dry_run"
    NON_INTERACTIVE="$selected_non_interactive"
    export SERVICE_NAME INSTANCE_NAME
    export PORT="${PORT:-8001}"
}

validate_runtime_config() {
    for name in \
        NUXT_DATA_PATH \
        NUXT_PUBLIC_BASE_URL \
        NUXT_PUBLIC_SITE_TITLE \
        NUXT_PUBLIC_SITE_TITLE_SHORT \
        NUXT_SURREAL_INFO_TYPE \
        NUXT_SURREAL_INFO_URL \
        NUXT_SURREAL_INFO_NAMESPACE \
        NUXT_SURREAL_INFO_DATABASE; do
        if [ -z "${!name:-}" ]; then
            echo "Set $name in $ENV_FILE." >&2
            exit 1
        fi
    done

    if [[ ! "$PORT" =~ ^[0-9]{1,5}$ ]] || ((10#$PORT < 1 || 10#$PORT > 65535)); then
        echo "PORT must be an available TCP port between 1 and 65535." >&2
        exit 1
    fi

    case "$NUXT_SURREAL_INFO_TYPE" in
        embedded)
            case "$NUXT_SURREAL_INFO_URL" in
                rocksdb://*) ;;
                *)
                    echo "NUXT_SURREAL_INFO_URL must use the rocksdb:// scheme for embedded mode." >&2
                    exit 1
                    ;;
            esac
            ;;
        remote)
            for name in NUXT_SURREAL_INFO_USERNAME NUXT_SURREAL_INFO_PASSWORD; do
                if [ -z "${!name:-}" ]; then
                    echo "Set $name in $ENV_FILE for remote SurrealDB mode." >&2
                    exit 1
                fi
            done

            case "$NUXT_SURREAL_INFO_URL" in
                */rpc) ;;
                *)
                    echo "NUXT_SURREAL_INFO_URL must point to a SurrealDB RPC endpoint in remote mode." >&2
                    exit 1
                    ;;
            esac
            ;;
        *)
            echo "NUXT_SURREAL_INFO_TYPE must be either embedded or remote." >&2
            exit 1
            ;;
    esac
}

validate_default_account_credentials() {
    ADMIN_EMAIL="${NUXT_SURREAL_ADMIN_EMAIL:-}"
    ADMIN_NAME="${NUXT_SURREAL_ADMIN_NAME:-}"
    ADMIN_PASSWORD="${NUXT_SURREAL_ADMIN_PASSWORD:-}"

    if [ -z "$ADMIN_EMAIL" ] && [ -z "$ADMIN_NAME" ] && [ -z "$ADMIN_PASSWORD" ]; then
        return
    fi

    if [ -z "$ADMIN_EMAIL" ] || [ -z "$ADMIN_NAME" ] || [ -z "$ADMIN_PASSWORD" ]; then
        echo "Set all NUXT_SURREAL_ADMIN_* values for the default account, or leave all three blank when an account already exists." >&2
        exit 1
    fi

    case "$ADMIN_PASSWORD" in
            admin123|change-this-password)
            echo "Replace the placeholder NUXT_SURREAL_ADMIN_PASSWORD before starting the service." >&2
            exit 1
            ;;
    esac
}

prepare_data_paths() {
    mkdir -p "$NUXT_DATA_PATH"

    if [ "$NUXT_SURREAL_INFO_TYPE" = "embedded" ]; then
        DATABASE_PATH="${NUXT_SURREAL_INFO_URL#rocksdb://}"
        mkdir -p "$(dirname "$DATABASE_PATH")"
    fi
}

install_service() {
    local -a enable_options=(--now)
    SERVICE_FILE="/etc/systemd/system/$SERVICE_NAME.service"
    require_service_access
    assert_service_instance

    NODE_BIN="${NODE_BIN:-$(command -v node)}"

    cat >"$SERVICE_FILE" <<SERVICE
[Unit]
Description=ClassicForum ($INSTANCE_NAME)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=$ROOT_DIR
Environment=NODE_BIN=$NODE_BIN
Environment=ENV_FILE=$ENV_FILE
Environment=INSTANCE_NAME=$INSTANCE_NAME
Environment=SERVICE_NAME=$SERVICE_NAME
ExecStart=$ROOT_DIR/installer.sh run
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVICE

    systemctl daemon-reload
    if [ "${INSTALL_DEBUG:-false}" != true ]; then
        enable_options=(--quiet --now)
    fi
    if ! systemctl enable "${enable_options[@]}" "$SERVICE_NAME"; then
        echo "Failed to install and start $SERVICE_NAME.service." >&2
        show_recent_app_logs >&2
        return 1
    fi

    if [ "${INSTALL_DEBUG:-false}" = true ]; then
        printf 'Installed service: %s.service\n' "$SERVICE_NAME"
        show_recent_app_logs
        echo "Check status with: ./installer.sh service status"
        echo "Follow logs with: journalctl -u $SERVICE_NAME -f"
    fi
    echo "ClassicForum is starting."
    printf 'Open in your browser: %s\n' "$NUXT_PUBLIC_BASE_URL"
    if [[ "$NUXT_PUBLIC_BASE_URL" =~ ^https?://(localhost|127[.]0[.]0[.]1|\[::1\])(:[0-9]+)?([/?#]|$) ]]; then
        echo "This address opens on this computer. To use another device, set up a public address."
    else
        echo "If your site uses a proxy, set it up before opening this address."
    fi
}

render_proxy_config() {
    local server_name="$1" port="$2" mode="$3" acme_dir="$4" cert_file="$5" key_file="$6" ipv6="$7"
    local listener=80
    if [ "$mode" = "tls" ]; then
        printf 'server {\n    listen 80;\n'
        if [ "$ipv6" = true ]; then
            printf '    listen [::]:80;\n'
        fi
        printf '    server_name %s;\n' "$server_name"
        if [ -n "$acme_dir" ]; then
            printf '    location ^~ /.well-known/acme-challenge/ { root "%s"; }\n' "$acme_dir"
        fi
        cat <<'PROXY'
    location / { return 301 https://$host$request_uri; }
}
PROXY
        listener="443 ssl"
    fi
    printf 'server {\n    listen %s;\n' "$listener"
    if [ "$ipv6" = true ]; then
        printf '    listen [::]:%s;\n' "$listener"
    fi
    printf '    server_name %s;\n' "$server_name"
    if [ "$mode" = "tls" ]; then
        printf '    ssl_certificate "%s";\n    ssl_certificate_key "%s";\n' "$cert_file" "$key_file"
    elif [ -n "$acme_dir" ]; then
        printf '    location ^~ /.well-known/acme-challenge/ { root "%s"; }\n' "$acme_dir"
    fi
    cat <<PROXY
    client_max_body_size 256m;

    location / {
        proxy_pass http://127.0.0.1:$port;
        proxy_http_version 1.1;
        proxy_set_header Host \$http_host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$http_host;
    }
}
PROXY
}

validate_proxy_inputs() {
    local server_name="$1" octet
    local -a octets
    local hostname_pattern='^([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)([.]([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?))*$'
    if (( ${#server_name} > 253 )) || [[ ! "$server_name" =~ $hostname_pattern ]]; then
        echo "Server name must be a DNS hostname or IPv4 address without wildcards or configuration characters." >&2
        exit 1
    fi
    if [[ "$server_name" =~ ^[0-9]+([.][0-9]+){3}$ ]]; then
        IFS=. read -r -a octets <<< "$server_name"
        for octet in "${octets[@]}"; do
            if [ "${#octet}" -gt 3 ] || { [ "${#octet}" -gt 1 ] && [[ "$octet" = 0* ]]; } ||
                ((10#$octet > 255)); then
                echo "Enter a valid IPv4 address." >&2
                exit 1
            fi
        done
    fi
    if [ ! -f "$ENV_FILE" ]; then
        echo "Missing environment file: $ENV_FILE" >&2
        exit 1
    fi

    load_environment
    if [[ ! "$PORT" =~ ^[0-9]{1,5}$ ]] || ((10#$PORT < 1 || 10#$PORT > 65535)); then
        echo "PORT must be a TCP port between 1 and 65535." >&2
        exit 1
    fi
}

validate_nginx_site() {
    local nginx_config="$1" server_name="$2" diagnostics status=0
    diagnostics="$(nginx -t -c "$nginx_config" 2>&1)" || status=$?
    if [ -n "$diagnostics" ]; then printf '%s\n' "$diagnostics" >&2; fi
    if [ "$status" -ne 0 ]; then return "$status"; fi
    if [[ "${diagnostics,,}" == *"[warn] conflicting server name \"${server_name,,}\" on "* ]]; then
        echo "Nginx has a conflicting site for $server_name. Run nginx -T to find the duplicate server_name." >&2
        return 1
    fi
}

proxy_generate() (
    local server_name="$1" ipv6="$2" proxy_directory="$DEPLOYMENT_ROOT/nginx" config_file temporary_file
    validate_proxy_inputs "$server_name"

    if [ -L "$proxy_directory" ]; then
        echo "Refusing to write through an Nginx config directory symlink: $proxy_directory" >&2
        exit 1
    fi
    mkdir -p "$proxy_directory"
    config_file="$proxy_directory/$SERVICE_NAME.conf"
    if [ -e "$config_file" ] || [ -L "$config_file" ]; then
        echo "Nginx config already exists; refusing to overwrite: $config_file" >&2
        exit 1
    fi

    temporary_file="$(mktemp "$proxy_directory/.${SERVICE_NAME}.conf.XXXXXX")"
    trap 'rm -f -- "$temporary_file"' EXIT
    render_proxy_config "$server_name" "$PORT" http "" "" "" "$ipv6" > "$temporary_file"
    chmod 644 "$temporary_file"
    if ! ln -- "$temporary_file" "$config_file"; then
        echo "Unable to create Nginx config without replacing an existing file: $config_file" >&2
        exit 1
    fi

    echo "Created per-instance Nginx config: $config_file"
    echo "Review it, enable it in your Nginx configuration, then run nginx -t before reloading Nginx."
)

write_proxy_environment() (
    local target temporary_file line name value escaped
    local base_url="$1" trusted_proxies="$2"
    local -A values=(
        [NUXT_PUBLIC_BASE_URL]="$base_url"
        [NUXT_TRUSTED_PROXIES]="$trusted_proxies"
    )
    if ! target="$(realpath -e -- "$ENV_FILE")" ||
        ! temporary_file="$(mktemp "$(dirname "$target")/.classicforum-env.XXXXXX")"; then
        echo "Cannot prepare the proxy environment update: $ENV_FILE" >&2
        exit 1
    fi
    trap 'rm -f -- "$temporary_file"' EXIT
    if ! cp -p -- "$target" "$temporary_file"; then
        echo "Cannot copy environment file for proxy setup: $ENV_FILE" >&2
        exit 1
    fi
    if ! {
        while IFS= read -r line || [ -n "$line" ]; do
            if [[ "$line" =~ ^[[:space:]]*(export[[:space:]]+)?(NUXT_PUBLIC_BASE_URL|NUXT_TRUSTED_PROXIES)[[:space:]]*= ]]; then
                name="${BASH_REMATCH[2]}"
                if [[ -v "values[$name]" ]]; then
                    value="${values[$name]}"
                    escaped="${value//\\/\\\\}"
                    escaped="${escaped//\"/\\\"}"
                    escaped="${escaped//\$/\\\$}"
                    escaped="${escaped//\`/\\\`}"
                    printf '%s="%s"\n' "$name" "$escaped" || exit 1
                    unset 'values[$name]'
                fi
            else
                printf '%s\n' "$line" || exit 1
            fi
        done < "$target" || exit 1
        for name in "${!values[@]}"; do
            value="${values[$name]}"
            escaped="${value//\\/\\\\}"
            escaped="${escaped//\"/\\\"}"
            escaped="${escaped//\$/\\\$}"
            escaped="${escaped//\`/\\\`}"
            printf '%s="%s"\n' "$name" "$escaped" || exit 1
        done
    } > "$temporary_file"; then
        echo "Cannot write proxy environment settings: $ENV_FILE" >&2
        exit 1
    fi
    if ! mv -fT -- "$temporary_file" "$target"; then
        echo "Cannot save proxy environment settings: $ENV_FILE" >&2
        exit 1
    fi
)

proxy_setup() (
    local server_name="$1" ipv6="$2" serve_acme="$3" proxy_directory="$DEPLOYMENT_ROOT/nginx" config_file meta_file
    local nginx_dir="${NGINX_CONFIG_DIR:-/etc/nginx}" certbot_dir="${CERTBOT_CONFIG_DIR:-/etc/letsencrypt}"
    local available enabled available_link="" enabled_link="" candidate target
    local choice cert_file="" key_file="" acme_dir="" legacy_file staged_file config_backup="" meta_temp="" previous_config
    local env_target="" env_backup="" env_original_hash="" env_written_hash="" config_hash="" saved_hash=""
    local old_config=false meta_existing=false available_existing=false enabled_existing=false created_available=false created_enabled=false config_written=false env_written=false
    local nginx_state nginx_touched=false app_state="" app_restart_attempted=false committed=false cert_attempted=false enable_renewal=false
    local trusted_proxies proxy_url="" configure_proxy_env=false
    local proxy_tls="${PROXY_TLS:-}" proxy_cert="${PROXY_CERT:-}" proxy_key="${PROXY_KEY:-}"
    local proxy_email="${PROXY_EMAIL:-}" proxy_agree="${PROXY_AGREE:-false}" proxy_renewal="${PROXY_RENEWAL:-}"
    local -a certbot_options=()

    case "$proxy_tls" in
        "") choice="" ;;
        http) choice=3 ;;
        existing) choice=2 ;;
        letsencrypt) choice=1 ;;
        *) echo "Choose --tls http, existing, or letsencrypt." >&2; exit 1 ;;
    esac
    if { [ -n "$proxy_cert" ] || [ -n "$proxy_key" ]; } && [ "$proxy_tls" != existing ]; then
        echo "--certificate and --private-key require --tls existing." >&2
        exit 1
    fi
    if { [ -n "$proxy_email" ] || [ "$proxy_agree" = true ] || [ -n "$proxy_renewal" ]; } && [ "$proxy_tls" != letsencrypt ]; then
        echo "--email, --agree-tos, and --renewal-timer require --tls letsencrypt." >&2
        exit 1
    fi
    if [ -n "$proxy_renewal" ] && [ "$proxy_renewal" != yes ] && [ "$proxy_renewal" != no ]; then
        echo "--renewal-timer must be yes or no." >&2
        exit 1
    fi
    if { [ -n "$proxy_email" ] && [ "$proxy_agree" != true ]; } ||
        { [ -z "$proxy_email" ] && [ "$proxy_agree" = true ]; }; then
        echo "Specify both --email and --agree-tos for unattended Certbot." >&2
        exit 1
    fi
    if [ "$NON_INTERACTIVE" = true ] && { [ -z "$choice" ] ||
        { [ "$choice" = 2 ] && { [ -z "$proxy_cert" ] || [ -z "$proxy_key" ]; }; } ||
        { [ "$choice" = 1 ] && { [ -z "$proxy_email" ] || [ "$proxy_agree" != true ] || [ -z "$proxy_renewal" ]; }; }; }; then
        echo "Non-interactive proxy setup requires all TLS choices and certificate details." >&2
        exit 1
    fi
    if [ -n "$proxy_email" ]; then
        certbot_options=(--non-interactive --email "$proxy_email" --agree-tos)
    fi
    validate_proxy_inputs "$server_name"
    require_service_access
    if ! command -v nginx >/dev/null 2>&1; then
        echo "Nginx is required. Install the nginx package before running proxy setup." >&2
        exit 1
    fi
    if [ ! -f "$nginx_dir/nginx.conf" ] || [ ! -d "$nginx_dir/sites-available" ] || [ ! -d "$nginx_dir/sites-enabled" ]; then
        echo "Expected an Ubuntu/Debian Nginx configuration under $nginx_dir." >&2
        exit 1
    fi
    available="$(realpath -e -- "$nginx_dir/sites-available")"
    enabled="$(realpath -e -- "$nginx_dir/sites-enabled")"
    nginx_dir="$(realpath -e -- "$nginx_dir")"

    if [ -z "$choice" ]; then
        echo "Choose TLS: [1] Let's Encrypt with Certbot, [2] existing certificate files, [3] HTTP only."
        if ! IFS= read -r -p "TLS choice [1/2/3]: " choice; then
            echo "Proxy setup cancelled." >&2
            exit 1
        fi
    fi
    case "$choice" in
        1)
            if [ "$serve_acme" = false ]; then
                echo "--no-serve-acme cannot be used with Let's Encrypt setup." >&2
                exit 1
            fi
            if ! command -v certbot >/dev/null 2>&1; then
                echo "Certbot is required for Let's Encrypt. Install certbot and retry." >&2
                exit 1
            fi
            cert_file="$certbot_dir/live/$server_name/fullchain.pem"
            key_file="$certbot_dir/live/$server_name/privkey.pem"
            if [ -e "$certbot_dir/live/$server_name" ] || [ -L "$certbot_dir/live/$server_name" ]; then
                echo "A Certbot certificate already exists for $server_name; select existing certificate files instead." >&2
                exit 1
            fi
            if [ -n "$proxy_renewal" ]; then
                candidate="$proxy_renewal"
            else
                echo "Certbot can enable a systemd renewal timer for all certificates on this host."
                if ! IFS= read -r -p "Enable and start certbot.timer? [y/N]: " candidate; then
                    echo "Proxy setup cancelled." >&2
                    exit 1
                fi
            fi
            case "$candidate" in
                y|Y|yes|YES)
                    if ! systemctl cat certbot.timer >/dev/null 2>&1; then
                        echo "certbot.timer is unavailable; configure Certbot renewal separately." >&2
                        exit 1
                    fi
                    enable_renewal=true
                    ;;
                ""|n|N|no|NO) ;;
                *) echo "Enter yes or no for the renewal timer." >&2; exit 1 ;;
            esac
            ;;
        2)
            cert_file="$proxy_cert"
            key_file="$proxy_key"
            if [ -z "$cert_file" ] && ! IFS= read -r -p "Full certificate chain path: " cert_file; then
                echo "Proxy setup cancelled." >&2; exit 1
            fi
            if [ -z "$key_file" ] && ! IFS= read -r -p "Private key path: " key_file; then
                echo "Proxy setup cancelled." >&2; exit 1
            fi
            if [ ! -f "$cert_file" ] || [ ! -f "$key_file" ]; then
                echo "Certificate and private key must be existing files." >&2
                exit 1
            fi
            case "$cert_file" in /*) ;; *) cert_file="$PWD/$cert_file" ;; esac
            case "$key_file" in /*) ;; *) key_file="$PWD/$key_file" ;; esac
            ;;
        3)
            if [[ "$server_name" =~ ^[0-9]+([.][0-9]+){3}$ ]]; then
                echo "HTTP is unencrypted: passwords and other data can be intercepted. Use this only for disposable testing."
                proxy_url="http://$server_name"
                configure_proxy_env=true
            fi
            ;;
        *)
            echo "Choose 1, 2, or 3 for TLS setup." >&2
            exit 1
            ;;
    esac
    if [ "$choice" != 3 ]; then
        proxy_url="https://$server_name"
        configure_proxy_env=true
    fi
    acquire_deployment_lock "$DEPLOYMENT_ROOT"
    if ! exec 8>>"$nginx_dir/.classicforum.lock" || ! flock -n 8; then
        echo "Another ClassicForum Nginx setup is running, or its lock cannot be opened." >&2
        exit 1
    fi
    if [ -L "$proxy_directory" ]; then
        echo "Refusing to write through an Nginx config directory symlink: $proxy_directory" >&2
        exit 1
    fi
    umask 022
    mkdir -p -m 755 "$proxy_directory"
    config_file="$proxy_directory/$SERVICE_NAME.conf"
    meta_file="$proxy_directory/$SERVICE_NAME.conf.sha256"
    if [ -L "$config_file" ] || [ -L "$meta_file" ]; then
        echo "Refusing to replace a symlinked ClassicForum Nginx config or metadata file." >&2
        exit 1
    fi
    legacy_file="$(mktemp "$proxy_directory/.classicforum-legacy.XXXXXX")"
    staged_file="$(mktemp "$proxy_directory/.classicforum-site.XXXXXX")"
    config_backup="$(mktemp "$proxy_directory/.classicforum-previous.XXXXXX")"
    meta_temp="$(mktemp "$proxy_directory/.classicforum-hash.XXXXXX")"

    proxy_cleanup() {
        local status=$? current_hash
        trap - EXIT
        if [ "$status" -ne 0 ] && [ "$committed" = false ]; then
            if [ "$env_written" = true ]; then
                current_hash="$(sha256sum -- "$env_target" 2>/dev/null | cut -d ' ' -f1 || true)"
                if [ ! -L "$env_target" ] && [ -f "$env_target" ] && [ "$current_hash" = "$env_written_hash" ]; then
                    if mv -fT -- "$env_backup" "$env_target"; then
                        env_backup=""
                        if [ "$app_restart_attempted" = true ] && ! systemctl restart "$SERVICE_NAME"; then
                            echo "Could not restart $SERVICE_NAME.service with the restored configuration." >&2
                        fi
                    else
                        echo "Could not restore the previous environment file: $env_target" >&2
                    fi
                else
                    echo "Environment changed during setup; leaving it untouched for manual recovery: $env_target" >&2
                fi
            fi
            if [ "$config_written" = true ]; then
                current_hash="$(sha256sum -- "$config_file" 2>/dev/null | cut -d ' ' -f1 || true)"
                if [ ! -L "$config_file" ] && [ -f "$config_file" ] && [ "$current_hash" = "$config_hash" ]; then
                    if [ "$created_enabled" = true ] && [ -L "$enabled_link" ] &&
                        [ "$(readlink -- "$enabled_link")" = "$available_link" ]; then
                        rm -f -- "$enabled_link"
                    fi
                    if [ "$created_available" = true ] && [ -L "$available_link" ] &&
                        [ "$(readlink -- "$available_link")" = "$config_file" ]; then
                        rm -f -- "$available_link"
                    fi
                    if [ "$old_config" = true ]; then
                        if mv -fT -- "$config_backup" "$config_file"; then
                            config_backup=""
                        else
                            echo "Could not restore the previous Nginx site: $config_file" >&2
                        fi
                    else
                        rm -f -- "$config_file"
                    fi
                    if [ "$nginx_touched" = true ]; then
                        if [ "$nginx_state" = active ]; then
                            if ! nginx -t -c "$nginx_dir/nginx.conf" || ! systemctl reload nginx; then
                                echo "Could not reload the restored Nginx configuration; inspect Nginx manually." >&2
                            fi
                        elif systemctl is-active --quiet nginx && ! systemctl stop nginx; then
                            echo "Could not stop Nginx after the failed setup." >&2
                        fi
                    fi
                else
                    echo "Nginx site changed during setup; leaving it untouched for manual recovery: $config_file" >&2
                fi
            fi
            if [ "$cert_attempted" = true ]; then
                echo "Certbot may have created certificate files in $certbot_dir; inspect them before retrying." >&2
            fi
        fi
        rm -f -- "$legacy_file" "$staged_file" "$meta_temp"
        [ -z "$config_backup" ] || rm -f -- "$config_backup"
        [ -z "$env_backup" ] || rm -f -- "$env_backup"
        exit "$status"
    }
    trap proxy_cleanup EXIT

    render_proxy_config "$server_name" "$PORT" http "" "" "" false > "$legacy_file"
    if [ -e "$config_file" ]; then
        if [ ! -f "$config_file" ]; then
            echo "Nginx config is not a regular file: $config_file" >&2
            exit 1
        fi
        old_config=true
        cp -p -- "$config_file" "$config_backup"
        saved_hash="$(sha256sum -- "$config_backup" | cut -d ' ' -f1)"
        if [ -e "$meta_file" ]; then
            meta_existing=true
            if [ ! -f "$meta_file" ] || [ "$(cat "$meta_file")" != "$saved_hash" ]; then
                echo "Nginx config was modified; review it manually before setup: $config_file" >&2
                exit 1
            fi
        elif ! cmp -s -- "$legacy_file" "$config_backup" &&
            ! cmp -s -- <(render_proxy_config "$server_name" "$PORT" http "" "" "" true) "$config_backup"; then
            echo "Existing Nginx config is not a recognizable generated site: $config_file" >&2
            exit 1
        fi
        previous_config="$(cat -- "$config_backup")"
        if [ -z "$ipv6" ] && grep -Fxq '    listen [::]:80;' <<< "$previous_config"; then
            ipv6=true
        fi
        if [ -z "$serve_acme" ] &&
            grep -Fxq "    location ^~ /.well-known/acme-challenge/ { root \"$proxy_directory/acme\"; }" <<< "$previous_config"; then
            serve_acme=true
        fi
    elif [ -e "$meta_file" ]; then
        echo "Nginx site metadata exists without its config: $meta_file" >&2
        exit 1
    fi
    if [ "$choice" = 1 ] || [ "$serve_acme" = true ]; then
        acme_dir="$proxy_directory/acme"
    fi
    for candidate in "$cert_file" "$key_file" "$acme_dir"; do
        [ -z "$candidate" ] && continue
        case "$candidate" in
            /*) ;;
            *) echo "Nginx paths must be absolute: $candidate" >&2; exit 1 ;;
        esac
        case "$candidate" in
            *'"'*|*'$'*|*'\'*|*$'\n'*|*$'\r'*)
                echo "Nginx paths cannot contain quotes, dollar signs, backslashes, or line breaks." >&2
                exit 1
                ;;
        esac
    done
    for candidate in "$available"/*; do
        [ -L "$candidate" ] || continue
        target="$(realpath -e -- "$candidate" 2>/dev/null || true)"
        if [ "$target" = "$config_file" ]; then
            if [ -n "$available_link" ]; then
                echo "Multiple Nginx sites reference $config_file; resolve them manually." >&2
                exit 1
            fi
            available_link="$candidate"
            available_existing=true
        fi
    done
    for candidate in "$enabled"/*; do
        [ -L "$candidate" ] || continue
        target="$(realpath -e -- "$candidate" 2>/dev/null || true)"
        if [ "$target" = "$config_file" ]; then
            if [ -n "$enabled_link" ]; then
                echo "Multiple enabled Nginx sites reference $config_file; resolve them manually." >&2
                exit 1
            fi
            enabled_link="$candidate"
            enabled_existing=true
        fi
    done
    if [ -z "$available_link" ]; then
        available_link="$available/classicforum-$SERVICE_NAME.conf"
        if [ -e "$available_link" ] || [ -L "$available_link" ]; then
            echo "Nginx site already exists; refusing to replace: $available_link" >&2
            exit 1
        fi
    fi
    if [ -z "$enabled_link" ]; then
        enabled_link="$enabled/classicforum-$SERVICE_NAME.conf"
        if [ -e "$enabled_link" ] || [ -L "$enabled_link" ]; then
            echo "Enabled Nginx site already exists; refusing to replace: $enabled_link" >&2
            exit 1
        fi
    fi

    nginx_state="$(systemctl is-active nginx 2>/dev/null || true)"
    case "$nginx_state" in
        active|inactive|failed) ;;
        *) echo "Cannot determine Nginx service state: $nginx_state" >&2; exit 1 ;;
    esac
    if [ "$configure_proxy_env" = true ]; then
        app_state="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || true)"
        case "$app_state" in
            active) assert_service_instance ;;
            inactive|failed|unknown) ;;
            *) echo "Cannot determine $SERVICE_NAME.service state: $app_state" >&2; exit 1 ;;
        esac
        env_target="$(realpath -e -- "$ENV_FILE")"
        env_backup="$(mktemp "$(dirname "$env_target")/.classicforum-env-backup.XXXXXX")"
        cp -p -- "$env_target" "$env_backup"
        env_original_hash="$(sha256sum -- "$env_target" | cut -d ' ' -f1)"
    fi
    if [ -n "$acme_dir" ]; then
        for candidate in "$acme_dir" "$acme_dir/.well-known" "$acme_dir/.well-known/acme-challenge"; do
            if [ -L "$candidate" ] || { [ -e "$candidate" ] && [ ! -d "$candidate" ]; }; then
                echo "Refusing an unsafe ACME webroot path: $candidate" >&2
                exit 1
            fi
            if [ ! -d "$candidate" ]; then
                mkdir -m 755 "$candidate"
            fi
            if [ "$(stat -c '%u' "$candidate")" != 0 ] || (( (8#$(stat -c '%a' "$candidate") & 8#022) != 0 )); then
                echo "ACME webroot directories must be root-owned and not group- or world-writable: $candidate" >&2
                exit 1
            fi
        done
    fi
    if [ "$choice" = 2 ]; then
        render_proxy_config "$server_name" "$PORT" tls "$acme_dir" "$cert_file" "$key_file" "$ipv6" > "$staged_file"
    else
        render_proxy_config "$server_name" "$PORT" http "$acme_dir" "" "" "$ipv6" > "$staged_file"
    fi
    chmod 644 "$staged_file"
    if [ "$old_config" = true ]; then
        if [ "$(sha256sum -- "$config_file" | cut -d ' ' -f1)" != "$saved_hash" ]; then
            echo "Nginx site changed during setup: $config_file" >&2
            exit 1
        fi
        mv -fT -- "$staged_file" "$config_file"
    elif ! ln -T -- "$staged_file" "$config_file"; then
        echo "Cannot create Nginx site without replacing an existing file: $config_file" >&2
        exit 1
    fi
    config_written=true
    config_hash="$(sha256sum -- "$config_file" | cut -d ' ' -f1)"
    if [ "$available_existing" = false ]; then
        ln -sT -- "$config_file" "$available_link"
        created_available=true
    elif [ "$(realpath -e -- "$available_link")" != "$config_file" ]; then
        echo "Nginx site link changed during setup: $available_link" >&2
        exit 1
    fi
    if [ "$enabled_existing" = false ]; then
        ln -sT -- "$available_link" "$enabled_link"
        created_enabled=true
    elif [ "$(realpath -e -- "$enabled_link")" != "$config_file" ]; then
        echo "Enabled Nginx site link changed during setup: $enabled_link" >&2
        exit 1
    fi
    if ! validate_nginx_site "$nginx_dir/nginx.conf" "$server_name"; then
        echo "Nginx configuration validation failed; reverting the site." >&2
        exit 1
    fi
    nginx_touched=true
    if [ "$nginx_state" = active ]; then
        if ! systemctl reload nginx; then
            echo "Nginx reload failed; reverting the site." >&2
            exit 1
        fi
    else
        if ! systemctl start nginx; then
            echo "Nginx start failed; reverting the site." >&2
            exit 1
        fi
    fi
    if [ "$choice" = 1 ]; then
        if [ "${#certbot_options[@]}" -eq 0 ]; then
            echo "Certbot will request any required contact details and consent. Public DNS and port 80 must reach this server."
        fi
        echo "Nginx must be able to traverse and read the ACME webroot: $acme_dir"
        cert_attempted=true
        if ! certbot certonly --webroot -w "$acme_dir" -d "$server_name" --cert-name "$server_name" \
            --config-dir "$certbot_dir" --deploy-hook 'systemctl reload nginx' "${certbot_options[@]}"; then
            echo "Certbot certificate issuance failed; reverting the Nginx site." >&2
            exit 1
        fi
        if [ ! -f "$cert_file" ] || [ ! -f "$key_file" ]; then
            echo "Certbot did not produce the expected certificate and key." >&2
            exit 1
        fi
        staged_file="$(mktemp "$proxy_directory/.classicforum-site.XXXXXX")"
        render_proxy_config "$server_name" "$PORT" tls "$acme_dir" "$cert_file" "$key_file" "$ipv6" > "$staged_file"
        chmod 644 "$staged_file"
        if [ "$(sha256sum -- "$config_file" | cut -d ' ' -f1)" != "$config_hash" ]; then
            echo "Nginx site changed during certificate setup: $config_file" >&2
            exit 1
        fi
        mv -fT -- "$staged_file" "$config_file"
        config_hash="$(sha256sum -- "$config_file" | cut -d ' ' -f1)"
        if ! validate_nginx_site "$nginx_dir/nginx.conf" "$server_name" || ! systemctl reload nginx; then
            echo "Nginx TLS validation or reload failed; reverting the site." >&2
            exit 1
        fi
    fi
    if [ "$configure_proxy_env" = true ]; then
        if [ -L "$env_target" ] || [ ! -f "$env_target" ] ||
            [ "$(sha256sum -- "$env_target" | cut -d ' ' -f1)" != "$env_original_hash" ]; then
            echo "Environment file changed during proxy setup: $ENV_FILE" >&2
            exit 1
        fi
        trusted_proxies="${NUXT_TRUSTED_PROXIES:-}"
        case ",$trusted_proxies," in
            *,127.0.0.1,*) ;;
            *) trusted_proxies="${trusted_proxies:+$trusted_proxies,}127.0.0.1" ;;
        esac
        case "$trusted_proxies" in
            *$'\n'*|*$'\r'*) echo "Trusted proxies cannot contain line breaks." >&2; exit 1 ;;
        esac
        if ! write_proxy_environment "$proxy_url" "$trusted_proxies"; then
            echo "Could not update app settings; reverting the Nginx site." >&2
            exit 1
        fi
        env_written=true
        env_written_hash="$(sha256sum -- "$env_target" | cut -d ' ' -f1)"
        if [ "$app_state" = active ]; then
            app_restart_attempted=true
            if ! systemctl restart "$SERVICE_NAME"; then
                echo "Could not restart $SERVICE_NAME.service; reverting proxy settings." >&2
                exit 1
            fi
        else
            echo "Start $SERVICE_NAME.service to apply the updated public URL and trusted proxies."
        fi
    else
        echo "HTTP-only setup does not change the app URL or trusted proxies; review $ENV_FILE before starting the app."
    fi
    if [ "$choice" = 1 ] && [ "$enable_renewal" = true ]; then
        if ! systemctl enable --now certbot.timer; then
            echo "Could not enable certbot.timer; check its state and configure renewal manually." >&2
            exit 1
        fi
    fi
    if [ "$(sha256sum -- "$config_file" | cut -d ' ' -f1)" != "$config_hash" ] ||
        [ "$(realpath -e -- "$available_link")" != "$config_file" ] ||
        [ "$(realpath -e -- "$enabled_link")" != "$config_file" ]; then
        echo "Nginx site or links changed during setup; inspect them manually." >&2
        exit 1
    fi
    if [ "$env_written" = true ] && { [ -L "$env_target" ] || [ ! -f "$env_target" ] ||
        [ "$(sha256sum -- "$env_target" | cut -d ' ' -f1)" != "$env_written_hash" ]; }; then
        echo "Environment file changed during proxy setup: $ENV_FILE" >&2
        exit 1
    fi
    if [ -L "$meta_file" ] ||
        { [ "$meta_existing" = true ] && { [ ! -f "$meta_file" ] || [ "$(cat "$meta_file")" != "$saved_hash" ]; }; } ||
        { [ "$meta_existing" = false ] && [ -e "$meta_file" ]; }; then
        echo "Nginx site metadata changed during setup: $meta_file" >&2
        exit 1
    fi
    printf '%s\n' "$config_hash" > "$meta_temp"
    chmod 600 "$meta_temp"
    mv -fT -- "$meta_temp" "$meta_file"
    committed=true
    echo "Configured and enabled Nginx site for $server_name: $config_file"
    if [ "$choice" = 1 ]; then
        echo "Keep the ACME webroot in place. Certbot is configured to reload Nginx after renewal."
        if [ "$enable_renewal" = false ]; then
            echo "Configure and verify a Certbot renewal schedule before the certificate expires."
        fi
    elif [ -n "$acme_dir" ]; then
        echo "Serving HTTP-01 challenges from $acme_dir. Manage certificate issuance, renewal, and reloads separately."
    fi
)

run_foreground() {
    echo "Starting forum on ${NUXT_PUBLIC_BASE_URL}"
    NODE_BIN="${NODE_BIN:-$(command -v node)}"
    exec "$NODE_BIN" "$SERVER_ENTRY"
}

setup_file_logging() {
    local log_file="$1"

    if ! command -v tee >/dev/null 2>&1 || ! (umask 077; mkdir -p "$LOG_DIR" && touch "$log_file") || ! chmod 600 "$log_file"; then
        echo "Unable to write log file $log_file; continuing without file logging." >&2
        return
    fi

    exec 3>&1 4>&2
    exec > >(tee -a "$log_file")
    LOG_STDOUT_PID=$!
    exec 2> >(tee -a "$log_file" >&4)
    LOG_STDERR_PID=$!
}

show_recent_app_logs() {
    echo "Recent application log output (last 50 lines):"
    if [ -s "$APP_LOG_FILE" ]; then
        tail -n 50 "$APP_LOG_FILE"
    else
        echo "No application log output is available yet at $APP_LOG_FILE."
    fi
}

backup_service_was_active=false

restore_backup_service() {
    local backup_exit_status=$?
    trap - EXIT

    if [ "$backup_service_was_active" = true ]; then
        if systemctl start "$SERVICE_NAME"; then
            echo "Restarted $SERVICE_NAME.service"
        else
            echo "Failed to restart $SERVICE_NAME.service after backup." >&2
            backup_exit_status=1
        fi
    fi

    exit "$backup_exit_status"
}

backup_embedded() {
    if [ ! -f "$ENV_FILE" ]; then
        echo "Missing environment file: $ENV_FILE" >&2
        exit 1
    fi

    require_service_access
    acquire_deployment_lock "$DEPLOYMENT_ROOT"
    load_environment

    if [ "${NUXT_SURREAL_INFO_TYPE:-}" = "remote" ]; then
        echo "Remote SurrealDB is not included in an installer backup. Use the SurrealDB CLI procedure in docs/Backups.md." >&2
        exit 1
    fi

    assert_service_instance

    if [ "${NUXT_SURREAL_INFO_TYPE:-}" != "embedded" ]; then
        echo "Installer backups require embedded SurrealDB mode." >&2
        exit 1
    fi

    case "${NUXT_SURREAL_INFO_URL:-}" in
        rocksdb://*) ;;
        *)
            echo "NUXT_SURREAL_INFO_URL must identify a rocksdb:// database directory." >&2
            exit 1
            ;;
    esac

    local database_path
    if [ "${NUXT_SURREAL_INFO_URL#rocksdb://}" = "" ]; then
        echo "NUXT_SURREAL_INFO_URL must identify a database directory." >&2
        exit 1
    fi
    database_path="${NUXT_SURREAL_INFO_URL#rocksdb://}"
    if [ "${database_path#/}" = "$database_path" ]; then
        database_path="$ROOT_DIR/$database_path"
    fi
    if [ ! -d "$database_path" ]; then
        echo "Embedded database directory not found: $database_path" >&2
        exit 1
    fi

    local environment_path
    local backup_directory
    local backup_timestamp
    local backup_archive
    local checksum_file
    local service_state

    database_path="$(realpath "$database_path")"
    environment_path="$(realpath "$ENV_FILE")"
    backup_directory="${BACKUP_DIR:-$(dirname "$environment_path")/backups}"
    mkdir -p "$backup_directory"
    chmod 700 "$backup_directory"
    backup_directory="$(realpath "$backup_directory")"

    service_state="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || true)"
    case "$service_state" in
        active)
            backup_service_was_active=true
            trap restore_backup_service EXIT
            echo "Stopping $SERVICE_NAME.service for a consistent embedded database backup"
            systemctl stop "$SERVICE_NAME"
            ;;
        inactive)
            echo "$SERVICE_NAME.service is not running"
            ;;
        *)
            echo "Cannot safely back up while $SERVICE_NAME.service is in state '$service_state'." >&2
            exit 1
            ;;
    esac

    umask 077
    backup_timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
    backup_archive="$backup_directory/classicforum-db-$backup_timestamp-$$.tar.gz"
    checksum_file="$backup_archive.sha256"

    tar -czf "$backup_archive" \
        -C "$(dirname "$database_path")" "$(basename "$database_path")"
    gzip -t "$backup_archive"
    tar -tzf "$backup_archive" >/dev/null
    (
        cd "$backup_directory"
        sha256sum "$(basename "$backup_archive")" >"$(basename "$checksum_file")"
    )
    chmod 600 "$backup_archive" "$checksum_file"

    echo "Created backup: $backup_archive"
    echo "Created checksum: $checksum_file"
}

restore_service_was_active=false
restore_temp_dir=""
restore_database_path=""
restore_rollback_path=""
restore_original_moved=false
restore_completed=false

finish_restore() {
    local restore_exit_status=$?
    trap - EXIT

    if [ "$restore_original_moved" = true ] && [ "$restore_completed" != true ] && [ ! -e "$restore_database_path" ]; then
        if mv "$restore_rollback_path" "$restore_database_path"; then
            echo "Restored the previous database after the restore operation failed."
        else
            echo "Failed to roll back the previous database at $restore_rollback_path." >&2
            restore_exit_status=1
        fi
    fi

    if [ -n "$restore_temp_dir" ] && [ -d "$restore_temp_dir" ]; then
        rm -rf -- "$restore_temp_dir"
    fi

    if [ "$restore_service_was_active" = true ]; then
        if systemctl start "$SERVICE_NAME"; then
            echo "Restarted $SERVICE_NAME.service"
        else
            echo "Failed to restart $SERVICE_NAME.service after restore." >&2
            restore_exit_status=1
        fi
    fi

    exit "$restore_exit_status"
}

restore_embedded() {
    local requested_archive="${1:-}"
    local assume_yes="${2:-false}"
    local environment_path
    local backup_directory
    local backup_archive
    local archive_contents
    local database_path
    local database_name
    local database_parent
    local staged_database
    local ownership_reference
    local service_state
    local member confirmation

    if [ ! -f "$ENV_FILE" ]; then
        echo "Missing environment file: $ENV_FILE" >&2
        exit 1
    fi

    require_service_access
    if [ "$DRY_RUN" != true ]; then
        acquire_deployment_lock "$DEPLOYMENT_ROOT"
    fi
    load_environment

    if [ "${NUXT_SURREAL_INFO_TYPE:-}" != "embedded" ]; then
        echo "Installer restore requires embedded SurrealDB mode." >&2
        exit 1
    fi

    case "${NUXT_SURREAL_INFO_URL:-}" in
        rocksdb://*) ;;
        *)
            echo "NUXT_SURREAL_INFO_URL must identify a rocksdb:// database directory." >&2
            exit 1
            ;;
    esac

    database_path="${NUXT_SURREAL_INFO_URL#rocksdb://}"
    if [ -z "$database_path" ]; then
        echo "NUXT_SURREAL_INFO_URL must identify a database directory." >&2
        exit 1
    fi
    if [ "${database_path#/}" = "$database_path" ]; then
        database_path="$ROOT_DIR/$database_path"
    fi
    database_path="$(realpath -m "$database_path")"
    database_name="$(basename "$database_path")"
    if [ "$database_name" = "/" ] || [ "$database_name" = "." ]; then
        echo "NUXT_SURREAL_INFO_URL must identify a database directory, not its parent." >&2
        exit 1
    fi

    environment_path="$(realpath "$ENV_FILE")"
    backup_directory="${BACKUP_DIR:-$(dirname "$environment_path")/backups}"
    if [ ! -d "$backup_directory" ]; then
        echo "Backup directory not found: $backup_directory" >&2
        exit 1
    fi
    backup_directory="$(realpath "$backup_directory")"

    if [ -n "$requested_archive" ]; then
        backup_archive="$requested_archive"
    else
        local latest_archive_name
        latest_archive_name="$(find "$backup_directory" -maxdepth 1 -type f -name 'classicforum-db-*.tar.gz' -printf '%f\n' | LC_ALL=C sort -r | head -n 1)"
        if [ -z "$latest_archive_name" ]; then
            echo "No embedded database backups found in $backup_directory." >&2
            exit 1
        fi
        backup_archive="$backup_directory/$latest_archive_name"
    fi

    if [ ! -f "$backup_archive" ]; then
        echo "Backup archive not found: $backup_archive" >&2
        exit 1
    fi
    backup_archive="$(realpath -- "$backup_archive")"

    local checksum_file="$backup_archive.sha256"
    if [ ! -f "$checksum_file" ]; then
        echo "Backup checksum not found: $checksum_file" >&2
        exit 1
    fi
    (
        cd "$(dirname "$backup_archive")"
        sha256sum -c -- "$(basename "$checksum_file")"
    )
    gzip -t "$backup_archive"

    archive_contents="$(tar -tzf "$backup_archive")"
    if [ -z "$archive_contents" ]; then
        echo "Backup archive is empty: $backup_archive" >&2
        exit 1
    fi
    while IFS= read -r member; do
        case "$member" in
            "$database_name/"|"$database_name/"*) ;;
            *)
                echo "Backup archive contains an unexpected path: $member" >&2
                exit 1
                ;;
        esac
        case "$member" in
            /*|../*|*/../*|*/..|*//* )
                echo "Backup archive contains an unsafe path: $member" >&2
                exit 1
                ;;
        esac
    done <<< "$archive_contents"

    assert_service_instance

    database_parent="$(dirname "$database_path")"
    if [ "$DRY_RUN" = true ]; then
        service_state="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || true)"
        case "$service_state" in
            active|inactive) ;;
            *) echo "Cannot safely restore while $SERVICE_NAME.service is in state '$service_state'." >&2; exit 1 ;;
        esac
        printf 'Would restore %s from %s.\n' "$database_path" "$backup_archive"
        if [ -e "$database_path" ]; then
            echo "The existing database would be preserved alongside it."
        fi
        if [ "$service_state" = active ]; then
            echo "The service would be stopped and restarted."
        fi
        echo "Preview only; extraction and service changes were not tested."
        return
    fi
    if [ "$assume_yes" != true ]; then
        if [ "$NON_INTERACTIVE" = true ] || [ ! -t 0 ]; then
            echo "Restore needs confirmation; pass --yes to run non-interactively." >&2
            exit 1
        fi
        printf 'Restore %s from %s? The current database will be preserved. [y/N] ' "$database_path" "$backup_archive"
        if ! IFS= read -r confirmation; then
            echo "Restore cancelled." >&2
            exit 1
        fi
        case "$confirmation" in
            y|Y|yes|YES) ;;
            *) echo "Restore cancelled."; return ;;
        esac
    fi
    mkdir -p "$database_parent"
    restore_temp_dir="$(mktemp -d "$database_parent/.classicforum-restore.XXXXXX")"
    chmod 700 "$restore_temp_dir"
    restore_database_path="$database_path"
    restore_rollback_path="$database_path.before-restore-$(date -u +%Y%m%dT%H%M%SZ)-$$"
    trap finish_restore EXIT

    tar -xzf "$backup_archive" -C "$restore_temp_dir"
    staged_database="$restore_temp_dir/$database_name"
    if [ ! -d "$staged_database" ]; then
        echo "Backup does not contain the configured database directory: $database_name" >&2
        exit 1
    fi
    if [ -e "$database_path" ]; then
        ownership_reference="$database_path"
    else
        ownership_reference="$database_parent"
    fi
    chown -R --reference="$ownership_reference" "$staged_database"

    service_state="$(systemctl is-active "$SERVICE_NAME" 2>/dev/null || true)"
    case "$service_state" in
        active)
            restore_service_was_active=true
            echo "Stopping $SERVICE_NAME.service for database restore"
            systemctl stop "$SERVICE_NAME"
            ;;
        inactive)
            echo "$SERVICE_NAME.service is not running"
            ;;
        *)
            echo "Cannot safely restore while $SERVICE_NAME.service is in state '$service_state'." >&2
            exit 1
            ;;
    esac

    if [ -e "$database_path" ]; then
        if [ -e "$restore_rollback_path" ]; then
            echo "Rollback path already exists: $restore_rollback_path" >&2
            exit 1
        fi
        mv "$database_path" "$restore_rollback_path"
        restore_original_moved=true
    fi

    mv "$staged_database" "$database_path"
    restore_completed=true
    echo "Restored database from: $backup_archive"
    if [ "$restore_original_moved" = true ]; then
        echo "Previous database preserved at: $restore_rollback_path"
    fi
}

uninstall_deployment() (
    local assume_yes=false option confirmation release_path parent passwd_entries account home
    local service_file="/etc/systemd/system/$SERVICE_NAME.service"
    local service_load_state="" service_exists=false nginx_dir="${NGINX_CONFIG_DIR:-/etc/nginx}"
    local config_file="$DEPLOYMENT_ROOT/nginx/$SERVICE_NAME.conf" meta_file="$DEPLOYMENT_ROOT/nginx/$SERVICE_NAME.conf.sha256"
    local available enabled candidate target available_link="" enabled_link=""
    local available_target="" enabled_target="" nginx_state="" config_hash
    local available_removed=false enabled_removed=false

    check_deployment_mounts() {
        local mounts mountpoint decoded_mount
        if ! command -v findmnt >/dev/null 2>&1 || ! mounts="$(findmnt -rn -o TARGET)"; then
            echo "findmnt is required to check for mounted data before uninstalling." >&2
            return 1
        fi
        while IFS= read -r mountpoint; do
            decoded_mount="$(printf '%b' "$mountpoint")"
            case "$decoded_mount" in
                "$DEPLOYMENT_ROOT"|"$DEPLOYMENT_ROOT"/*)
                    echo "Unmount data inside the deployment before uninstalling: $decoded_mount" >&2
                    return 1
                    ;;
            esac
        done <<< "$mounts"
    }

    restore_uninstall_nginx() {
        local failed=false
        if [ "$available_removed" = true ] && ! ln -sT -- "$available_target" "$available_link"; then
            echo "Could not restore the Nginx site: $available_link" >&2
            failed=true
        fi
        if [ "$enabled_removed" = true ] && ! ln -sT -- "$enabled_target" "$enabled_link"; then
            echo "Could not restore the enabled Nginx site: $enabled_link" >&2
            failed=true
        fi
        if [ "$failed" = false ] && [ "$enabled_removed" = true ] && [ "$nginx_state" = active ]; then
            if ! nginx -t -c "$nginx_dir/nginx.conf" || ! systemctl reload nginx; then
                echo "Could not reload the restored Nginx site; inspect it manually." >&2
                failed=true
            fi
        fi
        [ "$failed" = false ]
    }

    for option in "$@"; do
        case "$option" in
            --yes)
                if [ "$assume_yes" = true ]; then usage uninstall >&2; exit 1; fi
                assume_yes=true
                ;;
            *) usage uninstall >&2; exit 1 ;;
        esac
    done
    require_service_access
    if [ "$(basename "$DEPLOYMENT_ROOT")" != forum ] ||
        [[ ! "$(basename "$ROOT_DIR")" =~ ^[0-9]{4}[.][0-9]+[.][0-9]+$ ]] ||
        [ ! -f "$SERVER_ENTRY" ]; then
        echo "Run uninstall from a packaged release in a forum/<version> directory." >&2
        exit 1
    fi
    release_path="$(realpath -e -- "$ROOT_DIR")"
    if [ "$(dirname "$release_path")" != "$DEPLOYMENT_ROOT" ]; then
        echo "Refusing to uninstall through a release directory symlink." >&2
        exit 1
    fi
    parent="$DEPLOYMENT_ROOT"
    if [ -f "$DEPLOYMENT_ROOT/HEAD" ] && [ -d "$DEPLOYMENT_ROOT/objects" ] && [ -d "$DEPLOYMENT_ROOT/refs" ]; then
        echo "Refusing to uninstall a Git repository: $DEPLOYMENT_ROOT" >&2
        exit 1
    fi
    while :; do
        if [ -e "$parent/.git" ] || [ -L "$parent/.git" ]; then
            echo "Refusing to uninstall a deployment inside a Git working tree: $DEPLOYMENT_ROOT" >&2
            exit 1
        fi
        [ "$parent" != / ] || break
        parent="$(dirname "$parent")"
    done
    if ! passwd_entries="$(getent passwd)"; then
        echo "Cannot check user home directories; refusing to uninstall." >&2
        exit 1
    fi
    while IFS=: read -r account _ _ _ _ home _; do
        case "$home" in
            /*)
                if [ "$(realpath -m -- "$home")" = "$DEPLOYMENT_ROOT" ]; then
                    echo "Refusing to remove a user home directory: $DEPLOYMENT_ROOT" >&2
                    exit 1
                fi
                ;;
        esac
    done <<< "$passwd_entries"
    check_deployment_mounts

    printf 'Uninstall %s.service and remove %s?\n' "$SERVICE_NAME" "$DEPLOYMENT_ROOT"
    echo "This permanently deletes everything in that directory, including configuration, data, media, and backups."
    echo "Back up anything you want to keep. External data, other services, and certificates are not removed."
    echo "Make sure no other services or installer operations are using this directory."
    echo "Certificates using this directory for renewal will need a new renewal setup."
    if [ "$DRY_RUN" != true ] && [ "$assume_yes" != true ]; then
        if [ "$NON_INTERACTIVE" = true ]; then
            echo "Uninstall needs confirmation; pass --yes to run non-interactively." >&2
            exit 1
        fi
        if ! IFS= read -r -p "Continue? [y/N]: " confirmation; then
            echo "Uninstall cancelled." >&2
            exit 1
        fi
        case "$confirmation" in
            y|Y|yes|YES) ;;
            *) echo "Uninstall cancelled."; exit 0 ;;
        esac
    fi

    if [ "$DRY_RUN" != true ]; then
        acquire_deployment_lock "$DEPLOYMENT_ROOT"
    fi
    check_deployment_mounts
    if [ -e "$service_file" ] || [ -L "$service_file" ]; then
        if [ ! -f "$service_file" ] || [ -L "$service_file" ] ||
            [ "$(stat -c '%u' "$service_file")" != 0 ] ||
            (( (8#$(stat -c '%a' "$service_file") & 8#022) != 0 )); then
            echo "Refusing to remove an unsafe systemd unit: $service_file" >&2
            exit 1
        fi
        assert_service_instance
        service_exists=true
    else
        if ! service_load_state="$(systemctl show "$SERVICE_NAME" --property=LoadState --value)"; then
            echo "Cannot inspect $SERVICE_NAME.service; refusing to remove the deployment." >&2
            exit 1
        fi
        if [ "$service_load_state" != not-found ]; then
            echo "Service $SERVICE_NAME is not installed as a managed unit at $service_file; inspect it manually." >&2
            exit 1
        fi
    fi

    if [ -L "$DEPLOYMENT_ROOT/nginx" ] || [ -L "$config_file" ] || [ -L "$meta_file" ]; then
        echo "Refusing to remove a symlinked Nginx configuration; inspect it manually." >&2
        exit 1
    fi
    if [ -d "$nginx_dir/sites-available" ] && [ -d "$nginx_dir/sites-enabled" ]; then
        nginx_dir="$(realpath -e -- "$nginx_dir")"
        available="$(realpath -e -- "$nginx_dir/sites-available")"
        enabled="$(realpath -e -- "$nginx_dir/sites-enabled")"
        if [ "$DRY_RUN" != true ]; then
            if ! exec 8>>"$nginx_dir/.classicforum.lock" || ! flock -n 8; then
                echo "Another ClassicForum Nginx setup is running, or its lock cannot be opened." >&2
                exit 1
            fi
        fi
        for candidate in "$available"/* "$enabled"/*; do
            [ -L "$candidate" ] || continue
            target="$(realpath -m -- "$candidate")"
            case "$target" in
                "$DEPLOYMENT_ROOT"|"$DEPLOYMENT_ROOT"/*)
                    if [ "$target" != "$config_file" ]; then
                        echo "Another Nginx site references this deployment; inspect it before uninstalling: $candidate" >&2
                        exit 1
                    fi
                    if [ "$(dirname "$candidate")" = "$available" ]; then
                        if [ -n "$available_link" ]; then
                            echo "Multiple Nginx sites reference this deployment; inspect them manually." >&2
                            exit 1
                        fi
                        available_link="$candidate"
                        available_target="$(readlink -- "$candidate")"
                    else
                        if [ -n "$enabled_link" ]; then
                            echo "Multiple enabled Nginx sites reference this deployment; inspect them manually." >&2
                            exit 1
                        fi
                        enabled_link="$candidate"
                        enabled_target="$(readlink -- "$candidate")"
                    fi
                    ;;
            esac
        done
    elif [ -e "$config_file" ] || [ -e "$meta_file" ]; then
        echo "Cannot inspect the Nginx site layout under $nginx_dir; remove any manual integration first." >&2
        exit 1
    fi
    if [ -n "$available_link" ] || [ -n "$enabled_link" ]; then
        if [ ! -f "$config_file" ] || [ ! -f "$meta_file" ]; then
            echo "Nginx site is not an installer-managed site; remove it manually before uninstalling." >&2
            exit 1
        fi
        config_hash="$(sha256sum -- "$config_file" | cut -d ' ' -f1)"
        if [ "$(cat "$meta_file")" != "$config_hash" ]; then
            echo "Nginx site was modified; remove or restore it manually before uninstalling: $config_file" >&2
            exit 1
        fi
    fi
    if [ -n "$enabled_link" ]; then
        if ! command -v nginx >/dev/null 2>&1 || [ ! -f "$nginx_dir/nginx.conf" ]; then
            echo "Nginx is required to safely remove the enabled site." >&2
            exit 1
        fi
        nginx_state="$(systemctl is-active nginx 2>/dev/null || true)"
        case "$nginx_state" in
            active|inactive|failed) ;;
            *) echo "Cannot determine Nginx service state: $nginx_state" >&2; exit 1 ;;
        esac
        if [ ! -L "$enabled_link" ] || [ "$(readlink -- "$enabled_link")" != "$enabled_target" ]; then
            echo "Enabled Nginx site changed during uninstall: $enabled_link" >&2
            exit 1
        fi
    fi
    if [ "$DRY_RUN" = true ]; then
        if [ "$service_exists" = true ]; then
            echo "Would stop, disable, and remove $SERVICE_NAME.service."
        fi
        if [ -n "$available_link" ] || [ -n "$enabled_link" ]; then
            echo "Would remove the managed Nginx site."
        fi
        if [ -n "$enabled_link" ] && [ "$nginx_state" = active ]; then
            echo "Would reload Nginx."
        fi
        echo "Would remove $DEPLOYMENT_ROOT and everything inside it."
        echo "Preview only; service changes and Nginx reload were not tested."
        exit 0
    fi
    if [ -n "$enabled_link" ]; then
        rm -- "$enabled_link"
        enabled_removed=true
        if ! nginx -t -c "$nginx_dir/nginx.conf"; then
            echo "Nginx validation failed; restoring the enabled site." >&2
            if ! ln -sT -- "$enabled_target" "$enabled_link"; then
                echo "Could not restore the enabled Nginx site: $enabled_link" >&2
            fi
            exit 1
        fi
        if [ "$nginx_state" = active ] && ! systemctl reload nginx; then
            echo "Nginx reload failed; restoring the enabled site." >&2
            if ! ln -sT -- "$enabled_target" "$enabled_link"; then
                echo "Could not restore the enabled Nginx site: $enabled_link" >&2
            elif ! nginx -t -c "$nginx_dir/nginx.conf" || ! systemctl reload nginx; then
                echo "Could not reload the restored Nginx site; inspect it manually." >&2
            fi
            exit 1
        fi
    fi
    if [ -n "$available_link" ]; then
        if [ ! -L "$available_link" ] || [ "$(readlink -- "$available_link")" != "$available_target" ]; then
            echo "Nginx site changed during uninstall: $available_link" >&2
            echo "Inspect the enabled site before restoring it: $enabled_link" >&2
            exit 1
        fi
        rm -- "$available_link"
        available_removed=true
    fi
    if [ "$service_exists" = true ]; then
        if ! systemctl disable --now "$SERVICE_NAME"; then
            echo "Could not stop and disable $SERVICE_NAME.service. Deployment data was not removed." >&2
            restore_uninstall_nginx || true
            exit 1
        fi
        if ! rm -- "$service_file"; then
            echo "Could not remove $SERVICE_NAME.service. Deployment data was not removed." >&2
            restore_uninstall_nginx || true
            exit 1
        fi
        if ! systemctl daemon-reload; then
            echo "Removed $SERVICE_NAME.service, but could not reload systemd. Deployment data was not removed." >&2
            restore_uninstall_nginx || true
            exit 1
        fi
    fi
    if ! check_deployment_mounts; then
        echo "Deployment data was not removed; inspect the service and Nginx site before retrying." >&2
        restore_uninstall_nginx || true
        exit 1
    fi
    cd /
    if ! rm -rf --one-file-system -- "$DEPLOYMENT_ROOT"; then
        echo "Could not remove the entire deployment directory: $DEPLOYMENT_ROOT" >&2
        exit 1
    fi
    echo "Uninstalled ClassicForum and removed $DEPLOYMENT_ROOT."
    echo "If your shell was in that directory, change to another directory."
)

COMMAND="${1:-install}"
INSTALL_DEBUG=false
READ_ONLY=false
case "$COMMAND:${2:-}" in
    versions:*|status:|service:status) READ_ONLY=true ;;
esac

finish_command() {
    local result=$?
    trap - EXIT
    if [ "$result" -eq 0 ] && [ "$NAME_ARGUMENT_SET" = true ] &&
        [ "$COMMAND" = install ] && ! save_service_name; then
        echo "Command completed, but its service name could not be saved." >&2
        result=1
    fi
    if [ -n "${LOG_STDOUT_PID:-}" ]; then
        exec 1>&3 2>&4 3>&- 4>&-
        if ! wait "$LOG_STDOUT_PID"; then
            echo "Could not finish writing standard output to the installer log." >&2
            result=1
        fi
        if ! wait "$LOG_STDERR_PID"; then
            echo "Could not finish writing errors to the installer log." >&2
            result=1
        fi
    fi
    exit "$result"
}

trap finish_command EXIT

if [ "$DRY_RUN" = true ] || [ "$READ_ONLY" = true ]; then
    :
elif [ "$COMMAND" = "run" ]; then
    setup_file_logging "$APP_LOG_FILE"
elif [ "$COMMAND" != "uninstall" ]; then
    setup_file_logging "$INSTALLER_LOG_FILE"
fi

case "$COMMAND" in
    uninstall)
        uninstall_deployment "${@:2}"
        ;;
    install)
        local_install_service=true
        local_configure_env=false
        for install_option in "${@:2}"; do
            case "$install_option" in
                --env)
                    if [ "$local_configure_env" = true ]; then usage install >&2; exit 1; fi
                    local_configure_env=true
                    ;;
                --no-service)
                    if [ "$local_install_service" = false ]; then usage install >&2; exit 1; fi
                    local_install_service=false
                    ;;
                --debug)
                    if [ "$INSTALL_DEBUG" = true ]; then usage install >&2; exit 1; fi
                    INSTALL_DEBUG=true
                    ;;
                *) usage install >&2; exit 1 ;;
            esac
        done
        if [ "$local_configure_env" = true ] && [ "$NON_INTERACTIVE" = true ]; then
            echo "Guided configuration requires interactive input; omit --non-interactive." >&2
            exit 1
        fi
        acquire_deployment_lock "$(cd "$(dirname "$ROOT_DIR")" && pwd -P)"
        if [ "$local_configure_env" = true ]; then
            configure_environment
        else
            ensure_environment_file
        fi
        if [ "$INSTALL_DEBUG" = true ]; then
            printf 'Release directory: %s\nEnvironment file: %s\nInstaller log: %s\n' \
                "$ROOT_DIR" "$ENV_FILE" "$INSTALLER_LOG_FILE"
            if [ "$local_install_service" = true ]; then
                printf 'Service unit: %s\nApplication log: %s\n' \
                    "/etc/systemd/system/$SERVICE_NAME.service" "$APP_LOG_FILE"
            fi
        fi
        require_runtime
        load_environment
        validate_runtime_config
        if [ "$INSTALL_DEBUG" = true ]; then
            printf 'App port: %s\n' "$PORT"
        fi
        validate_default_account_credentials
        prepare_data_paths
        if [ "$local_install_service" = true ]; then
            stop_running_service --install
            assert_port_available
            install_service
        else
            echo "Prepared deployment without installing a systemd service. Start it with: ./installer.sh run"
        fi
        ;;
    versions)
        if [ "$#" -gt 2 ]; then
            usage versions >&2
            exit 1
        fi
        case "${2:---available}" in
            --available) list_available_versions ;;
            --installed) list_installed_versions ;;
            --previous) list_previous_versions ;;
            *)
                usage versions >&2
                exit 1
                ;;
        esac
        ;;
    upgrade)
        if [ "$#" -gt 2 ]; then
            usage upgrade >&2
            exit 1
        fi
        upgrade_release "${2:-latest}"
        ;;
    cleanup)
        cleanup_versions "${@:2}"
        ;;
    service)
        if [ "$#" -ne 2 ]; then
            usage service >&2
            exit 1
        fi
        case "$2" in
            status) status_service ;;
            start) start_service ;;
            stop) stop_running_service ;;
            restart) restart_service ;;
            --node-updated) update_service_node ;;
            *)
                usage service >&2
                exit 1
                ;;
        esac
        ;;
    proxy)
        if [ "${2:-}" != setup ]; then usage proxy >&2; exit 1; fi
        shift 2
        unset PROXY_SERVER PROXY_TLS PROXY_CERT PROXY_KEY PROXY_EMAIL PROXY_RENEWAL
        PROXY_AGREE=false
        proxy_generate_only=false
        proxy_ipv6=""
        proxy_serve_acme=""
        while [ "$#" -gt 0 ]; do
            case "${1%%=*}" in
                --server-name) proxy_variable=PROXY_SERVER ;;
                --tls) proxy_variable=PROXY_TLS ;;
                --certificate) proxy_variable=PROXY_CERT ;;
                --private-key) proxy_variable=PROXY_KEY ;;
                --email) proxy_variable=PROXY_EMAIL ;;
                --renewal-timer) proxy_variable=PROXY_RENEWAL ;;
                --generate-only)
                    if [ "$1" != --generate-only ] || [ "$proxy_generate_only" = true ]; then usage proxy >&2; exit 1; fi
                    proxy_generate_only=true; shift; continue
                    ;;
                --ipv6|--no-ipv6)
                    if [[ "$1" = *=* ]] || [ -n "$proxy_ipv6" ]; then usage proxy >&2; exit 1; fi
                    proxy_ipv6=false
                    if [ "$1" = --ipv6 ]; then proxy_ipv6=true; fi
                    shift; continue
                    ;;
                --serve-acme|--no-serve-acme)
                    if [[ "$1" = *=* ]] || [ -n "$proxy_serve_acme" ]; then usage proxy >&2; exit 1; fi
                    proxy_serve_acme=false
                    if [ "$1" = --serve-acme ]; then proxy_serve_acme=true; fi
                    shift; continue
                    ;;
                --agree-tos)
                    if [ "$1" != --agree-tos ] || [ "$PROXY_AGREE" = true ]; then usage proxy >&2; exit 1; fi
                    PROXY_AGREE=true; shift; continue
                    ;;
                --)
                    shift
                    if [ "$#" -ne 0 ]; then usage proxy >&2; exit 1; fi
                    break
                    ;;
                *) usage proxy >&2; exit 1 ;;
            esac
            if [[ -v "$proxy_variable" ]]; then usage proxy >&2; exit 1; fi
            if [[ "$1" = *=* ]]; then
                proxy_value="${1#*=}"
                shift
            else
                if [ "$#" -lt 2 ] || [[ "$2" = --* ]]; then usage proxy >&2; exit 1; fi
                proxy_value="$2"
                shift 2
            fi
            if [ -z "$proxy_value" ]; then usage proxy >&2; exit 1; fi
            printf -v "$proxy_variable" '%s' "$proxy_value"
        done
        if [ -z "${PROXY_SERVER:-}" ]; then usage proxy >&2; exit 1; fi
        if [ "$proxy_generate_only" = true ]; then
            if [ -n "$proxy_serve_acme" ]; then
                echo "--serve-acme and --no-serve-acme require an enabled proxy site; omit --generate-only." >&2
                exit 1
            fi
            if [ -n "${PROXY_TLS:-}${PROXY_CERT:-}${PROXY_KEY:-}${PROXY_EMAIL:-}${PROXY_RENEWAL:-}" ] ||
                [ "$PROXY_AGREE" = true ]; then
                echo "--generate-only cannot be combined with TLS options." >&2
                exit 1
            fi
            proxy_generate "$PROXY_SERVER" "$proxy_ipv6"
        else
            proxy_setup "$PROXY_SERVER" "$proxy_ipv6" "$proxy_serve_acme"
        fi
        ;;
    run)
        ensure_environment_file
        require_runtime
        load_environment
        validate_runtime_config
        validate_default_account_credentials
        prepare_data_paths
        run_foreground
        ;;
    backup)
        (backup_embedded)
        ;;
    restore)
        shift
        restore_archive=""
        restore_yes=false
        restore_options=true
        while [ "$#" -gt 0 ]; do
            if [ "$restore_options" = true ]; then
                case "$1" in
                    --) restore_options=false; shift; continue ;;
                    --yes)
                        if [ "$restore_yes" = true ]; then usage restore >&2; exit 1; fi
                        restore_yes=true
                        shift
                        continue
                        ;;
                    -*) usage restore >&2; exit 1 ;;
                esac
            fi
            if [ -n "$restore_archive" ]; then usage restore >&2; exit 1; fi
            restore_archive="$1"
            shift
        done
        (restore_embedded "$restore_archive" "$restore_yes")
        ;;
    status)
        status_service
        ;;
    start)
        start_service
        ;;
    stop)
        stop_running_service
        ;;
    restart)
        restart_service
        ;;
    *)
        usage >&2
        exit 1
        ;;
esac