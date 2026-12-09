// Wire contract of Mularr's own settings, shared with the frontend through apiTypes.ts. Keep this module free of imports.

/** What happens to the file of a finished download when Sonarr/Radarr remove the download. */
export type ArrRemovedFilesMode = 'delete' | 'keep';

export interface AppSettings {
	arrRemovedFiles: ArrRemovedFilesMode;
}
