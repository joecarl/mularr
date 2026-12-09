import type { BuiltinTweak } from '../types';
import { CLOSERS, OPENERS, SEPARATORS, occurrences, strip } from './shared';

/** EPISODE_RE's marker when it is the very first thing in the name. */
const LEADING_EPISODE_RE = /^(?:s\d{1,2}[ ._-]?e\d{1,4}|\d{1,2}x\d{2,4})(?![\p{L}\p{N}])/iu;

/** The article Sonarr drops from the head of the titles it searches with ("The Show" is asked for as "Show"). */
const LEADING_ARTICLE = 'the';

/**
 * The letters and digits of a title, the way Sonarr reduces the titles it searches with (see
 * SearchCriteriaBase.GetCleanSceneTitle): no case, no accents, no punctuation, and "&" spelled out. Two
 * spellings of one title ("Ana's Show", "Anas.Show") fold to the same string.
 */
function foldTitle(value: string): string {
	return value
		.replace(/&/g, 'and')
		.normalize('NFD')
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]/gu, '');
}

/**
 * What may follow a title where it ends: the end of the name, its extension, a dash or a group that does not
 * open with a year. Anything else is more title ("My Showcase", "My Show Returns", "My Show (2005)").
 */
const AFTER_TITLE_RE = /^(?:(?:\.[a-z0-9]{2,4})?$|[ \t._]+-|[ \t._]*[([](?!(?:19|20)\d{2}))/i;

/**
 * Where `title` ends in `text`, when `text` opens with it and the title ends there (see AFTER_TITLE_RE): 7 for
 * "My Show" in "My.Show.-.Pilot.mkv". -1 otherwise.
 */
function leadingTitleEnd(text: string, title: string): number {
	const wanted = foldTitle(title);
	if (!wanted) return -1;
	let seen = '';
	let end = 0;
	for (const character of text) {
		const folded = foldTitle(character);
		// The title starts where the text does: a bracket or a quote in front of it is not ours to move
		if (!folded && !seen) return -1;
		if (!wanted.startsWith(seen + folded)) return -1;
		seen += folded;
		end += character.length;
		if (seen === wanted) break;
	}
	if (seen !== wanted) return -1;
	// An accent typed as a separate mark belongs to the letter it follows
	end += /^\p{M}*/u.exec(text.slice(end))?.[0].length ?? 0;
	// A group the title opened closes with it: "My Show (2005)" ends at the bracket, not at the year
	const closer = text.charAt(end);
	const opener = closer ? OPENERS.charAt(CLOSERS.indexOf(closer)) : '';
	if (opener && occurrences(text.slice(0, end), opener) > occurrences(text.slice(0, end), closer)) end++;
	return AFTER_TITLE_RE.test(text.slice(end)) ? end : -1;
}

/**
 * Sonarr reads the series title from whatever comes before the season/episode marker, so a file name that
 * opens with the marker has no title at all and the release is rejected ("Unable to parse release"):
 *
 *   1x01 - My Show.mkv
 *   before: title ""          episode 1x01
 *   after:  title "My Show"   episode 1x01     "My Show - 1x01.mkv"
 *
 * Which part of the name is the title cannot be told from the name alone ("1x01 - Piloto.avi" carries the
 * episode title there), so it is taken from the request: `title` is what Sonarr searched with, a title or an
 * alias it already knows for the series, and the name is repaired only when that is what follows the marker
 * and the title ends there: "1x01 - My Show Returns.mkv" is another series, and "1x01.My.Show.Pilot.mkv"
 * cannot be told from one. Sonarr leaves a leading "The" out of what it searches with; the name may still
 * carry it.
 *
 * Like hoistMovieYear the repair is a *move*: the title goes in front of the marker and takes the separator
 * that stood between them, everything else keeps its place. Any other name is returned untouched.
 */
export function hoistSeriesTitle(name: string, title: string): string {
	const marker = LEADING_EPISODE_RE.exec(name)?.[0];
	if (!marker) return name;
	const afterMarker = name.slice(marker.length);
	const rest = strip(afterMarker, SEPARATORS, 'start');
	const gap = afterMarker.slice(0, afterMarker.length - rest.length);
	if (!gap) return name;
	let end = leadingTitleEnd(rest, title);
	if (end < 0) end = leadingTitleEnd(rest, `${LEADING_ARTICLE} ${title}`);
	if (end < 0) return name;
	return rest.slice(0, end) + gap + marker + rest.slice(end);
}

export const seriesTitleFirst: BuiltinTweak = {
	key: 'series-title-first',
	name: 'Series title before the episode number',
	description:
		'Sonarr reads the series title from what comes before the episode number, so "1x01 - My Show.mkv" has none. When the title Sonarr searched for is what follows the number, it is moved in front: ' +
		'"My Show - 1x01.mkv". It works on searches only: an RSS sync does not say which title it is after.',
	apps: ['sonarr'],
	enabledByDefault: false,
	apply: (name, _release, request) => (request.query ? hoistSeriesTitle(name, request.query) : name),
};
