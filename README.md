# Vigia

**Alerts from all your networks, each one in its own Discord channel.** Vigia sits in the Windows tray and posts to Discord webhooks when something happens.

| Network | What it watches |
|---|---|
| VGen | commissions, orders, messages and other notifications |
| Twitch | going live, activity feed |
| YouTube | new videos, lives, comments |
| X | notifications and DMs |
| Instagram | notifications and DMs |
| Bluesky | new posts |
| Kick | going live |
| Sites and blogs | new posts (RSS / Atom, Mastodon) |

### How it works

- **Log in with a window.** No tokens, no client IDs, no developer portals. You log in on the real site inside the app, and Vigia notices by itself.
- **One webhook per alert.** Send commissions to one channel and lives to another. Custom webhook name and avatar, and you can ping someone.
- **"See more" opens the exact place**, like the chat or the order the alert is about.
- Your logins and webhooks stay on your PC, encrypted with Windows' own storage.
- **Updates itself from this repo's Releases.** The installer is only run if its SHA-256 matches.

> The interface is in Portuguese for now.

### Run from source

Needs [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm start        # run the app
npm test         # unit tests
npm run dist     # build the Windows installer into dist/
```

### Heads up

Some networks are read through your own logged-in session, the same way your browser sees them. Sites change, so a network can break until it's updated. Use it with your own accounts and at your own risk.

### License

[MIT](LICENSE). Made by [Neko_Kokutan](https://github.com/nekokokutan) · 7ZONE.
