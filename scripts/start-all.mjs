import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PYTHON = path.join(ROOT, '.venv', 'Scripts', 'python.exe');
const WEB_DIST_INDEX = path.join(ROOT, 'apps', 'web-pos', 'dist', 'index.html');
const WEB_SERVER_SCRIPT = path.join(ROOT, 'apps', 'web-pos', 'scripts', 'serve-prod.mjs');

const children = [];
let shuttingDown = false;

function log(tag, message) {
  const time = new Date().toLocaleTimeString('vi-VN', { hour12: false });
  console.log(`[${time}] [${tag}] ${message}`);
}

function isPortOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (ok) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(1000);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

async function waitForPort(port, label, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Hết thời gian chờ ${label} mở cổng ${port}.`);
}

function httpGetStatus(url) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: 2000 }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    req.on('error', () => resolve(0));
    req.on('timeout', () => {
      req.destroy();
      resolve(0);
    });
  });
}

async function waitForHttp200(url, label, timeoutMs = 45000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const code = await httpGetStatus(url);
    if (code >= 200 && code < 400) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Hết thời gian chờ ${label} phản hồi HTTP 200 tại ${url}.`);
}

function pipeLines(stream, tag, isErr = false) {
  if (!stream) return;
  let buffer = '';
  stream.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      if (isErr) {
        // Flask ghi log HTTP bình thường ra stderr nên in gọn cùng định dạng
        console.log(`[${tag}] ${line}`);
      } else {
        console.log(`[${tag}] ${line}`);
      }
    }
  });
}

function spawnService(tag, command, args, options = {}) {
  const proc = spawn(command, args, {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    ...options,
  });
  children.push({ tag, proc });
  pipeLines(proc.stdout, tag, false);
  pipeLines(proc.stderr, tag, true);
  proc.on('exit', (code) => {
    if (!shuttingDown) {
      log(tag, `Tiến trình đã dừng (exit code ${code ?? 'null'}).`);
    }
  });
  return proc;
}

function killTree(proc) {
  if (!proc || proc.exitCode !== null || !proc.pid) return;
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], {
      stdio: 'ignore',
      windowsHide: true,
    });
  } else {
    proc.kill('SIGTERM');
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('');
  log('CMS', 'Đang dừng các tiến trình do `npm start` khởi chạy...');
  for (const { proc } of [...children].reverse()) {
    killTree(proc);
  }
  process.exit(exitCode);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function main() {
  if (!fs.existsSync(PYTHON)) {
    throw new Error(`Không tìm thấy Python venv tại ${PYTHON}. Hãy dựng .venv theo README.md trước.`);
  }
  if (!fs.existsSync(path.join(ROOT, '.env'))) {
    throw new Error('Không tìm thấy file .env tại thư mục gốc. Hãy chạy `scripts/local_mysql.py` trước.');
  }

  log('CMS', 'Bắt đầu kiểm tra và khởi chạy toàn bộ hệ thống Coffee Management System...');

  // 1. MySQL (:3307)
  if (await isPortOpen(3307)) {
    log('MySQL', 'Đã chạy sẵn trên 127.0.0.1:3307.');
  } else {
    log('MySQL', 'Đang khởi động MySQL riêng trên cổng 3307...');
    const mysqlRes = spawnSync(PYTHON, ['scripts/local_mysql.py'], {
      cwd: ROOT,
      encoding: 'utf8',
      windowsHide: true,
    });
    if (mysqlRes.status !== 0) {
      throw new Error(`Không bật được MySQL: ${mysqlRes.stderr || mysqlRes.stdout}`);
    }
    await waitForPort(3307, 'MySQL');
    log('MySQL', 'Sẵn sàng trên 127.0.0.1:3307.');
  }

  // 2. Đồng bộ seed catalog + mật khẩu demo, dữ liệu mẫu 7 ngày qua & ca hiện tại
  const seedRes = spawnSync(
    PYTHON,
    ['-m', 'flask', '--app', 'backend.app', 'seed'],
    { cwd: ROOT, encoding: 'utf8', windowsHide: true },
  );
  if (seedRes.status === 0) {
    log('Seed', 'Đã đồng bộ menu 7 món, nguyên liệu và tài khoản demo từ .env.');
  } else {
    log('Seed', `Cảnh báo seed: ${(seedRes.stderr || seedRes.stdout).trim()}`);
  }

  const sampleRes = spawnSync(
    PYTHON,
    ['-m', 'flask', '--app', 'backend.app', 'demo-sample'],
    { cwd: ROOT, encoding: 'utf8', windowsHide: true },
  );
  if (sampleRes.status === 0) {
    log('Sample', (sampleRes.stdout || 'Đã kiểm tra dữ liệu đơn hàng mẫu 7 ngày.').trim());
  } else {
    log('Sample', `Cảnh báo demo-sample: ${(sampleRes.stderr || sampleRes.stdout).trim()}`);
  }

  const shiftRes = spawnSync(
    PYTHON,
    ['-m', 'flask', '--app', 'backend.app', 'demo-shift'],
    { cwd: ROOT, encoding: 'utf8', windowsHide: true },
  );
  if (shiftRes.status === 0) {
    log('Shift', (shiftRes.stdout || 'Đã chuẩn bị ca demo hiện tại.').trim());
  } else {
    log('Shift', `Cảnh báo demo-shift: ${(shiftRes.stderr || shiftRes.stdout).trim()}`);
  }

  // 3. Flask AI (:5101)
  if (await isPortOpen(5101)) {
    log('AI', 'Đã chạy sẵn trên 127.0.0.1:5101.');
  } else {
    log('AI', 'Đang khởi động dịch vụ AI trên 127.0.0.1:5101...');
    spawnService('AI', PYTHON, [
      '-m',
      'flask',
      '--app',
      'ai.service.app',
      'run',
      '--host',
      '127.0.0.1',
      '--port',
      '5101',
    ]);
    await waitForPort(5101, 'Flask AI');
    log('AI', 'Sẵn sàng tại http://127.0.0.1:5101');
  }

  // 4. Flask API nghiệp vụ (:5000)
  if (await isPortOpen(5000)) {
    log('API', 'Đã chạy sẵn trên cổng 5000.');
  } else {
    log('API', 'Đang khởi động Flask API trên 0.0.0.0:5000...');
    spawnService('API', PYTHON, [
      '-m',
      'flask',
      '--app',
      'backend.app',
      'run',
      '--host',
      '0.0.0.0',
      '--port',
      '5000',
    ]);
    await waitForHttp200('http://127.0.0.1:5000/docs/', 'Flask API');
    log('API', 'Sẵn sàng tại http://127.0.0.1:5000 (Swagger: /docs/)');
  }

  // 5. Web POS Production + PWA + Reverse Proxy (:4173)
  if (!fs.existsSync(WEB_DIST_INDEX)) {
    log('WebPOS', 'Chưa thấy bản build dist/. Đang chạy npm run build trong apps/web-pos...');
    const buildRes = spawnSync('npm', ['--prefix', 'apps/web-pos', 'run', 'build'], {
      cwd: ROOT,
      shell: true,
      stdio: 'inherit',
    });
    if (buildRes.status !== 0) {
      throw new Error('Build apps/web-pos thất bại.');
    }
  }

  if (await isPortOpen(4173)) {
    log('WebPOS', 'Đã chạy sẵn trên http://127.0.0.1:4173.');
  } else {
    log('WebPOS', 'Đang khởi động Web POS (Production PWA) trên http://127.0.0.1:4173...');
    spawnService('WebPOS', 'node', [WEB_SERVER_SCRIPT], {
      env: {
        ...process.env,
        HOST: '127.0.0.1',
        PORT: '4173',
        CMS_API_ORIGIN: 'http://127.0.0.1:5000',
      },
    });
    await waitForHttp200('http://127.0.0.1:4173/', 'Web POS');
    log('WebPOS', 'Sẵn sàng tại http://127.0.0.1:4173');
  }

  console.log('');
  console.log('====================================================================');
  console.log('  CMS ĐÃ SẴN SÀNG ĐỂ DEMO & KIỂM THỬ');
  console.log('--------------------------------------------------------------------');
  console.log('  Web POS & Quản lý : http://127.0.0.1:4173');
  console.log('  Swagger UI / API  : http://127.0.0.1:5000/docs/');
  console.log('  Android Emulator  : http://10.0.2.2:5000');
  console.log('  Mở máy ảo Android : npm run android:emulator (trong PowerShell mới)');
  console.log('  Tài khoản staff   : staff / staff123  |  staff2 / staff123');
  console.log('  Tài khoản manager : manager / manager123');
  console.log('  Hướng dẫn test    : HUONG_DAN_TEST_HE_THONG.md');
  console.log('--------------------------------------------------------------------');
  console.log('  Nhấn Ctrl+C để dừng các dịch vụ vừa khởi chạy trong phiên này.');
  console.log('====================================================================');

  // Giữ tiến trình chính sống để xem log; nếu không có child nào được spawn (cả 4 đã chạy từ trước) vẫn giữ cho đến khi Ctrl+C
  setInterval(() => {}, 60000);
}

main().catch((err) => {
  console.error(`[CMS] Lỗi khởi chạy: ${err.message}`);
  shutdown(1);
});

