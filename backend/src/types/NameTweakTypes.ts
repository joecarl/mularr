// Wire contract of the name tweaks (how release names are rewritten for Sonarr/Radarr in the Torznab answers),
// shared with the frontend through frontend/src/services/apiTypes.ts. Keep this module free of imports (see
// the note there).

/** The app that reads a published name: Sonarr asks with `tvsearch`, Radarr with `movie`. */
export type NameTweakApp = 'sonarr' | 'radarr';

/** `builtin` ships with Mularr; `script` is a JavaScript file in the name-tweaks folder of the data directory. */
export type NameTweakKind = 'builtin' | 'script';

export interface NameTweak {
	/** "builtin:<key>" or "script:<file name>". */
	id: string;
	kind: NameTweakKind;
	/** The built-in's title or the script's file name. */
	name: string;
	/** What a built-in tweak does; null for a script. */
	description: string | null;
	enabled: boolean;
	/** Fixed for a built-in tweak; a script gets both apps and decides itself. */
	apps: NameTweakApp[];
}

export interface NameTweakListResponse {
	/** In the order they are applied: the built-in tweaks, then the scripts by file name. */
	tweaks: NameTweak[];
	/** Folder the scripts are read from, as the backend sees it. */
	scriptsDir: string;
}

/** A name to run through the enabled tweaks, with what a real request and its release would tell them. */
export interface NameTweakTestRequest {
	name: string;
	app: NameTweakApp;
	/** Title the app searched with; left out for an RSS sync. */
	query?: string;
	provider: string;
	/** Title and year the provider's catalogue gives the movie or series. */
	title?: string;
	year?: number;
}

export interface NameTweakTestStep {
	tweakName: string;
	/** The name as this tweak left it. */
	output: string;
	changed: boolean;
	error: string | null;
}

export interface NameTweakTestResponse {
	/** The name as it would be published. */
	result: string;
	steps: NameTweakTestStep[];
}
