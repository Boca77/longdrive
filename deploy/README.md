# Putting Cruisetta on a server

<https://cruisetta.nibiru-x.com> is a folder of finished files behind nginx, and a relay of one file (`server`) that tells the drivers where the others are. Cloudflare stands in front of both. The server has 1 CPU and 1 GB, and other work to do at night, so nothing is ever built there, and `cruisetta.service` and nginx may only have so much memory and give way to everything else.

## A new version

```sh
CRUISETTA_HOST=root@address CRUISETTA_KEY=~/.ssh/key deploy/deploy.sh
```

Builds the game from the files as they are here, committed or not, packs them and swaps them in at once. The version before stays in `/opt/cruisetta/site.old`. Whoever is driving carries on; the relay only starts again if it has changed itself, and the games find their way back to it. Raise `VERSION` in `src/net/protocol.ts` whenever an old game and a new relay would not understand each other.

## A new server

1. Point `cruisetta` in the DNS of `nibiru-x.com` at it, proxied.
2. Make a key there and have Cloudflare sign it (SSL/TLS, Origin Server, Create certificate, with a CSR of one's own), so that the key never leaves the server:

   ```sh
   mkdir -p /etc/cruisetta && chmod 700 /etc/cruisetta && cd /etc/cruisetta
   (umask 077; openssl ecparam -name prime256v1 -genkey -noout -out origin.key)
   openssl req -new -key origin.key -subj /CN=cruisetta.nibiru-x.com \
       -addext subjectAltName=DNS:cruisetta.nibiru-x.com -out origin.csr
   ```

   What comes back goes into `origin.pem`.

3. Copy `setup.sh`, `nginx.conf` and `cruisetta.service` there and run `setup.sh` as root. Ports 80 and 443 have to be open.
4. Run `deploy.sh`.

## Looking after it

| What               | How                                                    |
| ------------------ | ------------------------------------------------------ |
| How many drive now | `curl -s localhost:8787`                               |
| Is it well         | `systemctl status cruisetta nginx`                     |
| Switch it off      | `systemctl disable --now cruisetta nginx`              |
| The version before | `cd /opt/cruisetta && mv site bad && mv site.old site` |

At most 60 people can be connected at once, 24 of them on one map and 8 from one address (`server/relay.ts`). Whoever sits in a menu for 20 minutes is let go, and is back with the others on driving on.
