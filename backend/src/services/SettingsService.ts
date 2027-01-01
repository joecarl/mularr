import { container } from './container/ServiceContainer';
import { MainDB } from './db/MainDB';
import type { AppSettings, ArrReleaseNamesMode, ArrRemovedFilesMode } from '../types/SettingsTypes';

const ARR_REMOVED_FILES_MODES: readonly ArrRemovedFilesMode[] = ['delete', 'keep'];
const ARR_RELEASE_NAMES_MODES: readonly ArrReleaseNamesMode[] = ['all', 'most-shared'];

function isArrRemovedFilesMode(value: unknown): value is ArrRemovedFilesMode {
	return (ARR_REMOVED_FILES_MODES as readonly unknown[]).includes(value);
}

function isArrReleaseNamesMode(value: unknown): value is ArrReleaseNamesMode {
	return (ARR_RELEASE_NAMES_MODES as readonly unknown[]).includes(value);
}

/** Mularr's own settings, kept in the settings table (aMule's are in amule.conf). */
export class SettingsService {
	private readonly db = container.get(MainDB);

	get(): AppSettings {
		const arrRemovedFiles = this.db.getSetting('arrRemovedFiles');
		const arrReleaseNames = this.db.getSetting('arrReleaseNames');
		const arrBlacklistCancelledIncomplete = this.db.getSetting('arrBlacklistCancelledIncomplete');
		return {
			arrRemovedFiles: isArrRemovedFilesMode(arrRemovedFiles) ? arrRemovedFiles : 'delete',
			arrReleaseNames: isArrReleaseNamesMode(arrReleaseNames) ? arrReleaseNames : 'all',
			arrBlacklistCancelledIncomplete: arrBlacklistCancelledIncomplete === 'true',
		};
	}

	/** Throws on an invalid value. */
	update(changes: Partial<Record<keyof AppSettings, unknown>>): AppSettings {
		if (changes.arrRemovedFiles !== undefined) {
			if (!isArrRemovedFilesMode(changes.arrRemovedFiles)) {
				throw new Error(`Invalid arrRemovedFiles: expected one of ${ARR_REMOVED_FILES_MODES.join(', ')}`);
			}
			this.db.setSetting('arrRemovedFiles', changes.arrRemovedFiles);
		}
		if (changes.arrReleaseNames !== undefined) {
			if (!isArrReleaseNamesMode(changes.arrReleaseNames)) {
				throw new Error(`Invalid arrReleaseNames: expected one of ${ARR_RELEASE_NAMES_MODES.join(', ')}`);
			}
			this.db.setSetting('arrReleaseNames', changes.arrReleaseNames);
		}
		if (changes.arrBlacklistCancelledIncomplete !== undefined) {
			if (typeof changes.arrBlacklistCancelledIncomplete !== 'boolean') {
				throw new Error('Invalid arrBlacklistCancelledIncomplete: expected a boolean');
			}
			this.db.setSetting('arrBlacklistCancelledIncomplete', String(changes.arrBlacklistCancelledIncomplete));
		}
		return this.get();
	}
}
