import { Router } from 'express';
import { SettingsController } from '../controllers/SettingsController';

export const settingsRoutes = () => {
	const router = Router();
	const controller = new SettingsController();

	router.get('/', controller.get);
	router.patch('/', controller.update);

	return router;
};
