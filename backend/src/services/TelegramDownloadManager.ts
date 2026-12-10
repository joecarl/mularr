import * as path from 'path';
import * as fs from 'fs';
import { Api, TelegramClient } from 'teleproto';
import { ActiveDownloadRow, TelegramIndexerDB } from './db/TelegramIndexerDB';
import { MainDB } from './db/MainDB';
import { AmuleService, getCatByName } from './AmuleService';
import { AmuledService } from './AmuledService';
import { AuthStatus } from './TelegramIndexerService';
import { container } from './container/ServiceContainer';
import { LoggerFactory } from './logging/Logger';

const MAX_SIMULTANEOUS_DOWNLOADS = 5;

/** The file attached to the message when it is one this manager can fetch; undefined otherwise. */
export function getDownloadableDocument(message: Api.Message): Api.Document | undefined {
	return message.media instanceof Api.MessageMediaDocument && message.media.document instanceof Api.Document ? message.media.document : undefined;
}

/** Fetches a single message by its ID from the specified chat. teleproto yields `undefined` (not an empty list) for a deleted message */
export async function getSingleMessage(client: TelegramClient, chatId: string, messageId: number): Promise<Api.Message | undefined> {
	const messages = await client.getMessages(chatId, { ids: [messageId] });
	return messages[0];
}

export interface DownloadStatus {
	hash: string;
	fileName: string;
	size: number;
	downloaded: number;
	speed: number;
	status: 'downloading' | 'completed' | 'error' | 'stopped' | 'paused' | 'queued';
	startTime: number;
	lastUpdate?: number;
	lastBytes?: number;
}

interface DownloadControl {
	cancelled: boolean;
	paused: boolean;
	pausePromise: Promise<void> | null;
	pauseResolve: (() => void) | null;
	/** Closes the download iterator that is open, if any, without waiting for its next chunk. */
	abort: AbortController | null;
}

export class TelegramDownloadDirectoryHelper {
	private readonly amuleService = container.get(AmuleService);
	private readonly amuledService = container.get(AmuledService);
	private readonly mainDb = container.get(MainDB);

	public async getDownloadTempDir() {
		const cfg = await this.amuledService.getConfig();
		const tempDir = cfg.tempDir || cfg.incomingDir || path.dirname(this.mainDb.dbPath);
		const tgTempDir = path.join(tempDir, 'telegram-temp');
		if (!fs.existsSync(tgTempDir)) {
			fs.mkdirSync(tgTempDir, { recursive: true });
		}
		return tgTempDir;
	}

	public async getDownloadDir(hash: string) {
		const cfg = await this.amuledService.getConfig();
		const ctgs = await this.amuleService.getCategories();
		const dl = this.mainDb.getDownload(hash);
		if (dl) {
			const cat = getCatByName(ctgs, dl.category_name || '');
			if (cat && cat.path) {
				return cat.path;
			}
		}
		return cfg.incomingDir;
	}
}

export class TelegramDownloadManager {
	private readonly logger = LoggerFactory.create(this);
	private activeDownloads: Map<string, DownloadStatus> = new Map();
	private completedDownloads: Map<string, DownloadStatus> = new Map();
	private downloadControls: Map<string, DownloadControl> = new Map();
	private readonly dirHelper = new TelegramDownloadDirectoryHelper();
	private readonly downloadQueue: Array<{ hash: string; startFn: () => void }> = [];

	private get runningDownloads() {
		let count = 0;
		for (const s of this.activeDownloads.values()) {
			if (s.status === 'downloading') count++;
		}
		return count;
	}

	private readonly mainDb = container.get(MainDB);

	constructor(
		private readonly getClient: () => TelegramClient | null,
		private readonly getAuthStatus: () => AuthStatus,
		private readonly telegramDb: TelegramIndexerDB
	) {}

	// -- Status queries --

	public getDownloadStatus(hash: string): DownloadStatus | undefined {
		if (this.activeDownloads.has(hash)) {
			return this.activeDownloads.get(hash);
		}
		if (this.completedDownloads.has(hash)) {
			return this.completedDownloads.get(hash);
		}
		const dbRecord = this.mainDb.getDownload(hash);
		if (!dbRecord) return undefined;

		return {
			hash,
			fileName: dbRecord.name,
			size: dbRecord.size,
			downloaded: dbRecord.is_completed ? dbRecord.size : 0,
			speed: 0,
			status: dbRecord.is_completed ? 'completed' : 'error',
			startTime: 0,
		};
	}

	// -- Download lifecycle --

	public async startDownload(chatId: string, messageId: number, hash: string): Promise<boolean> {
		const client = this.getClient();
		if (!client || this.getAuthStatus() !== 'connected') {
			this.logger.error('Cannot start download: Client not connected');
			return false;
		}

		if (this.activeDownloads.has(hash) || this.completedDownloads.has(hash)) {
			return true;
		}

		try {
			const message = await getSingleMessage(client, chatId, messageId);
			if (!message) {
				// Gone from Telegram: drop it from the index so it stops showing up in searches
				this.logger.error(`Message not found for download, purging it from the index: ${chatId}:${messageId}`);
				this.telegramDb.deleteMessages([{ chat_id: chatId, message_id: messageId }]);
				return false;
			}

			const doc = getDownloadableDocument(message);
			if (!doc) {
				this.logger.error(`Message media is not a downloadable document, purging it from the index: ${chatId}:${messageId}`);
				this.telegramDb.deleteMessages([{ chat_id: chatId, message_id: messageId }]);
				return false;
			}

			let fileName = `telegram_${hash}`;
			for (const attr of doc.attributes) {
				if (attr instanceof Api.DocumentAttributeFilename) {
					fileName = attr.fileName;
					break;
				}
			}

			const fileSize = doc.size.toJSNumber();

			// Start as queued; will be promoted to 'downloading' only when a slot is confirmed
			const status: DownloadStatus = {
				hash,
				fileName,
				size: fileSize,
				downloaded: 0,
				speed: 0,
				status: 'queued',
				startTime: Date.now(),
				lastUpdate: Date.now(),
				lastBytes: 0,
			};
			this.activeDownloads.set(hash, status);

			const outPath = path.join(await this.dirHelper.getDownloadTempDir(), fileName);
			this.logger.info(`Starting download: ${fileName} -> ${outPath}`);

			// Save to DB for persistence
			this.telegramDb.addActiveDownload({
				hash,
				chat_id: chatId,
				message_id: messageId,
				file_name: fileName,
				out_path: outPath,
				downloaded_bytes: 0,
				file_size: fileSize,
				status: 'downloading',
			});

			if (this.runningDownloads >= MAX_SIMULTANEOUS_DOWNLOADS) {
				this.downloadQueue.push({
					hash,
					startFn: () => {
						const control: DownloadControl = {
							cancelled: false,
							paused: false,
							pausePromise: null,
							pauseResolve: null,
							abort: null,
						};
						this.downloadControls.set(hash, control);
						this.runIterDownload(hash, doc, outPath, fileName);
					},
				});
				this.logger.info(`Download queued (${this.downloadQueue.length} in queue): ${fileName}`);
			} else {
				status.status = 'downloading';
				const control: DownloadControl = {
					cancelled: false,
					paused: false,
					pausePromise: null,
					pauseResolve: null,
					abort: null,
				};
				this.downloadControls.set(hash, control);
				this.runIterDownload(hash, doc, outPath, fileName);
			}

			return true;
		} catch (err) {
			this.logger.error('Error starting download:', err);
			return false;
		}
	}

	public async resumeActiveDownloads() {
		const active = this.telegramDb.getActiveDownloads();
		if (active.length === 0) return;

		this.logger.info(`Resuming ${active.length} active downloads...`);

		for (const row of active) {
			this.resumeActiveDownload(row);
		}
	}

	/**
	 * Internal method to resume a single active download from DB record.
	 * Used for retry and initial resume on startup.
	 * @param row
	 * @returns
	 */
	private async resumeActiveDownload(row: ActiveDownloadRow) {
		const client = this.getClient();
		if (!client) return;

		// Skip if already in memory and not in error state (to allow retry of errored downloads)
		const active = this.activeDownloads.get(row.hash);
		if (active) {
			if (active.status === 'error') {
				this.logger.warn(`Download ${row.file_name} is in error state, attempting retry...`);
			} else {
				return;
			}
		}

		try {
			const message = await getSingleMessage(client, row.chat_id, row.message_id);
			const doc = message && getDownloadableDocument(message);
			if (!doc) return;

			// Start as queued; will be promoted to 'downloading' only when a slot is confirmed
			const status: DownloadStatus = {
				hash: row.hash,
				fileName: row.file_name,
				size: row.file_size,
				downloaded: row.downloaded_bytes,
				speed: 0,
				status: 'queued',
				startTime: Date.now(),
				lastUpdate: Date.now(),
				lastBytes: row.downloaded_bytes,
			};
			this.activeDownloads.set(row.hash, status);

			const shouldPause = row.status === 'paused';
			const startFn = () => {
				const ctrl: DownloadControl = {
					cancelled: false,
					paused: false,
					pausePromise: null,
					pauseResolve: null,
					abort: null,
				};
				this.downloadControls.set(row.hash, ctrl);
				this.runIterDownload(row.hash, doc, row.out_path, row.file_name);
				if (shouldPause) {
					this.pauseDownload(row.hash);
				}
			};

			if (this.runningDownloads >= MAX_SIMULTANEOUS_DOWNLOADS) {
				this.downloadQueue.push({ hash: row.hash, startFn });
				this.logger.info(`Download queued on resume (${this.downloadQueue.length} in queue): ${row.file_name}`);
			} else {
				status.status = 'downloading';
				startFn();
			}
		} catch (err) {
			this.logger.error(`Error resuming download ${row.file_name}:`, err);
		}
	}

	public pauseDownload(hash: string) {
		const control = this.downloadControls.get(hash);
		if (!control || control.paused || control.cancelled) return;
		control.paused = true;
		control.pausePromise = new Promise<void>((resolve) => {
			control.pauseResolve = resolve;
		});
		control.abort?.abort();
		const status = this.activeDownloads.get(hash);
		if (status) {
			status.status = 'paused';
			status.speed = 0;
			this.telegramDb.updateDownloadProgress(hash, status.downloaded, 'paused');
		}
		// Status is now 'paused' — getter no longer counts this; processQueue can fill the freed slot
		this.processQueue();
	}

	public resumeDownload(hash: string) {
		const control = this.downloadControls.get(hash);
		if (!control || !control.paused) return;

		// If there's no free slot, re-queue instead of resuming immediately
		if (this.runningDownloads >= MAX_SIMULTANEOUS_DOWNLOADS) {
			const status = this.activeDownloads.get(hash);
			if (status) {
				status.status = 'queued';
				this.telegramDb.updateDownloadProgress(hash, status.downloaded, 'downloading');
			}
			// Move to end of queue so it resumes when a slot is free
			this.downloadQueue.push({
				hash,
				startFn: () => {
					control.paused = false;
					if (control.pauseResolve) {
						control.pauseResolve();
						control.pauseResolve = null;
						control.pausePromise = null;
					}
					const s = this.activeDownloads.get(hash);
					if (s && s.status === 'queued') {
						s.status = 'downloading';
						this.telegramDb.updateDownloadProgress(hash, s.downloaded, 'downloading');
					}
					// runningDownloads is incremented by processQueue via the slot it already accounted for
				},
			});
			this.logger.info(`Resume queued (no free slot): ${hash}`);
			return;
		}

		// Slot available: unblock the loop (it will reclaim the slot itself)
		control.paused = false;
		if (control.pauseResolve) {
			control.pauseResolve();
			control.pauseResolve = null;
			control.pausePromise = null;
		}
		const status = this.activeDownloads.get(hash);
		if (status && status.status === 'paused') {
			status.status = 'downloading';
			this.telegramDb.updateDownloadProgress(hash, status.downloaded, 'downloading');
		}
	}

	public cancelDownload(hash: string) {
		// Handle queued downloads that haven't started yet
		const queueIdx = this.downloadQueue.findIndex((q) => q.hash === hash);
		if (queueIdx !== -1) {
			this.downloadQueue.splice(queueIdx, 1);
			// A paused download queued to resume has its loop waiting: it is stopped below like any other
			if (!this.downloadControls.has(hash)) {
				this.activeDownloads.delete(hash);
				this.telegramDb.removeActiveDownload(hash);
				return;
			}
		}

		const control = this.downloadControls.get(hash);
		if (control) {
			control.cancelled = true;
			control.abort?.abort();
			// Unblock a paused loop so it exits cleanly
			if (control.paused && control.pauseResolve) {
				control.pauseResolve();
				control.pauseResolve = null;
				control.pausePromise = null;
			}
		}
		const status = this.activeDownloads.get(hash);
		if (status) {
			status.status = 'stopped';
			status.speed = 0;
			this.telegramDb.removeActiveDownload(hash);
		}
	}

	private processQueue() {
		while (this.downloadQueue.length > 0 && this.runningDownloads < MAX_SIMULTANEOUS_DOWNLOADS) {
			const item = this.downloadQueue.shift()!;
			const status = this.activeDownloads.get(item.hash);
			if (status && status.status === 'queued') {
				status.status = 'downloading';
				status.startTime = Date.now();
				status.lastUpdate = Date.now();
			}
			this.logger.info(`Starting queued download: ${item.hash} (${this.downloadQueue.length} remaining in queue)`);
			item.startFn();
		}
	}

	// -- Core streaming download --

	private async runIterDownload(hash: string, doc: Api.Document, outPath: string, fileName: string) {
		const client = this.getClient()!;
		const control = this.downloadControls.get(hash);
		if (!control) {
			this.logger.error(`No control found for download ${fileName}`);
			return;
		}
		let fileStream: fs.WriteStream | undefined;

		try {
			// Source of truth for resume: check file size on disk if it exists
			let offsetProgress = 0;
			if (fs.existsSync(outPath)) {
				try {
					const stats = fs.statSync(outPath);
					offsetProgress = stats.size;
					this.logger.info(`Resuming ${fileName} from disk offset: ${offsetProgress} bytes`);
				} catch (e) {
					this.logger.warn(`Could not read file size for ${fileName}`);
				}
			}

			// Update DB with current actual progress before starting
			this.telegramDb.updateDownloadProgress(hash, offsetProgress, 'downloading');

			// Open in append mode
			fileStream = fs.createWriteStream(outPath, { flags: 'a' });

			const fileLocation = new Api.InputDocumentFileLocation({
				id: doc.id,
				accessHash: doc.accessHash,
				fileReference: doc.fileReference,
				thumbSize: '',
			});

			let downloadedBytes = offsetProgress;
			let lastDbUpdate = Date.now();
			let interrupted: boolean;

			// A pause closes the iterator, which holds one of the library's download slots; a resume reopens it where it left off
			do {
				interrupted = false;
				const abort = new AbortController();
				control.abort = abort;
				try {
					for await (const chunk of client.iterDownload(fileLocation, {
						requestSize: 512 * 1024, // with 1 MB parts a single download per data center would advance at a time without Premium
						dcId: doc.dcId,
						offset: downloadedBytes,
						signal: abort.signal,
					})) {
						// The aborted iterator may still hand out chunks it had buffered
						if (control.cancelled) break;
						if (control.paused) {
							interrupted = true;
							break;
						}

						fileStream.write(chunk as Buffer);
						downloadedBytes += (chunk as Buffer).length;

						// Rolling speed & progress update
						const now = Date.now();
						const status = this.activeDownloads.get(hash);
						if (status) {
							if (status.lastUpdate && now - status.lastUpdate > 1000) {
								const diffBytes = downloadedBytes - (status.lastBytes || 0);
								const diffTime = (now - status.lastUpdate) / 1000;
								status.speed = diffTime > 0 ? diffBytes / diffTime : 0;
								status.lastUpdate = now;
								status.lastBytes = downloadedBytes;
							}
							status.downloaded = downloadedBytes;

							// Throttle DB updates (every 5 seconds)
							if (now - lastDbUpdate > 5000) {
								this.telegramDb.updateDownloadProgress(hash, downloadedBytes, 'downloading');
								lastDbUpdate = now;
							}
						}
					}
				} catch (err) {
					// Aborted by pauseDownload or cancelDownload; anything else is a real error
					if (!abort.signal.aborted) throw err;
					interrupted = true;
				}

				// Status has been set back to 'downloading' by resumeDownload/processQueue before unblocking
				if (interrupted && control.pausePromise) await control.pausePromise;
			} while (interrupted && !control.cancelled);

			await new Promise<void>((resolve, reject) => {
				fileStream!.end((err?: Error | null) => {
					if (err) reject(err);
					else resolve();
				});
			});

			if (control.cancelled) {
				this.logger.info(`Download cancelled: ${fileName}`);
				try {
					fs.unlinkSync(outPath);
				} catch {
					this.logger.warn(`Could not delete file after cancellation: ${outPath}`);
				}
			} else {
				// Final verification (size check)
				this.logger.debug(`Verifying download completion for ${fileName}...`);
				const finalSize = fs.statSync(outPath).size;
				if (finalSize !== doc.size.toJSNumber()) {
					const errMsg = `expected ${doc.size.toJSNumber()}, got ${finalSize}`;
					this.logger.error(`Download size mismatch for ${fileName}: ${errMsg}`);
					const s = this.activeDownloads.get(hash);
					if (s) {
						s.status = 'error';
						s.speed = 0;
						this.telegramDb.updateDownloadProgress(hash, s.downloaded, 'error', 'Size mismatch: ' + errMsg);
					}
					return;
				}
				this.logger.info(`Download completed: ${fileName}`);

				const finalDir = await this.dirHelper.getDownloadDir(hash);
				if (!fs.existsSync(finalDir)) fs.mkdirSync(finalDir, { recursive: true });
				const finalPath = path.join(finalDir, fileName);

				// If final destination exists, delete it first (or rename)
				if (fs.existsSync(finalPath)) {
					fs.renameSync(finalPath, `${finalPath}.bak`);
				}
				fs.renameSync(outPath, finalPath);

				const status = this.activeDownloads.get(hash);
				if (status) {
					status.status = 'completed';
					status.downloaded = status.size;
					status.speed = 0;
					this.completedDownloads.set(hash, status);
					this.activeDownloads.delete(hash);
				}
				this.telegramDb.removeActiveDownload(hash);
			}
		} catch (err: any) {
			fileStream?.end();
			this.logger.error(`Error in runIterDownload for ${fileName}:`, err);
			const s = this.activeDownloads.get(hash);
			if (s) {
				s.status = 'error';
				s.speed = 0;
				this.telegramDb.updateDownloadProgress(hash, s.downloaded, 'error', String(err?.message ?? err));
			}
			// Retry after delay for transient errors (e.g. network issues)
			setTimeout(() => {
				if (control.cancelled) return;
				this.logger.info(`Retrying download after error: ${fileName}`);
				const row = this.telegramDb.getActiveDownload(hash);
				if (!row) {
					this.logger.error(`No DB record found for retry of ${fileName}`);
					return;
				}
				this.resumeActiveDownload(row);
			}, 10000);
		} finally {
			// Status is already updated (completed/error/stopped) before reaching finally;
			// processQueue uses the getter which reflects the new status automatically
			this.processQueue();
			this.downloadControls.delete(hash);
		}
	}
}
