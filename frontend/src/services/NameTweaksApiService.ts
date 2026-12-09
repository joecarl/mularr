import { BaseApiService } from './BaseApiService';
import type { NameTweakApp, NameTweakKind, NameTweakListResponse, NameTweakTestRequest, NameTweakTestResponse } from './apiTypes';

export type { NameTweak, NameTweakApp, NameTweakKind, NameTweakListResponse, NameTweakTestRequest, NameTweakTestResponse, NameTweakTestStep } from './apiTypes';

/** Runtime counterpart of the backend's NameTweakApp type; `satisfies` and the label records keep them in step. */
export const NAME_TWEAK_APPS = ['sonarr', 'radarr'] as const satisfies readonly NameTweakApp[];

export const NAME_TWEAK_APP_LABELS: Record<NameTweakApp, string> = { sonarr: 'Sonarr', radarr: 'Radarr' };

/** A script is what the interface calls a custom tweak. */
export const NAME_TWEAK_KIND_LABELS: Record<NameTweakKind, string> = { builtin: 'Built-in', script: 'Custom' };

/** The tweaks that rewrite release names on their way to Sonarr/Radarr through the Torznab indexer. */
export class NameTweaksApiService extends BaseApiService {
	constructor() {
		super('/api/name-tweaks');
	}

	/** Every tweak in the order it is applied, scripts just added to the folder included. */
	async list(): Promise<NameTweakListResponse> {
		return this.request<NameTweakListResponse>('');
	}

	async toggle(id: string, enabled: boolean): Promise<void> {
		await this.request<{ success: boolean }>(`/${encodeURIComponent(id)}/toggle`, { method: 'PATCH', body: JSON.stringify({ enabled }) });
	}

	/** What the enabled tweaks make of a name. */
	async test(request: NameTweakTestRequest): Promise<NameTweakTestResponse> {
		return this.request<NameTweakTestResponse>('/test', { method: 'POST', body: JSON.stringify(request) });
	}
}
