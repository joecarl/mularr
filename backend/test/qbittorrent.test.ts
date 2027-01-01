import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Request, Response } from 'express';
import { mapTransferToQbitState, toUnixSeconds, hashToBtih } from '../src/controllers/qbittorrentMappings';
import { QbittorrentController } from '../src/controllers/QbittorrentController';
import { IndexerController } from '../src/controllers/IndexerController';
import { container } from '../src/services/container/ServiceContainer';
import { MainDB } from '../src/services/db/MainDB';
import { AppEvents } from '../src/services/AppEvents';
import { SettingsService } from '../src/services/SettingsService';
import { AmuleService } from '../src/services/AmuleService';
import { AmuledService } from '../src/services/AmuledService';
import { MediaProviderService, MediaSearchService } from '../src/services/mediaprovider';
import { ExtensionsService } from '../src/services/ExtensionsService';
import { AuthService } from '../src/services/AuthService';
import { NameTweakService } from '../src/services/nametweaks/NameTweakService';
import type { MediaTransfer } from '../src/types/MediaTypes';

function createMockResponse() {
	let statusCode = 200;
	let body: any;
	const headers: Record<string, string> = {};
	const res = {
		req: { query: {} } as any,
		status(code: number) {
			statusCode = code;
			return res;
		},
		header(name: string, value: string) {
			headers[name.toLowerCase()] = value;
			return res;
		},
		json(payload: any) {
			body = payload;
			return res;
		},
		send(payload: any) {
			body = payload;
			return res;
		},
		get statusCode() {
			return statusCode;
		},
		get body() {
			return body;
		},
		get headers() {
			return headers;
		},
	};
	return res as unknown as Response & { statusCode: number; body: any; headers: Record<string, string> };
}

describe('mapTransferToQbitState', () => {
	it('maps active downloading transfers with speed > 0 to downloading', () => {
		assert.equal(mapTransferToQbitState({ statusId: 0, speed: 51200, isCompleted: false, stopped: false }), 'downloading');
	});

	it('maps active downloading transfers with speed === 0 or undefined to stalledDL', () => {
		assert.equal(mapTransferToQbitState({ statusId: 0, speed: 0, isCompleted: false, stopped: false }), 'stalledDL');
		assert.equal(mapTransferToQbitState({ statusId: 0, speed: undefined, isCompleted: false, stopped: false }), 'stalledDL');
	});

	it('preserves completed, paused, stopped, queued, checking, moving, and error states', () => {
		assert.equal(mapTransferToQbitState({ statusId: 9, speed: 0, isCompleted: true, stopped: true }), 'pausedUP');
		assert.equal(mapTransferToQbitState({ statusId: 0, speed: 0, isCompleted: true, stopped: false }), 'pausedUP');
		assert.equal(mapTransferToQbitState({ statusId: 7, speed: 0, isCompleted: false, stopped: false }), 'pausedDL');
		assert.equal(mapTransferToQbitState({ statusId: 0, speed: 0, isCompleted: false, stopped: true }), 'pausedDL');
		assert.equal(mapTransferToQbitState({ statusId: 11, speed: 0, isCompleted: false, stopped: false }), 'queuedDL');
		assert.equal(mapTransferToQbitState({ statusId: 2, speed: 0, isCompleted: false, stopped: false }), 'checkingDL');
		assert.equal(mapTransferToQbitState({ statusId: 3, speed: 0, isCompleted: false, stopped: false }), 'checkingDL');
		assert.equal(mapTransferToQbitState({ statusId: 10, speed: 0, isCompleted: false, stopped: false }), 'checkingDL');
		assert.equal(mapTransferToQbitState({ statusId: 8, speed: 0, isCompleted: false, stopped: false }), 'moving');
		assert.equal(mapTransferToQbitState({ statusId: 4, speed: 0, isCompleted: false, stopped: false }), 'error');
		assert.equal(mapTransferToQbitState({ statusId: 5, speed: 0, isCompleted: false, stopped: false }), 'error');
		assert.equal(mapTransferToQbitState({ statusId: 6, speed: 0, isCompleted: false, stopped: false }), 'downloading');
	});
});

describe('toUnixSeconds', () => {
	const fallback = 1700000000;

	it('converts ISO 8601 timestamps to Unix epoch seconds', () => {
		assert.equal(toUnixSeconds('2026-12-01T10:00:00.000Z', fallback), 1796119200);
		assert.equal(toUnixSeconds('2026-12-01T12:00:00+02:00', fallback), 1796119200);
	});

	it('treats SQLite CURRENT_TIMESTAMP strings without timezone suffix as UTC', () => {
		assert.equal(toUnixSeconds('2026-12-01 10:00:00', fallback), 1796119200);
		assert.equal(toUnixSeconds('2026-12-01 10:00:00.500', fallback), 1796119200);
	});

	it('converts numeric Unix timestamps in seconds or milliseconds', () => {
		assert.equal(toUnixSeconds(1796119200, fallback), 1796119200);
		assert.equal(toUnixSeconds(1796119200500, fallback), 1796119200);
		assert.equal(toUnixSeconds('1796119200', fallback), 1796119200);
		assert.equal(toUnixSeconds('1796119200500', fallback), 1796119200);
	});

	it('returns the fallback when timestamp is missing, empty, or invalid', () => {
		assert.equal(toUnixSeconds(null, fallback), fallback);
		assert.equal(toUnixSeconds(undefined, fallback), fallback);
		assert.equal(toUnixSeconds('', fallback), fallback);
		assert.equal(toUnixSeconds('not-a-timestamp', fallback), fallback);
		assert.equal(toUnixSeconds(0, fallback), fallback);
		assert.equal(toUnixSeconds(-100, fallback), fallback);
	});
});

describe('SettingsService arrBlacklistCancelledIncomplete', () => {
	let tmpDir: string;
	let db: MainDB;
	let settings: SettingsService;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mularr-settings-test-'));
		db = new MainDB(path.join(tmpDir, 'mularr.db'));
		container.register(MainDB, db);
		settings = new SettingsService();
	});

	afterEach(() => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('defaults to false and persists boolean updates', () => {
		assert.equal(settings.get().arrBlacklistCancelledIncomplete, false);
		assert.equal(settings.update({ arrBlacklistCancelledIncomplete: true }).arrBlacklistCancelledIncomplete, true);
		assert.equal(settings.get().arrBlacklistCancelledIncomplete, true);
		assert.equal(settings.update({ arrBlacklistCancelledIncomplete: false }).arrBlacklistCancelledIncomplete, false);
		assert.equal(settings.get().arrBlacklistCancelledIncomplete, false);
	});

	it('rejects non-boolean values', () => {
		assert.throws(() => settings.update({ arrBlacklistCancelledIncomplete: 'true' }), /expected a boolean/);
		assert.throws(() => settings.update({ arrBlacklistCancelledIncomplete: 1 }), /expected a boolean/);
	});
});

describe('QbittorrentController integration', () => {
	let tmpDir: string;
	let db: MainDB;
	let events: AppEvents;
	let settingsService: SettingsService;
	let transfers: MediaTransfer[];
	let cancelledHashes: string[];
	let clearedHashes: string[];
	let controller: QbittorrentController;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mularr-qbit-test-'));
		db = new MainDB(path.join(tmpDir, 'mularr.db'));
		events = new AppEvents();
		transfers = [];
		cancelledHashes = [];
		clearedHashes = [];

		container.register(AppEvents, events);
		container.register(MainDB, db);
		settingsService = new SettingsService();
		container.register(SettingsService, settingsService);
		container.register(AmuleService, {
			getCategories: async () => [{ id: 0, name: 'default', path: '/incoming', comment: '', color: 0, priority: 0 }],
		} as any);
		container.register(AmuledService, {
			getConfig: async () => ({ incomingDir: '/incoming', tempDir: '/temp' }),
		} as any);
		container.register(MediaProviderService, {
			getTransfers: async () => ({ raw: '', list: transfers, categories: [] }),
			sendDownloadCommand: async (hash: string, command: string) => {
				if (command === 'cancel') cancelledHashes.push(hash);
			},
			clearCompletedTransfers: async (hashes?: string[]) => {
				if (hashes) clearedHashes.push(...hashes);
			},
		} as any);
		container.register(ExtensionsService, {
			processFile: async () => {},
			getValidationStatus: () => true,
		} as any);
		container.register(AuthService, {} as any);

		controller = new QbittorrentController();
	});

	afterEach(() => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('getTorrents reports stalledDL vs downloading and persisted added_on with fallback', async () => {
		transfers = [
			{
				rawLine: '',
				hash: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
				name: 'Stalled.Movie.mkv',
				size: 1000,
				speed: 0,
				sourceCount: 0,
				statusId: 0,
				isCompleted: false,
				stopped: false,
				addedOn: '2026-12-01T10:00:00.000Z',
			},
			{
				rawLine: '',
				hash: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
				name: 'Active.Movie.mkv',
				size: 2000,
				speed: 102400,
				sourceCount: 5,
				statusId: 0,
				isCompleted: false,
				stopped: false,
				addedOn: '2026-12-02 15:30:00',
			},
			{
				rawLine: '',
				hash: 'cccccccccccccccccccccccccccccccc',
				name: 'Untracked.Movie.mkv',
				size: 3000,
				speed: 0,
				sourceCount: 2,
				statusId: 0,
				isCompleted: false,
				stopped: false,
				addedOn: null,
			},
		];

		const beforeSec = Math.floor(Date.now() / 1000);
		const req = { query: {} } as unknown as Request;
		const res = createMockResponse();
		await controller.getTorrents(req, res);
		const afterSec = Math.floor(Date.now() / 1000);

		assert.equal(res.statusCode, 200);
		assert.equal(res.body.length, 3);

		assert.equal(res.body[0].state, 'stalledDL');
		assert.equal(res.body[0].added_on, 1796119200);

		assert.equal(res.body[1].state, 'downloading');
		assert.equal(res.body[1].added_on, 1796225400);

		assert.equal(res.body[2].state, 'stalledDL');
		assert.ok(res.body[2].added_on >= beforeSec && res.body[2].added_on <= afterSec);
	});

	it('getProperties reports addition_date from persisted addedOn', async () => {
		const hash = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
		transfers = [
			{
				rawLine: '',
				hash,
				name: 'Stalled.Movie.mkv',
				size: 1000,
				speed: 0,
				sourceCount: 0,
				statusId: 0,
				isCompleted: false,
				addedOn: '2026-12-01T10:00:00.000Z',
			},
		];

		const req = { query: { hash: hashToBtih(hash) } } as unknown as Request;
		const res = createMockResponse();
		await controller.getProperties(req, res);

		assert.equal(res.statusCode, 200);
		assert.equal(res.body.addition_date, 1796119200);
	});

	it('deleteTorrent does not blacklist when arrBlacklistCancelledIncomplete is disabled', async () => {
		const hash = '11111111111111111111111111111111';
		transfers = [
			{ rawLine: '', hash, name: 'Dead.File.mkv', size: 12345, speed: 0, statusId: 0, isCompleted: false },
		];

		const req = { body: { hashes: hashToBtih(hash), deleteFiles: 'true' } } as unknown as Request;
		const res = createMockResponse();
		await controller.deleteTorrent(req, res);

		assert.equal(res.statusCode, 200);
		assert.deepEqual(cancelledHashes, [hash]);
		assert.equal(db.getBlacklistEntry(hash), undefined);
	});

	it('deleteTorrent blacklists incomplete downloads but never completed ones when enabled', async () => {
		settingsService.update({ arrBlacklistCancelledIncomplete: true });
		const incompleteHash = '11111111111111111111111111111111';
		const completedHash = '22222222222222222222222222222222';
		transfers = [
			{ rawLine: '', hash: incompleteHash, name: 'Stalled.Release.mkv', size: 50000, speed: 0, statusId: 0, isCompleted: false },
			{ rawLine: '', hash: completedHash, name: 'Finished.Release.mkv', size: 80000, speed: 0, statusId: 9, isCompleted: true },
		];

		const emitted: any[] = [];
		events.on('blacklist.added', (payload) => emitted.push(payload));

		const req = {
			body: { hashes: `${hashToBtih(incompleteHash)}|${hashToBtih(completedHash)}`, deleteFiles: 'true' },
		} as unknown as Request;
		const res = createMockResponse();
		await controller.deleteTorrent(req, res);

		assert.equal(res.statusCode, 200);
		assert.deepEqual(cancelledHashes, [incompleteHash, completedHash]);

		const entry = db.getBlacklistEntry(incompleteHash);
		assert.ok(entry);
		assert.equal(entry.name, 'Stalled.Release.mkv');
		assert.equal(entry.size, 50000);
		assert.ok(entry.reason);
		assert.equal(db.getBlacklistEntry(completedHash), undefined);
		assert.equal(emitted.length, 1);
		assert.equal(emitted[0].hash, incompleteHash);
	});

	it('deleteTorrent handles hashes=all evaluating isCompleted and keepFiles per item', async () => {
		settingsService.update({ arrBlacklistCancelledIncomplete: true, arrRemovedFiles: 'keep' });
		const incompleteA = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
		const completedB = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
		const incompleteC = 'cccccccccccccccccccccccccccccccc';
		transfers = [
			{ rawLine: '', hash: incompleteA, name: 'A.mkv', size: 100, speed: 0, statusId: 0, isCompleted: false },
			{ rawLine: '', hash: completedB, name: 'B.mkv', size: 200, speed: 0, statusId: 9, isCompleted: true },
			{ rawLine: '', hash: incompleteC, name: 'C.mkv', size: 300, speed: 0, statusId: 7, isCompleted: false },
		];

		const req = { body: { hashes: 'all', deleteFiles: 'true' } } as unknown as Request;
		const res = createMockResponse();
		await controller.deleteTorrent(req, res);

		assert.equal(res.statusCode, 200);
		assert.deepEqual(cancelledHashes, [incompleteA, incompleteC]);
		assert.deepEqual(clearedHashes, [completedB]);
		assert.ok(db.getBlacklistEntry(incompleteA));
		assert.equal(db.getBlacklistEntry(completedB), undefined);
		assert.ok(db.getBlacklistEntry(incompleteC));
	});

	it('deleteTorrent is idempotent when hash is already blacklisted or repeated', async () => {
		settingsService.update({ arrBlacklistCancelledIncomplete: true });
		const hash = '33333333333333333333333333333333';
		db.addToBlacklist(hash, 'Existing Name', 'Manual reason', 999);
		transfers = [
			{ rawLine: '', hash, name: 'Different Name', size: 999, speed: 0, statusId: 0, isCompleted: false },
		];

		const emitted: any[] = [];
		events.on('blacklist.added', (payload) => emitted.push(payload));

		const btih = hashToBtih(hash);
		const req = { body: { hashes: `${btih}|${btih}`, deleteFiles: 'true' } } as unknown as Request;
		const res = createMockResponse();
		await controller.deleteTorrent(req, res);

		assert.equal(res.statusCode, 200);
		const entry = db.getBlacklistEntry(hash);
		assert.ok(entry);
		assert.equal(entry.reason, 'Manual reason');
		assert.equal(emitted.length, 0);
	});

	it('deleteTorrent does not blacklist an unmatched hash', async () => {
		settingsService.update({ arrBlacklistCancelledIncomplete: true });
		transfers = [];

		const unknownBtih = '0123456789abcdef0123456789abcdef01234567';
		const req = { body: { hashes: unknownBtih, deleteFiles: 'true' } } as unknown as Request;
		const res = createMockResponse();
		await controller.deleteTorrent(req, res);

		assert.equal(res.statusCode, 200);
		assert.deepEqual(cancelledHashes, [unknownBtih]);
		assert.equal(db.getBlacklist().length, 0);
	});
});

describe('Indexer RSS feed blacklist filtering', () => {
	let tmpDir: string;
	let db: MainDB;
	let indexer: IndexerController;

	beforeEach(() => {
		tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mularr-indexer-test-'));
		db = new MainDB(path.join(tmpDir, 'mularr.db'));
		container.register(MainDB, db);
		container.register(SettingsService, new SettingsService());
		container.register(MediaSearchService, {
			imdbIdSearchProviderIds: () => [],
		} as any);
		container.register(NameTweakService, {
			publisherFor: () => null,
		} as any);
		indexer = new IndexerController();
	});

	afterEach(() => {
		fs.rmSync(tmpDir, { recursive: true, force: true });
	});

	it('excludes blacklisted items from Torznab RSS sync while respecting (hash, size) semantics', async () => {
		db.upsertIndexerFeedItems([
			{
				hash: 'aaaa1111aaaa1111aaaa1111aaaa1111',
				name: 'Dead.Movie.2026.1080p.mkv',
				size: 1000,
				link: null,
				provider: 'amule',
				source_count: 1,
				media_type: 'movie',
				query: 'Dead Movie',
				imdb_id: null,
				job_key: '1:movie:1',
				search_result: null,
			},
			{
				hash: 'bbbb2222bbbb2222bbbb2222bbbb2222',
				name: 'Good.Movie.2026.1080p.mkv',
				size: 2000,
				link: null,
				provider: 'amule',
				source_count: 10,
				media_type: 'movie',
				query: 'Good Movie',
				imdb_id: null,
				job_key: '1:movie:2',
				search_result: null,
			},
			{
				hash: 'cccc3333cccc3333cccc3333cccc3333',
				name: 'SameHash.DifferentSize.mkv',
				size: 4000,
				link: null,
				provider: 'amule',
				source_count: 5,
				media_type: 'movie',
				query: 'Other Movie',
				imdb_id: null,
				job_key: '1:movie:3',
				search_result: null,
			},
		]);

		db.addToBlacklist('aaaa1111aaaa1111aaaa1111aaaa1111', 'Dead.Movie.2026.1080p.mkv', 'Cancelled', 1000);
		// Different size for cccc3333: per ed2k (hash, size) rules, should NOT hide the 4000-byte entry
		db.addToBlacklist('cccc3333cccc3333cccc3333cccc3333', 'Other.File.mkv', 'Cancelled', 9999);

		assert.equal(db.countIndexerFeed({ mediaType: 'movie', excludeBlacklisted: true }), 2);

		const req = { query: { t: 'movie' }, params: {} } as unknown as Request;
		const res = createMockResponse();
		res.req = req;
		await indexer.handle(req, res);

		assert.equal(res.statusCode, 200);
		assert.match(res.body, /total="2"/);
		assert.doesNotMatch(res.body, /Dead\.Movie\.2026\.1080p\.mkv/);
		assert.match(res.body, /Good\.Movie\.2026\.1080p\.mkv/);
		assert.match(res.body, /SameHash\.DifferentSize\.mkv/);
	});
});
