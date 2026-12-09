import { component, inject, refBindInput, refBindSelect, signal, type Signal } from 'chispa';
import {
	NAME_TWEAK_APPS,
	NAME_TWEAK_APP_LABELS,
	NAME_TWEAK_KIND_LABELS,
	NameTweaksApiService,
	type NameTweak,
	type NameTweakApp,
	type NameTweakTestResponse,
} from '../../../services/NameTweaksApiService';
import { SEARCH_PROVIDER_IDS, getProviderName } from '../../../services/ProvidersApiService';
import { DialogService } from '../../../services/DialogService';
import { ApiError } from '../../../services/BaseApiService';
import tpl from './NameTweaksManagerDialog.html';
import './NameTweaks.css';

export interface NameTweaksManagerDialogProps {
	/** Owned by the settings block, whose summary follows what is switched here. */
	tweaks: Signal<NameTweak[] | null>;
	scriptsDir: Signal<string>;
	reload: () => Promise<unknown>;
}

/** Dialog of the Release Name Tweaks settings block: every tweak with its switch, and a tester for a file name. */
export const NameTweaksManagerDialog = component<NameTweaksManagerDialogProps>(({ tweaks, scriptsDir, reload }) => {
	const api = inject(NameTweaksApiService);
	const dialogService = inject(DialogService);

	const busy = signal(false);

	// Tester
	const testName = signal('');
	const testApp = signal<string>(NAME_TWEAK_APPS[0]);
	const testQuery = signal('');
	const testProvider = signal<string>(SEARCH_PROVIDER_IDS[0]);
	const testTitle = signal('');
	const testYear = signal('');
	const testResult = signal<NameTweakTestResponse | { error: string } | null>(null);

	/** The list is reloaded even after a failure, so the checkbox goes back to what the backend holds. */
	const toggle = async (tweak: NameTweak, enabled: boolean) => {
		if (busy.get()) return;
		busy.set(true);
		try {
			await api.toggle(tweak.id, enabled);
		} catch (e) {
			await dialogService.alert(e instanceof ApiError ? e.message : 'Failed to change the tweak', 'Error');
		} finally {
			busy.set(false);
		}
		await reload();
	};

	const runTest = async () => {
		if (!testName.get().trim()) {
			testResult.set({ error: 'Type a file name to try' });
			return;
		}
		const year = Number(testYear.get());
		try {
			testResult.set(
				await api.test({
					name: testName.get(),
					app: testApp.get() as NameTweakApp,
					query: testQuery.get().trim() || undefined,
					provider: testProvider.get(),
					title: testTitle.get().trim() || undefined,
					year: Number.isInteger(year) && year > 0 ? year : undefined,
				})
			);
		} catch (e) {
			testResult.set({ error: e instanceof ApiError ? e.message : 'Failed to try the name' });
		}
	};

	return tpl.fragment({
		btnRefresh: { onclick: reload },

		tweaksBody: {
			inner: () => {
				const list = tweaks.get();
				if (!list) return tpl.noTweaksRow({});
				return list.map((tweak) => {
					const enabledCheckbox = {
						checked: tweak.enabled,
						disabled: () => busy.get(),
						onchange: (e: Event) => toggle(tweak, (e.target as HTMLInputElement).checked),
					};
					const kind = NAME_TWEAK_KIND_LABELS[tweak.kind] ?? tweak.kind;
					const scope = tweak.apps.map((app) => NAME_TWEAK_APP_LABELS[app]).join(', ');
					const isScript = tweak.kind === 'script';
					return tpl.tweakRow({
						classes: { 'tweak-disabled': !tweak.enabled },
						nodes: {
							enabledCheckbox,
							tweakName: { inner: tweak.name },
							// What a built-in tweak does; where the file of a custom one is
							tweakDetail: {
								inner: isScript ? `${scriptsDir.get()}/${tweak.name}` : (tweak.description ?? ''),
								classes: { 'tweak-detail-code': isScript },
							},
							mobileInfo: { nodes: { mobKind: { inner: kind }, mobScope: { inner: scope }, mobEnabledCheckbox: enabledCheckbox } },
							kindCol: { inner: kind },
							scopeCol: { inner: scope },
						},
					});
				});
			},
		},

		// ---- Tester ----
		testNameInput: {
			_ref: refBindInput(testName),
			onkeydown: (e: KeyboardEvent) => {
				if (e.key === 'Enter') runTest();
			},
		},
		testAppSelect: {
			_ref: refBindSelect(
				testApp,
				NAME_TWEAK_APPS.map((app) => ({ value: app, label: NAME_TWEAK_APP_LABELS[app] }))
			),
		},
		testQueryInput: { _ref: refBindInput(testQuery) },
		testProviderSelect: {
			_ref: refBindSelect(
				testProvider,
				SEARCH_PROVIDER_IDS.map((id) => ({ value: id, label: getProviderName(id) }))
			),
		},
		testTitleInput: { _ref: refBindInput(testTitle) },
		testYearInput: { _ref: refBindInput(testYear) },
		btnTest: { onclick: runTest },
		testOutput: {
			inner: () => {
				const res = testResult.get();
				if (!res) return '';
				if ('error' in res) return tpl.testMessage({ inner: res.error, style: { color: '#ff4d4d' } });
				if (res.steps.length === 0) return tpl.testMessage({ inner: 'No enabled tweak applies to this request: the name is published as it is.' });
				const steps = res.steps.map((step) =>
					tpl.testStep({
						nodes: {
							testStepTweak: { inner: step.tweakName, title: step.tweakName },
							testStepOutcome: {
								inner: step.error ? `failed: ${step.error}` : step.changed ? `→ ${step.output}` : 'no change',
								style: { color: step.error ? '#ff4d4d' : '', opacity: step.error || step.changed ? '' : '0.6' },
							},
						},
					})
				);
				return [...steps, tpl.testResult({ nodes: { testResultName: { inner: res.result } } })];
			},
		},
	});
});
