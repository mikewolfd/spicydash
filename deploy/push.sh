#!/bin/sh
# Builds the committed version of spicydash on your computer and installs it over SSH:
#   sh deploy/push.sh <user@host> [--allow-low-memory]
# The build happens here because the server has no memory to spare for it.
# The user must be root or able to use sudo without a password.
set -eu

host=${1:-}
option=${2:-}
if [ -z "$host" ] || { [ -n "$option" ] && [ "$option" != --allow-low-memory ]; }; then
    echo "usage: deploy/push.sh <user@host> [--allow-low-memory]" >&2
    exit 2
fi
cd "$(dirname "$0")/.."
if [ -n "$(git status --porcelain)" ]; then
    echo "Commit or set aside your changes first, so that the version matches a commit." >&2
    exit 1
fi

image=spicydash:$(git rev-parse --short=12 HEAD)
docker build --platform linux/amd64 --tag "$image" .
echo "Copying $image to $host"
docker save "$image" | gzip | ssh "$host" 'gunzip | sudo docker load'
folder=$(ssh "$host" 'mktemp -d')
scp -q deploy/install.sh deploy/spicydash.service "$host:$folder/"
# shellcheck disable=SC2029 # The names are filled in here on purpose.
ssh "$host" "sudo sh '$folder/install.sh' '$image' $option; result=\$?; rm -r '$folder'; exit \$result"
