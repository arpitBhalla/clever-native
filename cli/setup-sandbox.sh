#!/bin/sh
# Creates the container CleverLang runs in: no shared folders, non-root, offline once installed.
set -eu
script_sha=32a16cbeabc40aeaa9695a14b993db13cfa7a2c9e9888c558411fab21b19ea3c
docker container inspect clever-sandbox >/dev/null 2>&1 && { echo "clever-sandbox already exists"; exit 0; }
done=; trap '[ -n "$done" ] || docker rm -f clever-sandbox >/dev/null 2>&1 || true' EXIT  # no half-made sandbox
docker network inspect clever-sandbox-net >/dev/null 2>&1 || docker network create clever-sandbox-net >/dev/null
docker run -d --name clever-sandbox --network clever-sandbox-net --security-opt no-new-privileges \
  --memory 4g --cpus 4 --pids-limit 512 debian:stable-slim sleep infinity >/dev/null
docker exec clever-sandbox sh -ec 'apt-get update -qq
  DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends curl ca-certificates clang libc6-dev >/dev/null
  useradd -m dev; install -d -o dev /home/dev/w'
docker exec -u dev -w /home/dev clever-sandbox sh -ec "curl -fsSL https://cleverlang.org/install.sh -o install.sh
  echo '$script_sha  install.sh' | sha256sum -c
  CLEVER_VERSION=0.4.2 CLEVER_INSTALL_LEAN=no CLEVER_MODIFY_PATH=no sh install.sh"
docker network disconnect clever-sandbox-net clever-sandbox
done=1
echo "sandbox ready, and offline"
