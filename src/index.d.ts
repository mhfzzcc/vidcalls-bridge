export type CallType = 'video' | 'audio';
export type SourceType = 'path' | 'url' | 'youtube';
export type PrefixInput = string | string[];

export interface VidCallsBridgeOptions {
  sessionDir?: string;
  binDir?: string;
  mediaDir?: string;
  prefix?: PrefixInput;
  prefixes?: string[];
  inheritStdio?: boolean;
  checkDeps?: boolean;
  allowUnpairedStart?: boolean;
  timeoutMs?: number;
  longTimeoutMs?: number;
}

export interface DepsStatus {
  ffmpeg: boolean;
  yt_dlp: boolean;
}

export interface ActiveCallInfo {
  id?: number;
  target?: string;
  label?: string;
  state?: string;
  call_type?: CallType | string;
  type?: CallType | string;
  uptime_sec?: number;
  [key: string]: unknown;
}

export interface BridgeStatus {
  ok: boolean;
  code:
    | 'READY'
    | 'NOT_PAIRED'
    | 'RECONNECTING'
    | 'ENGINE_OFFLINE'
    | 'ENGINE_TIMEOUT'
    | 'ENGINE_ERROR'
    | 'BINARY_MISSING'
    | 'UNSUPPORTED_PLATFORM'
    | string;
  paired: boolean;
  connected: boolean;
  active_call: boolean;
  jid?: string;
  binary?: string;
  platform?: string;
  arch?: string;
  call?: ActiveCallInfo;
  deps?: DepsStatus;
  message: string;
}

export interface EnsureReadyOptions {
  allowActiveCall?: boolean;
  requireYtDlp?: boolean;
  requireFfmpeg?: boolean;
  prefix?: PrefixInput;
}

export interface EnsureReadyResult {
  ready: boolean;
  status: BridgeStatus;
  text: string | null;
}

export interface ParsedCommand {
  prefix: string;
  cmd: string;
  command: string;
  args: string[];
  text: string;
  raw: string;
}

export interface NoticeDetail {
  binary?: string;
  platform?: string;
  arch?: string;
  deps?: Partial<DepsStatus>;
  path?: string;
  call?: ActiveCallInfo;
  message?: string;
  [key: string]: unknown;
}

export interface ErrorResponse {
  ok: false;
  code: string;
  message?: string;
  formatted?: string;
  status?: BridgeStatus;
  [key: string]: unknown;
}

export interface SearchItem {
  index: number;
  title: string;
  channel: string;
  duration: string;
  url: string;
}

export interface SearchSuccessResponse {
  ok: true;
  query: string;
  items: SearchItem[];
  [key: string]: unknown;
}

export type SearchResponse = SearchSuccessResponse | ErrorResponse;

export interface CallOptions {
  target: string;
  type?: CallType | string;
  path?: string;
  file_path?: string;
  query?: string;
  video_url?: string;
  audio_url?: string;
  title?: string;
  notify?: string;
  prefix?: PrefixInput;
}

export interface CallSuccessResponse {
  ok: true;
  call_id?: number;
  target: string;
  label?: string;
  message?: string;
  title?: string;
  channel?: string;
  duration?: string;
  webpage_url?: string;
  call_type: CallType | string;
  source_type: SourceType | string;
  [key: string]: unknown;
}

export type CallResponse = CallSuccessResponse | ErrorResponse;

export interface HangupSuccessResponse {
  ok: true;
  stopped: boolean;
  [key: string]: unknown;
}

export type HangupResponse = HangupSuccessResponse | ErrorResponse;

export function formatVcNotice(
  code: string,
  detail?: NoticeDetail | null,
  prefix?: PrefixInput
): string;
export function normalizePrefixes(input?: PrefixInput | null): string[];
export function normalizeCallType(input?: string | null): CallType | null;
export function looksLikeLocalPath(input?: string | null): boolean;
export function isHttpUrl(input?: string | null): boolean;
export function isYouTubeUrl(input?: string | null): boolean;
export function parseCommand(
  text: string,
  inputPrefixes?: PrefixInput
): ParsedCommand | null;

export class VidCallsBridge {
  sessionDir: string;
  binDir: string;
  mediaDir: string | null;
  prefixes: string[];
  primaryPrefix: string;
  inheritStdio: boolean;
  checkDeps: boolean;
  allowUnpairedStart: boolean;
  timeoutMs: number;
  longTimeoutMs: number;

  constructor(options?: VidCallsBridgeOptions);
  parseCommand(text: string): ParsedCommand | null;
  start(): Promise<void>;
  stop(): void;
  checkStatus(): Promise<BridgeStatus>;
  status(): Promise<BridgeStatus>;
  ensureReady(options?: EnsureReadyOptions): Promise<EnsureReadyResult>;
  buildMenu(usedPrefix?: PrefixInput): Promise<string>;
  search(query: string, options?: { prefix?: PrefixInput }): Promise<SearchResponse>;
  call(options: CallOptions): Promise<CallResponse>;
  videoCall(options: Omit<CallOptions, 'type'>): Promise<CallResponse>;
  voiceCall(options: Omit<CallOptions, 'type'>): Promise<CallResponse>;
  hangup(options?: { prefix?: PrefixInput }): Promise<HangupResponse>;
}

export default VidCallsBridge;
