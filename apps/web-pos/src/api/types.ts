export type UserRole = 'staff' | 'manager';

export interface Credentials {
  username: string;
  password: string;
}

export interface Session {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  branch_id: number;
  role: UserRole;
}

export interface ClientSession extends Session {
  username: string;
  issued_at_ms: number;
}

export interface Variant {
  variant_id: string;
  name: string;
  size: 'M' | 'L';
  unit_price_vnd: number;
  allows_extra_milk: boolean;
}

export interface MenuResponse {
  items: Variant[];
}

export interface OfflineMenuResponse {
  items: Variant[];
  catalog_token: string;
  issued_at: string;
}

export interface CartItemPayload {
  variant_id: string;
  extra_milk: boolean;
  qty: number;
}

export interface CheckoutCashPayload {
  order_id: string;
  method: 'cash';
  items: CartItemPayload[];
  received_vnd: number;
}

export interface CheckoutQrPayload {
  order_id: string;
  method: 'qr';
  items: CartItemPayload[];
}

export type CheckoutPayload = CheckoutCashPayload | CheckoutQrPayload;

export interface OfflineSalePayload {
  order_id: string;
  method: 'cash';
  items: CartItemPayload[];
  received_vnd: number;
  catalog_token: string;
  sold_at: string;
}

export interface ReceiptLine {
  variant_id: string;
  name: string;
  size: 'M' | 'L';
  extra_milk: boolean;
  qty: number;
  unit_price_vnd: number;
}

export interface Receipt {
  order_id: string;
  method: 'cash' | 'qr';
  status: 'pending' | 'paid';
  total_vnd: number;
  received_vnd: number | null;
  change_vnd: number | null;
  items: ReceiptLine[];
}

export interface SalesReport {
  date: string;
  branch_id: number;
  currency: 'VND';
  paid_orders: number;
  revenue_vnd: number;
}

export interface DailyBreakdown {
  date: string;
  paid_orders: number;
  revenue_vnd: number;
}

export interface WeeklySalesReport {
  start_date: string;
  end_date: string;
  branch_id: number;
  currency: 'VND';
  paid_orders: number;
  revenue_vnd: number;
  days: DailyBreakdown[];
}

export interface StockItem {
  ingredient_id: string;
  name: string;
  unit: 'ml' | 'g';
  opening_qty: number;
  on_hand: number;
}

export interface StockResponse {
  items: StockItem[];
}

export interface ReconciliationItem {
  ingredient_id: string;
  on_hand: number;
  unit: string;
  first_detected_at: string;
}

export interface ReconciliationsResponse {
  items: ReconciliationItem[];
}

export interface StockAdjustmentPayload {
  request_id: string;
  ingredient_id: string;
  counted_qty: number;
  expected_qty: number;
  reason: string;
}

export interface AdjustmentResult {
  request_id: string;
  ingredient_id: string;
  before_qty: number;
  after_qty: number;
}

export type AttendanceAction = 'check_in' | 'check_out';
export type AttendanceSource = 'wifi' | 'manual';

export interface AttendanceEvent {
  shift_id: number;
  action: AttendanceAction;
  actual_time: string;
  recorded_at: string;
  recorded_by: number;
  source: AttendanceSource;
  reason: string | null;
}

export interface ShiftItem {
  shift_id: number;
  user_id: number;
  starts_at: string;
  ends_at: string;
  check_in: string | null;
  check_out: string | null;
  source: AttendanceSource | null;
  events?: AttendanceEvent[];
}

export interface ShiftsResponse {
  items: ShiftItem[];
}

export interface ManualEntryPayload {
  shift_id: number;
  action: AttendanceAction;
  actual_time: string;
  reason: string;
}

export type AiFeature = 'knowledge_assistant' | 'management_assistant';
export type AiStatus =
  | 'answered'
  | 'source_only'
  | 'no_evidence'
  | 'clarification_required'
  | 'unavailable'
  | 'rejected';

export interface AiCitation {
  document_id: string;
  version: string;
  chunk_id: string;
  excerpt: string;
}

export interface AiQuestionPayload {
  feature: AiFeature;
  question: string;
  conversation_id?: string | null;
}

export interface AiAnswer {
  request_id: string;
  status: AiStatus;
  feature: AiFeature;
  answer: string;
  citations: AiCitation[];
  data_as_of: string | null;
  model_version: string | null;
  prompt_version: string | null;
  report?: SalesReport;
}

export interface ApiErrorBody {
  request_id: string;
  status: 'error';
  error: {
    code: string;
    message: string;
  };
}
