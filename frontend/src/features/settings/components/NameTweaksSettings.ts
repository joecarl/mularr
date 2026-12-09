import { component, inject, signal } from 'chispa';
import { NameTweaksApiService, type NameTweak, type NameTweakKind } from '../../../services/NameTweaksApiService';
import { DialogService } from '../../../services/DialogService';
import { smartLoad } from '../../../utils/scheduling';
import { NameTweaksManagerDialog } from './NameTweaksManagerDialog';
import customTweakDialogTpl from './CustomTweakDialog.html';
import tpl from './NameTweaksSettings.html';
import './NameTweaks.css';

/** "2 of 3 enabled"; a plain "0" when there is no tweak of the kind. */
function countOf(tweaks: NameTweak[] | null, kind: NameTweakKind): string {
	if (!tweaks) return '...';
	const ofKind = tweaks.filter((tweak) => tweak.kind === kind);
	return ofKind.length === 0 ? '0' : `${ofKind.filter((tweak) => tweak.enabled).length} of ${ofKind.length} enabled`;
}

/** The Release Name Tweaks block of the settings: how many tweaks are on, and the way into its two dialogs. */
export const NameTweaksSettings = component(() => {
	const api = inject(NameTweaksApiService);
	const dialogService = inject(DialogService);

	const tweaks = signal<NameTweak[] | null>(null);
	const scriptsDir = signal('');

	const load = smartLoad(async () => {
		const res = await api.list();
		tweaks.set(res.tweaks);
		scriptsDir.set(res.scriptsDir);
	}, 'name-tweaks');
	load();

	return tpl.fragment({
		builtinSummary: { inner: () => countOf(tweaks.get(), 'builtin') },
		customSummary: { inner: () => countOf(tweaks.get(), 'script') },
		manageBtn: {
			onclick: () => {
				// Scripts dropped in the folder since the settings were opened
				load();
				dialogService.open({
					title: 'Release Name Tweaks',
					width: '860px',
					render: () => NameTweaksManagerDialog({ tweaks, scriptsDir, reload: load }),
				});
			},
		},
		addCustomBtn: {
			onclick: () => {
				dialogService.open({
					title: 'Add a Custom Tweak',
					width: '640px',
					render: () => customTweakDialogTpl.fragment({ scriptsDir: { inner: scriptsDir } }),
					onClose: load,
				});
			},
		},
	});
});
