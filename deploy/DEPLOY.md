# Deploy the backend on your Angani VPS

This runs three containers on one server:

- **PostgreSQL**, the database. It is not reachable from the internet.
- **The Python API.**
- **Caddy**, which gets the HTTPS certificate automatically, serves the clinician web dashboard, and forwards `/api/*` to the API.

**Time:** about 30–45 minutes the first time.

## 1. The server

- **Size:** 2 vCPU, 4 GB RAM and 80 GB disk is plenty to start. Angani's "Large" VPS fits.
- **OS:** Ubuntu 24.04 LTS.
- **Domain:** create a DNS **A record**, e.g. `app.evolvewellhealthcare.co.ke`, pointing at the VPS's public IP. Do this first, because HTTPS won't work until the name resolves.
- **Firewall:** in Angani's panel, or with `ufw` below, allow only ports **22, 80 and 443**.
- Ask Angani whether the disk is **encrypted at rest** and whether they offer **snapshots** or **object storage** for off-server backups.

## 2. Prepare Ubuntu (as root or with sudo)

```bash
adduser evolve && usermod -aG sudo evolve      # your admin user; then log in as evolve
sudo apt update && sudo apt -y upgrade
sudo apt -y install unattended-upgrades ufw git
sudo ufw allow OpenSSH && sudo ufw allow 80 && sudo ufw allow 443 && sudo ufw --force enable

# Docker (official install script)
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker evolve                  # log out and back in after this
```

Use SSH keys and turn off password login: set `PasswordAuthentication no` in `/etc/ssh/sshd_config`, then run `sudo systemctl restart ssh`.

## 3. Put the project on the server

Either clone your Git repository, or copy the zip:

```bash
sudo mkdir -p /opt/evolve-well && sudo chown evolve: /opt/evolve-well
# from your computer:  scp Evolve-Well-360.zip evolve@SERVER:/opt/
cd /opt && unzip Evolve-Well-360.zip      # gives /opt/evolve-well
cd /opt/evolve-well/deploy
```

## 4. Settings

```bash
cp .env.example .env
nano .env
```

Fill in:

| Setting | How |
|---|---|
| `DOMAIN` | your domain, e.g. `app.evolvewellhealthcare.co.ke` |
| `POSTGRES_PASSWORD` | `openssl rand -hex 24` |
| `FERNET_KEY` | run the command shown in `.env.example` **once**. **Save a copy outside the server** (e.g. a password manager). Without it, encrypted journal entries, messages and notes cannot be read, even from backups. |
| `GEMINI_API_KEY` | from <https://aistudio.google.com>, on a Google Cloud project **with billing turned on**. Check Google's current Gemini API terms on how content is used on free and paid tiers. |
| `CORS_ORIGINS` | keep the two app entries and change the last one to `https://<your domain>` |
| `SMTP_*` | your email provider, used to send password-reset codes |

Lock the file down: `chmod 600 .env`

## 5. Start

```bash
docker compose up -d --build
docker compose ps                       # all three should be "running" / "healthy"
curl https://app.evolvewellhealthcare.co.ke/api/health      # {"ok":true}
```

Open `https://<your domain>` in a browser to see the **clinician dashboard** sign-in. Members don't use the website; they use the phone app.

## 6. Create the clinic's accounts

```bash
docker compose exec api python -m app.manage create-staff --email dr.mwangi@evolvewellhealthcare.co.ke --name "Dr. A. Mwangi" --role doctor
docker compose exec api python -m app.manage create-staff --email psych@evolvewellhealthcare.co.ke --name "J. Otieno" --role psychologist
docker compose exec api python -m app.manage create-staff --email nutrition@evolvewellhealthcare.co.ke --name "M. Njeri" --role nutritionist
docker compose exec api python -m app.manage create-staff --email fitness@evolvewellhealthcare.co.ke --name "K. Mutua" --role fitness
```

Each command asks you to type a password. Members create their own accounts in the app.

Other commands:

```bash
docker compose exec api python -m app.manage set-plan   --email member@example.com --plan plus
docker compose exec api python -m app.manage deactivate --email someone@example.com
docker compose exec api python -m app.manage audit      --email member@example.com   # who opened the record
```

## 7. Backups

```bash
chmod +x backup.sh
sudo touch /var/log/evolve-backup.log && sudo chown evolve /var/log/evolve-backup.log
crontab -e
# add:
30 2 * * * /opt/evolve-well/deploy/backup.sh >> /var/log/evolve-backup.log 2>&1
```

This keeps 14 days of compressed database dumps in `/var/backups/evolve`. Also copy them **off the server** every day, for example to Angani object storage or another Kenyan location.

To restore a backup into an empty database:

```bash
gunzip -c /var/backups/evolve/evolve-2026-12-15-0230.sql.gz | docker compose exec -T db psql -U evolve -d evolve
```

Test a restore once before launch.

## 8. Updating

```bash
cd /opt/evolve-well && git pull        # or copy the new files
cd deploy && docker compose up -d --build
```

The clinician dashboard rebuilds automatically. The phone apps update through the stores.

## 9. Keeping an eye on it

- Logs: `docker compose logs -f api` (or `web`, `db`)
- An uptime monitor (e.g. UptimeRobot) checking `https://<domain>/api/health` every 5 minutes
- Disk space: `df -h` (the database and backups grow over time)

## Behind an existing proxy (a server shared with other sites)

When another proxy (nginx, Caddy, Traefik) already owns ports 80 and 443, Evolve must not take them. In `.env`, uncomment:

```
SITE_ADDRESS=:80
HTTP_PORT=127.0.0.1:8088
HTTPS_PORT=127.0.0.1:8443
```

Evolve then listens only on `127.0.0.1:8088` on the server itself, and your existing proxy handles HTTPS for `DOMAIN` and forwards to it. The compose project is named `evolve`, so its containers (`evolve-db-1`, `evolve-api-1`, `evolve-web-1`), volumes and network never clash with other projects.

**nginx installed on the server:** add a site file, e.g. `/etc/nginx/sites-available/evolve`, then `sudo ln -s /etc/nginx/sites-available/evolve /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx` and `sudo certbot --nginx -d <DOMAIN>`:

```
server {
    listen 80;
    server_name evolve.afrivance.ai;
    client_max_body_size 8m;
    location / {
        proxy_pass http://127.0.0.1:8088;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

**Caddy installed on the server:** add to its Caddyfile, then `sudo systemctl reload caddy`:

```
evolve.afrivance.ai {
    reverse_proxy 127.0.0.1:8088
}
```

**A proxy that itself runs in Docker** (for example a shared Caddy container) cannot reach `127.0.0.1` on the host. Instead, Evolve joins the proxy's Docker network and publishes no ports. In `.env`, use these three lines (and not `HTTP_PORT` / `HTTPS_PORT`):

```
SITE_ADDRESS=:80
COMPOSE_FILE=docker-compose.yml:docker-compose.shared-proxy.yml
PROXY_NETWORK=<the proxy's network>
```

Find the network with `docker inspect <proxy container> --format '{{range $k, $v := .NetworkSettings.Networks}}{{println $k}}{{end}}'`. Then add to the proxy's Caddyfile and reload it:

```
evolve.afrivance.ai {
    encode zstd gzip
    reverse_proxy evolve-web:80
}
```

With nginx in Docker, use `proxy_pass http://evolve-web:80;` and keep `proxy_read_timeout` at 120 s or more: meal scans wait for Gemini.
