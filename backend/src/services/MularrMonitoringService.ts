import { __APP_CONFIG__ } from '../app-env';
import { container } from './container/ServiceContainer';
import { AmuledService } from './AmuledService';
import { AppEvents } from './AppEvents';
import { GluetunService, GLUETUN_UNAUTHORIZED } from './GluetunService';
import { TelegramBotService } from './TelegramBotService';
import { LoggerFactory } from './logging/Logger';

export class MularrMonitoringService {
	private readonly logger = LoggerFactory.create(this);
	private readonly checkInterval: number = 10 * 1000; // 10 seconds
	private readonly periodicRestartIntervalHours = __APP_CONFIG__.amule.restartIntervalHours;
	private intervalId: NodeJS.Timeout | null = null;
	private periodicRestartId: NodeJS.Timeout | null = null;
	private gluetunFailures: number = 0;
	private readonly maxGluetunFailures: number = 3;
	/** Set while Gluetun refuses our requests, so that it is notified once and not on every check. */
	private gluetunUnauthorized: boolean = false;

	private readonly amuledService = container.get(AmuledService);
	private readonly gluetunService = container.get(GluetunService);
	private readonly events = container.get(AppEvents);

	private get telegramService(): TelegramBotService | null {
		try {
			return container.get(TelegramBotService);
		} catch {
			return null;
		}
	}

	public start() {
		this.logger.info('Starting Mularr Monitoring Service...');
		this.notify('🚀 Mularr Monitoring Service started');
		this.check();
		this.intervalId = setInterval(() => this.check(), this.checkInterval);
		const periodicRestartInterval = this.periodicRestartIntervalHours * 60 * 60 * 1000;
		if (periodicRestartInterval > 0) {
			this.periodicRestartId = setInterval(() => this.periodicRestart(), periodicRestartInterval);
		}
	}

	public stop() {
		if (this.intervalId) {
			clearInterval(this.intervalId);
			this.intervalId = null;
		}
		if (this.periodicRestartId) {
			clearInterval(this.periodicRestartId);
			this.periodicRestartId = null;
		}
	}

	private async periodicRestart() {
		if (this.amuledService.isRestarting) return;
		const hours = this.periodicRestartIntervalHours;
		this.logger.info(`Performing scheduled ${hours}h aMule daemon restart...`);
		await this.notify(`🔁 Scheduled restart of aMule daemon (every ${hours}h).`);
		await this.amuledService.restartDaemon();
	}

	private async notify(message: string) {
		this.events.emit('system.alert', { message });
		const tg = this.telegramService;
		if (tg) {
			await tg.sendMessage(`<b>[Mularr Monitor]</b>\n${message}`);
		}
	}

	private async check() {
		if (this.amuledService.isRestarting) return;
		try {
			// 1. Check Gluetun if enabled
			if (this.gluetunService.isEnabled) {
				const status = await this.gluetunService.getVpnStatus();
				if (status && status.status === 'running') {
					this.gluetunFailures = 0; // Reset counter
					this.gluetunUnauthorized = false;
					const port = await this.gluetunService.getPortForwarded();
					if (port) {
						// Rewrites amule.conf and restarts the daemon in one serialized cycle when the port changed
						const changed = await this.amuledService.updateCoreConfig(port);
						if (changed) {
							await this.notify(`🔄 Gluetun port changed to ${port}. aMule restarted with the new port.`);
						}
					}
				} else if (status?.status === GLUETUN_UNAUTHORIZED) {
					// Gluetun answered, so the network is up and restarting the container would fix nothing (it would loop):
					// keep aMule running on its current port and report it once. GluetunService logs how to fix it.
					this.gluetunFailures = 0;
					if (!this.gluetunUnauthorized) {
						this.gluetunUnauthorized = true;
						await this.notify(
							'🚨 Gluetun refuses the requests to its control server (401): the VPN status and the forwarded port are not being checked. See "Gluetun" in the README.'
						);
					}
				} else {
					this.gluetunFailures++;
					const statusStr = status ? status.status : 'unreachable';
					this.logger.warn(`⚠️ Gluetun health check failed (${this.gluetunFailures}/${this.maxGluetunFailures}). Status: ${statusStr}`);

					if (this.gluetunFailures >= this.maxGluetunFailures) {
						this.logger.error(`🚨 Gluetun health check failed ${this.maxGluetunFailures} consecutive times. Suicide triggered.`);
						await this.notify(
							`🚨 Gluetun health check failed ${this.maxGluetunFailures} consecutive times (Status: ${statusStr}). Restarting container...`
						);
						// Give a small delay for the notification to be sent
						setTimeout(() => process.exit(1), 2000);
						return; // Stop further checks
					}
				}
			}

			// 2. Check aMule daemon status
			if (!(await this.amuledService.isDaemonRunning())) {
				this.logger.info('⚠️ aMule daemon was not running. Starting aMule daemon...');
				await this.notify('⚠️ aMule daemon was not running. Starting aMule...');
				await this.amuledService.startDaemon();
			}
		} catch (error: any) {
			this.logger.error('Mularr Monitoring Service Error:', error.message);
		}
	}
}
