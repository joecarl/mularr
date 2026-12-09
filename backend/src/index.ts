import http from 'http';
import express from 'express';
import cors from 'cors';
import path from 'path';

import { __APP_CONFIG__, __APP_MANIFEST__ } from './app-env';
import { container } from './services/container/ServiceContainer';
import { AppEvents } from './services/AppEvents';
import { MainDB } from './services/db/MainDB';
import { SettingsService } from './services/SettingsService';
import { AmuleService } from './services/AmuleService';
import { TelegramBotService } from './services/TelegramBotService';
import { TelegramIndexerService } from './services/TelegramIndexerService';
import { GluetunService } from './services/GluetunService';
import { AmuledService } from './services/AmuledService';
import { SystemService } from './services/SystemService';
import { MularrMonitoringService } from './services/MularrMonitoringService';
import { MediaProviderService, MediaSearchService } from './services/mediaprovider';
import { ArrSyncService } from './services/arrsync/ArrSyncService';
import { ProviderFeedService } from './services/indexerfeed/ProviderFeedService';
import { NameTweakService } from './services/nametweaks/NameTweakService';
import { HispashareService } from './services/hispashare/HispashareService';
import { ExtensionsService } from './services/ExtensionsService';
import { SpeedHistoryService } from './services/SpeedHistoryService';
import { WsBroadcastService } from './services/WsBroadcastService';
import { amuleRoutes } from './routes/amuleRoutes';
import { systemRoutes } from './routes/systemRoutes';
import { qbittorrentRoutes } from './routes/qbittorrentRoutes';
import { indexerRoutes } from './routes/indexerRoutes';
import { indexerFeedRoutes } from './routes/indexerFeedRoutes';
import { nameTweaksRoutes } from './routes/nameTweaksRoutes';
import { settingsRoutes } from './routes/settingsRoutes';
import { extensionsRoutes } from './routes/extensionsRoutes';
import { telegramRoutes } from './routes/telegramRoutes';
import { mediaProviderRoutes } from './routes/mediaProviderRoutes';
import { statsRoutes } from './routes/statsRoutes';
import { authRoutes } from './routes/authRoutes';
import { blacklistRoutes } from './routes/blacklistRoutes';
import { authMiddleware } from './middleware/authMiddleware';
import { AuthService } from './services/AuthService';
import { LoggerFactory } from './services/logging/Logger';
import {
	createMockDatabase,
	MockAmuledService,
	MockAmuleService,
	MockGluetunService,
	MockSpeedHistoryService,
	MockSystemService,
	MockTelegramIndexerService,
} from './mock';

const logger = LoggerFactory.create('Main');

// A rejected promise nobody awaited (fire-and-forget calls, listeners) must not take the whole
// container down with it, which is Node's default. Log it and keep serving.
process.on('unhandledRejection', (reason) => {
	logger.error('Unhandled promise rejection:', reason);
});

logger.info(`Starting Mularr v${__APP_MANIFEST__.version}...`);

const app = express();
const { port, dataDir, databasePath: dbPath, mockMode } = __APP_CONFIG__;
if (mockMode) {
	logger.warn(`MOCK_MODE is enabled: serving generated data, nothing connects to aMule, Gluetun or Telegram. Data directory: ${dataDir}`);
}
// Sonarr/Radarr only hardlink what they copy, and only copy a download they cannot remove yet: no seed limit means
// they move it instead and "Use Hardlinks" never applies. Both limits are on by default, so this is deliberate.
const { ratioLimit, timeLimitMinutes } = __APP_CONFIG__.seeding;
if (!mockMode && ratioLimit <= 0 && timeLimitMinutes <= 0) {
	logger.warn(
		'SEED_RATIO_LIMIT and SEED_TIME_LIMIT_MINUTES are both 0: Sonarr/Radarr will move finished downloads into their library ' +
			'instead of copying them, so "Use Hardlinks" never applies.'
	);
}

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// -- Initialize & register services in container ------------------------------
// In mock mode the services that reach outside the process (aMule and its daemon, Gluetun, the public IP
// lookups, Telegram) are swapped for the stand-ins in src/mock; everything else runs the real code on top.

// Event bus goes first so any service can emit or subscribe from its constructor
container.register(AppEvents, new AppEvents());

// Initialize Auth Service (must be first so middleware can use it)
const authService = new AuthService(dataDir);
container.register(AuthService, authService);
if (authService.isAuthEnabled()) {
	logger.info('Authentication is enabled.');
} else {
	logger.info('No credentials configured — running in open-access mode.');
}

async function main() {
	// Initialize Main DB (the mock one is wiped and reseeded on every start)
	const mainDb = mockMode ? createMockDatabase(dbPath) : new MainDB(dbPath);
	container.register(MainDB, mainDb);

	// Initialize Settings Service
	container.register(SettingsService, new SettingsService());

	// Initialize Amule Service
	const amuleService = mockMode ? new MockAmuleService() : new AmuleService();
	container.register(AmuleService, amuleService);

	const amuledService = mockMode ? new MockAmuledService() : new AmuledService();
	container.register(AmuledService, amuledService);
	amuledService.applySharedDirsFromEnvIfNeeded();
	await amuledService.startDaemon();

	// Initialize Gluetun Service
	const gluetunService = mockMode ? new MockGluetunService() : new GluetunService();
	container.register(GluetunService, gluetunService);

	// Initialize System Service
	const systemService = mockMode ? new MockSystemService() : new SystemService();
	container.register(SystemService, systemService);

	// Initialize Extensions Service
	const extensionsService = new ExtensionsService();
	container.register(ExtensionsService, extensionsService);

	// Hispashare API client shared by the search provider and the feed poller
	container.register(HispashareService, new HispashareService());

	// Initialize Telegram Service (Optional)
	if (__APP_CONFIG__.telegramBot) {
		const { token, chatId, topicId } = __APP_CONFIG__.telegramBot;
		container.register(TelegramBotService, new TelegramBotService(token, chatId, topicId));
	}

	// Initialize Telegram Indexer Service (Always init, but disconnected if no auth)
	const indexerService = mockMode ? new MockTelegramIndexerService() : new TelegramIndexerService();
	container.register(TelegramIndexerService, indexerService);
	indexerService.start().catch((err) => logger.error('Error starting initial Telegram indexer check:', err));

	// Initialize and start Mularr Monitoring Service
	const monitoringService = new MularrMonitoringService();
	container.register(MularrMonitoringService, monitoringService);
	monitoringService.start();

	// Initialize MediaProvider Service (aggregates amule + telegram + future providers)
	const mediaProviderService = new MediaProviderService();
	container.register(MediaProviderService, mediaProviderService);

	// Initialize MediaSearch Service (one search at a time across the providers; UI, Torznab and the *arr sync go through it)
	container.register(MediaSearchService, new MediaSearchService());

	// Initialize *arr wanted sync (feeds the Torznab RSS from the Sonarr/Radarr wanted lists). Not started in
	// mock mode: it reaches the configured Sonarr/Radarr instances over HTTP and there is nothing to reach.
	const arrSyncService = new ArrSyncService();
	container.register(ArrSyncService, arrSyncService);
	if (!mockMode) arrSyncService.start();

	// Initialize provider feeds (the providers' own new releases into the Torznab RSS: Hispashare polled on a
	// timer, Telegram pushed by its indexer). The poller reaches the internet, so it is not started in mock mode.
	const providerFeedService = new ProviderFeedService();
	container.register(ProviderFeedService, providerFeedService);
	if (!mockMode) providerFeedService.start();

	// Initialize the name tweaks (how release names are rewritten for Sonarr/Radarr in the Torznab answers)
	container.register(NameTweakService, new NameTweakService());

	// Initialize Speed History Service (records download/upload samples for the dashboard)
	const speedHistoryService = mockMode ? new MockSpeedHistoryService() : new SpeedHistoryService();
	container.register(SpeedHistoryService, speedHistoryService);
	speedHistoryService.start();

	// Initialize WebSocket broadcast service
	const wsBroadcastService = new WsBroadcastService();
	container.register(WsBroadcastService, wsBroadcastService);

	// -- Setup routes -------------------------------------------------------------

	// Wraps a router with authMiddleware so all its routes are protected
	const withAuth = (router: express.Router): express.Router => {
		const wrapper = express.Router();
		wrapper.use(authMiddleware);
		wrapper.use(router);
		return wrapper;
	};

	app.use('/api/auth', authRoutes());
	app.use('/api/system', withAuth(systemRoutes()));
	app.use('/api/amule', withAuth(amuleRoutes()));
	app.use('/api/media', withAuth(mediaProviderRoutes()));
	app.use('/api/stats', withAuth(statsRoutes()));
	app.use('/api/extensions', withAuth(extensionsRoutes()));
	app.use('/api/telegram', withAuth(telegramRoutes()));
	app.use('/api/as-qbittorrent/api/v2', qbittorrentRoutes()); // manages its own auth internally
	app.use('/api/as-torznab-indexer', withAuth(indexerRoutes())); // Torznab indexer for Sonarr/Radarr/Lidarr
	app.use('/api/blacklist', withAuth(blacklistRoutes()));
	app.use('/api/indexer-feed', withAuth(indexerFeedRoutes())); // Web UI view of the feed and the *arr wanted sync
	app.use('/api/name-tweaks', withAuth(nameTweaksRoutes())); // Web UI management of the tweaks that rewrite release names for the *arr
	app.use('/api/settings', withAuth(settingsRoutes()));

	// -- Serve static files from the 'public' folder ------------------------------

	const publicPath = path.join(__dirname, '../public');
	// If public folder exists, serve it
	app.use(express.static(publicPath));

	// -- Handle SPA routing: serve index.html for any unknown routes (that don't start with /api)
	app.get(/.*/, (req, res, next) => {
		if (req.path.startsWith('/api')) {
			return next();
		}
		res.sendFile(path.join(publicPath, 'index.html'), (err) => {
			if (err) {
				res.status(200).send('Mularr Backend is running (Frontend not found)');
			}
		});
	});

	// -- Log any uncaught requests to help debug ----------------------------------

	app.use((req, res, next) => {
		logger.debug(`Unhandled request: ${req.method} ${req.originalUrl}`);
		next();
	});

	// -- Start the server (HTTP + WebSocket on the same port) --------------------

	const httpServer = http.createServer(app);
	wsBroadcastService.setup(httpServer);
	wsBroadcastService.start();

	httpServer.listen(port, () => {
		logger.info(`Server is running at http://localhost:${port}`);
	});
}

main().catch((err) => {
	logger.error('Fatal error during startup:', err);
	process.exit(1);
});
