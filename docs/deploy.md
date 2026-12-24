# CampusTwin Deployment

## Single-Container Docker
`Dockerfile` builds the Vite frontend into `frontend/dist` and serves both `/api/*`, `/media/*`, and the SPA from FastAPI on port `8000`.

```bash
ADMIN_TOKEN=change-me docker compose up -d --build
```

- `/app/data` is mounted from `./data` so `campus.db`, `frames/`, `tiles/`, `plans/`, and `seed/` persist.
- If `ADMIN_TOKEN` is unset, all `/api/admin/*` and `/media/raw/*` endpoints return `401` (disabled).
- Set `MEDIA_BASE_URL=https://cdn.example.com/media` if serving `/data` from a CDN or object storage.

## Reverse Proxy Examples

### Caddy
```caddy
campus.example.com {
    reverse_proxy localhost:8000
}
```

### Nginx
```nginx
server {
    listen 80;
    server_name campus.example.com;

    client_max_body_size 200M;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```
