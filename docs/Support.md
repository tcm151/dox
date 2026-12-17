# Operator Help

## What We Support

We offer best-effort help with the [latest Linux x64 release](https://github.com/tcm151/dox/releases/latest) and the setups covered by the [Production Quickstart](Quickstart.md). We can help with setup questions and reproducible problems. We do not set up or run your server, manage your backups, or moderate your forum. There are no guaranteed response times, uptime commitments, or emergency support.

## Setup
Start with the [Production Quickstart](Quickstart.md). For startup or health failures, check `../logs/<service-name>-installer.log`, `../logs/<service-name>.log`, and `journalctl -u <service-name>`.

The guided `install --env` creates a new `.env` and starts the service. To configure manually, copy `.env.example` to `../.env` and edit it before running `./installer.sh install`. A fresh database needs all three `NUXT_SURREAL_ADMIN_*` values; if an account already exists, they may all be blank. The installer rejects partial credentials and known placeholder passwords. Quote values containing spaces.

Add `--debug` to an install command to see runtime paths, service details, and recent application logs. Retrying an install stops and starts the service; omit `--env` if the environment file already exists. Debug output can contain sensitive information, so review it before sharing. Do not share the `.env` file.

Use `./installer.sh --help` or `./installer.sh <command> --help` for command options. For automation, `--non-interactive` fails if a command needs an answer; it does not select defaults. Guided configuration requires interaction. Add `--yes` to skip confirmation for cleanup, uninstall, or restore. Service status and version listings do not write installer logs or change the saved name.

Choose an unused `PORT` and set `NUXT_PUBLIC_BASE_URL` to the external URL, including the port when needed. For a reverse proxy, set `NUXT_TRUSTED_PROXIES` to its exact source IP or a narrow CIDR. Trust forwarded client addresses only from known proxies, and restrict direct access to the app port. Restart the service after changing `.env`.

Home and About use the bundled ClassicForum share image by default on HTTPS sites. To use your own image, set `NUXT_PUBLIC_SITE_PREVIEW_IMAGE_URL` to an absolute HTTPS URL that loads without signing in. The URL must not contain credentials, a query string, or a fragment. Set the value to `none` for text-only previews. To change the preview description, set `NUXT_PUBLIC_SITE_DESCRIPTION` to a short plain-text description. These settings do not change previews for published content.

On install, `--service-name` overrides the `SERVICE_NAME` environment variable and the saved name, and saves the chosen name for later commands. Other commands do not accept `--service-name`; set `SERVICE_NAME` in the environment for a temporary override. Existing legacy-default units are detected when they point to the deployment. Changing the saved name does not rename or stop an existing unit. For a disposable deployment, `./installer.sh install --no-service` prepares the app without installing a service; add `--env` for guided configuration and use `./installer.sh run` to start it in the foreground.

After changing Node.js, run `./installer.sh service --node-updated` as root to update the service, restart it, and check readiness. It chooses an explicit `NODE_BIN` first, then system-wide Node.js, then the invoking sudo user's nvm default; it does not reuse the old service path. For nvm, set the default and run the command through `sudo` from that user's account. Keep the old version until the check succeeds. On failure, the installer attempts to restore the previous unit and running or stopped state. If restoration fails, inspect the logs and any reported recovery path. The service runs Node.js as root, so use a protected system-wide installation for production.

## Nginx
The installer supports Ubuntu/Debian's Nginx site layout and requires Nginx, plus Certbot for Let's Encrypt, to be installed separately. It validates the complete configuration and reloads or starts the shared Nginx service. It adopts unchanged managed or recognizable generated sites but refuses to overwrite modified or unrelated files. A conflicting `server_name` warning for the requested hostname stops setup even if `nginx -t` succeeds. Use `sudo nginx -T` to find the duplicate site.

For a hostname with an `AAAA` record, use `--ipv6` to add IPv6 listeners alongside IPv4, including during HTTP-01 issuance. Allow TCP ports 80 and 443 on both addresses for HTTPS. With multiple instances on one VPS, use one Nginx service, a different hostname and app port for each instance, and a separate deployment directory and service name. The app proxy still connects over `127.0.0.1`.

For Let's Encrypt, public DNS and port 80 must reach the server. Keep `../nginx/acme` in place and ensure Nginx can traverse the path and read challenge files. The ACME directories must be root-owned, not group- or world-writable, and not symlinks. Certbot prompts for required contact details and consent.

For HTTPS or HTTP on an IPv4 address, the installer sets the public URL and adds `127.0.0.1` to trusted proxies, then restarts a running app service. HTTP-only setup with a hostname leaves these settings unchanged. HTTP traffic, including passwords, is unencrypted; use it only for disposable testing. Rerun setup with a hostname and HTTPS when ready. Existing certificates retain their own renewal configuration.

For a new Let's Encrypt certificate, the installer configures a deploy hook to reload Nginx after renewal and offers to enable and start `certbot.timer` for all certificates on the host. If declined, arrange a renewal schedule separately. Check the timer with `systemctl status certbot.timer` and test renewal with `certbot renew --dry-run --cert-name forum.example.com`. Monitor expiry and renewal failures.

On failure, the installer attempts to restore the previous site and app settings, leaving detected concurrent edits for manual recovery. Certificate files or timer changes may remain; inspect errors and Certbot state before retrying. Use `./installer.sh proxy setup --server-name forum.example.com --generate-only` to generate an HTTP config for manual integration without enabling or reloading Nginx. Add `--ipv6` to generate dual-stack listeners.

Rerunning setup for an unchanged managed site preserves IPv6 listeners and the ACME challenge location unless you pass `--no-ipv6` or `--no-serve-acme`. Remove the hostname's `AAAA` record before disabling IPv6. Disable the challenge location only if renewal no longer uses this webroot. The installer's Let's Encrypt mode always requires the challenge location.

For unattended proxy setup, supply `--non-interactive` and the TLS choice:

```bash
./installer.sh proxy setup --server-name forum.example.com --tls existing \
  --certificate /path/to/fullchain.pem --private-key /path/to/privkey.pem --non-interactive
./installer.sh proxy setup --server-name forum.example.com --tls letsencrypt \
  --email admin@example.com --agree-tos --renewal-timer yes --non-interactive
```

For HTTP-only testing, use `--tls http --non-interactive`. For Let's Encrypt, use `--renewal-timer no` if you will arrange renewal separately. The timer affects all certificates on the host. Providing `--agree-tos` accepts the certificate authority's terms; review them before running the command.

### Manage a Certificate Yourself

Before requesting a certificate, enable the per-deployment challenge directory while the site is still on HTTP. From the release directory, run:

```bash
sudo ./installer.sh proxy setup --server-name forum.example.com --ipv6 \
  --tls http --serve-acme --non-interactive
```

Omit `--ipv6` for a new IPv4-only site. On the VPS, create a temporary probe and print its URL and expected body:

```bash
probe="$(sudo mktemp ../nginx/acme/.well-known/acme-challenge/classicforum-probe.XXXXXX)"
probe_name="${probe##*/}"
printf '%s\n' "$probe_name" | sudo tee "$probe" >/dev/null
sudo chmod 644 "$probe"
printf 'URL: http://forum.example.com/.well-known/acme-challenge/%s\nExpected body: %s\n' "$probe_name" "$probe_name"
```

From outside the VPS, request the printed URL over each address family published in DNS (`A` for IPv4, `AAAA` for IPv6):

```bash
url='http://forum.example.com/.well-known/acme-challenge/REPLACE_WITH_PROBE_NAME'
curl -4 -i "$url"
curl -6 -i "$url"
```

Each applicable request must return HTTP 200 without a redirect and the exact printed body. A working forum page or a successful `nginx -t` does not verify the challenge. If either request fails, check DNS, the public port 80 listener and firewall, the matching Nginx site, and the worker's access to the webroot. Remove the test file on the VPS with `sudo rm -- "$probe"` from the same shell.

After the probe passes, rerun setup and choose **Let's Encrypt**, or request a certificate manually:

```bash
sudo certbot certonly --webroot -w "$(realpath ../nginx/acme)" \
  -d forum.example.com --cert-name forum.example.com \
  --deploy-hook 'systemctl reload nginx'
```

If you ran Certbot manually, switch to HTTPS. The installer retains the IPv6 and ACME settings from the HTTP setup:

```bash
sudo ./installer.sh proxy setup --server-name forum.example.com \
  --tls existing --non-interactive \
  --certificate /etc/letsencrypt/live/forum.example.com/fullchain.pem \
  --private-key /etc/letsencrypt/live/forum.example.com/privkey.pem
```

If you already have a certificate, you can configure HTTPS directly. Add `--ipv6` if the hostname has an `AAAA` record, and add `--serve-acme` if your external HTTP-01 client uses this deployment's `../nginx/acme` webroot. The installer does not change the existing certificate's renewal configuration or enable its timer. Verify the renewal schedule, run `certbot renew --dry-run --cert-name forum.example.com`, and check HTTPS from each enabled address family. Keep manually edited Nginx sites under manual management.

## Email
SMTP is optional. The release's `.env.example` lists the `NUXT_SMTP_*` settings; see [Quickstart](Quickstart.md#install-and-configure) for shared `.env` setup. Restart the app after changing environment values. For confirmation or password-reset links, also verify that `NUXT_PUBLIC_BASE_URL` is the externally reachable origin for the instance.

If delivery fails, check the provider configuration and app log. Test each transactional flow with an account and mailbox you own; successful registration invitations do not verify confirmation, password-reset, or scheduled notification delivery. Scheduled email follows the configured spool limits and retry interval described in [Hosting](Hosting.md#current-limits-and-responsibilities). A message left in `sending` is not automatically retried; verify whether the provider accepted it before requesting a manual retry, to avoid duplicate delivery. Do not share SMTP credentials, confirmation tokens, reset tokens, or complete email links in support requests.

## Images
Uploads require a confirmed account and must fit the configured size limit. See [Hosting](Hosting.md#current-limits-and-responsibilities).

## Upgrades
Back up the database and media before upgrading. The installer verifies the release download, reuses the shared configuration, and checks app and database readiness. It keeps previous release directories; review them with `./installer.sh versions --previous` or `./installer.sh cleanup --keep 1 --dry-run` before cleanup. Cleanup retains one previous release by default and prompts before deletion; use `--yes` for non-interactive cleanup.

To install an already-downloaded version, extract it alongside the current release, enter its version directory, and run `./installer.sh install`. Keep the old release and verified backup until the new release passes its health check.

If readiness fails after activation, inspect the logs and do not start an older release against a migrated database. Stop the service and restore a compatible pre-upgrade backup first. See [Quickstart](Quickstart.md#upgrade) and [Backup And Restore](Backups.md).

## Uninstall
Run the installer as root from a versioned release directory:

```bash
./installer.sh uninstall
```

After confirmation, this removes the selected service, its installer-managed Nginx site, and the entire `forum` directory, including all releases, `.env`, data, media, and backups stored there. The parent directory remains. Back up anything you want to keep outside `forum` first. Use `--dry-run` to preview or `--yes` to skip confirmation for automation. Since the release directory is removed, change to another directory afterward.

External data, other services and Nginx sites, certificates, and the host-wide Certbot timer are not removed. If a certificate uses the deleted ACME webroot, update its renewal configuration. Remove any manual Nginx integration and make sure no other service, installer, backup, or restore is using the directory. If you used a custom `NGINX_CONFIG_DIR` for proxy setup, provide the same value to uninstall.

The installer requires `findmnt` from util-linux and refuses to remove mounted data, an unrelated service, or a modified or unrecognized managed Nginx site. It checks Nginx and reloads it when needed. If uninstall fails, inspect the reported service and Nginx state before retrying; the directory is removed last.

Previews do not change the deployment or take locks. They cannot guarantee that a later operation will succeed or see the same state.

## Backups
The embedded installer backup contains the database, not `.env` or media. Remote databases use a separate procedure. See [Backup And Restore](Backups.md).

## Reports
- Setup questions: ask in [GitHub Issues](https://github.com/tcm151/dox/issues).
- Reproducible bugs: use the [bug report form](https://github.com/tcm151/dox/issues/new?template=bug_report.yml).
- Feature proposals: use [GitHub issues](https://github.com/tcm151/dox/issues).
- Suspected vulnerabilities: use the private process in [SECURITY.md](../SECURITY.md).
- Content complaints about another forum: contact that forum's operators.
- Built-in feedback goes to the forum's administrators, not the ClassicForum project.
