// Wire contract of Mularr's own settings, shared with the frontend through apiTypes.ts. Keep this module free of imports.

/** What happens to the file of a finished download when Sonarr/Radarr remove the download. */
export type ArrRemovedFilesMode = 'delete' | 'keep';

/** Names offered to Sonarr/Radarr for a file shared under several: each as a release of its own, or the most shared one alone. */
export type ArrReleaseNamesMode = 'all' | 'most-shared';

export interface AppSettings {
	arrRemovedFiles: ArrRemovedFilesMode;
	arrReleaseNames: ArrReleaseNamesMode;
	/** Whether deleting an incomplete download via the qBittorrent API also blacklists its hash. */
	arrBlacklistCancelledIncomplete: boolean;
}
