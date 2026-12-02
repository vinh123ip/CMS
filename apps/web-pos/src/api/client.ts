import type {
  AdjustmentResult,
  AiAnswer,
  AiCitation,
  AiQuestionPayload,
  ApiErrorBody,
  AttendanceEvent,
  CheckoutPayload,
  Credentials,
  ManualEntryPayload,
  MenuResponse,
  OfflineMenuResponse,
  OfflineSalePayload,
  Receipt,
  ReconciliationsResponse,
  SalesReport,
  Session,
  ShiftsResponse,
  StockAdjustmentPayload,
  StockResponse,
  WeeklySalesReport,
} from './types';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId: string | null;
  readonly isNetworkError: boolean;

  constructor(opts: {
    status: number;
    code: string;
    message: string;
    requestId?: string | null;
    isNetworkError?: boolean;
  }) {
    super(opts.message);
    this.name = 'ApiClientError';
    this.status = opts.status;
    this.code = opts.code;
    this.requestId = opts.requestId ?? null;
    this.isNetworkError = opts.isNetworkError ?? false;
  }
}

export interface ApiCallResult<T> {
  status: number;
  data: T;
  requestId: string | null;
}

const API_BASE = '/api/v1';

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST';
    token?: string;
    body?: unknown;
    timeoutMs?: number;
  } = {},
): Promise<ApiCallResult<T>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 20000);

  const headers: Record<string, string> = {};
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    clearTimeout(timeout);
    const aborted = err instanceof DOMException && err.name === 'AbortError';
    throw new ApiClientError({
      status: 0,
      code: aborted ? 'request_timeout' : 'network_error',
      message: aborted
        ? 'Yêu cầu tới máy chủ quá thời gian chờ. Có thể mạng bị gián đoạn giữa chừng.'
        : 'Không thể kết nối tới máy chủ CMS. Kiểm tra kết nối mạng hoặc tiến trình Flask.',
      isNetworkError: true,
    });
  } finally {
    clearTimeout(timeout);
  }

  const headerRequestId = response.headers.get('X-Request-ID');
  let parsed: unknown = null;
  try {
    const text = await response.text();
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const errBody = parsed as Partial<ApiErrorBody> | null;
    const code = errBody?.error?.code ?? `http_${response.status}`;
    const message =
      errBody?.error?.message ??
      (response.status === 401
        ? 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.'
        : response.status === 403
          ? 'Tài khoản không có quyền thực hiện thao tác này.'
          : `Máy chủ trả về lỗi HTTP ${response.status}.`);
    throw new ApiClientError({
      status: response.status,
      code,
      message,
      requestId: errBody?.request_id ?? headerRequestId,
      isNetworkError: false,
    });
  }

  return {
    status: response.status,
    data: parsed as T,
    requestId: headerRequestId,
  };
}

export const cmsApi = {
  login(credentials: Credentials) {
    return requestJson<Session>('/auth/login', {
      method: 'POST',
      body: credentials,
    });
  },

  getMenu(token: string) {
    return requestJson<MenuResponse>('/menu', { token });
  },

  getOfflineMenu(token: string) {
    return requestJson<OfflineMenuResponse>('/menu/offline', { token });
  },

  checkout(token: string, payload: CheckoutPayload) {
    return requestJson<Receipt>('/orders', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  getOrder(token: string, orderId: string) {
    return requestJson<Receipt>(`/orders/${orderId}`, { token });
  },

  syncOfflineOrder(token: string, payload: OfflineSalePayload) {
    return requestJson<Receipt>('/sync/orders', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  getDailySales(token: string, date?: string) {
    const query = date ? `?date=${encodeURIComponent(date)}` : '';
    return requestJson<SalesReport>(`/reports/sales${query}`, { token });
  },

  getWeeklySales(token: string, endDate?: string, days = 7) {
    const params = new URLSearchParams({ days: String(days) });
    if (endDate) params.set('end_date', endDate);
    return requestJson<WeeklySalesReport>(`/reports/sales/weekly?${params.toString()}`, {
      token,
    });
  },

  getStock(token: string) {
    return requestJson<StockResponse>('/inventory/stock', { token });
  },

  getReconciliations(token: string) {
    return requestJson<ReconciliationsResponse>('/inventory/reconciliations', { token });
  },

  adjustStock(token: string, payload: StockAdjustmentPayload) {
    return requestJson<AdjustmentResult>('/inventory/adjustments', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  getTodayShifts(token: string) {
    return requestJson<ShiftsResponse>('/shifts/today', { token });
  },

  getAllShifts(token: string) {
    return requestJson<ShiftsResponse>('/shifts', { token });
  },

  createManualAttendance(token: string, payload: ManualEntryPayload) {
    return requestJson<AttendanceEvent>('/attendance/manual', {
      method: 'POST',
      token,
      body: payload,
    });
  },

  askAi(token: string, payload: AiQuestionPayload) {
    return requestJson<AiAnswer>('/ai/query', {
      method: 'POST',
      token,
      body: payload,
      timeoutMs: 30000,
    });
  },

  openAiSource(token: string, chunkId: string) {
    return requestJson<AiCitation>(
      `/ai/sources?chunk_id=${encodeURIComponent(chunkId)}`,
      { token },
    );
  },
};
