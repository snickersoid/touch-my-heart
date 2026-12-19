#!/bin/bash
# Установка Touch My Heart на 46: /root/projects/touchheart, порт 3240, touch.crownville.online
set -e
cd /root/projects/touchheart
[ -f package.json ] || cat > package.json <<'EOF'
{ "name": "touchheart", "private": true, "type": "module", "dependencies": { "ws": "^8.18.0" } }
EOF
[ -d node_modules/ws ] || npm install --omit=dev --no-audit --no-fund
chmod 600 .env

# песочница без бота, только 127.0.0.1:3241, своя база
pm2 delete touchheart-test >/dev/null 2>&1 || true
set -a; . ./.env; set +a
PORT=3241 NO_BOT=1 DEV_KEY="$DEV_KEY" DB_NAME=test.json pm2 start server.mjs --name touchheart-test --update-env
pm2 delete touchheart >/dev/null 2>&1 || true
PORT=3240 DEV_KEY= pm2 start server.mjs --name touchheart --update-env
pm2 save

if [ ! -f /etc/nginx/sites-enabled/touch.crownville.online ]; then
cat > /etc/nginx/sites-available/touch.crownville.online <<'EOF'
server {
    server_name touch.crownville.online;
    location /ws { proxy_pass http://127.0.0.1:3240; proxy_http_version 1.1;
                   proxy_set_header Upgrade $http_upgrade; proxy_set_header Connection "upgrade";
                   proxy_set_header Host $host; proxy_read_timeout 3600s; }
    location / { proxy_pass http://127.0.0.1:3240; proxy_set_header Host $host; proxy_set_header X-Real-IP $remote_addr; }
    listen 80;
}
EOF
ln -s /etc/nginx/sites-available/touch.crownville.online /etc/nginx/sites-enabled/touch.crownville.online
nginx -t && systemctl reload nginx
certbot --nginx -d touch.crownville.online --non-interactive --agree-tos --redirect -m admin@crownville.online || certbot --nginx -d touch.crownville.online --non-interactive --redirect
fi
sleep 2
curl -s -o /dev/null -w "https %{http_code}\n" https://touch.crownville.online/
pm2 ls --no-color | grep touchheart
