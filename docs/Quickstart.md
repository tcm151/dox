# Production Quickstart

Use this guide to install a Linux release. Examples use `/srv/forum/<version>` for the app, with shared configuration and data under `/srv/forum`. All `/srv/forum/*` paths are placeholders; replace `/srv/forum` with your actual install location, for example `/example-demo/forum` or `/my-blog/forum`. The archive contains `forum/<version>`.

Use the [Docker Compose example](https://github.com/tcm151/dox/tree/dev/examples/compose#readme) to try ClassicForum locally without installing Node.js or systemd on the host. For a public installation, follow the steps below.

## Prerequisites

- A Linux VM or server with `systemd`.
- Root access through `sudo` or a root shell.
- Node.js 24 LTS or newer, installed system-wide or as the invoking sudo user's nvm default.
- `flock` from util-linux and `ss` from iproute2.
- `wget` and `tar` to download and unpack the release. Use `sha256sum` to verify the download and `curl` to check app health. Upgrades require both `sha256sum` and `curl`.

## Download Latest Release

Check the version on the [latest GitHub release](https://github.com/tcm151/dox/releases/latest). Replace `2026.7.1` below with that version (without the `v` prefix), then download the Linux x64 archive on the server. If you are not root, prepend `sudo` to commands that need root access, including those that write to `/srv` or manage services.

```bash
cd /srv
version=2026.7.1
archive="forum-${version}-linux-x64.tar.gz"
wget -O "$archive" "https://github.com/tcm151/dox/releases/download/v${version}/${archive}"
```

The download replaces any file with the same name. Stop if a command fails; do not unpack a failed or incomplete download.

**Recommended:** download the checksum and verify the archive before unpacking. If verification fails, do not install the archive.

```bash
wget -O "$archive.sha256" "https://github.com/tcm151/dox/releases/download/v${version}/${archive}.sha256"
sha256sum -c "$archive.sha256"
```

Unpack the release, remove the downloaded archive after successful extraction, and enter its versioned directory:

```bash
tar -xzf "$archive"
rm -- "$archive"
cd "/srv/forum/$version"
```

The archive includes production dependencies for Linux x64. Configuration and data are shared under `/srv/forum`.

## Install And Configure

From the versioned release directory, run the installer as root so it can manage the service. Guided setup creates the shared `.env`, then installs and starts the service:

```bash
./installer.sh install --env
```

The prompts cover the app port, public URL, site titles, trusted proxies, and the initial administrator's email, name, and password. Press Enter to accept a displayed default. The password is not echoed, and the resulting file is readable only by its owner. The installer prints the configured browser URL. The default `localhost` address is for local testing; set up a public address and proxy to access the site from another device. Review additional settings in `../.env` and restart the service if you change them.

For extra installation diagnostics, add `--debug`. Debug output can include sensitive application logs; review it before sharing.

For a new installation, the installer uses the invoking sudo user's nvm default if system-wide Node.js is unavailable. It saves the selected executable in the service for upgrades. The service runs Node.js as root, so use a protected system-wide installation for production. After changing the nvm default, run `./installer.sh service --node-updated` before removing the old version. See [Operator Help](Support.md#setup) for runtime selection and recovery.

For `/srv/forum/<version>`, the installer creates and starts `srv.service`, which starts automatically when the server boots. By default, the service name is the name of the directory containing `forum`: for example, `/srv/my-site/forum/<version>` uses `my-site`. To choose another unit name for a fresh installation, use this command instead:

```bash
./installer.sh install --env --service-name classicforum
./installer.sh service status
```

The installer saves an explicit service name in `.env` for later commands. Changing it does not rename or stop an existing service.

The `--env` option refuses to replace an existing `.env`. If installation fails after creating it, correct the problem and retry with `./installer.sh install` (without `--env`). For manual configuration, copy `.env.example` to `../.env` with root privileges, edit it, and run `./installer.sh install`. See [Operator Help](Support.md#setup) for configuration and service-name details.

The default installation uses embedded SurrealDB with data under `/srv/forum/data`. The initial administrator is created only when no accounts exist and receives the moderator, admin, and developer roles.

## First-Run Community Setup

When an administrator first signs in, an in-app setup tutorial opens until setup is completed or skipped. It offers three starting profiles:

- **Classic Forum:** enables posts, links, galleries, their feeds, the Home and Topics feeds, post image attachments, voting, and misleading votes. It disables threads, recordings, video, polls, personal custom feeds, and publication mode.
- **Discussion Threads:** enables threads, the Home, Topics, and personal custom feeds, post and thread image attachments, and voting. Misleading votes are off; posts, links, galleries, recordings, video, polls, and publication mode are disabled.
- **Personal Blog:** enables publication mode with the editorial homepage, posts, galleries, recordings, and post image attachments. Classic Feed starts off; its tab settings are available if an administrator enables it. Threads, links, video, polls, voting, and misleading votes are disabled. Publication mode does not enable email newsletters, which are not available through this profile.

Profiles are reviewable AppSettings changes, not separate site types. Review the proposed changes before applying them; they do not alter accounts, published content, or installation secrets. The full settings editor remains available afterward.

Profiles keep access public and registration open by default. Private access and paid memberships are separate choices in the tutorial. Enabling private access requires confirmation and restricts community pages and content to signed-in users. Payment features start off during first-run setup; enabling membership offers does not configure payment-provider credentials or create offers. Configure payment settings separately in Admin.

Closing the tutorial skips setup and saves that choice for the whole installation. Any administrator can reopen it from **Admin > Settings > Admin**.

## Nginx Proxy

On Ubuntu or Debian, install Nginx first. Install Certbot too if you want the installer to request a Let's Encrypt certificate. The installer does not install packages. Allow inbound HTTP (port 80) and, for TLS, HTTPS (port 443).

To try the site without a domain, replace the example with your VPS's public IPv4 address:

```bash
./installer.sh proxy setup --server-name 192.0.2.10
```

Choose **HTTP only**, then visit `http://<your-vps-ip>`. HTTP is unencrypted: passwords and other data can be intercepted. Use a disposable test instance, not real credentials or sensitive data. Some browser features require HTTPS.

For HTTPS, point a hostname at the server and run:

```bash
./installer.sh proxy setup --server-name forum.example.com
```

For a hostname with an `AAAA` record, add `--ipv6` to listen on both IPv4 and IPv6. Allow ports 80 and 443 on both addresses. New sites default to IPv4 only; rerunning setup for an unchanged managed site preserves its IPv6 listeners and ACME webroot. See [Operator Help](Support.md#nginx) before disabling either.

Choose one of:

- **HTTP only:** for a hostname, review the public URL and trusted proxies in `../.env`.
- **Let's Encrypt:** Certbot requests a certificate and the installer offers to enable the host-wide renewal timer. If you decline, arrange renewal separately. Keep `../nginx/acme` available for renewals.
- **Existing certificate:** provide the certificate chain and private key paths; manage renewal and Nginx reloads yourself. Add `--serve-acme` if your certificate renews via HTTP-01 using `../nginx/acme`. See [manual certificate setup](Support.md#manage-a-certificate-yourself).

For Let's Encrypt, port 80 must be reachable from the internet for HTTP-01 validation. To check a new hostname before requesting a certificate, follow the [public challenge probe](Support.md#manage-a-certificate-yourself). The installer enables the site, validates Nginx and reloads or starts it, and configures the app's public URL and loopback proxy for HTTPS or HTTP on an IPv4 address. You can rerun setup with a hostname and HTTPS when ready. Restrict direct access to the app port. For renewal checks, existing-site handling, and troubleshooting, see [Operator Help](Support.md#nginx).

## Verify

```bash
./installer.sh service status
curl --fail-with-body http://127.0.0.1:8001/api/health
```

Replace `8001` with your configured port. Confirm that both `app` and `database` report `ready`. For startup failures, see [Operator Help](Support.md#setup).

## Upgrade

Back up the database before upgrading; new releases can apply database migrations. For embedded SurrealDB:

```bash
cd /srv/forum/<current-version>
./installer.sh backup
```

The installer backup includes only the database, not `.env` or uploaded media. Verify and protect the backup as described in [Backup And Restore](Backups.md), which also covers remote databases.

From the current release directory, list available versions and upgrade:

```bash
./installer.sh versions --available
./installer.sh upgrade
```

To select a version, use `./installer.sh upgrade <version>`. If checksum verification fails, the installer stops before unpacking the new release. Keep the old release and backup until the new release passes its health check. If startup fails, do not start an older release against a migrated database; see [Operator Help](Support.md#upgrades).

## Service Commands

The installer also wraps common service operations, using the saved service name when configured:

```bash
./installer.sh service status
./installer.sh service start
./installer.sh service stop
./installer.sh service restart
./installer.sh run
```

Use `run` only when debugging in the foreground. Restart the service after changing `.env`. For logs, troubleshooting, and uninstalling, see [Operator Help](Support.md).