import { __APP_CONFIG__ } from '../../app-env';
import { container } from '../container/ServiceContainer';
import { MainDB } from '../db/MainDB';
import { LoggerFactory } from '../logging/Logger';
import type {
	NameTweak,
	NameTweakApp,
	NameTweakListResponse,
	NameTweakTestRequest,
	NameTweakTestResponse,
	NameTweakTestStep,
} from '../../types/NameTweakTypes';
import { BUILTIN_TWEAKS } from './builtin';
import { NameTweakScripts } from './NameTweakScripts';
import type { TweakRelease, TweakRequest } from './types';

export const NAME_TWEAK_APPS: readonly NameTweakApp[] = ['sonarr', 'radarr'];

/** Per tweak and name: a script stuck in a loop would otherwise hang the Torznab answer. */
const TWEAK_TIMEOUT_MS = 100;
const MAX_NAME_LENGTH = 1000;
const SCRIPT_PREFIX = 'script:';

/** By tweak id, the tweaks that failed in a request and whether they ran out of time. */
type Failures = Map<string, boolean>;

/** A tweak as listed, plus what it does to a name. `apply` may throw or return anything: see `run`. */
interface Tweak extends NameTweak {
	apply(name: string, release: TweakRelease, request: TweakRequest): unknown;
}

/** A script throws errors of its own realm, which are not `instanceof Error` here. */
function isTimeout(error: unknown): boolean {
	return (error as { code?: unknown } | null)?.code === 'ERR_SCRIPT_EXECUTION_TIMEOUT';
}

function failureMessage(error: unknown): string {
	if (isTimeout(error)) return `Took longer than ${TWEAK_TIMEOUT_MS} ms on a name`;
	const message = (error as { message?: unknown } | null)?.message;
	return typeof message === 'string' && message ? message : String(error);
}

/**
 * Rewrites the release names Sonarr and Radarr read in the Torznab answers (see IndexerController.renderRss), so
 * that names their parsers reject still get matched. Only the published title changes, never the file.
 *
 * The built-in tweaks (builtin/) run first, then the scripts of the data directory by file name, each
 * on the name the previous one left. The name_tweaks table holds the switches.
 */
export class NameTweakService {
	private readonly logger = LoggerFactory.create(this);
	private readonly db = container.get(MainDB);
	private readonly scripts = new NameTweakScripts(__APP_CONFIG__.nameTweaksDir);

	/** How the names of one Torznab answer are published: call the result for every release of the answer. */
	publisherFor(request: TweakRequest): (release: TweakRelease) => string {
		const tweaks = this.enabledFor(request.app);
		const failures: Failures = new Map();
		return (release) => this.run(tweaks, failures, release, request);
	}

	list(): NameTweakListResponse {
		return { tweaks: this.tweaks().map(({ apply, ...tweak }) => tweak), scriptsDir: this.scripts.dir };
	}

	toggleTweak(id: string, enabled: boolean): void {
		if (!this.tweaks().some((tweak) => tweak.id === id)) throw new Error('Name tweak not found');
		this.db.setNameTweakEnabled(id, enabled);
	}

	/** What the enabled tweaks make of a name, step by step. */
	test(input: NameTweakTestRequest): NameTweakTestResponse {
		const name = typeof input?.name === 'string' ? input.name.trim() : '';
		if (!name || name.length > MAX_NAME_LENGTH) throw new Error('Type a file name to test');
		if (!NAME_TWEAK_APPS.includes(input.app)) throw new Error(`app must be one of ${NAME_TWEAK_APPS.join(', ')}`);
		const request: TweakRequest = {
			app: input.app,
			query: input.query?.trim() || undefined,
		};
		const release: TweakRelease = {
			name,
			size: 0,
			provider: input.provider,
			title: input.title?.trim() || undefined,
			year: input.year,
		};
		const steps: NameTweakTestStep[] = [];
		const result = this.run(this.enabledFor(request.app), new Map(), release, request, steps);
		return { result, steps };
	}

	/** Every tweak in the order they are applied. */
	private tweaks(): Tweak[] {
		const switches = new Map(this.db.getNameTweakStates().map((state) => [state.id, !!state.enabled]));
		const builtins = BUILTIN_TWEAKS.map((builtin): Tweak => {
			const id = `builtin:${builtin.key}`;
			const { name, description, apply } = builtin;
			return { id, kind: 'builtin', name, description, enabled: switches.get(id) ?? builtin.enabledByDefault, apps: [...builtin.apps], apply };
		});
		const files = this.scripts.list();
		// The switch of a script goes with its file: one that later takes that name starts disabled
		if (files) {
			const gone = [...switches.keys()].filter((id) => id.startsWith(SCRIPT_PREFIX) && !files.includes(id.slice(SCRIPT_PREFIX.length)));
			gone.forEach((id) => this.db.deleteNameTweakState(id));
		}
		const scripts = (files ?? []).map((file): Tweak => {
			const id = `${SCRIPT_PREFIX}${file}`;
			// What a script is told about the release, next to the name: its documented contract
			const apply: Tweak['apply'] = (name, { name: fileName, size, provider, type, title, year, imdbId }, { app, query }) =>
				this.scripts.run(file, name, { app, query, fileName, size, provider, type, title, year, imdbId }, TWEAK_TIMEOUT_MS);
			return {
				id,
				kind: 'script',
				name: file,
				description: null,
				enabled: switches.get(id) ?? false,
				apps: [...NAME_TWEAK_APPS],
				apply,
			};
		});
		return [...builtins, ...scripts];
	}

	private enabledFor(app: NameTweakApp): Tweak[] {
		return this.tweaks().filter((tweak) => tweak.enabled && tweak.apps.includes(app));
	}

	/**
	 * The name to publish for a release. A tweak that throws or does not return a name leaves that name as it
	 * was. One that takes too long is also left out of the rest of the request, where it would cost its time
	 * limit on every release. `trace` collects each step, for the tester.
	 */
	private run(tweaks: Tweak[], failures: Failures, release: TweakRelease, request: TweakRequest, trace?: NameTweakTestStep[]): string {
		let name = release.name;
		for (const tweak of tweaks) {
			if (failures.get(tweak.id)) continue;
			const before = name;
			let error: string | null = null;
			try {
				const output = tweak.apply(name, release, request);
				if (typeof output !== 'string') throw new Error(`Returned ${output === null ? 'null' : typeof output} instead of a name`);
				// A control character would break the XML of the whole answer
				if (!output.trim() || output.length > MAX_NAME_LENGTH || /\p{Cc}/u.test(output)) throw new Error('Returned something that is not a file name');
				name = output;
			} catch (failure) {
				error = failureMessage(failure);
				const timedOut = isTimeout(failure);
				// One warning per tweak and request, however many names it fails on
				if (!trace && !failures.has(tweak.id)) {
					this.logger.warn(
						`Name tweak "${tweak.name}" failed on "${release.name}"${timedOut ? ' and is skipped for the rest of this request' : ''}: ${error}`
					);
				}
				failures.set(tweak.id, timedOut);
			}
			trace?.push({ tweakName: tweak.name, output: name, changed: name !== before, error });
		}
		return name;
	}
}
