# syntax=docker/dockerfile:1
#
# Container image of the Hover! server with the release build (docs/DOCKER.md).
#
#   docker build -t hover-server .
#   docker run -d -p 8080:8080 -v hover-data:/data hover-server

# Stage 1: build the server program and the release build (dist/). This stage runs on the
# platform of the builder and cross-compiles the server for the target platform (TARGETOS,
# TARGETARCH), thus a multi-platform build does not need an emulator. The release build is the same
# for all platforms.
FROM --platform=$BUILDPLATFORM golang:1.27-alpine AS build
ARG TARGETOS=linux
ARG TARGETARCH
WORKDIR /src

# Download the modules first, so that Docker keeps them while the sources change.
COPY tools/build/go.mod tools/build/go.sum tools/build/
RUN cd tools/build && go mod download

COPY . .

# The server has its module (gorilla/websocket) in server/vendor.
RUN cd server && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags="-s -w" -o /out/hover-server .
RUN cd tools/build && go run . -out /out/dist

# The run stage needs index.html (it marks the game folder), the maze data, the release build and
# an empty data folder that the non-root user owns.
RUN mkdir -p /out/scripts /out/data \
 && cp index.html /out/ \
 && cp scripts/mazes.js /out/scripts/

# Stage 2: a small image with no shell and no package manager, that runs as a non-root user.
FROM gcr.io/distroless/static-debian13:nonroot

WORKDIR /app
COPY --from=build /out/hover-server /out/index.html /app/
COPY --from=build /out/scripts /app/scripts
COPY --from=build /out/dist /app/dist
COPY --from=build --chown=nonroot:nonroot /out/data /data

# The settings. Refer to docs/DOCKER.md for each variable.
ENV HOVER_ADDR=":8080" \
    HOVER_ROOT="/app" \
    HOVER_DIST="true" \
    HOVER_SCORES="/data/highscores.json" \
    HOVER_EMBED_ORIGINS="*" \
    HOVER_MATCH_MINUTES="0"

USER nonroot:nonroot
EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD ["/app/hover-server", "-healthcheck"]

ENTRYPOINT ["/app/hover-server"]
