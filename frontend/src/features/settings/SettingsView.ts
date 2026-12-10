import { inject, component, signal, effect, refBindCheckbox, refBindInput, refBindSelect } from 'chispa';
import { AmuleApiService } from '../../services/AmuleApiService';
import { SettingsFormService } from '../../services/SettingsFormService';
import { LocalPrefsService } from '../../services/LocalPrefsService';
import { DialogService } from '../../services/DialogService';
import { ChangelogService } from '../../services/ChangelogService';
import { StarBanner } from '../../components/StarBanner';
import { smartLoad } from '../../utils/scheduling';
import { SharedDirsSettings } from './components/SharedDirsSettings';
import { BlacklistSettings } from './components/BlacklistSettings';
import { NameTweaksSettings } from './components/NameTweaksSettings';
import { ArrSettings } from './components/ArrSettings';
import tpl from './SettingsView.html';
import './SettingsView.css';

export const SettingsView = component(() => {
	const apiService = inject(AmuleApiService);
	const form = inject(SettingsFormService);
	const prefs = inject(LocalPrefsService);
	const dialogService = inject(DialogService);
	const changelogService = inject(ChangelogService);

	const theme = signal(prefs.getTheme());

	effect(() => {
		const t = theme.get();
		document.documentElement.setAttribute('data-theme', t);
		prefs.setTheme(t);
	});

	const interval = signal(prefs.get('ui.refreshInterval', 2000));
	const detailedTransferProgress = signal(prefs.get('ui.transfers.useDetailedProgress', true));

	effect(() => {
		prefs.set('ui.refreshInterval', interval.get());
	});

	effect(() => {
		prefs.set('ui.transfers.useDetailedProgress', detailedTransferProgress.get());
	});

	const showChangelogOnStartup = signal(changelogService.getShowOnStartup());
	effect(() => {
		changelogService.setShowOnStartup(showChangelogOnStartup.get());
	});

	const restartingDaemon = signal(false);
	const showSplash = signal(true);
	const startMinimized = signal(false);

	const amuleVersion = signal('');
	const loadAmuleVersion = smartLoad(async () => {
		const info = await apiService.getInfo();
		amuleVersion.set(info.version || '');
	}, 'amule-info');
	loadAmuleVersion();

	// The form outlives the view: load it again, dropping what was left unapplied
	form.load();

	// Apply and Cancel have nothing to do without changes
	const buttonsDisabled = () => form.applying.get() || !form.changed.get();

	const handleNostalgiaClick = (e: MouseEvent) => {
		e.preventDefault();
		dialogService.alert('This is just a nostalgic setting and has no effect on the daemon.', 'Nostalgia Filter');
	};

	return tpl.fragment({
		themeSelect: { _ref: refBindSelect(theme) },
		intervalInput: { _ref: refBindInput(interval) },
		detailedTransferProgress: { _ref: refBindCheckbox(detailedTransferProgress) },
		showChangelogOnStartup: { _ref: refBindCheckbox(showChangelogOnStartup) },
		starBanner: { inner: StarBanner() },
		nick: { _ref: refBindInput(form.nick) },
		tcpPort: {
			disabled: form.lockedPorts,
			_ref: refBindInput(form.tcpPort),
		},
		udpPort: {
			disabled: form.lockedPorts,
			_ref: refBindInput(form.udpPort),
		},
		maxSources: { _ref: refBindInput(form.maxSources) },
		maxConnections: { _ref: refBindInput(form.maxConnections) },
		maxConnectionsPerFiveSeconds: { _ref: refBindInput(form.maxConnectionsPerFiveSeconds) },
		slotAllocation: { _ref: refBindInput(form.slotAllocation) },
		queueSizePref: { _ref: refBindInput(form.queueSizePref) },
		fileBufferSizePref: { _ref: refBindInput(form.fileBufferSizePref) },
		maxDownload: { _ref: refBindInput(form.maxDownload) },
		maxUpload: { _ref: refBindInput(form.maxUpload) },
		downloadCap: { _ref: refBindInput(form.downloadCap) },
		uploadCap: { _ref: refBindInput(form.uploadCap) },
		incomingDir: {
			disabled: form.lockedIncomingDir,
			_ref: refBindInput(form.incomingDir),
		},
		tempDir: {
			disabled: form.lockedTempDir,
			_ref: refBindInput(form.tempDir),
		},
		netEd2k: { _ref: refBindCheckbox(form.netEd2k) },
		netKad: { _ref: refBindCheckbox(form.netKad) },
		autoconnect: { _ref: refBindCheckbox(form.autoconnect) },
		reconnect: { _ref: refBindCheckbox(form.reconnect) },
		upnp: { _ref: refBindCheckbox(form.upnp) },
		obfuscationRequested: { _ref: refBindCheckbox(form.obfuscationRequested) },
		obfuscationRequired: { _ref: refBindCheckbox(form.obfuscationRequired) },
		smartIdCheck: { _ref: refBindCheckbox(form.smartIdCheck) },
		ich: { _ref: refBindCheckbox(form.ich) },
		allocateFullFile: { _ref: refBindCheckbox(form.allocateFullFile) },
		previewPrio: { _ref: refBindCheckbox(form.previewPrio) },
		ipFilterClients: { _ref: refBindCheckbox(form.ipFilterClients) },
		ipFilterServers: { _ref: refBindCheckbox(form.ipFilterServers) },
		filterLanIps: { _ref: refBindCheckbox(form.filterLanIps) },
		paranoidFiltering: { _ref: refBindCheckbox(form.paranoidFiltering) },
		ipFilterAutoLoad: { _ref: refBindCheckbox(form.ipFilterAutoLoad) },
		ipFilterUrl: { _ref: refBindInput(form.ipFilterUrl) },
		filterLevel: { _ref: refBindInput(form.filterLevel) },
		ipFilterSystem: { _ref: refBindCheckbox(form.ipFilterSystem) },
		showSplash: {
			onclick: handleNostalgiaClick,
			_ref: refBindCheckbox(showSplash),
		},
		startMinimized: {
			onclick: handleNostalgiaClick,
			_ref: refBindCheckbox(startMinimized),
		},
		amuleVersionLabel: {
			inner: () => (amuleVersion.get() ? `aMule v${amuleVersion.get()}` : ''),
		},
		restartDaemonBtn: {
			disabled: restartingDaemon,
			onclick: async () => {
				restartingDaemon.set(true);
				try {
					await apiService.restartDaemon();
				} catch (e) {
					console.error('Failed to restart daemon', e);
				} finally {
					restartingDaemon.set(false);
				}
			},
		},
		applyBtn: { disabled: buttonsDisabled, onclick: () => form.apply() },
		cancelBtn: { disabled: buttonsDisabled, onclick: () => form.load() },
		lockedPortsInfo: {
			style: {
				display: () => (form.lockedPorts.get() ? '' : 'none'),
			},
		},
		lockedIncomingInfo: {
			style: {
				display: () => (form.lockedIncomingDir.get() ? '' : 'none'),
			},
		},
		lockedTempInfo: {
			style: {
				display: () => (form.lockedTempDir.get() ? '' : 'none'),
			},
		},
		sharedDirsSection: SharedDirsSettings(),
		blacklistSection: BlacklistSettings(),
		nameTweaksSection: NameTweaksSettings(),
		arrSection: ArrSettings(),
	});
});
