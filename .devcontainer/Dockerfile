# Dev Container image — full Node toolchain for editing/running the app directly
# inside VS Code. Separate from the root Dockerfile, which builds slim
# production/dev images on Alpine for docker-compose.
FROM node:lts-bookworm

# python3/make/g++ are required to build better-sqlite3's native addon.
# git is needed for VS Code's built-in source control integration.
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
    git \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /workspace
