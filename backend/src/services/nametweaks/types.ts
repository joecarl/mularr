import type { MediaSearchResult } from '../mediaprovider';
import type { NameTweakApp } from '../../types/NameTweakTypes';

/** The release whose name is being published; `name` is its file name, before any tweak. */
export type TweakRelease = Pick<MediaSearchResult, 'name' | 'size' | 'provider' | 'type' | 'year' | 'title' | 'imdbId'>;

/** The Torznab request the names are published for. */
export interface TweakRequest {
	app: NameTweakApp;
	/** Title the app searched with (`q`); absent in an RSS sync and in a search by id alone. */
	query?: string;
}

/** A name tweak that ships with Mularr; the user can only switch it on or off. */
export interface BuiltinTweak {
	/** Stored with its switch: never change the key of a released tweak. */
	key: string;
	/** Name and description are shown in the web interface. */
	name: string;
	description: string;
	apps: readonly NameTweakApp[];
	enabledByDefault: boolean;
	apply(name: string, release: TweakRelease, request: TweakRequest): string;
}
