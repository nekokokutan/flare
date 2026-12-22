<p align="center"><img src="media/icon.png" alt="" width="96"></p>

<h1 align="center">Flare <sup><sub>beta</sub></sup></h1>

<h3 align="center">New commission? Someone went live? A DM? Flare tells you.</h3>

<p align="center">
  For artists and streamers. Flare watches VGen, Twitch, YouTube, X, Instagram and more,<br>
  and lets you know the way you like:<br>
  <b>right on your screen, on Discord, or both.</b> And when you're playing, it waits.
</p>

<p align="center">
  <a href="../../releases/latest"><img src="media/download.png" alt="Download Flare" width="320"></a>
</p>

<p align="center"><b>Free · Windows · open source</b> · the app is in Portuguese for now</p>
<p align="center"><sub>Windows showed a warning? <a href="#-is-it-safe">It's not a virus, here's why</a>.</sub></p>

<br>

## ✦ What's new

<p align="center"><img src="media/new.png" alt="New in Flare 2.13. Game mode: nothing pops up over your fullscreen game, alerts wait until you're done, and one switch turns that off. Put alerts anywhere: any monitor, nine spots, 70% to 200% in size. A color for each network. A glow on the edges of your screen. Your screen, Discord or both." width="100%"></p>

- **Game mode.** Playing fullscreen? Nothing pops up over your game. Alerts wait and show up when you're done (more than 3 become a single one), and Discord still gets them right away. Want them during the game too? Turn off **Modo de jogo** and they come through.
- **Put it anywhere.** Pick the monitor, one of nine spots, the size (70% to 200%) and how long it stays, from 4 seconds to "until I close it". The preview shows where it lands. It can also follow the monitor you're using.
- **A color for each network.** The alert, the glow and the Discord message match. Every network comes with its own color, and you can change any of them.
- **Discord is optional.** Each alert picks where it shows up, so you can start with just your PC.
- **Easier logins.** Log in on the real site, and the window closes by itself when you're in.

All of it lives in one page of the app, **Na tela** (On screen). Every version is on the [Releases page](../../releases).

<p align="center"><img src="media/alert.gif" alt="Alerts drop down right on your screen, with a glow in the network's color" width="100%"></p>
<p align="center"><img src="media/game.gif" alt="Game mode: nothing pops up over a fullscreen game, your alerts drop down when you're done" width="100%"></p>
<p align="center"><img src="media/screen.gif" alt="Put it anywhere: pick the monitor, the spot, the size and the colors" width="100%"></p>

## ✦ What it does

<p align="center"><img src="media/highlights.png" alt="Works with VGen, Twitch, YouTube, X, Instagram, Bluesky, Kick, Telegram, Pinterest and sites or blogs. One channel per alert, ping who you want, log in with a window, stays on your PC, login codes stay hidden, free and open source." width="100%"></p>

<p align="center"><img src="media/add.gif" alt="Add an alert in seconds" width="100%"></p>

<details>
<summary><b>More clips</b>: the app's pages, and your name on Discord</summary>

<p align="center"><img src="media/pages.gif" alt="Alerts, on screen, history and accounts" width="100%"></p>
<p align="center"><img src="media/look.gif" alt="Your name on Discord" width="100%"></p>

</details>

<p align="center"><sub>Recorded with the app's real interface and sample data. The desktop and the game are just props.</sub></p>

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

1. Download the `.exe` from **[Releases](../../releases/latest)** and install it.
2. In **Avisos** (Alerts), click **Novo aviso** (New alert), then paste a profile link or pick a network. If it needs your login, Flare opens the real site in a window for you.
3. Pick where to alert (**Na tela do PC**, on your screen, or **No Discord**) and what to alert about. **Testar** shows you one before you save.

**Want it on Discord too?** You need a server where you can edit channels. Open the channel, go to Edit Channel → Integrations → Webhooks → New Webhook and copy its URL. Paste it in Flare when it asks. A webhook is just a link that lets Flare post in that channel. DM alerts post the message there too, so use a channel only you can see for those.

That's it. Flare starts with Windows (there's a switch for that in **Ajustes**, Settings) and checks in the background (every 2 minutes by default, VGen every 5, both adjustable).

## ✦ Is it safe?

- **You can read all of it.** The [source code](src) is right here, under the [MIT license](LICENSE). Made by [Neko_Kokutan](https://github.com/nekokokutan), part of [7ZONE](https://7zone.com.br).
- **It only reads,** and only what you can already see: public pages, and your own accounts through your own login, the same way your browser does. You log in on the real site, never on a form of ours.
- **Your logins and webhooks stay on your PC,** encrypted with Windows' own storage. Flare talks to the networks you add, to Discord if you use it, and to GitHub to look for updates. There's no server of ours in between.
- **Updates are checked.** Flare updates itself from this page's Releases, and only opens the installer if its SHA-256 (the file's fingerprint) matches. You can turn that off.
- **One thing to know:** sites change, so a network can stop working until an update. And reading some sites this way may go against their terms, so use it with your own accounts and at your own risk.

> [!CAUTION]
> **Windows may say this app could be a virus. It isn't.** The installer just doesn't have a paid Windows signature yet, so SmartScreen shows a blue "Windows protected your PC" screen.
>
> To open it, click **More info → Run anyway**. Want to check your file first? Its SHA-256 is next to the download on the [release page](../../releases/latest). In PowerShell, run `Get-FileHash` on the file and compare. And all the code [is right here](src).

## ✦ For developers

Needs [Node.js](https://nodejs.org) 20+.

```bash
npm install
npm start        # run the app
npm test         # unit tests
npm run dist     # build the Windows installer into dist/
```

## ✦ Our other apps

<p align="center">
<a href="https://github.com/nekokokutan/rittomi"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-light.png" width="96" alt="Rittomi"></picture></a>
<a href="https://github.com/nekokokutan/rittomi"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-studio-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/rittomi-studio-light.png" width="96" alt="Rittomi Studio"></picture></a>
<a href="https://github.com/nekokokutan/ae-plugins"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/ae-plugins-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/ae-plugins-light.png" width="96" alt="AE plug-ins"></picture></a>
<a href="https://github.com/nekokokutan/nexus"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/nexus-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/nexus-light.png" width="96" alt="Nexus"></picture></a>
<a href="https://github.com/nekokokutan/nowbar"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7-widget-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7-widget-light.png" width="96" alt="Nowbar"></picture></a>
<a href="https://github.com/nekokokutan/whisk"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/whisk-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/whisk-light.png" width="96" alt="Whisk"></picture></a>
<a href="https://github.com/nekokokutan/flow"><picture><source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7zone-bot-dark.png"><img src="https://raw.githubusercontent.com/nekokokutan/nekokokutan/main/media/apps/7zone-bot-light.png" width="96" alt="Flow"></picture></a>
</p>

## ✦ License

[MIT](LICENSE). Made by [Neko_Kokutan](https://github.com/nekokokutan) · 7ZONE.
