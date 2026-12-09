import fs from 'fs';
import path from 'path';
import vm from 'vm';
import { createRequire } from 'module';

/** Plain file names only, so one can never point outside the folder. */
const SCRIPT_FILE_RE = /^[\p{L}\p{N}_][\p{L}\p{N}_ .-]*\.js$/u;
const LOAD_TIMEOUT_MS = 1000;
const CALL = new vm.Script('module.exports(__name, __release)');

interface LoadedScript {
	/** Of the file when it was loaded: a file that changed is loaded again. */
	mtimeMs: number;
	size: number;
	context: vm.Context;
}

/**
 * The custom name tweaks: every `*.js` file in the folder is a CommonJS module that exports one function, which
 * gets the name and what is known about the release, and returns the name to publish:
 *
 *   module.exports = (name, release) => (release.app === 'sonarr' ? name.replace(/ \(2015\)/, '') : name);
 *
 * `vm` is used only for its timeout, the one way to stop a script that never returns. It is NOT a sandbox: a
 * script has `require` and everything the backend can reach.
 */
export class NameTweakScripts {
	private readonly loaded = new Map<string, LoadedScript>();

	/** Creates the folder, so the user finds where the scripts go. */
	constructor(readonly dir: string) {
		fs.mkdirSync(dir, { recursive: true });
	}

	/** File names of the scripts in the folder, sorted. Null when the folder cannot be read. */
	list(): string[] | null {
		try {
			return fs
				.readdirSync(this.dir, { withFileTypes: true })
				.filter((entry) => entry.isFile() && SCRIPT_FILE_RE.test(entry.name))
				.map((entry) => entry.name)
				.sort((a, b) => a.localeCompare(b));
		} catch {
			return null;
		}
	}

	/** What the script returns for a name. Throws when it cannot be loaded, fails or outlasts `timeoutMs`. */
	run(file: string, name: string, release: Readonly<Record<string, unknown>>, timeoutMs: number): unknown {
		const context = this.load(file);
		context.__name = name;
		context.__release = release;
		return CALL.runInContext(context, { timeout: timeoutMs });
	}

	/** Throws when the file is gone, does not run, or exports anything but a function. */
	private load(file: string): vm.Context {
		const filePath = path.join(this.dir, file);
		const stat = fs.statSync(filePath);
		const known = this.loaded.get(file);
		if (known && known.mtimeMs === stat.mtimeMs && known.size === stat.size) return known.context;

		this.loaded.delete(file);
		const scriptModule: { exports: unknown } = { exports: {} };
		const context = vm.createContext({ module: scriptModule, exports: scriptModule.exports, require: createRequire(filePath), console });
		new vm.Script(fs.readFileSync(filePath, 'utf-8'), { filename: filePath }).runInContext(context, { timeout: LOAD_TIMEOUT_MS });
		if (typeof scriptModule.exports !== 'function') {
			throw new Error('The script must export a function: module.exports = (name, release) => name');
		}
		this.loaded.set(file, { mtimeMs: stat.mtimeMs, size: stat.size, context });
		return context;
	}
}
