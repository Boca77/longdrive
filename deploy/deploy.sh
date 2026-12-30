#!/bin/sh
# Builds the game here and puts it on the server, which only ever gets finished files.
#   CRUISETTA_HOST=root@address CRUISETTA_KEY=~/.ssh/key deploy/deploy.sh
set -eu
cd "$(dirname "$0")/.."
: "${CRUISETTA_HOST:?Say where to, such as root@203.0.113.7}"
ssh_to() { ssh ${CRUISETTA_KEY:+-i "$CRUISETTA_KEY" -o IdentitiesOnly=yes} "$CRUISETTA_HOST" "$@"; }

npm run typecheck
VITE_ONLINE=1 SITE=https://cruisetta.nibiru-x.com/ npx vite build --outDir dist-online
npm run build:relay
rm -f dist-online/_headers
find dist-online -type f \( -name '*.js' -o -name '*.css' -o -name '*.html' -o -name '*.json' \
    -o -name '*.webmanifest' \) -exec gzip -9kf {} +

# The old one stays until the new one is all there, and is kept until the next time.
tar -cf - dist-online dist-relay/relay.mjs | ssh_to '
    set -eu
    cd /opt/cruisetta
    rm -rf new && mkdir new
    tar -xf - -C new --no-same-owner
    chmod -R u=rwX,go=rX new
    rm -rf site.old
    [ ! -d site ] || mv site site.old
    mv new/dist-online site
    # The relay is only started again if it has changed, as that drops everybody for a moment.
    if cmp -s new/dist-relay/relay.mjs relay.mjs; then
        systemctl start cruisetta
    else
        mv new/dist-relay/relay.mjs relay.mjs
        systemctl restart cruisetta
    fi
    rm -rf new
    systemctl is-active cruisetta nginx'
