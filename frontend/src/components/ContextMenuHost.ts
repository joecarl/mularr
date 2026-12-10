import { component } from 'chispa';
import tpl from './ContextMenuHost.html';
import '../styles/ui-context-menu.css';

export interface ContextMenuAction {
	label: string;
	icon?: string;
	disabled?: boolean;
	/** Radio/check state: when set, a ✔ (or a blank of the same width) takes the place of the icon. */
	checked?: boolean;
	onClick: () => void;
}

export interface ContextMenuSubmenu {
	label: string;
	icon?: string;
	disabled?: boolean;
	/** Items shown beside this one while it is hovered (tapped on touch screens). */
	submenu: ContextMenuItem[];
}

export interface ContextMenuSeparator {
	separator: true;
}

export type ContextMenuItem = ContextMenuSeparator | ContextMenuAction | ContextMenuSubmenu;

function isSeparator(item: ContextMenuItem): item is ContextMenuSeparator {
	return 'separator' in item;
}

function isSubmenu(item: ContextMenuItem): item is ContextMenuSubmenu {
	return 'submenu' in item;
}

/** Drops leading, trailing and repeated separators, left behind by items a caller left out. */
function tidySeparators(list: ContextMenuItem[]): ContextMenuItem[] {
	const out: ContextMenuItem[] = [];
	for (const item of list) {
		if (isSeparator(item) && (out.length === 0 || isSeparator(out[out.length - 1]))) continue;
		out.push(item);
	}
	if (out.length > 0 && isSeparator(out[out.length - 1])) out.pop();
	return out;
}

/** Opens the submenu on the other side, or higher up, when it would leave the viewport. */
function fitSubmenu(parent: HTMLElement) {
	const submenu = parent.querySelector<HTMLElement>(':scope > .ctx-submenu');
	if (!submenu) return;
	submenu.classList.remove('ctx-submenu-left');
	submenu.style.top = '';
	const rect = submenu.getBoundingClientRect();
	if (rect.right > window.innerWidth) submenu.classList.add('ctx-submenu-left');
	if (rect.bottom > window.innerHeight) submenu.style.top = `${submenu.offsetTop - (rect.bottom - window.innerHeight) - 4}px`;
}

export interface IContextMenuProps {
	x: number;
	y: number;
	items: ContextMenuItem[];
	onClose: () => void;
}

export const ContextMenuHost = component<IContextMenuProps>(({ x, y, items, onClose }) => {
	const buildItems = (list: ContextMenuItem[]): (Node | DocumentFragment)[] =>
		tidySeparators(list).map((item) => {
			if (isSeparator(item)) {
				return tpl.menuSeparator({});
			}
			const checked = isSubmenu(item) ? undefined : item.checked;
			const icon = checked === undefined ? (item.icon ?? '') : checked ? '✔' : '';
			const common = {
				menuItemIcon: {
					inner: icon,
					style: { display: icon || checked !== undefined ? '' : 'none' },
				},
				menuItemLabel: {
					inner: item.label,
				},
			};

			if (isSubmenu(item)) {
				return tpl.menuItem({
					classes: {
						'ctx-menu-item-disabled': () => !!item.disabled,
						'ctx-menu-item-has-submenu': () => !item.disabled,
					},
					// Clicking the parent only opens it (touch screens): the menu stays up
					onclick: (e) => e.stopPropagation(),
					onmouseenter: !item.disabled ? (e) => fitSubmenu(e.currentTarget as HTMLElement) : undefined,
					nodes: {
						...common,
						menuItemArrow: {},
						submenu: item.disabled ? null : { inner: buildItems(item.submenu) },
					},
				});
			}

			return tpl.menuItem({
				classes: { 'ctx-menu-item-disabled': () => !!item.disabled },
				onclick: !item.disabled
					? (e) => {
							e.stopPropagation();
							item.onClick();
							onClose();
						}
					: undefined,
				nodes: {
					...common,
					menuItemArrow: null,
					submenu: null,
				},
			});
		});

	// Adjust position so menu stays within viewport
	const itemCount = items.filter((a) => !isSeparator(a)).length;
	const adjustedX = Math.min(x, window.innerWidth - 180);
	const adjustedY = Math.min(y, window.innerHeight - itemCount * 34 - 10);

	return tpl.fragment({
		overlay: {
			onclick: (e) => {
				if ((e.target as HTMLElement).closest('.ctx-menu') === null) {
					onClose();
				}
			},
			oncontextmenu: (e) => {
				e.preventDefault();
				onClose();
				// After the overlay is removed from DOM, re-dispatch to the element below
				const below = document.elementFromPoint(e.clientX, e.clientY);
				if (below) {
					below.dispatchEvent(
						new MouseEvent('contextmenu', {
							bubbles: true,
							cancelable: true,
							clientX: e.clientX,
							clientY: e.clientY,
							screenX: e.screenX,
							screenY: e.screenY,
						})
					);
				}
			},
		},
		container: {
			style: {
				left: `${adjustedX}px`,
				top: `${adjustedY}px`,
			},
		},
		menu: {
			inner: buildItems(items),
		},
	});
});
