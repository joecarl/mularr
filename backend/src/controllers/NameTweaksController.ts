import { Request, Response } from 'express';
import { container } from '../services/container/ServiceContainer';
import { NameTweakService } from '../services/nametweaks/NameTweakService';

/** Web UI endpoints of the name tweaks: how release names are rewritten for Sonarr/Radarr (see NameTweakService). */
export class NameTweaksController {
	private readonly service = container.get(NameTweakService);

	list = (_req: Request, res: Response) => {
		try {
			res.json(this.service.list());
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	toggle = (req: Request, res: Response) => {
		try {
			this.service.toggleTweak(req.params.id as string, req.body?.enabled === true);
			res.json({ success: true });
		} catch (e: any) {
			res.status(400).json({ error: e.message });
		}
	};

	test = (req: Request, res: Response) => {
		try {
			res.json(this.service.test(req.body));
		} catch (e: any) {
			res.status(400).json({ error: e.message });
		}
	};
}
