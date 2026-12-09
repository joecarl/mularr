import { component, inject, signal, refBindSelect } from 'chispa';
import { SettingsApiService, type ArrRemovedFilesMode } from '../../../services/SettingsApiService';
import { DialogService } from '../../../services/DialogService';
import { smartLoad } from '../../../utils/scheduling';
import tpl from './ArrSettings.html';

/** The Sonarr & Radarr block of the settings. Saved on change. */
export const ArrSettings = component(() => {
	const api = inject(SettingsApiService);
	const dialogService = inject(DialogService);

	const removedFiles = signal<ArrRemovedFilesMode>('delete');
	const loaded = signal(false);
	let saved: ArrRemovedFilesMode = 'delete';

	const load = smartLoad(async () => {
		saved = (await api.get()).arrRemovedFiles;
		removedFiles.set(saved);
		loaded.set(true);
	}, 'settings');
	load();

	const save = async (value: ArrRemovedFilesMode) => {
		try {
			saved = (await api.update({ arrRemovedFiles: value })).arrRemovedFiles;
			removedFiles.set(saved);
		} catch (e: any) {
			// Before the alert, which never resolves if closed with ×
			removedFiles.set(saved);
			await dialogService.alert(e.message, 'Error');
		}
	};

	return tpl.fragment({
		removedFilesSelect: {
			disabled: () => !loaded.get(),
			_ref: refBindSelect(removedFiles),
			// e.target.value: the signal is still unchanged here
			onchange: (e: any) => {
				save(e.target.value);
			},
		},
	});
});
