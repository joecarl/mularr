import { container } from './container/ServiceContainer';
import { MainDB } from './db/MainDB';
import type { AppSettings, ArrRemovedFilesMode } from '../types/SettingsTypes';

const ARR_REMOVED_FILES_MODES: readonly ArrRemovedFilesMode[] = ['delete', 'keep'];

function isArrRemovedFilesMode(value: unknown): value is ArrRemovedFilesMode {
	return (ARR_REMOVED_FILES_MODES as readonly unknown[]).includes(value);
}

/** Mularr's own settings, kept in the settings table (aMule's are in amule.conf). */
export class SettingsService {
	private readonly db = container.get(MainDB);

	get(): AppSettings {
		const arrRemovedFiles = this.db.getSetting('arrRemovedFiles');
		return {
			arrRemovedFiles: isArrRemovedFilesMode(arrRemovedFiles) ? arrRemovedFiles : 'delete',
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
		return this.get();
	}
}
