<p align="">
  <img src="https://games.copinstar.com/img/mularr/mularr-logo.png?1" alt="Logo">
</p>

# Mularr

[![Docker Image](https://ghcr-badge.egpl.dev/joecarl/mularr/latest_tag?trim=major&label=ghcr.io%2Fjoecarl%2Fmularr&color=blue)](https://github.com/joecarl/mularr/pkgs/container/mularr)

[![Docker Pulls](https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fghcr-badge.elias.eu.org%2Fapi%2Fjoecarl%2Fmularr%2Fmularr&query=downloadCount&style=for-the-badge&logo=docker&label=Docker%20Pulls&color=2496ed)](https://github.com/joecarl/mularr/pkgs/container/mularr)

**Mularr** is a powerful integration for **aMule** that provides a functional web interface with a nostalgia-infused retro touch. It bridges the gap between classic P2P and modern automation tools by offering **qBittorrent-compatible APIs** and **Torznab indexers**, making it seamless to use aMule with apps like Sonarr and Radarr.

It can also use the **Telegram Network** as a download provider, set up from its own **Telegram** section. This requires a real account (not a bot) to access groups/channels with media files.

<p align="center">
  <img src="https://games.copinstar.com/img/mularr/screenshots/dashboard-xp.png" alt="Mularr dashboard (Windows XP theme)" width="49%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/transfers-xp.png" alt="Transfers (Windows XP theme)" width="49%">
</p>

---

## Key Features

- **\*Arr Integration**: Native support for Sonarr/Radarr via qBittorrent & Torznab API compatibility.
- **Docker Ready**: Easy deployment using Docker and Docker Compose.
- **Telegram Integration**:
    - **Notifications**: Get notified of your downloads via a Telegram bot.
    - **Provider**: Use the Telegram network for searching and downloading files.
- **Hispashare Provider**: Search the [Hispashare](https://www.hispashare.org/) catalogue of eD2k releases alongside the aMule network.
- 🛡️ **VPN Ready**: Built-in support for Gluetun health checks and automatic port updates.
- **Retro-Style Web Interface**: A fully responsive UI with a nostalgic Windows XP feel. Includes multiple themes like Classic, Windows 11, Hacker and Modern.
- **Built with [Chispa](https://github.com/joecarl/chispa).**

---

## Quick Start with Docker 🐳

The easiest way to get Mularr running is using Docker Compose:

```yml
services:
    mularr:
        image: ghcr.io/joecarl/mularr
        container_name: mularr
        restart: unless-stopped
        ports:
            - '8940:8940'
        volumes:
            - ./data:/app/data

    # Check docker-compose.example.yml for a full configuration guide
```

Run it with:

```bash
docker-compose up -d
```

Access the web UI at `http://localhost:8940`.

---

## Screenshots

Mularr ships with multiple themes:

### Modern & Hacker Mode

<p align="center">
  <img src="https://games.copinstar.com/img/mularr/screenshots/dashboard-modern.png" alt="Dashboard (Modern theme)" width="49%%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/dashboard-hacker.png" alt="Dashboard (Hacker Mode theme)" width="49%%">
</p>
<p align="center"><sub>Dashboard view</sub></p>

### Windows XP

<p align="center">
  <img src="https://games.copinstar.com/img/mularr/screenshots/dashboard-xp.png" alt="Dashboard (Windows XP theme)" width="32%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/transfers-xp.png" alt="Transfers (Windows XP theme)" width="32%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/settings-xp.png" alt="Settings (Windows XP theme)" width="32%">
</p>
<p align="center"><sub> Dashboard, Transfers and Settings view</sub></p>
  
### Windows Classic

<p align="center">
  <img src="https://games.copinstar.com/img/mularr/screenshots/dashboard-classic.png" alt="Dashboard (Windows Classic theme)" width="32%%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/transfers-classic.png" alt="Transfers (Windows Classic theme)" width="32%">
  <img src="https://games.copinstar.com/img/mularr/screenshots/settings-classic.png" alt="Settings (Windows Classic theme)" width="32%">
</p>
<p align="center"><sub> Dashboard, Transfers and Settings view</sub></p>

---

## Integrate with Sonarr / Radarr

You can configure Mularr as both an indexer and a download client.

> [!TIP]
> In Sonarr/Radarr's configuration forms, click **Show Advanced** to reveal all required fields.

To configure as indexer use the following settings:

- **Type**: Torznab
- **API Path**: `/api/as-torznab-indexer`

To configure as download client use the following settings:

- **Type**: qBittorrent
- **URL Base**: `/api/as-qbittorrent`

### Automatic downloads & RSS sync

eD2k has no RSS feed for Sonarr/Radarr to poll, so Mularr builds one. In **Extensions**, add a **Sonarr** or **Radarr** extension with the instance URL and API key: Mularr periodically searches for the titles in its **Wanted > Missing** list and publishes the matches in its Torznab feed.

The extension also chooses which search providers that app uses, for the sync and for its own automatic searches.

Unlike eD2k, Telegram and Hispashare do report new releases, and Mularr can add them to the same feed: enable it in the **Hispashare** extension settings or with the **Indexer feed** toggle in the Telegram view. The **Indexer Feed** view shows the state of the feed.

### Files with several names

aMule often finds the same file under several names, and the most shared one is not always the one that says most about the release. Mularr offers each name to Sonarr/Radarr as a release of its own, so they pick the one they parse best; whichever they grab is the same file, downloaded under that name. To offer only the most shared name, change **Files with several names** in the **Sonarr & Radarr** block of the **Settings**.

### Release name tweaks

Sonarr and Radarr reject the releases whose names they cannot parse. In **Settings**, the **Release Name Tweaks** block lets you switch on tweaks that rewrite the name they are given; the file itself keeps its name.

You can also add custom tweaks by creating a `.js` file in the `<data-dir>/name-tweaks` folder; you must enable it later in the UI. For example:

```js
// <data-dir>/name-tweaks/drop-series-year.js
// "My.Show.(2015).1x01.mkv" -> "My.Show.1x01.mkv" when Sonarr searched for "My Show"
module.exports = (name, release) => {
	if (release.app !== 'sonarr' || !release.query) return name;
	const title = release.query.split(/\W+/).filter(Boolean).join('[ ._-]+');
	return name.replace(new RegExp(`^(${title})[ ._-]*\\(\\d{4}\\)`, 'i'), '$1');
};
```

> [!WARNING]
> Scripts run with everything the Mularr backend can reach: use only scripts you trust, and protect the web interface with credentials.

## Hispashare provider

[Hispashare](https://www.hispashare.org/) catalogues eD2k releases by title, with IMDb ids. In **Extensions**, add a **Hispashare** extension with the personal token from [hispashare.org/token](https://www.hispashare.org/token/). Its releases then show up in searches next to aMule's, linked to their Hispashare page, and are downloaded by aMule like any other eD2k file. The Sonarr/Radarr sync looks titles up by IMDb id on Hispashare when it knows it, and so do their automatic searches: with Hispashare enabled the indexer accepts IMDb ids and answers them from the Hispashare catalogue.

The API allows 250 requests per hour per token. Mularr caches identical searches for 15 minutes and stops background searches when fewer than 30 requests are left, keeping them for the ones you run yourself.

## Gluetun

When Mularr runs in the network of a [Gluetun](https://github.com/qdm12/gluetun) container (`network_mode: service:<gluetun-container>`), set `GLUETUN_ENABLED=true`: Mularr then watches the VPN status and keeps aMule on the port Gluetun forwards. It requires Gluetun v3.41.0 or later.

Mularr reads both from Gluetun's [control server](https://github.com/qdm12/gluetun-wiki/blob/main/setup/advanced/control-server.md). Gluetun is making every route of that server private by default (its `latest` image already does), so allow the two routes Mularr uses in Gluetun's auth config, `/gluetun/auth/config.toml`:

```toml
[[roles]]
name = "mularr"
routes = ["GET /v1/vpn/status", "GET /v1/portforward"]
auth = "none"
```

To protect them with an API key instead, give the role `auth = "apikey"` and `apikey = "<key>"`, and set `GLUETUN_API_KEY` to the same key in Mularr.

## Tech Stack

Mularr is built primarily with TypeScript.

| Component    | Technology                                                            |
| :----------- | :-------------------------------------------------------------------- |
| **Frontend** | [Chispa](https://github.com/joecarl/chispa) + Vite                    |
| **Backend**  | Node.js + Express                                                     |
| **Database** | SQLite ([better-sqlite3](https://github.com/WiseLibs/better-sqlite3)) |

---

## 💻 Development Setup

If you want to contribute or run Mularr you need docker & VS Code devcontainers.
Open the project in the devcontainer and it automatically installs the needed dependencies.

All runtime data (SQLite database, aMule config and downloads) is kept in `dev-data/` at the repository root, which is gitignored and mirrors the `/app/data` volume of the production image.

Then you can start the application in dev mode:

### 1. Backend Setup

```bash
cd backend
npm run dev
```

### 2. Frontend Setup

```bash
cd frontend
npm run dev
```

---

## Production Build

The included `Dockerfile` handles everything for you. It builds the frontend and bundles it with the backend for a single-image deployment.

```bash
docker build -t mularr .
```

---

## Contributing

To contribute, follow the standard process:

1. Fork the Project
2. Create your feature branch & Commit your changes
3. Open a Pull Request

Any contributions you make are **greatly appreciated**.

---

## License

MIT

---

<p align="center">
  Made with ❤️ for the P2P Community
</p>
