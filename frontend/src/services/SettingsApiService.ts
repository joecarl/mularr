import { BaseApiService } from './BaseApiService';
import type { AppSettings } from './apiTypes';

export type { AppSettings, ArrReleaseNamesMode, ArrRemovedFilesMode } from './apiTypes';

/** Mularr's own settings (aMule's go through AmuleApiService). */
export class SettingsApiService extends BaseApiService {
	constructor() {
		super('/api/settings');
	}

	async get(): Promise<AppSettings> {
		return this.request<AppSettings>('');
	}

	async update(changes: Partial<AppSettings>): Promise<AppSettings> {
		return this.request<AppSettings>('', { method: 'PATCH', body: JSON.stringify(changes) });
	}
}
