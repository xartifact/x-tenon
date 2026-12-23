FROM --platform=linux/amd64 debian@sha256:311f7a192fd9a92b165a86b32fa3aae9005b11849bfb1db2d4fd784559ee464f
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends clang libc6-dev libdigest-sha-perl && rm -rf /var/lib/apt/lists/*
WORKDIR /work
