import { Request, Response } from 'express';
import { container } from '../services/container/ServiceContainer';
import { SettingsService } from '../services/SettingsService';

export class SettingsController {
	private readonly service = container.get(SettingsService);

	get = (_req: Request, res: Response) => {
		try {
			res.json(this.service.get());
		} catch (e: any) {
			res.status(500).json({ error: e.message });
		}
	};

	update = (req: Request, res: Response) => {
		try {
			res.json(this.service.update(req.body ?? {}));
		} catch (e: any) {
			res.status(400).json({ error: e.message });
		}
	};
}
