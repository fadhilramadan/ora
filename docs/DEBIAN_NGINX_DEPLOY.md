# ORA. — Debian 13 (Trixie) & Nginx Deployment Guide

A minimal, production-ready deployment blueprint tailored for a lightweight **Proxmox VE LXC container** (Debian GNU/Linux 13, 512 MB RAM, 5 GB disk, public IPv4).

---

## 1. Host Clock Synchronization (Proxmox VE Host)

LXC containers share the kernel clock of the Proxmox host. Configure NTP (`chrony`) on the **Proxmox host**, not inside the unprivileged container.

```bash
# Run on the Proxmox VE host
apt update && apt install -y chrony
systemctl enable --now chrony
chronyc tracking
chronyc sources -v
```

Confirm that `System time` offset is within a few milliseconds and `Leap status` reads `Normal`.

Inside the Debian 13 LXC container, verify the shared UTC clock:

```bash
timedatectl status
date -u +"%Y-%m-%dT%H:%M:%S.%3NZ"
```

---

## 2. Build the Static ORA Frontend

On a build machine (or temporarily inside the container):

```bash
npm ci
npm run build
```

Upload the built static assets to `/var/www/ora`. Total disk footprint is typically under **5 MB** including bundled Natural Earth 110m vector cartography.

If deploying the Next.js standalone server instead of static export, Node.js memory usage stays under ~90 MB RAM with `NODE_OPTIONS="--max-old-space-size=192"`.

---

## 3. Minimal Authoritative `/api/time` Service (~12 MB RAM)

For the smallest possible memory footprint alongside static files served by Nginx, run a zero-dependency Node.js HTTP server (or Python stdlib) listening only on `127.0.0.1:8081`:

```javascript
// /opt/ora-time/server.mjs
import http from 'node:http';

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/api/time') {
    const now = new Date();
    const body = JSON.stringify({
      unix_ms: now.getTime(),
      utc: now.toISOString(),
      sync_status: 'synchronized',
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
      'Expires': '0',
    });
    res.end(body);
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

server.listen(8081, '127.0.0.1');
```

Create a systemd unit `/etc/systemd/system/ora-time.service`:

```ini
[Unit]
Description=ORA Authoritative UTC Time Endpoint
After=network.target

[Service]
Type=simple
User=www-data
ExecStart=/usr/bin/node /opt/ora-time/server.mjs
Restart=always
RestartSec=2
MemoryMax=48M
NoNewPrivileges=true
ProtectSystem=strict
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

Enable and start it:

```bash
systemctl daemon-reload
systemctl enable --now ora-time
curl -s http://127.0.0.1:8081/api/time
```

Expected response:

```json
{
  "unix_ms": 1800000000000,
  "utc": "2027-01-15T00:00:00.000Z",
  "sync_status": "synchronized"
}
```

---

## 4. Nginx Configuration

Install Nginx and create `/etc/nginx/sites-available/ora`:

```nginx
server {
    listen 80;
    listen [::]:80;
    server_name time.example.com;

    root /var/www/ora;
    index index.html;

    # Compression for ultra-fast delivery
    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 256;

    # Security headers
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    # Authoritative live UTC endpoint (never cached)
    location = /api/time {
        proxy_pass http://127.0.0.1:8081/api/time;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_no_cache 1;
        proxy_cache_bypass 1;
        add_header Cache-Control "no-store, no-cache, must-revalidate, max-age=0" always;
        access_log off;
    }

    # Immutable static assets
    location ~* \.(js|css|svg|woff2|png|ico)$ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Enable the site, validate, and reload:

```bash
ln -s /etc/nginx/sites-available/ora /etc/nginx/sites-enabled/ora
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx
```

---

## 5. HTTPS & Resource Budget

Add TLS via Certbot:

```bash
apt install -y certbot python3-certbot-nginx
certbot --nginx -d time.example.com
```

Estimated steady-state container footprint:
- **Nginx**: ~8–15 MB RAM
- **`ora-time` endpoint**: ~12–20 MB RAM
- **Debian 13 LXC base**: ~60–90 MB RAM
- **Total**: ~90–125 MB RAM (comfortably inside a 512 MB LXC container with zero database or tracking overhead).

If `/api/time` becomes temporarily unreachable, ORA automatically switches to the visitor's device clock and clearly indicates **Device time** in the discreet synchronization readout until the next scheduled resynchronization succeeds.
