---
title: Operations
description: Updating, backups, restores and logs.
---

## Updating

```sh
docker compose pull
docker compose up -d
```

This fetches the image `RECIPEVAULT_TAG` names (`latest` unless you changed it) and restarts the app
on it. The database schema is updated automatically when the app starts. Installed apps pick up the
new version and offer to reload. The [Releases](https://github.com/Mark7888/recipes-vault/releases)
page lists what changed in each version.

To stay on one version, set `RECIPEVAULT_TAG` to it in `.env` (e.g. `1.2.3`, or `1.2` to get only
its patch releases); to go back to an earlier one, set it to that version and run the same two
commands. A schema change isn't undone by going back, so back up first (below). →
[Image tags](/recipes-vault/self-hosting/docker/#image-tags)

If you [built from source](/recipes-vault/self-hosting/docker/#build-from-source), update with
`git pull && docker compose up --build -d` instead.

## Backups

Back up both volumes: the database and the photos.

```sh
# Database
docker compose exec -T db pg_dump -U recipevault recipevault | gzip > recipevault-$(date +%F).sql.gz

# Photos
docker run --rm -v recipevault_images:/data -v "$PWD":/backup alpine \
  tar czf /backup/images-$(date +%F).tar.gz -C /data .
```

The volume name depends on the Compose project name (the folder name by default); check it with
`docker volume ls`.

## Restoring

```sh
docker compose up -d db
gunzip -c recipevault-2026-01-01.sql.gz | docker compose exec -T db psql -U recipevault recipevault
docker run --rm -v recipevault_images:/data -v "$PWD":/backup alpine \
  tar xzf /backup/images-2026-01-01.tar.gz -C /data
docker compose up -d
```

Restore into an empty database.

## Logs

```sh
docker compose logs -f app
```

The app logs one structured JSON line per request, and its own warnings and errors go to the same
stream; there is no separate log file. To pick the AI assistant's failures out of the request
lines:

```sh
docker compose logs app | grep '"msg":"AI '
```

`AI request failed` carries the error `code` the browser got and the provider's `detail` behind it.

## Labelling old recipes

The origin badge ("Parsed", "Added by hand"…) was added later; recipes captured before it have
none and only show up under the **Unknown** origin filter. To label them by what can still be told
apart — anything with a source URL was parsed, the rest were typed in:

```sh
docker compose exec db psql -U recipevault -d recipevault -c \
  "UPDATE \"Recipe\" SET origin = CASE WHEN \"sourceUrl\" IS NOT NULL THEN 'PARSED' ELSE 'MANUAL' END WHERE origin IS NULL;"
```
