export interface ServerInfo {
  success: true;
  publicIp: string;
  country: string;
  countryCode: string;
  region?: string;
  city?: string;
  isp?: string;
  timezone?: string;
  isIndianIp: boolean;
  status: "online";
  verifiedAt: string;
}
export class VerificationError extends Error {
  readonly code: 429 | 502 | 504;
  constructor(code: 429 | 502 | 504, readonly retryAfterSeconds?: number) {
    super("Unable to verify server location");
    this.code = code;
  }
}
