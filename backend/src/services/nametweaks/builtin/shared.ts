import type { TweakRelease } from '../types';

// What separates the tokens of a file name: "El.principe..." and "El_principe..." read the same.
export const SEPARATORS = ' \t._-';
export const OPENERS = '([';
export const CLOSERS = ')]';

/**
 * The year of a release name, as Radarr's Parser.ReportMovieTitleRegex reads it in its "Normal movie
 * format" branch: (1(8|9)|20)\d{2} behind a [-_\W] that is not ")", "[" or "!", and before a (\W+|_|$).
 * 1080p, x264 and two years in a row (".2017.2160p") are not years, so hoistMovieYear never moves a
 * token Radarr would not have read as the year in the first place.
 */
export const MOVIE_YEAR_RE = /(?<![^\W_)\[!])(?:1(?:8|9)|20)\d{2}(?!p|i|(?:1(?:8|9)|20)\d{2}|\]|\W(?:1(?:8|9)|20)\d{2})/i;

/**
 * An episode marker ("S01E22", "1x04", "23x1156"): the one anchor the *arr match a series by, and no anchor
 * at all for a movie. Hispashare lists whole seasons as movies (all six chapters of "My Show (Temporada 1)"
 * arrive as `movie`), so an episode name that reaches the movie feed keeps its shape: moving its year in
 * front of the title only offers Radarr a movie nobody has. Capturing 1920x1080 is not a risk: a resolution
 * has no separator before its first digits, so it never reads as an episode.
 */
export const EPISODE_RE = /(?:^|[^\p{L}\p{N}])(?:s\d{1,2}[ ._-]?e\d{1,4}|\d{1,2}x\d{2,4})(?![\p{L}\p{N}])/iu;

export function strip(value: string, characters: string, side: 'start' | 'end' | 'both'): string {
	const hits = (index: number) => characters.includes(value.charAt(index));
	let start = 0;
	let end = value.length;
	if (side !== 'end') while (start < end && hits(start)) start++;
	if (side !== 'start') while (end > start && hits(end - 1)) end--;
	return value.slice(start, end);
}

export function occurrences(value: string, character: string): number {
	return character ? value.split(character).length - 1 : 0;
}

/** The provider's catalogue says it is a series: a movie tweak has nothing to repair in it. */
export function isSeries(release: TweakRelease): boolean {
	return release.type === 'series';
}
