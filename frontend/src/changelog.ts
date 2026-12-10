/**
 * User-facing changelog shown by the "What's new" dialog.
 *
 * Versions are listed newest first. Every entry has a globally unique,
 * strictly increasing `id`: the dialog stores the highest id it has shown in
 * localStorage and only presents entries with a higher id next time, so new
 * entries can be appended to an in-development version and still be notified.
 *
 * When adding an entry: use the next free id (highest existing + 1), never
 * reuse or reorder ids. If the change is really progress on an entry of a
 * version not released yet, edit that entry instead of adding a new one.
 */

export type ChangelogEntryType = 'feature' | 'improvement' | 'fix';

export interface ChangelogEntry {
	id: number;
	type: ChangelogEntryType;
	text: string;
}

export interface ChangelogVersion {
	/** Version without pre-release suffix, e.g. "1.0.0". */
	version: string;
	/** Release date (YYYY-MM-DD); omitted while the version is still in development. */
	date?: string;
	entries: ChangelogEntry[];
}

export const CHANGELOG: ChangelogVersion[] = [
	{
		version: '1.1.0',
		date: '2026-12-10',
		entries: [
			{
				id: 21,
				type: 'fix',
				text: 'A download that aMule does not take (for instance a hash that is not among the current search results, or a link the daemon refuses) is now reported as failed, with the reason, both in the web interface and to Sonarr/Radarr; it used to be answered as added and then never show up. Changing the category of a download in progress likewise fails when aMule does not apply it.',
			},
			{
				id: 22,
				type: 'improvement',
				text: 'aMule updated to 3.2.0 in the Docker image, a security release that fixes 15 vulnerabilities. From this version on aMule only accepts category folders inside the directories listed in allowed-remote-dirs.dat, in its config directory; Mularr creates that file allowing any folder, so categories keep working as before, and leaves it alone once it has entries.',
			},
			{
				id: 23,
				type: 'feature',
				text: 'Release name tweaks: a new block in the Settings lists the rewrites Mularr applies to the release names Sonarr and Radarr read, each with its own switch, and lets you add your own as scripts. Two for Radarr, on by default, put the year right after the movie title, or take it from the Hispashare catalogue when the name has none; one for Sonarr, off by default, is for file names that start with the episode number ("1x01 - Title.mkv").',
			},
			{
				id: 24,
				type: 'fix',
				text: 'A finished download now shows its path in the queue of Sonarr, Radarr and Lidarr, so tools that read that queue, like Unpackerr, can find it; the path used to be missing until the import. They may take up to 10 minutes to notice the change after updating (testing the download client in their settings makes it immediate).',
			},
			{
				id: 25,
				type: 'improvement',
				text: 'Gluetun: when its control server refuses the requests of Mularr, as recent Gluetun versions do until a role allows them, Mularr now says so in the log and keeps running, instead of restarting over and over as if Gluetun were down. The README shows the role to add in Gluetun, and the new GLUETUN_API_KEY setting is there for a role protected with an API key.',
			},
			{
				id: 26,
				type: 'feature',
				text: 'A new Sonarr & Radarr block in the Settings chooses what happens to the file of a finished download when they remove the download from Mularr. They ask for the file to be deleted too, and that is still what happens by default; set to "Delete from list", only the download leaves the list and the file stays in the downloads folder, where aMule goes on sharing it.',
			},
			{
				id: 27,
				type: 'feature',
				text: 'Files that aMule finds under several names: the Search view marks them with a [+] box that unfolds a row for each of the other names, and Sonarr/Radarr are offered every name as a release of its own, so they can pick the one that says most about the release. The new "Files with several names" option in the Sonarr & Radarr block of the Settings goes back to offering the most shared name alone.',
			},
			{
				id: 28,
				type: 'improvement',
				text: 'Settings: Apply and Cancel are enabled only when there are changes to save or discard, and aMule restarts only when its own configuration is among them.',
			},
			{
				id: 29,
				type: 'improvement',
				text: 'The releases offered to Sonarr and Radarr now carry the IMDb id of the movie or series when Mularr knows it, so they can match a release by id and not only by its name.',
			},
			{
				id: 30,
				type: 'fix',
				text: 'Sonarr/Radarr no longer lose the connection with Mularr a week after logging in with username and password: when their session expires they now log in again by themselves, instead of failing until they are restarted.',
			},
			{
				id: 31,
				type: 'improvement',
				text: 'Seed limits are now on by default: a finished download keeps being shared until it reaches a ratio of 1 or 3 days go by, whichever comes first. Until then Sonarr/Radarr copy the file on import instead of moving it (a hardlink when their "Use Hardlinks instead of Copy" option applies). Set SEED_RATIO_LIMIT and SEED_TIME_LIMIT_MINUTES to 0 to have the file moved and the download removed right after import, as before.',
			},
			{
				id: 32,
				type: 'feature',
				text: 'The priority of aMule downloads (Hispashare releases included) can be changed from the Transfers context menu: Low, Normal, High or Auto, for one download or the whole selection. The Priority column and the transfer details now read Low, Normal, High or "Auto (High)" instead of a number.',
			},
			{
				id: 33,
				type: 'improvement',
				text: 'Telegram now runs on teleproto, the maintained successor of the library used so far; the account stays signed in. Downloads are fetched in several parts at once, which is usually faster in total. When several run at once on an account without Premium, two or three of them advance at a time (the most recent first) and the others wait at 0 B/s for their turn; they used to advance all at once, more slowly.',
			},
			{
				id: 34,
				type: 'improvement',
				text: 'Telegram: the Refresh List button of the chats table now asks Telegram for the chats of the account, so a channel joined or left from another app shows right away; it used to reload what Mularr already knew, and the change showed up with the next indexing cycle.',
			},
		],
	},
	{
		version: '1.0.0',
		date: '2026-10-07',
		entries: [
			{
				id: 1,
				type: 'feature',
				text: 'Indexer feed: Mularr exposes a Torznab-compatible feed that Sonarr/Radarr poll for new releases. eD2k has no such feed, so it is built from the Sonarr/Radarr wanted lists (periodic searches, configured per extension) and from the new releases the providers themselves report: Hispashare (option in its extension settings) and Telegram (toggle in the Telegram view). The Indexer Feed view shows the state of each source.',
			},
			{ id: 2, type: 'feature', text: 'Extensions can be configured individually from a redesigned Extensions view.' },
			{
				id: 3,
				type: 'feature',
				text: 'Hispashare search provider: its catalogue of eD2k releases shows up in searches next to aMule and is downloaded by aMule. With it enabled, Sonarr/Radarr automatic searches can also look releases up by IMDb id.',
			},
			{ id: 4, type: 'feature', text: 'Table columns can be shown, hidden and resized; the layout is remembered per table.' },
			{
				id: 5,
				type: 'improvement',
				text: 'Search providers can be chosen per search in the Search view and per Sonarr/Radarr extension, where the selection applies both to the wanted sync and to the automatic searches that app runs through the indexer (Sonarr extensions to TV searches, Radarr extensions to movie searches; with several instances of one app, each can use the indexer path shown in its extension to apply only its own selection). The wanted sync itself is optional: with it off, the extension needs no URL or API key.',
			},
			{ id: 6, type: 'improvement', text: 'Transfer details and the indexer feed show the network and origin (search provider) of each download.' },
			{
				id: 7,
				type: 'improvement',
				text: 'Telegram has its own section in the sidebar and is no longer managed as an extension. Its chats table shows indexed messages and files, size, topics, last message, last check and last error per chat; it can be filtered and sorted, rows can be selected, chats can be indexed on demand, and the row menu (right click) can clear the index of chats or delete them, also several at once.',
			},
			{ id: 8, type: 'improvement', text: 'aMule updated to 3.1.0 in the Docker image.' },
			{
				id: 9,
				type: 'feature',
				text: "What's new dialog: changes are grouped by version and shown once after each update. Click the version in the sidebar to open the full changelog.",
			},
			{
				id: 13,
				type: 'fix',
				text: 'Telegram: a chat the account has left or that no longer exists is disabled automatically and its messages are left out of searches. Renaming a chat or a topic no longer leaves stale entries in the search index, which could end in a "database disk image is malformed" error; the index is rebuilt once after this update and repairs itself if the error ever shows up again.',
			},
			{
				id: 14,
				type: 'feature',
				text: 'Seed limits for Sonarr/Radarr: the qBittorrent API reports the real upload ratio of each finished download and honours the Seed Ratio / Seed Time set per indexer in Sonarr/Radarr, with global defaults in the SEED_RATIO_LIMIT and SEED_TIME_LIMIT_MINUTES environment variables. With a limit, the file is copied on import and keeps being shared until the limit is reached; without one, it is moved and the download removed right away, as before.',
			},
			{
				id: 15,
				type: 'fix',
				text: 'Removing a finished download no longer sends a EC delete command to aMule, which could bring the daemon down.',
			},
			{
				id: 16,
				type: 'feature',
				text: 'Telegram: a Join queue tab to paste a list of channel links (public usernames or invite links) that Mularr joins one by one in the background, pausing between joins and waiting whenever Telegram limits the account; joined chats can be enabled for indexing right away. Links of chats the account is already in are skipped.',
			},
			{
				id: 17,
				type: 'feature',
				text: 'Search tabs: every search opens in its own tab with its own results, so several searches can be kept open, compared and downloaded from. Tabs survive navigating away and reloading; the backend keeps the last 20 searches. Searches from other browsers or devices no longer replace what you are looking at.',
			},
			{
				id: 18,
				type: 'fix',
				text: 'A search from the Search view no longer gets its results replaced by the Sonarr/Radarr wanted sync or by an automatic search running at the same time (seen as unrelated Hispashare results showing up under your query). aMule runs one search at a time, so searches now queue: a new one waits for the previous one to settle (up to 15 s), and the tab shows while it is waiting.',
			},
			{
				id: 19,
				type: 'feature',
				text: 'The Storage & Status panel of the sidebar shows the free space of the disk holding the downloads (the volume mounted at the incoming and temp directories when running in Docker), refreshed every minute.',
			},
			{
				id: 20,
				type: 'improvement',
				text: 'The download speed in the bottom bar now includes the Telegram transfers, like the Total Download on the dashboard. The Storage & Status panel of the sidebar shows the main aMule figures only, with a "Show more" button for the rest.',
			},
		],
	},
];
