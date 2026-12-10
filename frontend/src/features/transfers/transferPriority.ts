import type { MediaTransfer } from '../../services/MediaApiService';

/** aMule download priorities that can be set (PR_* in aMule's Constants.h). AUTO lets aMule pick the level from the source count. */
export const TRANSFER_PRIORITY = { LOW: 0, NORMAL: 1, HIGH: 2, AUTO: 5 } as const;

export type TransferPriority = (typeof TRANSFER_PRIORITY)[keyof typeof TRANSFER_PRIORITY];

export const TRANSFER_PRIORITY_OPTIONS: { value: TransferPriority; label: string }[] = [
	{ value: TRANSFER_PRIORITY.LOW, label: 'Low' },
	{ value: TRANSFER_PRIORITY.NORMAL, label: 'Normal' },
	{ value: TRANSFER_PRIORITY.HIGH, label: 'High' },
	{ value: TRANSFER_PRIORITY.AUTO, label: 'Auto' },
];

const LEVEL_LABELS: Record<number, string> = { 0: 'Low', 1: 'Normal', 2: 'High', 3: 'Very High' };

/** Whether the transfer's priority can be changed: aMule downloads still in progress (Hispashare releases included). */
export function hasSettablePriority(t: MediaTransfer): boolean {
	return t.provider === 'amule' && !t.isCompleted;
}

/** The daemon reports an automatic priority as the level it currently picked plus 10. */
function decodePriority(raw: number): { level: number; auto: boolean } {
	return raw >= 10 ? { level: raw - 10, auto: true } : { level: raw, auto: false };
}

/** Which of TRANSFER_PRIORITY_OPTIONS the download is set to: AUTO when aMule picks the level, the level otherwise. */
export function priorityOption(t: MediaTransfer): number {
	const { level, auto } = decodePriority(t.priority ?? 0);
	return auto ? TRANSFER_PRIORITY.AUTO : level;
}

/** "High", or "Auto (High)" when aMule picks it; "-" for providers without a priority. */
export function formatPriority(t: MediaTransfer): string {
	if (t.provider !== 'amule') return '-';
	const { level, auto } = decodePriority(t.priority ?? 0);
	const label = LEVEL_LABELS[level] ?? String(level);
	return auto ? `Auto (${label})` : label;
}
