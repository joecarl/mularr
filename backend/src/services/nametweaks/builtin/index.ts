import type { BuiltinTweak } from '../types';
import { movieYearFirst } from './movieYearFirst';
import { movieYearFromCatalogue } from './movieYearFromCatalogue';
import { seriesTitleFirst } from './seriesTitleFirst';

/** In the order they are applied. The two movie tweaks are on by default: it is what Mularr did before they could be switched. */
export const BUILTIN_TWEAKS: readonly BuiltinTweak[] = [movieYearFirst, movieYearFromCatalogue, seriesTitleFirst];
