/**
 * Test khoá cổng Tuya KHÔNG cần DB, không cần khoá Tuya (dùng response giả).
 *   node backend/scripts/test-khoa-cong.js
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { TuyaClient, kyYeuCau, ghepUrl, SHA256_RONG } = require('../src/services/tuya/tuyaClient');
const { docLogKhoa, chuanHoaBanGhi } = require('../src/services/tuya/docLogKhoa');
const { docCauHinh, docLichDongBo } = require('../src/services/tuya/cauHinhTuya');
const { taoClientGia } = require('../src/services/tuya/clientGia');
const { trongCa, timChuoiSai } = require('../src/services/khoaCong/quyTacPhanTich');

let n = 0;
const tests = [];
const ok = (ten, fn) => tests.push([ten, fn]);
const T0 = 1_765_000_000_000; // mốc mili giây bất kỳ
const vn = (s) => new Date(`${s}+07:00`).getTime(); // '2026-12-16T10:12:00' giờ VN → ms

// ─── KÝ YÊU CẦU ───────────────────────────────────────────
ok('SHA256 của body rỗng đúng hằng số', () => {
  assert.equal(crypto.createHash('sha256').update('').digest('hex'), SHA256_RONG);
});

ok('ghép URL sắp xếp query theo tên, bỏ giá trị rỗng', () => {
  assert.equal(ghepUrl('/v1.0/x', { page_size: 50, end_time: 2, a: undefined, start_time: 1 }),
    '/v1.0/x?end_time=2&page_size=50&start_time=1');
  assert.equal(ghepUrl('/v1.0/token'), '/v1.0/token');
});

ok('chữ ký = HMAC-SHA256 HOA của clientId+token+t+nonce+stringToSign', () => {
  const sign = kyYeuCau({ clientId: 'cid', secret: 'sec', accessToken: 'tok', t: '1700000000000', nonce: 'n1', method: 'GET', url: '/v1.0/a?b=1' });
  const mongDoi = crypto.createHmac('sha256', 'sec')
    .update(`cidtok1700000000000n1GET\n${SHA256_RONG}\n\n/v1.0/a?b=1`).digest('hex').toUpperCase();
  assert.equal(sign, mongDoi);
  assert.match(sign, /^[0-9A-F]{64}$/);
});

// ─── CLIENT (fetch giả) ───────────────────────────────────
function fetchGia(kichBan) {
  const goi = [];
  const fn = async (url, opts) => {
    goi.push({ url, headers: opts.headers });
    const tra = kichBan(url, goi.length);
    return { ok: true, status: 200, json: async () => tra };
  };
  fn.goi = goi;
  return fn;
}

ok('lấy token 1 lần rồi dùng lại, gửi đủ header ký', async () => {
  let gio = 1_000_000;
  const f = fetchGia((url) => (url.includes('/v1.0/token')
    ? { success: true, result: { access_token: 'AT1', refresh_token: 'RT1', expire_time: 7200 } }
    : { success: true, result: { ok: 1 } }));
  const c = new TuyaClient({ accessId: 'id', accessSecret: 'sec', baseUrl: 'https://x.test/', fetchImpl: f, now: () => gio });
  await c.get('/v1.0/a');
  gio += 60_000;
  await c.get('/v1.0/b');
  assert.equal(f.goi.length, 3);
  assert.equal(f.goi[0].url, 'https://x.test/v1.0/token?grant_type=1');
  assert.equal(f.goi[0].headers.access_token, undefined);
  assert.equal(f.goi[1].headers.access_token, 'AT1');
  for (const g of f.goi) {
    assert.equal(g.headers.client_id, 'id');
    assert.equal(g.headers.sign_method, 'HMAC-SHA256');
    assert.match(g.headers.sign, /^[0-9A-F]{64}$/);
  }
});

ok('token sắp hết hạn → làm mới bằng refresh token', async () => {
  let gio = 0;
  const f = fetchGia((url) => {
    if (url.endsWith('/v1.0/token/RT1')) return { success: true, result: { access_token: 'AT2', refresh_token: 'RT2', expire_time: 7200 } };
    if (url.includes('/v1.0/token')) return { success: true, result: { access_token: 'AT1', refresh_token: 'RT1', expire_time: 7200 } };
    return { success: true, result: {} };
  });
  const c = new TuyaClient({ accessId: 'id', accessSecret: 'sec', baseUrl: 'https://x.test', fetchImpl: f, now: () => gio });
  await c.get('/v1.0/a');
  gio += 7200 * 1000;
  await c.get('/v1.0/a');
  assert.equal(f.goi.at(-1).headers.access_token, 'AT2');
});

ok('Tuya báo token hỏng (1010) → lấy token mới, thử lại đúng 1 lần', async () => {
  let lanGoiNghiepVu = 0;
  const f = fetchGia((url) => {
    if (url.includes('/v1.0/token')) return { success: true, result: { access_token: `AT${Math.random()}`, expire_time: 7200 } };
    lanGoiNghiepVu++;
    return lanGoiNghiepVu === 1 ? { success: false, code: 1010, msg: 'token invalid' } : { success: true, result: 'xong' };
  });
  const c = new TuyaClient({ accessId: 'id', accessSecret: 'sec', baseUrl: 'https://x.test', fetchImpl: f });
  assert.equal(await c.get('/v1.0/a'), 'xong');
  assert.equal(lanGoiNghiepVu, 2);
});

ok('lỗi khác của Tuya → ném lỗi rõ mã, không thử lại', async () => {
  const f = fetchGia((url) => (url.includes('/v1.0/token')
    ? { success: true, result: { access_token: 'AT', expire_time: 7200 } }
    : { success: false, code: 1106, msg: 'permission deny' }));
  const c = new TuyaClient({ accessId: 'id', accessSecret: 'sec', baseUrl: 'https://x.test', fetchImpl: f });
  await assert.rejects(c.get('/v1.0/a'), /1106/);
  assert.equal(f.goi.length, 2);
});

// ─── PHÂN TÍCH KẾT QUẢ ────────────────────────────────────
ok('chuẩn hoá: vân tay giữ số, mở bằng app không giữ mã tài khoản', () => {
  const t = vn('2026-12-16T06:41:00');
  const [a] = chuanHoaBanGhi({ update_time: t, status: [{ code: 'unlock_fingerprint', value: 5 }] });
  assert.deepEqual([a.loaiSuKien, a.loaiMoKhoa, a.maSo, a.thoiGianMs], ['mo_khoa', 'van_tay', '5', t]);
  const [b] = chuanHoaBanGhi({ update_time: t / 1000, status: { code: 'unlock_app', value: 'uid-abc' } });
  assert.deepEqual([b.loaiMoKhoa, b.maSo, b.thoiGianMs], ['tu_xa', null, t]);
});

ok('chuẩn hoá: vân tay sai → không nhận diện; cạy khoá → cảnh báo khoá', () => {
  const [a] = chuanHoaBanGhi({ event_time: 1, code: 'alarm_lock', value: 'wrong_finger' });
  assert.deepEqual([a.loaiSuKien, a.loaiMoKhoa, a.maCanhBao], ['khong_nhan_dien', 'van_tay', 'wrong_finger']);
  const [b] = chuanHoaBanGhi({ event_time: 1, code: 'alarm_lock', value: 'pry' });
  assert.equal(b.loaiSuKien, 'canh_bao_khoa');
  assert.equal(chuanHoaBanGhi({ event_time: 1, code: 'battery_state', value: 'low' }).length, 0);
});

ok('đọc nhiều trang tới khi hết, rồi đọc cả log báo động', async () => {
  const goi = [];
  const client = {
    async get(path, q) {
      goi.push([path, q.page_no]);
      if (path.endsWith('alarm-logs')) return { logs: [{ update_time: T0 + 500, status: [{ code: 'alarm_lock', value: 'wrong_card' }] }], total: 1 };
      const tat = Array.from({ length: 5 }, (_, i) => ({ update_time: T0 + i, status: [{ code: 'unlock_fingerprint', value: i }] }));
      return { logs: tat.slice((q.page_no - 1) * 2, q.page_no * 2), total: 5 };
    },
  };
  const kq = await docLogKhoa(client, 'dev1', { startMs: T0, endMs: T0 + 9999, pageSize: 2 });
  assert.equal(kq.length, 6);
  assert.deepEqual(goi.map((g) => g[1]), [1, 2, 3, 1]);
  assert.equal(goi[0][0], '/v1.0/devices/dev1/door-lock/open-logs');
});

ok('TUYA_PATH_LOG_CANH_BAO=off thì bỏ qua log báo động; có trần số trang', async () => {
  let lan = 0;
  const client = { async get() { lan++; return { logs: [{ update_time: T0 + 5, code: 'unlock_card', value: 1 }], has_more: true }; } };
  const kq = await docLogKhoa(client, 'd', { startMs: T0, endMs: T0 + 10, duongDan: { canhBao: 'off' }, soTrangToiDa: 3 });
  assert.equal(lan, 3);
  assert.equal(kq.length, 3);
});

ok('client giả sinh log cố định theo ngày', async () => {
  const c = taoClientGia();
  const opts = { startMs: vn('2026-12-16T00:00:00'), endMs: vn('2026-12-16T23:59:00') };
  const a = await docLogKhoa(c, 'gia-1', opts);
  const b = await docLogKhoa(c, 'gia-1', opts);
  assert.deepEqual(a, b);
  assert.equal(a.filter((x) => x.loaiSuKien === 'khong_nhan_dien').length, 3);
});

// ─── CẤU HÌNH ─────────────────────────────────────────────
ok('thiếu khoá Tuya → tắt, liệt kê biến thiếu; đủ → bật', () => {
  const tat = docCauHinh({});
  assert.equal(tat.bat, false);
  assert.ok(tat.thieu.includes('TUYA_ACCESS_ID'));
  const bat = docCauHinh({ TUYA_ACCESS_ID: 'a', TUYA_ACCESS_SECRET: 'b', TUYA_REGION: 'eu' });
  assert.equal(bat.bat, true);
  assert.equal(bat.baseUrl, 'https://openapi.tuyaeu.com');
  assert.equal(docCauHinh({ TUYA_MOCK: 'true' }).bat, true);
});

ok('lịch đồng bộ: mặc định 4 lần/ngày, "off" tắt, bỏ giờ sai', () => {
  assert.deepEqual(docLichDongBo(undefined), [420, 720, 1080, 1320]);
  assert.deepEqual(docLichDongBo('off'), []);
  assert.deepEqual(docLichDongBo('22:00, 25:00, 6:30'), [390, 1320]);
});

// ─── QUY TẮC GIỜ LÀM ──────────────────────────────────────
const caHC = { gio_bat_dau: '08:00', gio_ket_thuc: '17:00', ngay_trong_tuan: [1, 2, 3, 4, 5, 6], phut_dem: 15 };
ok('ca hành chính: 10:12 thứ Tư là trong giờ làm; 08:10 và 16:50 thì không (15 phút đệm)', () => {
  assert.equal(trongCa(vn('2026-12-16T10:12:00'), caHC), true);
  assert.equal(trongCa(vn('2026-12-16T08:10:00'), caHC), false);
  assert.equal(trongCa(vn('2026-12-16T16:50:00'), caHC), false);
  assert.equal(trongCa(vn('2026-12-16T06:41:00'), caHC), false);
});

ok('Chủ nhật và ngày nghỉ chung không tính', () => {
  assert.equal(trongCa(vn('2026-12-20T10:00:00'), caHC), false); // 20/12/2026 là Chủ nhật
  assert.equal(trongCa(vn('2026-12-16T10:00:00'), caHC, new Set(['2026-12-16'])), false);
});

ok('ca đêm 22:00–06:00: 02:00 sáng thứ Ba thuộc ca bắt đầu tối thứ Hai', () => {
  const caDem = { gio_bat_dau: '22:00', gio_ket_thuc: '06:00', ngay_trong_tuan: [1, 2, 3, 4, 5], phut_dem: 15 };
  assert.equal(trongCa(vn('2026-12-15T02:00:00'), caDem), true);   // thứ Ba 02:00 ← ca tối thứ Hai
  assert.equal(trongCa(vn('2026-12-14T23:00:00'), caDem), true);   // thứ Hai 23:00
  assert.equal(trongCa(vn('2026-12-14T02:00:00'), caDem), false);  // thứ Hai 02:00 ← ca tối Chủ nhật (nghỉ)
  assert.equal(trongCa(vn('2026-12-15T12:00:00'), caDem), false);
});

// ─── QUY TẮC SAI NHIỀU LẦN ────────────────────────────────
const phut = (m) => m * 60e3;
ok('3 lần sai trong 5 phút → 1 cảnh báo, gom cả lần sai sát sau', () => {
  const ds = [0, 1, 2, 3].map((m, i) => ({ id: i + 1, ms: phut(m) }));
  assert.deepEqual(timChuoiSai(ds, { soLan: 3, trongPhut: 5 }), [{ logId: 4, soLan: 4, ms: phut(3) }]);
});

ok('sai rải rác không cảnh báo; đã cảnh báo rồi thì không báo lại', () => {
  const thua = [0, 10, 20].map((m, i) => ({ id: i + 1, ms: phut(m) }));
  assert.deepEqual(timChuoiSai(thua, { soLan: 3, trongPhut: 5 }), []);
  const day = [0, 1, 2].map((m, i) => ({ id: i + 1, ms: phut(m) }));
  assert.deepEqual(timChuoiSai(day, { soLan: 3, trongPhut: 5 }, phut(2)), []);
});

ok('2 chuỗi cách xa nhau → 2 cảnh báo', () => {
  const ds = [0, 1, 2, 60, 61, 62].map((m, i) => ({ id: i + 1, ms: phut(m) }));
  assert.deepEqual(timChuoiSai(ds, { soLan: 3, trongPhut: 5 }).map((c) => c.logId), [3, 6]);
});

(async () => {
  for (const [ten, fn] of tests) {
    await fn();
    n++;
    console.log('✓', ten);
  }
  console.log(`\n${n} test khoá cổng đều đạt`);
})().catch((err) => { console.error('✗', err); process.exit(1); });
