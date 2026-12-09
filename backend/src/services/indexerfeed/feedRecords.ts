import type { IndexerFeedRecord } from '../db/MainDB';
import type { MediaSearchResult } from '../mediaprovider';

/** What the provider's catalogue says about a feed row (type, year, title, IMDb id), from its search_result snapshot. */
function catalogueData(searchResult: string | null): Pick<MediaSearchResult, 'type' | 'year' | 'title' | 'imdbId'> {
	if (!searchResult) return {};
	try {
		const { type, year, title, imdbId } = JSON.parse(searchResult) as Partial<MediaSearchResult>;
		return {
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
	const catalogue = catalogueData(r.search_result);
	return {
		name: r.name,
		size: r.size,
		hash: r.hash,
		link: r.link ?? undefined,
		sourceCount: r.source_count,
		provider: r.provider,
		pubDate: new Date(r.discovered_at),
		...catalogue,
		// The id the *arr gave when they asked for it outranks the one in the snapshot
		imdbId: r.imdb_id ?? catalogue.imdbId,
	};
}
