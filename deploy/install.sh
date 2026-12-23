#!/bin/sh
# Installs or updates spicydash on a machine with Docker and systemd. Run as root:
#   sh install.sh <image> [--allow-low-memory]
# The image must already be loaded (see push.sh). If the new version does not become
# ready, the one before it is started again. The site then answers on 127.0.0.1 only;
# Caddyfile.example shows how to make it public.
set -eu

image=${1:-}
option=${2:-}
if [ -z "$image" ] || { [ -n "$option" ] && [ "$option" != --allow-low-memory ]; }; then
    echo "usage: install.sh <image> [--allow-low-memory]" >&2
    exit 2
fi
here=$(dirname "$(realpath "$0")")
image_file=/etc/spicydash/image.env
NEEDED_MB=4096
READY_TRIES=60
MAX_RESTARTS=3

docker image inspect "$image" >/dev/null

# An update frees the memory of the running version first, so only a first install is checked.
available=$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo)
if ! systemctl is-active --quiet spicydash && [ "$available" -lt "$NEEDED_MB" ]; then
    echo "Only $available MB of memory is available; spicydash can use $NEEDED_MB MB." >&2
    if [ "$option" != --allow-low-memory ]; then
        echo "Nothing was changed. Free some memory, or add --allow-low-memory to go on." >&2
        exit 1
    fi
fi

# Ready means that the catalog has loaded, which takes about a minute. A version that
# keeps stopping is given up at once, because the site is down meanwhile.
wait_until_ready() {
    port=$(systemctl show spicydash --property=Environment | sed -n 's/.*PORT=\([0-9]*\).*/\1/p')
    if [ -f /etc/spicydash/site.env ]; then
        own_port=$(sed -n 's/^PORT=//p' /etc/spicydash/site.env)
        port=${own_port:-$port}
    fi
    tries=0
    while [ "$tries" -lt "$READY_TRIES" ]; do
        if curl -fsS --max-time 5 "http://127.0.0.1:$port/api/health" 2>/dev/null | grep -q '"ready":true'; then
            return 0
        fi
        if [ "$(systemctl show spicydash --property=NRestarts --value)" -ge "$MAX_RESTARTS" ]; then
            return 1
        fi
        tries=$((tries + 1))
        sleep 5
    done
    return 1
}

previous=
if [ -f "$image_file" ]; then previous=$(sed -n 's/^IMAGE=//p' "$image_file"); fi

install -d -m 0755 /etc/spicydash
install -m 0644 "$here/spicydash.service" /etc/systemd/system/spicydash.service
echo "IMAGE=$image" > "$image_file"
systemctl daemon-reload
systemctl enable --quiet spicydash
systemctl restart spicydash

if wait_until_ready; then
    echo "spicydash is ready with $image"
    exit 0
fi

echo "$image did not become ready. Its last messages:" >&2
journalctl -u spicydash -n 30 --no-pager >&2
if [ -n "$previous" ] && [ "$previous" != "$image" ]; then
    echo "IMAGE=$previous" > "$image_file"
    systemctl restart spicydash
    if wait_until_ready; then
        echo "The version before it is running again: $previous" >&2
    else
        echo "The version before it did not become ready either: $previous" >&2
    fi
else
    systemctl disable --now --quiet spicydash
    echo "There is no earlier version, so spicydash was stopped." >&2
fi
exit 1
