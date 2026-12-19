# Touch My Heart

[Русская версия](README.ru.md)

Touch My Heart is a Telegram mini-app game with a bot, NFT hearts on TON, daily games (bowling, horoscope, tips), a price feed and payouts. This repository holds the server, the bot and the web client.

## Stack

Node.js, Telegram Bot API, TON, WebSocket

## Run

```bash
npm install
cp .env.example .env   # fill in your own values
node server.mjs
```

The repository does not contain any secrets, player data, databases or logs. Every runtime secret is read from environment variables (see `.env.example`).

## Links

- Telegram bot and mini-app: see the bot description in the game

## Status

This is a snapshot of a live production game. Changes made by the game's autopilot and developers are synchronized here once a day as real code changes.

## License

All rights reserved (see `LICENSE`).
