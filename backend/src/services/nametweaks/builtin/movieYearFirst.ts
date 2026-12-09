import type { BuiltinTweak } from '../types';
import { CLOSERS, EPISODE_RE, MOVIE_YEAR_RE, OPENERS, SEPARATORS, isSeries, occurrences, strip } from './shared';

// Punctuation an uploader may glue a year with: "(Some Director,2025)".
const GLUE = ',;:';

/**
 * Radarr's movie parser takes everything before the first year as the movie title, and its title group is
 * lazy: a file name that hides the year behind a parenthetical is read as a movie nobody has. Radarr still
 * finds the year, but the title comes out wrong and the release is rejected as Unknown Movie:
 *
 *   My.Movie.(Some.Director,2009).(Spanish.English.Subs).BDrip.1080p.x264-AC3.mkv
 *   before: title "My.Movie.(Some.Director"  year 2009
 *   after:  title "My.Movie"                 year 2009
 *
 * Hispashare file names are typed by hand and carry all these shapes: the director next to the year
 * ("(Some.Director,2009)"), a collection and the director in front of it ("(Some Collection) (1990
 * Some Director)"), or the original title and the director in two groups ("Titulo (Original) (Director,
 * 2009)"), of which only the first one separates the title from the year. The repair is a *move*: the year
 * goes right after the title and every other token
 * keeps its place, its brackets and its separators -- nothing is dropped, nothing is invented, and a
 * dot-separated name stays dot-separated.
 *
 * A name whose year already follows the title is returned untouched, so clean names ("Movie (1995)",
 * "Movie.1995.1080p"), names without a year ("Movie.avi") and episode names ("My Show 23x1156") are all
 * published verbatim. The eD2k link is built elsewhere, so the file everybody downloads keeps its name.
 */
export function hoistMovieYear(name: string): string {
	// An episode is matched by its season/episode marker, never by a year (see EPISODE_RE)
	if (EPISODE_RE.test(name)) return name;
	const match = MOVIE_YEAR_RE.exec(name);
	if (!match) return name;
	const year = match[0];
	const before = name.slice(0, match.index);
	const after = name.slice(match.index + year.length);
	// `before` is the movie title, then whatever the uploader dragged in front of the year
	let body = strip(before, SEPARATORS, 'end');
	// A bracket right before the year is the year's *own* group ("... (1990)"), not junk: "(Some
	// Collection) (1990 Some Director)" hides the year behind the first group and brackets it with the second.
	const lastChar = body.charAt(body.length - 1);
	const yearBracket = OPENERS.includes(lastChar) ? lastChar : '';
	if (yearBracket) body = body.slice(0, -1);
	// The title ends at the *first* group the uploader opened: "(Original) (Director, 2009)" hides the year
	// behind two groups, and only the first one separates the title from both of them (the last one left the
	// original title glued to the movie title, which Radarr reads as a movie nobody has just the same).
	const openings = [body.indexOf('('), body.indexOf('[')].filter((index) => index >= 0);
	const opening = openings.length > 0 ? Math.min(...openings) : -1;
	// Nothing but separators (or the year's own bracket) before the year: Radarr already reads this right
	if (opening < 0) return name;
	const title = strip(body.slice(0, opening), SEPARATORS, 'end');
	if (!title) return name;
	// Everything the uploader typed between the title and the year
	const junkStart = body.charAt(opening);
	let junk = strip(body.slice(opening), SEPARATORS + GLUE, 'end');
	// The separator the uploader used between the title and the junk is the one to join the head with
	const gap = SEPARATORS.includes(before.charAt(title.length)) ? before.charAt(title.length) : ' ';
	// The character behind the year is the separator that joins it with the rest of the name, and it is the
	// uploader's too: dropping it left the dot of the extension out of "... (Original) (2015).mkv" and out of
	// "... DVD-Rip.1964.mp4", which is a name with no file extension left in it.
	let restGap = gap;
	let rest = after;
	if (SEPARATORS.includes(rest.charAt(0))) {
		restGap = rest.charAt(0);
		rest = strip(rest, SEPARATORS, 'start');
	}
	if (yearBracket) {
		// The year lived in a group of its own. When the group closes right behind it ("(2026)") both brackets
		// are the year's and go with it: keeping the opening one would leave an empty "()" in the name
		// ("My Show (Temporada 1) (2026) My.Show.1x05.mkv"). When it does not close there ("(1990 Some
		// Director)"), the group carries junk that keeps its place behind the year and the bracket goes with it.
		const closer = CLOSERS.charAt(OPENERS.indexOf(yearBracket));
		if (closer && rest.charAt(0) === closer) {
			rest = rest.slice(1);
			if (SEPARATORS.includes(rest.charAt(0))) restGap = rest.charAt(0);
			rest = strip(rest, SEPARATORS, 'start');
		} else rest = yearBracket + rest;
	} else {
		// The year lived inside a group that opened *before* it ("(Some Director,2025)"): junk owns that
		// bracket now, so the one that closed the group after the year moves over with it
		const closer = CLOSERS.charAt(OPENERS.indexOf(junkStart));
		if (closer && occurrences(junk, junkStart) > occurrences(junk, closer)) {
			junk += closer;
			if (rest.charAt(0) === closer) {
				rest = rest.slice(1);
				if (SEPARATORS.includes(rest.charAt(0))) restGap = rest.charAt(0);
				rest = strip(rest, SEPARATORS, 'start');
			}
		}
	}
	const parts = [title, `(${year})`];
	if (strip(junk, SEPARATORS + GLUE, 'both')) parts.push(junk);
	let published = parts.join(gap);
	if (/[\p{L}\p{N}]/u.test(rest)) published += restGap + rest;
	// "( Some Director)" -> "(Some Director)", in either separator style
	return published.replace(/([([])[._\s]+/g, '$1');
}

export const movieYearFirst: BuiltinTweak = {
	key: 'movie-year-first',
	name: 'Movie year right after the title',
	description:
		'Radarr reads everything before the year as the movie title. When the uploader put something in between, the year is moved next to the title: ' +
		'"My.Movie.(Some.Director,2009).mkv" is published as "My.Movie.(2009).(Some.Director).mkv".',
	apps: ['radarr'],
	enabledByDefault: true,
	apply: (name, release) => (isSeries(release) ? name : hoistMovieYear(name)),
};
