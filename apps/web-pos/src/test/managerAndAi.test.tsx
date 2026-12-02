import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientSession } from '../api/types';
import { AiAssistantPanel } from '../features/assistant/AiAssistantPanel';
import { ManagerWorkspace } from '../features/manager/ManagerWorkspace';

const MANAGER_SESSION: ClientSession = {
  access_token: 'token-manager-1',
  token_type: 'Bearer',
  expires_in: 28800,
  branch_id: 1,
  role: 'manager',
  username: 'manager',
  issued_at_ms: Date.now(),
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': '22222222-2222-4222-8222-222222222222',
    },
  });
}

describe('Quản lý kho 409 & Trợ lý AI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('khi POST /inventory/adjustments trả 409 stock_changed thì nạp lại số dư và giữ nguyên request_id khi xác nhận lại', async () => {
    const user = userEvent.setup();
    let stockReadCount = 0;
    const sentAdjustments: Array<{ request_id: string; expected_qty: number; counted_qty: number }> = [];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v1/reports/sales')) {
        return jsonResponse({
          date: '2026-12-01',
          branch_id: 1,
          currency: 'VND',
          paid_orders: 3,
          revenue_vnd: 140000,
        });
      }
      if (url.endsWith('/api/v1/inventory/stock')) {
        stockReadCount += 1;
        const coffeeQty = stockReadCount === 1 ? 20 : -20;
        return jsonResponse({
          items: [
            {
              ingredient_id: 'coffee',
              name: 'Cà phê',
              unit: 'g',
              opening_qty: 2000,
              on_hand: coffeeQty,
            },
          ],
        });
      }
      if (url.endsWith('/api/v1/inventory/reconciliations')) {
        return jsonResponse({
          items: stockReadCount > 1
            ? [
                {
                  ingredient_id: 'coffee',
                  on_hand: -20,
                  unit: 'g',
                  first_detected_at: '2026-12-01T10:00:00Z',
                },
              ]
            : [],
        });
      }
      if (url.endsWith('/api/v1/shifts')) {
        return jsonResponse({ items: [] });
      }
      if (url.endsWith('/api/v1/inventory/adjustments') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        sentAdjustments.push(body);
        if (sentAdjustments.length === 1) {
          return jsonResponse(
            {
              request_id: '33333333-3333-4333-8333-333333333333',
              status: 'error',
              error: {
                code: 'stock_changed',
                message: 'Tồn kho đã thay đổi. Vui lòng kiểm lại.',
              },
            },
            409,
          );
        }
        return jsonResponse({
          request_id: body.request_id,
          ingredient_id: body.ingredient_id,
          before_qty: body.expected_qty,
          after_qty: body.counted_qty,
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<ManagerWorkspace session={MANAGER_SESSION} isOnline={true} onAuthExpired={vi.fn()} />);

    await screen.findByText('140.000 đ');
    await user.type(screen.getByLabelText(/Lý do kiểm đếm/i), 'Kiểm kê cuối ca');
    await user.click(screen.getByRole('button', { name: /Xác nhận điều chỉnh kho/i }));

    await screen.findByText(/Tồn kho đã thay đổi/i);
    await user.click(screen.getByRole('button', { name: /Xác nhận điều chỉnh kho/i }));

    await screen.findByText(/Đã ghi phiếu điều chỉnh thành công/i);
    expect(sentAdjustments).toHaveLength(2);
    expect(sentAdjustments[0].expected_qty).toBe(20);
    expect(sentAdjustments[1].expected_qty).toBe(-20);
    expect(sentAdjustments[0].request_id).toBe(sentAdjustments[1].request_id);
  });

  it('hiển thị trạng thái source_only và mở đoạn SOP qua GET /ai/sources', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/ai/query')) {
        return jsonResponse({
          request_id: '44444444-4444-4444-8444-444444444444',
          status: 'source_only',
          feature: 'knowledge_assistant',
          answer: 'Khi POS mất mạng, thu ngân chỉ nhận tiền mặt.',
          citations: [
            {
              document_id: 'pos-offline',
              version: '1.0',
              chunk_id: 'pos-offline:1.0:01',
              excerpt: 'Khi POS mất mạng, thu ngân chỉ nhận tiền mặt.',
            },
          ],
          data_as_of: null,
          model_version: null,
          prompt_version: null,
        });
      }
      if (url.includes('/api/v1/ai/sources?chunk_id=pos-offline%3A1.0%3A01')) {
        return jsonResponse({
          document_id: 'pos-offline',
          version: '1.0',
          chunk_id: 'pos-offline:1.0:01',
          excerpt: 'Nội dung đầy đủ đã duyệt của pos-offline.',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(
      <AiAssistantPanel
        token={MANAGER_SESSION.access_token}
        role="staff"
        isOnline={true}
        onAuthExpired={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Mất mạng lúc bán thì làm gì?' }));
    await screen.findByText(/Nguồn \/ Báo cáo trực tiếp/i);
    await user.click(screen.getByRole('button', { name: /pos-offline:1\.0:01/i }));

    await screen.findByText('Nội dung đầy đủ đã duyệt của pos-offline.');
  });

  it('hiển thị biểu đồ doanh thu 7 ngày qua và gửi câu hỏi doanh thu 7 ngày cho AI', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/api/v1/reports/sales/weekly')) {
        return jsonResponse({
          start_date: '2026-11-25',
          end_date: '2026-12-02',
          branch_id: 1,
          currency: 'VND',
          paid_orders: 15,
          revenue_vnd: 910000,
          days: [
            { date: '2026-11-25', paid_orders: 2, revenue_vnd: 120000 },
            { date: '2026-12-02', paid_orders: 0, revenue_vnd: 0 },
          ],
        });
      }
      if (url.includes('/api/v1/reports/sales')) {
        return jsonResponse({
          date: '2026-12-02',
          branch_id: 1,
          currency: 'VND',
          paid_orders: 0,
          revenue_vnd: 0,
        });
      }
      if (url.endsWith('/api/v1/inventory/stock')) {
        return jsonResponse({ items: [] });
      }
      if (url.endsWith('/api/v1/inventory/reconciliations')) {
        return jsonResponse({ items: [] });
      }
      if (url.endsWith('/api/v1/shifts')) {
        return jsonResponse({ items: [] });
      }
      if (url.endsWith('/api/v1/ai/query') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body));
        expect(payload.feature).toBe('management_assistant');
        expect(payload.question).toContain('7 ngày');
        return jsonResponse({
          request_id: '55555555-5555-4555-8555-555555555555',
          status: 'answered',
          feature: 'management_assistant',
          answer: 'Tổng doanh thu 7 ngày qua là 910.000 đ (15 đơn).',
          citations: [],
          data_as_of: '2026-12-02T03:00:00+07:00',
          model_version: 'rules',
          prompt_version: '1.0',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<ManagerWorkspace session={MANAGER_SESSION} isOnline={true} onAuthExpired={vi.fn()} />);

    await screen.findByText(/Xu hướng doanh thu 7 ngày qua & hôm nay/i);
    await screen.findByText(/Tổng 8 ngày: 15 đơn · 910\.000 đ/i);

    render(
      <AiAssistantPanel
        token={MANAGER_SESSION.access_token}
        role="manager"
        initialFeature="management_assistant"
        isOnline={true}
        onAuthExpired={vi.fn()}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Doanh thu 7 ngày qua bao nhiêu?' }));
    await screen.findByText('Tổng doanh thu 7 ngày qua là 910.000 đ (15 đơn).');
  });
});
