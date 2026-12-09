import axios from 'axios';
import { __APP_CONFIG__ } from '../app-env';
import { LoggerFactory } from './logging/Logger';

/** `status` getVpnStatus reports when Gluetun answers but refuses the request: it is reachable, its auth config is the problem. */
export const GLUETUN_UNAUTHORIZED = 'unauthorized';

export class GluetunService {
	private readonly logger = LoggerFactory.create(this);
	private readonly apiBase = __APP_CONFIG__.gluetun.api;
	/** Credentials for a Gluetun role with `apikey` auth; none when GLUETUN_API_KEY is unset, which is what a role with `none` auth takes. */
	private readonly headers = __APP_CONFIG__.gluetun.apiKey ? { 'X-API-Key': __APP_CONFIG__.gluetun.apiKey } : undefined;
	/** Routes Gluetun has refused, so that the monitoring loop logs each one once, and again only after it has worked in between. */
	private readonly refusedRoutes = new Set<string>();

	public get isEnabled(): boolean {
		return __APP_CONFIG__.gluetun.enabled;
	}

	public async getPublicIp(): Promise<string | null> {
		try {
			const res = await this.get('/publicip/ip');
			return res.data?.public_ip || res.data?.ip || (typeof res.data === 'string' ? res.data : null);
		} catch (error) {
			// console.error('Error fetching public IP from Gluetun:', error);
			return null;
		}
	}

	public async getVpnStatus(): Promise<any> {
		try {
			const res = await this.get('/vpn/status', 5000);
			return res.data;
		} catch (error) {
			// console.error('Error fetching VPN status from Gluetun:', error);
			return this.isUnauthorized(error) ? { status: GLUETUN_UNAUTHORIZED } : null;
		}
	}

	public async getPortForwarded(): Promise<number | null> {
		try {
			const res = await this.get('/portforward', 5000);

			// GLUETUN_PORT_INDEX picks one entry of the "ports" array Gluetun returns when it forwards several ports
			const portIndex = __APP_CONFIG__.gluetun.portIndex;
			if (portIndex !== undefined) {
				const ports = res.data?.ports;
				return Array.isArray(ports) && ports[portIndex] != null ? ports[portIndex] : null;
			}

			// Default behavior: use the single forwarded port
			return res.data?.port || null;
		} catch (error) {
			return null;
		}
	}

	/** GET on the control server with the configured credentials. A refusal is logged here, as the callers only see "no data". */
	private async get(route: string, timeout?: number) {
		try {
			const res = await axios.get(`${this.apiBase}${route}`, { headers: this.headers, timeout });
			this.refusedRoutes.delete(route);
			return res;
		} catch (error) {
			if (this.isUnauthorized(error) && !this.refusedRoutes.has(route)) {
				this.refusedRoutes.add(route);
				// As Gluetun's auth config names it, e.g. "GET /v1/vpn/status"
				const gluetunRoute = `GET ${new URL(`${this.apiBase}${route}`).pathname}`;
				this.logger.error(
					this.headers
						? `Gluetun refused ${gluetunRoute} (401): GLUETUN_API_KEY is not the API key of a role of its auth config that lists "${gluetunRoute}". See "Gluetun" in the README.`
						: `Gluetun refused ${gluetunRoute} (401): no role of its auth config allows "${gluetunRoute}" without credentials. Add a role for it, or set GLUETUN_API_KEY if the role uses an API key. See "Gluetun" in the README.`
				);
			}
			throw error;
		}
	}

	private isUnauthorized(error: unknown): boolean {
		return axios.isAxiosError(error) && error.response?.status === 401;
	}
}
