import { computed, inject, signal } from 'chispa';
import { AmuleApiService, type ConfigValues, type SharedDirectoryEntry } from './AmuleApiService';
import { SettingsApiService, type AppSettings, type ArrReleaseNamesMode, type ArrRemovedFilesMode } from './SettingsApiService';
import { DialogService } from './DialogService';
import { smartLoad } from '../utils/scheduling';

/** Fields that are saved together: whether they are loaded, and whether they differ from what the server has. */
function formPart(current: () => unknown) {
	const saved = signal<string | null>(null);
	return {
		loaded: computed(() => saved.get() !== null),
		changed: computed(() => {
			const now = JSON.stringify(current());
			const was = saved.get();
			return was !== null && now !== was;
		}),
		markSaved: () => saved.set(JSON.stringify(current())),
	};
}

/** Singleton that owns the Settings form: aMule's configuration and Mularr's own settings, both saved with Apply. */
export class SettingsFormService {
	private readonly amuleApi = inject(AmuleApiService);
	private readonly settingsApi = inject(SettingsApiService);
	private readonly dialogService = inject(DialogService);

	// aMule's configuration
	readonly nick = signal('');
	readonly tcpPort = signal('');
	readonly udpPort = signal('');
	readonly maxSources = signal('');
	readonly maxConnections = signal('');
	readonly maxConnectionsPerFiveSeconds = signal('');
	readonly slotAllocation = signal('');
	readonly queueSizePref = signal('');
	readonly fileBufferSizePref = signal('');
	readonly maxDownload = signal('');
	readonly maxUpload = signal('');
	readonly downloadCap = signal('');
	readonly uploadCap = signal('');
	readonly incomingDir = signal('');
	readonly tempDir = signal('');

	readonly netEd2k = signal(true);
	readonly netKad = signal(true);
	readonly autoconnect = signal(true);
	readonly reconnect = signal(true);
	readonly upnp = signal(false);
	readonly obfuscationRequested = signal(true);
	readonly obfuscationRequired = signal(false);
	readonly smartIdCheck = signal(true);
	readonly ich = signal(true);
	readonly allocateFullFile = signal(false);
	readonly previewPrio = signal(false);
	readonly ipFilterClients = signal(true);
	readonly ipFilterServers = signal(true);
	readonly filterLanIps = signal(true);
	readonly paranoidFiltering = signal(true);
	readonly ipFilterAutoLoad = signal(true);
	readonly ipFilterUrl = signal('');
	readonly filterLevel = signal('127');
	readonly ipFilterSystem = signal(false);

	readonly sharedDirs = signal<SharedDirectoryEntry[]>([]);

	// What the environment manages, which the form cannot change
	readonly lockedPorts = signal(false);
	readonly lockedIncomingDir = signal(false);
	readonly lockedTempDir = signal(false);
	readonly lockedSharedDirs = signal(false);

	// Mularr's own settings
	readonly arrRemovedFiles = signal<ArrRemovedFilesMode>('delete');
	readonly arrReleaseNames = signal<ArrReleaseNamesMode>('all');
	readonly arrBlacklistCancelledIncomplete = signal(false);

	private readonly amulePart = formPart(() => this.currentConfig());
	private readonly mularrPart = formPart(() => this.currentSettings());

	readonly settingsLoaded = this.mularrPart.loaded;
	readonly changed = computed(() => this.amulePart.changed.get() || this.mularrPart.changed.get());
	readonly applying = signal(false);

	/** Brings both parts from the server, dropping what was not applied. */
	async load() {
		await Promise.all([this.loadConfig(), this.loadSettings()]);
	}

	/** Saves the parts that changed. */
	async apply() {
		this.applying.set(true);
		const errors: string[] = [];
		if (this.mularrPart.changed.get()) {
			try {
				this.showSettings(await this.settingsApi.update(this.currentSettings()));
			} catch (e: any) {
				errors.push(`Sonarr & Radarr: ${e.message}`);
			}
		}
		// Only when it changed: aMule restarts to take its configuration
		if (this.amulePart.changed.get()) {
			try {
				await this.amuleApi.updateConfig(this.currentConfig());
				await this.loadConfig();
			} catch (e: any) {
				errors.push(`aMule: ${e.message}`);
			}
		}
		this.applying.set(false);
		if (errors.length > 0) this.dialogService.alert(errors.join('\n'), 'Error');
	}

	private currentConfig(): ConfigValues {
		return {
			nick: this.nick.get(),
			tcpPort: this.tcpPort.get(),
			udpPort: this.udpPort.get(),
			maxSources: this.maxSources.get(),
			maxConnections: this.maxConnections.get(),
			maxConnectionsPerFiveSeconds: this.maxConnectionsPerFiveSeconds.get(),
			slotAllocation: this.slotAllocation.get(),
			queueSizePref: this.queueSizePref.get(),
			fileBufferSizePref: this.fileBufferSizePref.get(),
			downloadCap: this.downloadCap.get(),
			uploadCap: this.uploadCap.get(),
			maxDownload: this.maxDownload.get(),
			maxUpload: this.maxUpload.get(),
			incomingDir: this.incomingDir.get(),
			tempDir: this.tempDir.get(),
			ed2k: this.netEd2k.get(),
			kad: this.netKad.get(),
			autoconnect: this.autoconnect.get(),
			reconnect: this.reconnect.get(),
			upnp: this.upnp.get(),
			obfuscationRequested: this.obfuscationRequested.get(),
			obfuscationRequired: this.obfuscationRequired.get(),
			smartIdCheck: this.smartIdCheck.get(),
			ich: this.ich.get(),
			allocateFullFile: this.allocateFullFile.get(),
			previewPrio: this.previewPrio.get(),
			ipFilterClients: this.ipFilterClients.get(),
			ipFilterServers: this.ipFilterServers.get(),
			filterLanIps: this.filterLanIps.get(),
			paranoidFiltering: this.paranoidFiltering.get(),
			ipFilterAutoLoad: this.ipFilterAutoLoad.get(),
			ipFilterUrl: this.ipFilterUrl.get(),
			filterLevel: this.filterLevel.get(),
			ipFilterSystem: this.ipFilterSystem.get(),
			sharedDirs: this.sharedDirs.get(),
		};
	}

	private currentSettings(): AppSettings {
		return {
			arrRemovedFiles: this.arrRemovedFiles.get(),
			arrReleaseNames: this.arrReleaseNames.get(),
			arrBlacklistCancelledIncomplete: this.arrBlacklistCancelledIncomplete.get(),
		};
	}

	private showSettings(settings: AppSettings) {
		this.arrRemovedFiles.set(settings.arrRemovedFiles);
		this.arrReleaseNames.set(settings.arrReleaseNames);
		this.arrBlacklistCancelledIncomplete.set(settings.arrBlacklistCancelledIncomplete);
		this.mularrPart.markSaved();
	}

	private readonly loadSettings = smartLoad(async () => this.showSettings(await this.settingsApi.get()), 'settings');

	private async loadConfig() {
		try {
			const v = await this.amuleApi.getConfig();
			if (!v) return;
			this.nick.set(v.nick || '');
			this.tcpPort.set(v.tcpPort || '');
			this.udpPort.set(v.udpPort || '');
			this.maxSources.set(v.maxSources || '');
			this.maxConnections.set(v.maxConnections || '');
			this.maxConnectionsPerFiveSeconds.set(v.maxConnectionsPerFiveSeconds || '');
			this.slotAllocation.set(v.slotAllocation || '');
			this.queueSizePref.set(v.queueSizePref || '');
			this.fileBufferSizePref.set(v.fileBufferSizePref || '');
			this.maxDownload.set(v.maxDownload || '');
			this.maxUpload.set(v.maxUpload || '');
			this.downloadCap.set(v.downloadCap || '');
			this.uploadCap.set(v.uploadCap || '');
			this.incomingDir.set(v.incomingDir || '');
			this.tempDir.set(v.tempDir || '');
			this.netEd2k.set(v.ed2k ?? true);
			this.netKad.set(v.kad ?? true);
			this.autoconnect.set(v.autoconnect ?? true);
			this.reconnect.set(v.reconnect ?? true);
			this.upnp.set(v.upnp ?? false);
			this.obfuscationRequested.set(v.obfuscationRequested ?? true);
			this.obfuscationRequired.set(v.obfuscationRequired ?? false);
			this.smartIdCheck.set(v.smartIdCheck ?? true);
			this.ich.set(v.ich ?? true);
			this.allocateFullFile.set(v.allocateFullFile ?? false);
			this.previewPrio.set(v.previewPrio ?? false);
			this.ipFilterClients.set(v.ipFilterClients ?? true);
			this.ipFilterServers.set(v.ipFilterServers ?? true);
			this.filterLanIps.set(v.filterLanIps ?? true);
			this.paranoidFiltering.set(v.paranoidFiltering ?? true);
			this.ipFilterAutoLoad.set(v.ipFilterAutoLoad ?? true);
			this.ipFilterUrl.set(v.ipFilterUrl || '');
			this.filterLevel.set(v.filterLevel || '127');
			this.ipFilterSystem.set(v.ipFilterSystem ?? false);
			this.sharedDirs.set((v.sharedDirs || []).map((entry) => ({ path: entry.path || '', recursive: !!entry.recursive })));
			this.lockedPorts.set(false);
			this.lockedIncomingDir.set(false);
			this.lockedTempDir.set(false);
			this.lockedSharedDirs.set(false);

			if (v.lockedFields) {
				this.lockedPorts.set(!!v.lockedFields.ports);
				this.lockedIncomingDir.set(!!v.lockedFields.incomingDir);
				this.lockedTempDir.set(!!v.lockedFields.tempDir);
				this.lockedSharedDirs.set(!!v.lockedFields.sharedDirs);
			}
			this.amulePart.markSaved();
		} catch (e) {
			console.error('Failed to load amule config', e);
		}
	}
}
