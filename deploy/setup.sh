#!/bin/sh
# Prepares a machine for Cruisetta. Run once as root, from the folder with nginx.conf and cruisetta.service.
# Safe to run again. Needs /etc/cruisetta/origin.pem and origin.key, see README.md.
set -eu
cd "$(dirname "$0")"

export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=l
if ! command -v nginx >/dev/null || ! command -v node >/dev/null; then
    apt-get update -qq
    # Not started until it has been told what to do.
    [ -e /etc/nginx/nginx.conf ] || systemctl mask nginx.service >/dev/null 2>&1
    apt-get install -y -qq --no-install-recommends nginx nodejs >/dev/null
    apt-get clean
    systemctl unmask nginx.service >/dev/null 2>&1
fi

mkdir -p /etc/cruisetta /opt/cruisetta/site
chmod 700 /etc/cruisetta
rm -f /etc/nginx/sites-enabled/default
install -m 644 nginx.conf /etc/nginx/conf.d/cruisetta.conf
install -m 644 cruisetta.service /etc/systemd/system/cruisetta.service

# Room for the scripts: the web server gives way to them as well.
mkdir -p /etc/systemd/system/nginx.service.d
cat > /etc/systemd/system/nginx.service.d/small.conf <<'CONF'
[Service]
MemoryHigh=48M
MemoryMax=80M
CPUWeight=30
OOMScoreAdjust=600
CONF

systemctl daemon-reload
nginx -t
systemctl enable -q nginx cruisetta
systemctl restart nginx
