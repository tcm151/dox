# Operator Help

## What We Support

We offer best-effort help with the [latest Linux x64 release](https://github.com/tcm151/dox/releases/latest) and the setups covered by the [Production Quickstart](Quickstart.md). We can help with setup questions and reproducible problems. We do not set up or run your server, manage your backups, or moderate your forum. There are no guaranteed response times, uptime commitments, or emergency support.

## Setup
Start with the [Production Quickstart](Quickstart.md). For startup or health failures, check `../logs/installer.log`, `../logs/forum.log`, and `journalctl -u forum`.

## Email
SMTP is optional. The release's `.env.example` lists the `NUXT_SMTP_*` settings; see [Quickstart](Quickstart.md#configure-environment) for shared `.env` setup. Restart the app after changing environment values. For confirmation or password-reset links, also verify that `NUXT_PUBLIC_BASE_URL` is the externally reachable origin for the instance.

If delivery fails, check the provider configuration and app log. Test each transactional flow with an account and mailbox you own; successful registration invitations do not verify confirmation, password-reset, or scheduled notification delivery. Scheduled email follows the configured spool limits and retry interval described in [Hosting](Hosting.md#current-limits-and-responsibilities). A message left in `sending` is not automatically retried; verify whether the provider accepted it before requesting a manual retry, to avoid duplicate delivery. Do not share SMTP credentials, confirmation tokens, reset tokens, or complete email links in support requests.

## Images
Uploads require a confirmed account and must fit the configured size limit. See [Hosting](Hosting.md#current-limits-and-responsibilities).

## Upgrades
Back up before upgrading. If readiness fails after activation, do not start an older release against a migrated database. See [Quickstart](Quickstart.md#upgrade) and [Backup And Restore](Backups.md).

## Backups
The embedded installer backup contains the database, not `.env` or media. Remote databases use a separate procedure. See [Backup And Restore](Backups.md).

## Reports
- Setup questions: ask in [GitHub Issues](https://github.com/tcm151/dox/issues).
- Reproducible bugs: use the [bug report form](https://github.com/tcm151/dox/issues/new?template=bug_report.yml).
- Feature proposals: use [GitHub issues](https://github.com/tcm151/dox/issues).
- Suspected vulnerabilities: use the private process in [SECURITY.md](../SECURITY.md).
- Content complaints about another forum: contact that forum's operators.
- Built-in feedback goes to the forum's administrators, not the ClassicForum project.
