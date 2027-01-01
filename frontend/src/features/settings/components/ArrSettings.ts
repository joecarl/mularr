import { component, inject, refBindCheckbox, refBindSelect } from 'chispa';
import { SettingsFormService } from '../../../services/SettingsFormService';
import tpl from './ArrSettings.html';

/** The Sonarr & Radarr block of the settings. Saved with Apply, like the rest of the form. */
export const ArrSettings = component(() => {
	const form = inject(SettingsFormService);
	const disabled = () => !form.settingsLoaded.get();

	return tpl.fragment({
		removedFilesSelect: { disabled, _ref: refBindSelect(form.arrRemovedFiles) },
		releaseNamesSelect: { disabled, _ref: refBindSelect(form.arrReleaseNames) },
		blacklistCancelledIncompleteCheckbox: { disabled, _ref: refBindCheckbox(form.arrBlacklistCancelledIncomplete) },
	});
});
