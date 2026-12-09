import { Router } from 'express';
import { NameTweaksController } from '../controllers/NameTweaksController';

export const nameTweaksRoutes = () => {
	const router = Router();
	const controller = new NameTweaksController();

	router.get('/', controller.list);
	router.post('/test', controller.test);
	router.patch('/:id/toggle', controller.toggle);

	return router;
};
