import { Request, Response } from 'express';
import { container } from '../services/container/ServiceContainer';
import { MainDB, type IndexerFeedMediaType, type IndexerFeedRecord } from '../services/db/MainDB';
import { ArrSyncService } from '../services/arrsync/ArrSyncService';
import { ProviderFeedService } from '../services/indexerfeed/ProviderFeedService';
import { feedRecordToRelease } from '../services/indexerfeed/feedRecords';
import { NameTweakService } from '../services/nametweaks/NameTweakService';
import type { IndexerFeedListResponse } from '../types/IndexerFeedTypes';

const DEFAULT_LIMIT = 100;
const MAX_LIMIT = 500;

/** Web UI endpoints to inspect and manage the indexer feed, the *arr wanted sync and the provider feeds that fill it. */
export class IndexerFeedController {
	private readonly db = container.get(MainDB);
	private readonly arrSyncService = container.get(ArrSyncService);
	private readonly providerFeedService = container.get(ProviderFeedService);
	private readonly nameTweaks = container.get(NameTweakService);

	list = (req: Request, res: Response) => {
		try {
			const { type, q, job, offset, limit } = req.query;
			const mediaType: IndexerFeedMediaType | undefined = type === 'tv' || type === 'movie' ? type : undefined;
			const search = typeof q === 'string' ? q : undefined;
			const jobKey = typeof job === 'string' && job ? job : undefined;
			const start = Math.max(0, parseInt(offset as string) || 0);
			const size = Math.min(MAX_LIMIT, Math.max(1, parseInt(limit as string) || DEFAULT_LIMIT));
			const query = { mediaType, search, jobKey };
			const items = this.db.getIndexerFeed(query, start, size);
			const response: IndexerFeedListResponse = {
				items,
				publishedNames: this.publishedNames(items),
				total: this.db.countIndexerFeed(query),
				offset: start,
				limit: size,
			};
			res.json(response);
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	/** By hash, the names the name tweaks change in the RSS feed: TV rows as Sonarr reads them, movie rows as Radarr does. */
	private publishedNames(items: IndexerFeedRecord[]): Record<string, string> {
		const publish = { tv: this.nameTweaks.publisherFor({ app: 'sonarr' }), movie: this.nameTweaks.publisherFor({ app: 'radarr' }) };
		const published: Record<string, string> = {};
		for (const item of items) {
			const name = publish[item.media_type]?.(feedRecordToRelease(item));
			if (name && name !== item.name) published[item.hash] = name;
		}
		return published;
	}

	remove = (req: Request, res: Response) => {
		try {
			const hash = req.params.hash as string;
			if (!this.db.deleteIndexerFeedItem(hash)) {
				return res.status(404).json({ error: 'Feed item not found' });
			}
			res.status(204).end();
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	clear = (_req: Request, res: Response) => {
		try {
			const removed = this.db.clearIndexerFeed();
			res.json({ success: true, removed });
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	wanted = async (_req: Request, res: Response) => {
		try {
			res.json(await this.arrSyncService.getWanted());
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	syncStatus = (_req: Request, res: Response) => {
		try {
			res.json(this.arrSyncService.getStatus());
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	providerFeeds = (_req: Request, res: Response) => {
		try {
			res.json(this.providerFeedService.getStatus());
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	runSync = (req: Request, res: Response) => {
		try {
			const extensionId = Number(req.params.extensionId);
			if (!Number.isInteger(extensionId)) {
				return res.status(400).json({ error: 'extensionId must be an integer' });
			}
			this.arrSyncService.runNow(extensionId);
			res.json({ success: true, status: this.arrSyncService.getStatus() });
		} catch (e: any) {
			res.status(400).json({ error: e.message });
		}
	};
}
