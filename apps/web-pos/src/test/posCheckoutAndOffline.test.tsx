import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientSession, OfflineMenuResponse, Receipt, Variant } from '../api/types';
import { listOutboxForOwner, makeOwnerKey, saveOfflineCatalog } from '../features/offline/db';
import { syncOutboxForSession } from '../features/offline/syncEngine';
import { PosWorkspace } from '../features/pos/PosWorkspace';

const MENU_VARIANTS: Variant[] = [
  {
    variant_id: 'ca-phe-sua-m',
    name: 'Cà phê sữa',
    size: 'M',
    unit_price_vnd: 30000,
    allows_extra_milk: true,
  },
  {
    variant_id: 'ca-phe-sua-l',
    name: 'Cà phê sữa',
    size: 'L',
    unit_price_vnd: 35000,
    allows_extra_milk: true,
  },
];

const STAFF_SESSION: ClientSession = {
  access_token: 'token-staff-1',
  token_type: 'Bearer',
  expires_in: 28800,
  branch_id: 1,
  role: 'staff',
  username: 'staff',
  issued_at_ms: Date.now(),
};

const OTHER_STAFF_SESSION: ClientSession = {
  access_token: 'token-staff-2',
  token_type: 'Bearer',
  expires_in: 28800,
  branch_id: 1,
  role: 'staff',
  username: 'staff2',
  issued_at_ms: Date.now(),
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'X-Request-ID': '11111111-1111-4111-8111-111111111111',
    },
  });
}

describe('POS Checkout, QR và Offline Outbox', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    // Dọn IndexedDB giữa các bài test
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('cms_web_pos_v1');
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  });

  it('QR không gửi received_vnd, không đánh dấu paid sớm trước khi server trả paid', async () => {
    const user = userEvent.setup();
    let qrOrderId = '';
    let orderStatusCalls = 0;

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/menu')) {
        return jsonResponse({ items: MENU_VARIANTS });
      }
      if (url.endsWith('/api/v1/menu/offline')) {
        const offline: OfflineMenuResponse = {
          items: MENU_VARIANTS,
          catalog_token: 'signed-token-1',
          issued_at: new Date().toISOString(),
        };
        return jsonResponse(offline);
      }
      if (url.endsWith('/api/v1/shifts/today')) {
        return jsonResponse({ items: [] });
      }
      if (url.endsWith('/api/v1/orders') && init?.method === 'POST') {
        const payload = JSON.parse(String(init.body));
        expect(payload.method).toBe('qr');
        expect('received_vnd' in payload).toBe(false);
        qrOrderId = payload.order_id;
        const pendingReceipt: Receipt = {
          order_id: qrOrderId,
          method: 'qr',
          status: 'pending',
          total_vnd: 70000,
          received_vnd: null,
          change_vnd: null,
          items: [
            {
              variant_id: 'ca-phe-sua-l',
              name: 'Cà phê sữa',
              size: 'L',
              extra_milk: false,
              qty: 1,
              unit_price_vnd: 35000,
            },
            {
              variant_id: 'ca-phe-sua-l',
              name: 'Cà phê sữa',
              size: 'L',
              extra_milk: true,
              qty: 1,
              unit_price_vnd: 35000,
            },
          ],
        };
        return jsonResponse(pendingReceipt, 201);
      }
      if (url.endsWith(`/api/v1/orders/${qrOrderId}`)) {
        orderStatusCalls += 1;
        const paid = orderStatusCalls >= 2;
        const receipt: Receipt = {
          order_id: qrOrderId,
          method: 'qr',
          status: paid ? 'paid' : 'pending',
          total_vnd: 70000,
          received_vnd: null,
          change_vnd: null,
          items: [],
        };
        return jsonResponse(receipt, 200);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<PosWorkspace session={STAFF_SESSION} isOnline={true} onAuthExpired={vi.fn()} />);

    await screen.findByText('Cà phê sữa');
    await user.click(screen.getByRole('button', { name: /Size L/i }));
    await user.click(screen.getByRole('button', { name: /Thêm vào giỏ/i }));
    await user.click(screen.getByRole('button', { name: /Nhiều sữa/i }));
    await user.click(screen.getByRole('button', { name: /Thêm vào giỏ/i }));

    await user.click(screen.getByRole('button', { name: /QR mô phỏng/i }));
    await user.click(screen.getByRole('button', { name: /Tạo đơn QR chờ thanh toán/i }));

    await screen.findByText('Chờ thanh toán QR');
    expect(screen.queryByText(/Đã thanh toán \(QR\)/)).not.toBeInTheDocument();

    // Lần check 1: server vẫn pending -> không được chuyển sang paid
    await user.click(screen.getByRole('button', { name: /Kiểm tra trạng thái/i }));
    await screen.findByText('Đơn vẫn đang ở trạng thái chờ thanh toán.');
    expect(screen.queryByText(/Đã thanh toán \(QR\)/)).not.toBeInTheDocument();

    // Lần check 2: server trả paid -> mới chuyển sang Đã thanh toán
    await user.click(screen.getByRole('button', { name: /Kiểm tra trạng thái/i }));
    await screen.findByText(/Đã thanh toán \(QR\)/);
    expect(fetchMock).toHaveBeenCalled();
  });

  it('giữ nguyên order_id UUID khi mất phản hồi giữa checkout online và retry', async () => {
    const user = userEvent.setup();
    const sentUuids: string[] = [];
    let attempt = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/menu')) return jsonResponse({ items: MENU_VARIANTS });
      if (url.endsWith('/api/v1/menu/offline')) {
        return jsonResponse({
          items: MENU_VARIANTS,
          catalog_token: 'tok',
          issued_at: new Date().toISOString(),
        });
      }
      if (url.endsWith('/api/v1/shifts/today')) return jsonResponse({ items: [] });
      if (url.endsWith('/api/v1/orders') && init?.method === 'POST') {
        attempt += 1;
        const body = JSON.parse(String(init.body));
        sentUuids.push(body.order_id);
        if (attempt === 1) {
          throw new TypeError('Failed to fetch');
        }
        return jsonResponse(
          {
            order_id: body.order_id,
            method: 'cash',
            status: 'paid',
            total_vnd: 35000,
            received_vnd: 50000,
            change_vnd: 15000,
            items: [],
          },
          201,
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<PosWorkspace session={STAFF_SESSION} isOnline={true} onAuthExpired={vi.fn()} />);
    await screen.findByText('Cà phê sữa');
    await user.click(screen.getByRole('button', { name: /Size L/i }));
    await user.click(screen.getByRole('button', { name: /Thêm vào giỏ/i }));
    await user.click(screen.getByRole('button', { name: /50\.000 đ/i }));
    await user.click(screen.getByRole('button', { name: /Xác nhận đã nhận tiền mặt/i }));

    await screen.findByText(/Giao dịch online chưa rõ kết quả/i);
    await user.click(screen.getByRole('button', { name: /Gửi lại cùng UUID/i }));

    await screen.findByText(/Đã thanh toán \(Tiền mặt\)/i);
    expect(sentUuids).toHaveLength(2);
    expect(sentUuids[0]).toBe(sentUuids[1]);
  });

  it('lưu outbox qua reload, cô lập tài khoản khác và chỉ xóa sau khi server xác nhận đúng UUID', async () => {
    const user = userEvent.setup();
    await saveOfflineCatalog({
      branch_id: 1,
      items: MENU_VARIANTS,
      catalog_token: 'signed-offline-token',
      issued_at: new Date().toISOString(),
      fetched_at: new Date().toISOString(),
    });

    const { unmount } = render(
      <PosWorkspace session={STAFF_SESSION} isOnline={false} onAuthExpired={vi.fn()} />,
    );

    await screen.findByText('Cà phê sữa');
    expect(screen.getByRole('button', { name: /QR mô phỏng/i })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: /Size L/i }));
    await user.click(screen.getByRole('button', { name: /Thêm vào giỏ/i }));
    await user.click(screen.getByRole('button', { name: /50\.000 đ/i }));
    await user.click(screen.getByRole('button', { name: /Xác nhận thu tiền mặt/i }));

    await screen.findByText(/Đã lưu trên máy · Chờ đồng bộ/i);
    unmount();

    // Sau khi "reload", outbox của staff vẫn còn nguyên trong IndexedDB
    const storedForStaff = await listOutboxForOwner(makeOwnerKey(1, 'staff'));
    expect(storedForStaff).toHaveLength(1);
    const savedUuid = storedForStaff[0].order_id;
    expect(storedForStaff[0].payload.sold_at).toMatch(/\+07:00$/);

    // Tài khoản khác (staff2) tuyệt đối không được gửi đơn của staff
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/sync/orders')) {
        const auth = (init?.headers as Record<string, string>)['Authorization'];
        expect(auth).toBe(`Bearer ${STAFF_SESSION.access_token}`);
        const body = JSON.parse(String(init?.body));
        expect(body.order_id).toBe(savedUuid);
        return jsonResponse(
          {
            order_id: savedUuid,
            method: 'cash',
            status: 'paid',
            total_vnd: 35000,
            received_vnd: 50000,
            change_vnd: 15000,
            items: [],
          },
          201,
        );
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    const otherResult = await syncOutboxForSession(OTHER_STAFF_SESSION);
    expect(otherResult.attempted).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();

    // Đúng tài khoản staff đồng bộ thành công -> mới xóa khỏi outbox
    const staffResult = await syncOutboxForSession(STAFF_SESSION);
    expect(staffResult.synced).toBe(1);
    expect(await listOutboxForOwner(makeOwnerKey(1, 'staff'))).toHaveLength(0);

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it('lọc món theo nhóm danh mục và ô tìm kiếm nhanh trên POS', async () => {
    const user = userEvent.setup();
    const extendedMenu: Variant[] = [
      ...MENU_VARIANTS,
      {
        variant_id: 'ca-phe-muoi-m',
        name: 'Cà phê muối',
        size: 'M',
        unit_price_vnd: 35000,
        allows_extra_milk: false,
      },
      {
        variant_id: 'matcha-latte-m',
        name: 'Matcha Latte',
        size: 'M',
        unit_price_vnd: 42000,
        allows_extra_milk: false,
      },
    ];

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith('/api/v1/menu')) {
        return jsonResponse({ items: extendedMenu });
      }
      if (url.endsWith('/api/v1/menu/offline')) {
        return jsonResponse({
          items: extendedMenu,
          catalog_token: 'signed-token-ext',
          issued_at: new Date().toISOString(),
        });
      }
      if (url.endsWith('/api/v1/shifts/today')) {
        return jsonResponse({ items: [] });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    });

    render(<PosWorkspace session={STAFF_SESSION} isOnline={true} onAuthExpired={vi.fn()} />);

    await screen.findByText('Cà phê muối');
    await screen.findByText('Matcha Latte');
    expect(screen.getAllByText('Signature').length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole('button', { name: /Trà & Matcha/i }));
    expect(screen.getByText('Matcha Latte')).toBeInTheDocument();
    expect(screen.queryByText('Cà phê muối')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Tất cả' }));
    await user.type(screen.getByPlaceholderText(/Tìm nhanh đồ uống/i), 'muối');
    expect(screen.getByText('Cà phê muối')).toBeInTheDocument();
    expect(screen.queryByText('Matcha Latte')).not.toBeInTheDocument();
  });
});
