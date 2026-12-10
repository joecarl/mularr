import type { IndexerFeedRecord } from '../db/MainDB';
import type { MediaSearchResult } from '../mediaprovider';

/** What the search_result snapshot of a feed row adds to it: the provider's catalogue data and the file's other names. */
function snapshotData(searchResult: string | null): Pick<MediaSearchResult, 'type' | 'year' | 'title' | 'imdbId' | 'altNames'> {
	if (!searchResult) return {};
	try {
		const { type, year, title, imdbId, altNames } = JSON.parse(searchResult) as Partial<MediaSearchResult>;
		return {
			altNames: Array.isArray(altNames) ? altNames : undefined,
			type: typeof type === 'string' ? type : undefined,
			year: typeof year === 'number' ? year : undefined,
			title: typeof title === 'string' ? title : undefined,
			imdbId: typeof imdbId === 'string' ? imdbId : undefined,
		};
	} catch {
		return {};
	}
}

/** A feed row as the release a search would have returned, with the moment it was discovered. */
export function feedRecordToRelease(r: IndexerFeedRecord): MediaSearchResult & { pubDate: Date } {
	const snapshot = snapshotData(r.search_result);
	return {
		name: r.name,
		size: r.size,
		hash: r.hash,
		link: r.link ?? undefined,
		sourceCount: r.source_count,
		provider: r.provider,
		pubDate: new Date(r.discovered_at),
		...snapshot,
		// The id the *arr gave when they asked for it outranks the one in the snapshot
		imdbId: r.imdb_id ?? snapshot.imdbId,
	};
}
