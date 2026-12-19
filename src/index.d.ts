export interface VidCallsClientOptions {
  baseUrl: string;
  apiKey?: string;
  sessionId?: string;
  sessionToken?: string;
  onSessionToken?: (token: string, sessionId: string) => void;
  prefix?: string;
  timeoutMs?: number;
  longTimeoutMs?: number;
}

export interface ServerSlotInfo {
  active_calls: number;
  max_calls: number;
}

export interface DepsInfo {
  ffmpeg: boolean;
  yt_dlp: boolean;
}

export interface QuotaInfo {
  tier: 'free' | 'key';
  unlimited: boolean;
  limit?: number;
  remaining?: number;
  window?: string;
  retry_after_sec?: number;
}

export interface ActiveCallInfo {
  id: number;
  target: string;
  label: string;
  state: string;
  uptime_sec: number;
}

export interface BaseResponse {
  ok: boolean;
  code?: string;
  message?: string;
  formatted?: string;
}

export interface StatusResponse extends BaseResponse {
  paired?: boolean;
  connected?: boolean;
  jid?: string;
  pairing_code?: string;
  active_call?: boolean;
  call?: ActiveCallInfo;
  server?: ServerSlotInfo;
  deps?: DepsInfo;
  quota?: QuotaInfo;
}

export interface PairResponse extends BaseResponse {
  session?: string;
  session_token?: string;
  pairing_code?: string;
}

export interface SearchItem {
  index: number;
  title: string;
  channel: string;
  duration: string;
  url: string;
}

export interface SearchResponse extends BaseResponse {
  query?: string;
  items?: SearchItem[];
}

export interface CallPayload {
  target: string;
  query?: string;
  video_url?: string;
  title?: string;
  notify?: string;
}

export interface CallResponse extends BaseResponse {
  call_id?: number;
  target?: string;
  label?: string;
  title?: string;
  channel?: string;
  duration?: string;
  webpage_url?: string;
  quota?: QuotaInfo;
  status?: StatusResponse;
}

export interface HangupResponse extends BaseResponse {
  stopped?: boolean;
  status?: StatusResponse;
}

export interface EnsureReadyResult {
  ready: boolean;
  status: StatusResponse;
  text: string | null;
}

export function formatVcNotice(
  code?: string,
  detail?: Record<string, any> | null,
  prefix?: string
): string;

export class VidCallsClient {
  baseUrl: string;
  apiKey: string;
  sessionId: string;
  sessionToken: string;
  prefix: string;
  timeoutMs: number;
  longTimeoutMs: number;

  constructor(options: VidCallsClientOptions);
  getSessionToken(): string;
  setSessionToken(token: string): void;
  checkStatus(): Promise<StatusResponse>;
  ensureReady(options?: { allowActiveCall?: boolean }): Promise<EnsureReadyResult>;
  buildMenu(): Promise<string>;
  requestPairing(phone: string): Promise<PairResponse>;
  search(query: string): Promise<SearchResponse>;
  call(payload: CallPayload): Promise<CallResponse>;
  hangup(): Promise<HangupResponse>;
  logout(): Promise<BaseResponse>;
}
