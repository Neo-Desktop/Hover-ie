# Deploying with Docker

This document tells you how to build the container image of the Hover! server and how to run it
on your own server.

## 1. Contents of the image

The `Dockerfile` in the repository root builds the image in two stages:

1. The build stage (`golang:1.27-alpine`) compiles the server program. It also makes the release
   build with `tools/build`. Refer to [BUILD.md](BUILD.md).
2. The run stage (`gcr.io/distroless/static-debian13:nonroot`) has only these items:
   - the server program, `/app/hover-server`,
   - `index.html` and `scripts/mazes.js` (the server reads the mazes from this file),
   - the release build, `/app/dist`,
   - the data folder, `/data`.

The run stage has no shell and no package manager. The server runs as the user `nonroot`
(user id 65532). The image is approximately 100 MB, because the asset pack is approximately
67 MB.

## 2. Get the image

### 2.1 Procedure: use the published image

The GitHub build publishes the image to the GitHub Container Registry. It publishes for each push
to `main` and for each version tag. Refer to [BUILD.md](BUILD.md), paragraph 2. The image is
available for `linux/amd64` and `linux/arm64`.

| Tag | Contents |
|---|---|
| `latest` | The last version of `main`. |
| `1.2.3`, `1.2` | The version tag `v1.2.3`. |
| `sha-<commit>` | One commit. |

1. Get the image:

   ```sh
   docker pull ghcr.io/neo-desktop/hover-ie:latest
   ```

2. In the commands of paragraphs 3 and 5, use `ghcr.io/neo-desktop/hover-ie:latest` in place of
   `hover-server`.

NOTE: A new package on GitHub is private. To get a private image, log in first with a personal
access token that has the `read:packages` scope (`docker login ghcr.io`). To let all users get the
image without a login, open the package on GitHub, go to **Package settings** and set the
visibility to **Public**.

### 2.2 Procedure: build the image yourself

1. Go to the repository root.
2. Build the image:

   ```sh
   docker build -t hover-server .
   ```

   The build downloads the Go modules of `tools/build` (esbuild). The server modules are in
   `server/vendor/`.

## 3. Procedure: run the container

1. Start the container:

   ```sh
   docker run -d --name hover \
     --restart unless-stopped \
     -p 8080:8080 \
     -v hover-data:/data \
     hover-server
   ```

2. Open `http://<your server>:8080/` in a browser.
3. Make sure that the container is healthy:

   ```sh
   docker ps --filter name=hover
   ```

   The STATUS column shows `(healthy)` after approximately 10 seconds.

To stop the container, use `docker stop hover`. The server then writes its data and stops.

## 4. Settings

Set the settings with environment variables (`-e NAME=value`). Each variable is the same as a
server option. Refer to [RUNNING.md](RUNNING.md), paragraph 3.

| Variable | Default in the image | Function |
|---|---|---|
| `HOVER_ADDR` | `:8080` | The address and port in the container. |
| `HOVER_EMBED_ORIGINS` | `*` | The websites that can embed the game and use the multiplayer hub. Refer to [EMBEDDING.md](EMBEDDING.md). |
| `HOVER_TRUSTED_PROXIES` | (empty) | The addresses of your reverse proxy. Refer to paragraph 5. |
| `HOVER_MATCH_MINUTES` | `0` | The time limit of multiplayer games. 0 gives no limit. |
| `HOVER_MAX_CONNECTIONS` | `2000` | The maximum number of multiplayer connections. |
| `HOVER_MAX_CONNECTIONS_PER_IP` | `32` | The maximum number of multiplayer connections for each client address. |
| `HOVER_SCORES` | `/data/highscores.json` | The high-score file. The other data files go in the same folder. |
| `HOVER_DIST` | `true` | Sends the release build. Do not change this value. |
| `HOVER_ROOT` | `/app` | The folder that holds `index.html`. Do not change this value. |

## 5. Procedure: use a reverse proxy

Use a reverse proxy (for example Caddy, nginx or Traefik) for HTTPS.

1. Publish the port of the container only on the local interface:

   ```sh
   docker run -d --name hover --restart unless-stopped \
     -p 127.0.0.1:8080:8080 \
     -v hover-data:/data \
     -e HOVER_TRUSTED_PROXIES=172.16.0.0/12 \
     -e HOVER_EMBED_ORIGINS=https://example.com \
     hover-server
   ```

2. Set `HOVER_TRUSTED_PROXIES` to the address that the requests come from, as the container sees
   it. With a proxy on the host and Docker port publishing, this is usually the Docker bridge
   gateway (in `172.16.0.0/12`). With a proxy in the same Docker network, use the range of that
   network.

   WARNING: Do not set a range that includes the addresses of clients. A client can write any
   value in `X-Forwarded-For`. If the server trusts the client, the client can avoid the limits
   for each address.

3. Configure the proxy:
   - Send all paths to `http://127.0.0.1:8080`.
   - Pass the WebSocket upgrade for `/signalr/` (`Upgrade` and `Connection` headers).
   - Set `X-Forwarded-For`.
   - Keep requests open for at least 60 seconds, because a long poll waits up to 50 seconds.

   Example for Caddy (Caddy sets `X-Forwarded-For` and passes WebSockets automatically):

   ```
   hover.example.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```

   Example for nginx:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8080;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection $connection_upgrade;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_read_timeout 90s;
   }
   ```

   The nginx example needs this `map` in the `http` block:

   ```nginx
   map $http_upgrade $connection_upgrade {
       default upgrade;
       ''      close;
   }
   ```

## 6. Data and backups

The server keeps its data in the `/data` volume. Refer to [SERVER.md](SERVER.md), paragraph 4.

| File | Contents |
|---|---|
| `highscores.json` | The classic high scores. |
| `modern-highscores.json`, `modern-results.json` | The modern high scores and the record of all modern games. |
| `results.json` | All finished, checked classic games. |
| `player-key` | The key that signs the player ids. |

CAUTION: Keep `player-key` secret. If you lose this file, the server makes a new key, and all
player ids become unknown.

To make a backup of the volume:

```sh
docker run --rm -v hover-data:/data -v "$PWD":/backup alpine \
  tar czf /backup/hover-data.tgz -C /data .
```

If you use a folder of the host for `/data` (a bind mount), the user 65532 must be able to write
in it:

```sh
sudo chown -R 65532:65532 /srv/hover-data
```

## 7. Procedure: update the server

1. Get the new image (`docker pull`, paragraph 2.1), or get the new version of the repository and
   build the image again (paragraph 2.2).
2. Remove the old container and start a new one with the same volume (paragraph 3):

   ```sh
   docker stop hover && docker rm hover
   ```

The data stays in the volume.

## 8. Health check

The image has a health check. Every 30 seconds, Docker runs `/app/hover-server -healthcheck`. This
command asks the server for `/healthz`. A reverse proxy or a monitor can also use
`http://<server>/healthz`. The answer is `ok`.
