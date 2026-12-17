# Local Docker Compose Trial

Run ClassicForum and embedded SurrealDB in one container. The build downloads the ClassicForum `2026.8.1` Linux x64 release and checks its SHA-256 checksum. You don't need Node.js, Yarn, systemd, or a database service on the host.

Use Docker Engine 28 or newer with the Docker Compose v2 plugin, or a current Docker Desktop set to Linux containers. The example targets Linux x64 (`linux/amd64`); other architectures are not supported by this example. The first build needs internet access to Docker Hub and GitHub.

The trial listens only on `127.0.0.1` on the Docker host. For a public installation with HTTPS and backups, use the [Production Quickstart](../../docs/Quickstart.md).

## Start

From `examples/compose`, copy `.env.example` to `.env` and set all three administrator values. Choose a password you don't use elsewhere. Put single quotes around values containing `$` so Compose does not expand them. Do not commit `.env` or share `docker compose config` output; both can contain credentials.

```sh
docker compose up --build --wait
```

Open [http://localhost:8001](http://localhost:8001) on the Docker host and sign in with the email and password from `.env`. The credentials create the first administrator only when no accounts exist. Changing `.env` later does not change that account's password.

Compose waits for the [health endpoint](http://localhost:8001/api/health) to report the app and database as ready. If startup fails, check the logs:

```sh
docker compose logs classicforum
```

## Stop Or Reset

The named `trial-data` volume holds both the embedded database and uploaded media. To stop the trial and keep its data, run:

```sh
docker compose down
```

Use the same startup command to start the trial again. To check that data survives container recreation, publish a post with an image. Run `docker compose up --force-recreate --wait`, sign in, and open the post and its image.

To **permanently delete** the trial database and uploaded media, run `docker compose down --volumes`. This leaves `.env` in place. The next startup creates a fresh database and administrator from that file.
