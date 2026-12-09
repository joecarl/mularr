import type { BuiltinTweak } from '../types';
import { EPISODE_RE, MOVIE_YEAR_RE, isSeries } from './shared';

/**
 * hoistMovieYear for the file names that carry no year at all: Radarr has nothing to anchor the match on and
 * the release is rejected as Unknown Movie, whatever the title looks like:
 *
 *   My.Movie.(Spanish.English).HDrip.XviD-AC3.by.Uploader.(example.org).avi
 *   before: no year to find          after: "My Movie (2009) ..."  title and year 2009
 *
 * The title and the year come from the provider's catalogue, never from the name, and go in front of it:
 * Radarr reads the catalogue title as the movie and the year next to it. Nothing has to be lined up with the
 * uploader's name, because the *arr are also told the IMDb id of the work when the provider knows it (see
 * IndexerController.renderRss) and match the release by id before they look at the name at all.
 *
 * Names that already carry a year are returned untouched: hoistMovieYear owns those, and a year the uploader
 * typed beats the one on the catalogue page (a remake, a re-release). So are episode names, which the *arr
 * match by their season/episode marker and never by a year (see EPISODE_RE).
 */
export function withMovieYear(name: string, year?: number, title?: string): string {
	if (!year || year <= 0 || !title || MOVIE_YEAR_RE.test(name) || EPISODE_RE.test(name)) return name;
	return `${title} (${year}) ${name}`;
}

export const movieYearFromCatalogue: BuiltinTweak = {
	key: 'movie-year-from-catalogue',
	name: 'Movie title and year from the catalogue',
	description:
		'A file name with no year gives Radarr nothing to match the movie by. When the provider has the movie in its catalogue (Hispashare), its title and year go in front of the name: ' +
		'"My.Movie.HDrip.avi" is published as "My Movie (2009) My.Movie.HDrip.avi".',
	apps: ['radarr'],
	enabledByDefault: true,
	apply: (name, release) => (isSeries(release) ? name : withMovieYear(name, release.year, release.title)),
};
