<p align="center"><img src="media/icon.png" alt="" width="96"></p>

<h1 align="center">Flare</h1>

<h3 align="center">Alerts from all your networks, each one in its own Discord channel.</h3>

<p align="center">
  New commission on VGen, a raid on Twitch, a DM on X: Flare checks every couple of minutes and posts it<br>
  to the right channel of your Discord server. It runs in the Windows tray, so you set it up once and forget about it.
</p>

<p align="center">
  <a href="../../releases/latest"><img src="media/download.png" alt="Download Flare" width="320"></a>
</p>

<p align="center"><a href="../../releases/latest">All downloads</a> · <a href="#-for-developers">For developers</a> · <a href="LICENSE">MIT license</a></p>

<br>

<p align="center"><img src="media/highlights.png" alt="Works with VGen, Twitch, YouTube, X, Instagram, Bluesky, Kick, Telegram, Pinterest and sites or blogs. Alerts right on your screen, game mode, a color for each network, log in with a window, one channel per alert, ping who you want, see more right there, stays on your PC, free and open source." width="100%"></p>

<p align="center"><img src="media/add.gif" alt="Add an alert in seconds" width="100%"></p>
<p align="center"><img src="media/alert.gif" alt="Alerts drop down right on your screen, with a glow in the network's color" width="100%"></p>
<p align="center"><img src="media/game.gif" alt="Game mode: nothing pops up over a fullscreen game, your alerts drop down when you're done" width="100%"></p>
<p align="center"><img src="media/pages.gif" alt="Channels, activity and accounts" width="100%"></p>
<p align="center"><img src="media/look.gif" alt="Your name on Discord" width="100%"></p>

<p align="center"><sub>Recorded with the app's real interface and sample data. The desktop and the game are just props. The interface is in Portuguese for now.</sub></p>

## ✦ What it watches

| Network | What it watches |
|---|---|
| VGen | commissions, orders, chat messages and other notifications |
| Twitch | going live, follows, subs, bits, raids |
| YouTube | new videos, Shorts, lives, comments on your channel |
| X | DMs, replies and mentions, follows, likes and reposts |
| Instagram | DMs, plus new activity (likes, comments, follows) |
| Bluesky | new posts |
| Kick | going live |
| Telegram | private messages, plus groups and channels if you want (muted chats stay quiet) |
| Pinterest | new pins from a profile or board |
| Sites and blogs | new posts (RSS / Atom, Mastodon) |

## ✦ Get started

1. Download and install Flare from **[Releases](../../releases/latest)**.
2. In Discord, open the channel you want the alerts in, go to Edit Channel → Integrations → Webhooks → New Webhook and copy its URL. In Flare, paste it in **Canais** (Channels). A webhook is just a link that lets Flare post in that channel.
3. In **Avisos** (Alerts), press **+**, paste a profile link or pick a network, and choose what to watch. If a network needs your login, Flare opens the real site in a window for you.

That's it. Flare starts with Windows and checks in the background (every 2 minutes by default, VGen every 5, both adjustable). It updates itself from this repo's Releases, and only runs an installer whose SHA-256 matches.

## ✦ On your screen

- **Alerts and glow**: alerts can drop down from the top of your main monitor, and the edges can glow. Click an alert to open it. Both are off at first, turn them on in **Ajustes → No PC** (Settings → On this PC).
- **Game mode**: while something is fullscreen, alerts on your PC wait and drop down when you leave. If there are more than 3, you get a single one. Discord still gets everything right away. It's on by default.
- **Colors**: each network has its own color on the Discord embed, the alert and the glow. Change them in **Ajustes → Cores** (Settings → Colors).

## ✦ For developers

Needs [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm start        # run the app
npm test         # unit tests
npm run dist     # build the Windows installer into dist/
```

## ✦ Heads up

Flare only reads your own accounts, through your own logged-in session, the same way your browser sees them. Sites change, so a network can stop working until an update. Reading some sites this way may go against their terms: use it with your own accounts and at your own risk.

The app and the installer are in Portuguese for now. Windows may show a blue "Windows protected your PC" screen for new apps: click **More info → Run anyway**.

Your logins and webhooks stay on your PC, encrypted with Windows' own storage.

## ✦ Our other apps

<p align="center">
<a href="https://github.com/nekokokutan/rittomi"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-light.png" width="96" alt="Rittomi"></picture></a>
<a href="https://github.com/nekokokutan/rittomi"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-studio-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-studio-light.png" width="96" alt="Rittomi Studio"></picture></a>
<a href="https://github.com/nekokokutan/ae-plugins"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/ae-plugins-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/ae-plugins-light.png" width="96" alt="AE plug-ins"></picture></a>
<a href="https://github.com/nekokokutan/nexus"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/nexus-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/nexus-light.png" width="96" alt="Nexus"></picture></a>
<a href="https://github.com/nekokokutan/nowbar"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7-widget-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7-widget-light.png" width="96" alt="Nowbar"></picture></a>
<a href="https://github.com/nekokokutan/flow"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7zone-bot-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7zone-bot-light.png" width="96" alt="Flow"></picture></a>
</p>

## ✦ License

[MIT](LICENSE). Made by [Neko_Kokutan](https://github.com/nekokokutan) · 7ZONE.
