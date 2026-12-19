export type CallType = 'video' | 'audio';
export type SourceType = 'path' | 'url' | 'youtube';
export type PrefixInput = string | string[];
export type PairingStatusType = 'idle' | 'requesting' | 'waiting' | 'paired' | 'failed';
export type PairingMode = 'auto' | 'manual';

export interface PairedEvent {
  phone: string;
  jid: string;
}

export interface PairFailedEvent {
  phone: string;
  reason: string;
  message: string;
}

export interface PairingState {
  state: PairingStatusType;
  phone: string | null;
  code: string | null;
  mode: PairingMode;
  pairedAt: number | null;
  expiresAt: number | null;
  message: string;
}

export interface VidCallsBridgeOptions {
  sessionDir?: string;
  binDir?: string;
  mediaDir?: string;
  prefix?: PrefixInput;
  prefixes?: string[];
  inheritStdio?: boolean;
  pairLog?: boolean;
  autoCheckPair?: boolean;
  checkDeps?: boolean;
  allowUnpairedStart?: boolean;
  strictStart?: boolean;
  timeoutMs?: number;
  longTimeoutMs?: number;
  startTimeoutMs?: number;
  pairTimeoutMs?: number;
  pairFallbackMs?: number;
  pairWaitTimeoutMs?: number;
  onPaired?: (info: PairedEvent) => void;
  onPairFailed?: (info: PairFailedEvent) => void;
}

export interface PairOptions {
  phone?: string;
  number?: string;
  target?: string;
  reset?: boolean;
  mode?: PairingMode;
  autoCheck?: boolean;
  prefix?: PrefixInput;
  pairTimeoutMs?: number;
  pairFallbackMs?: number;
  pairWaitTimeoutMs?: number;
  onPaired?: (info: PairedEvent) => void;
  onPairFailed?: (info: PairFailedEvent) => void;
}

export interface CheckStatusOptions {
  probePair?: boolean;
}

export interface ConfirmPairOptions {
  force?: boolean;
  prefix?: PrefixInput;
  silentCallback?: boolean;
  timeoutMs?: number;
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
    | 'PAIRING_PENDING'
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
  pairing?: PairingState;
  deps?: DepsStatus;
  start_error?: string;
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
  pairing?: PairingState;
  message?: string;
  [key: string]: unknown;
}

export interface ErrorResponse {
  ok: false;
  code: string;
  reason?: string;
  phone?: string;
  paired?: boolean;
  connected?: boolean;
  reachable?: boolean;
  pairing?: PairingState;
  message?: string;
  formatted?: string;
  log_tail?: string[];
  status?: BridgeStatus;
  [key: string]: unknown;
}

export interface PairSuccessWaitingResponse {
  ok: true;
  state: 'WAITING_CONFIRM';
  mode: PairingMode;
  phone: string;
  code: string;
  pairing_code: string;
  expires_in_sec: number;
  message: string;
  formatted: string;
}

export interface PairSuccessPairedResponse {
  ok: true;
  state: 'PAIRED';
  mode: PairingMode;
  phone: string;
  jid?: string;
  message: string;
  formatted: string;
}

export type PairResponse =
  | PairSuccessWaitingResponse
  | PairSuccessPairedResponse
  | ErrorResponse;

export interface ConfirmPairSuccessResponse {
  ok: true;
  state: 'PAIRED';
  paired: true;
  connected: boolean;
  source: 'pair_probe' | 'force_restart' | 'engine_status';
  phone: string;
  jid?: string;
  status?: BridgeStatus;
  message: string;
  formatted: string;
}

export type ConfirmPairResponse = ConfirmPairSuccessResponse | ErrorResponse;

export interface CancelPairResponse {
  ok: true;
  cancelled: boolean;
  message: string;
}

export interface UnpairResponse {
  ok: true;
  unpaired: boolean;
  message: string;
  formatted: string;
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
export function normalizePhone(raw?: string | null): string;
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
  pairLog: boolean;
  autoCheckPair: boolean;
  checkDeps: boolean;
  allowUnpairedStart: boolean;
  strictStart: boolean;
  timeoutMs: number;
  longTimeoutMs: number;
  startTimeoutMs: number;
  pairTimeoutMs: number;
  pairFallbackMs: number;
  pairWaitTimeoutMs: number;
  onPaired: ((info: PairedEvent) => void) | null;
  onPairFailed: ((info: PairFailedEvent) => void) | null;

  constructor(options?: VidCallsBridgeOptions);
  parseCommand(text: string): ParsedCommand | null;
  getPairingState(): PairingState;
  start(): Promise<void>;
  stop(): void;
  pair(
    targetPhoneOrOpts: string | PairOptions,
    options?: PairOptions
  ): Promise<PairResponse>;
  requestPairingCode(
    targetPhoneOrOpts: string | PairOptions,
    options?: PairOptions
  ): Promise<PairResponse>;
  confirmPair(options?: ConfirmPairOptions): Promise<ConfirmPairResponse>;
  checkPair(options?: ConfirmPairOptions): Promise<ConfirmPairResponse>;
  cancelPair(): Promise<CancelPairResponse>;
  unpair(): Promise<UnpairResponse>;
  resetSession(): Promise<UnpairResponse>;
  checkStatus(options?: CheckStatusOptions): Promise<BridgeStatus>;
  status(options?: CheckStatusOptions): Promise<BridgeStatus>;
  ensureReady(options?: EnsureReadyOptions): Promise<EnsureReadyResult>;
  buildMenu(usedPrefix?: PrefixInput): Promise<string>;
  search(query: string, options?: { prefix?: PrefixInput }): Promise<SearchResponse>;
  call(options: CallOptions): Promise<CallResponse>;
  videoCall(options: Omit<CallOptions, 'type'>): Promise<CallResponse>;
  voiceCall(options: Omit<CallOptions, 'type'>): Promise<CallResponse>;
  hangup(options?: { prefix?: PrefixInput }): Promise<HangupResponse>;
}

export default VidCallsBridge;
