/**
 * Test camera Imou + nhận diện mặt KHÔNG cần DB: ký, token, đọc báo động, tải ảnh,
 * cấu hình, bộ nhận diện giả / http, quy tắc người lạ, điều kiện xét sự kiện chờ.
 *   node backend/scripts/test-camera.js
 */
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
const assert = require('node:assert/strict');
const crypto = require('crypto');
const { ImouClient, LoiImou, kyImou } = require('../src/services/imou/imouClient');
const { docBaoDong, chuanHoaBaoDong, taiAnh, kieuAnh, gioVNChuoi, chuoiVNRaMs } = require('../src/services/imou/docBaoDong');
const { docCauHinh } = require('../src/services/imou/cauHinhImou');
const { taoClientGia, anhGia } = require('../src/services/imou/clientGiaImou');
const { taoBoNhanDien, soKhop, cosine, laNguoiLa } = require('../src/services/camera/nhanDienMat');
const { duDuLieu, noiDungThongBao } = require('../src/services/camera/nguoiLaService');

const tests = [];
const test = (ten, fn) => tests.push([ten, fn]);
const T0 = 1_765_000_000_000;
const json = (body, status = 200) => ({ ok: status < 400, status, json: async () => body });

function fetchGia(xuLy) {
  const goi = [];
  const f = async (url, opt) => { const b = JSON.parse(opt.body); goi.push({ url, body: b }); return xuLy(url, b, goi.length); };
  f.goi = goi;
  return f;
}

test('chữ ký MD5 theo đúng chuỗi time/nonce/appSecret', () => {
  const s = kyImou({ time: 1700000000, nonce: 'abc', appSecret: 'bimat' });
  assert.equal(s, crypto.createHash('md5').update('time:1700000000,nonce:abc,appSecret:bimat').digest('hex'));
  assert.match(s, /^[0-9a-f]{32}$/);
});

test('client: lấy token 1 lần, gắn token vào lệnh, body có system đầy đủ', async () => {
  const f = fetchGia((url) => (url.endsWith('/accessToken')
    ? json({ result: { code: '0', data: { accessToken: 'tk1', expireTime: 3600 } } })
    : json({ result: { code: '0', data: { ok: 1 } } })));
  const c = new ImouClient({ appId: 'app', appSecret: 's', baseUrl: 'https://x.test/', fetchImpl: f, now: () => T0 });
  assert.deepEqual(await c.goi('lenhA', { a: 1 }), { ok: 1 });
  await c.goi('lenhB');
  assert.equal(f.goi.length, 3);
  assert.equal(f.goi[0].url, 'https://x.test/openapi/accessToken');
  const b = f.goi[1].body;
  assert.equal(b.params.token, 'tk1');
  assert.equal(b.system.appId, 'app');
  assert.equal(b.system.time, Math.floor(T0 / 1000));
  assert.equal(b.system.sign, kyImou({ time: b.system.time, nonce: b.system.nonce, appSecret: 's' }));
});

test('client: token hết hạn (TK1002) → lấy token mới và gọi lại 1 lần', async () => {
  let lanToken = 0;
  const f = fetchGia((url, b) => {
    if (url.endsWith('/accessToken')) { lanToken += 1; return json({ result: { code: '0', data: { accessToken: `tk${lanToken}` } } }); }
    return b.params.token === 'tk1' ? json({ result: { code: 'TK1002', msg: 'het han' } }) : json({ result: { code: '0', data: { x: 2 } } });
  });
  const c = new ImouClient({ appId: 'a', appSecret: 's', baseUrl: 'https://x.test', fetchImpl: f });
  assert.deepEqual(await c.goi('lenh'), { x: 2 });
  assert.equal(lanToken, 2);
});

test('client: lỗi khác báo LoiImou có mã, không thử lại', async () => {
  const f = fetchGia((url) => (url.endsWith('/accessToken')
    ? json({ result: { code: '0', data: { accessToken: 't' } } }) : json({ result: { code: 'DV1001', msg: 'sai thiết bị' } })));
  const c = new ImouClient({ appId: 'a', appSecret: 's', baseUrl: 'https://x.test', fetchImpl: f });
  await assert.rejects(c.goi('lenh'), (e) => e instanceof LoiImou && e.code === 'DV1001');
  assert.equal(f.goi.length, 2);
});

test('giờ VN ↔ ms', () => {
  assert.equal(gioVNChuoi(Date.UTC(2026, 0, 2, 3, 4, 5)), '2026-01-02 10:04:05');
  assert.equal(chuoiVNRaMs('2026-01-02 10:04:05'), Date.UTC(2026, 0, 2, 3, 4, 5));
  assert.equal(chuoiVNRaMs('sai'), null);
});

test('chuẩn hoá báo động: giây/ms/localDate, chỉ nhận ảnh https', () => {
  assert.equal(chuanHoaBaoDong({ alarmId: 7, time: T0 / 1000, picurlArray: ['https://a/1.jpg'] }).thoiGianMs, T0);
  const e = chuanHoaBaoDong({ alarmId: 8, localDate: '2026-01-02 10:04:05', thumbUrl: 'http://khong-an-toan' });
  assert.equal(e.thoiGianMs, Date.UTC(2026, 0, 2, 3, 4, 5));
  assert.equal(e.anhUrl, null);
  assert.equal(chuanHoaBaoDong({ alarmId: 9 }), null);
});

test('đọc báo động: theo nextAlarmId, lọc ngoài khoảng, giới hạn số trang', async () => {
  const client = taoClientGia();
  const start = chuoiVNRaMs('2026-03-01 00:00:00');
  const end = chuoiVNRaMs('2026-03-05 23:59:59');
  const ds = await docBaoDong(client, { deviceId: 'd1', startMs: start, endMs: end, soTrangToiDa: 10 });
  assert.equal(ds.length, 35);   // 7 sự kiện/ngày × 5 ngày, phải qua 2 trang
  assert.ok(ds.every((e) => e.anhUrl && e.thoiGianMs >= start && e.thoiGianMs <= end));
  const it = await docBaoDong(client, { deviceId: 'd1', startMs: start, endMs: end, soTrangToiDa: 1 });
  assert.equal(it.length, 30);
});

test('nhận kiểu ảnh và tải ảnh an toàn', async () => {
  assert.equal(kieuAnh(Buffer.from([0xff, 0xd8, 0xff, 0x00])), 'image/jpeg');
  assert.equal(kieuAnh(Buffer.from([0x89, 0x50, 0x4e, 0x47])), 'image/png');
  assert.equal(kieuAnh(Buffer.from('GIF89a')), null);
  const tra = (buf) => async () => ({ ok: true, arrayBuffer: async () => buf });
  assert.equal(await taiAnh('http://a/x.jpg', { fetchImpl: tra(anhGia('x')) }), null);
  assert.equal(await taiAnh('https://a/x', { fetchImpl: tra(Buffer.from('khong phai anh')) }), null);
  assert.equal(await taiAnh('https://a/x', { fetchImpl: tra(Buffer.alloc(3 * 1024 * 1024, 0xff)) }), null);
  assert.equal((await taiAnh('https://a/x', { fetchImpl: tra(anhGia('x')) })).kieu, 'image/jpeg');
});

test('cấu hình: thiếu khoá thì tắt, mock bật, khu vực, chu kỳ', () => {
  const t = docCauHinh({});
  assert.equal(t.bat, false);
  assert.deepEqual(t.thieu, ['IMOU_APP_ID', 'IMOU_APP_SECRET']);
  assert.equal(t.baseUrl, 'https://openapi-sg.easy4ip.com');
  assert.equal(docCauHinh({ IMOU_MOCK: '1' }).bat, true);
  const c = docCauHinh({ IMOU_APP_ID: 'a', IMOU_APP_SECRET: 'b', IMOU_REGION: 'fk', IMOU_SYNC_PHUT: 'off' });
  assert.equal(c.bat, true);
  assert.equal(c.baseUrl, 'https://openapi-fk.easy4ip.com');
  assert.equal(c.chuKyPhut, 0);
  assert.equal(docCauHinh({ IMOU_APP_ID: 'a', IMOU_APP_SECRET: 'b', IMOU_BASE_URL: 'http://x' }).bat, false);
  assert.equal(docCauHinh({}).giuAnhNgay, 7);
});

test('cấu hình nhận diện: mặc định tắt, "gia" bị tắt trên production, "http" cần URL', () => {
  assert.equal(docCauHinh({}).nhanDien.cheDo, 'tat');
  assert.equal(docCauHinh({ NHAN_DIEN_MAT: 'gia' }).nhanDien.cheDo, 'gia');
  assert.equal(docCauHinh({ NHAN_DIEN_MAT: 'gia', NODE_ENV: 'production' }).nhanDien.cheDo, 'tat');
  assert.equal(docCauHinh({ NHAN_DIEN_MAT: 'http' }).nhanDien.cheDo, 'tat');
  assert.equal(docCauHinh({ NHAN_DIEN_MAT: 'http', NHAN_DIEN_MAT_URL: 'http://nhan-dien.railway.internal/v' }).nhanDien.cheDo, 'http');
});

test('bộ nhận diện giả: cùng ảnh khớp, ảnh khác không khớp, không thấy mặt → null', async () => {
  const bo = taoBoNhanDien({ cheDo: 'gia' });
  const v1 = await bo.vector(anhGia('mat-1'));
  const v2 = await bo.vector(anhGia('mat-2'));
  assert.ok(Math.abs(cosine(v1, await bo.vector(anhGia('mat-1'))) - 1) < 1e-9);
  assert.equal(await bo.vector(anhGia('khong-mat')), null);
  const dk = [{ cong_nhan_id: 11, vector: v1 }];
  assert.equal(soKhop(v1, dk, 0.6).congNhanId, 11);
  assert.equal(soKhop(v2, dk, 0.6).congNhanId, null);
  assert.equal(taoBoNhanDien({ cheDo: 'tat' }).bat, false);
});

test('bộ nhận diện http: đọc vector / không có mặt / trả sai thì báo lỗi', async () => {
  const ch = { cheDo: 'http', url: 'https://nd.test/v', khoa: 'k', timeoutMs: 1000 };
  let hdr = null;
  const bo = taoBoNhanDien(ch, { fetchImpl: async (_u, o) => { hdr = o.headers; return json({ vector: [1, 0, 0] }); } });
  assert.deepEqual(await bo.vector(anhGia('a'), 'image/jpeg'), [1, 0, 0]);
  assert.equal(hdr.Authorization, 'Bearer k');
  assert.equal(await taoBoNhanDien(ch, { fetchImpl: async () => json({ khong_co_mat: true }) }).vector(anhGia('a')), null);
  await assert.rejects(taoBoNhanDien(ch, { fetchImpl: async () => json({ x: 1 }) }).vector(anhGia('a')));
  await assert.rejects(taoBoNhanDien(ch, { fetchImpl: async () => json({}, 500) }).vector(anhGia('a')));
});

test('quy tắc người lạ', () => {
  assert.equal(laNguoiLa({ nhanDien: 'khong_khop', coMoKhoaHopLe: false }), true);
  assert.equal(laNguoiLa({ nhanDien: 'khong_khop', coMoKhoaHopLe: true }), false);
  assert.equal(laNguoiLa({ nhanDien: 'khop', coMoKhoaHopLe: false }), false);
  assert.equal(laNguoiLa({ nhanDien: 'khong_co_mat', coMoKhoaHopLe: false }), false);
  assert.equal(laNguoiLa({ nhanDien: 'khong_co_mat', coMoKhoaHopLe: false, baoKhiKhongThayMat: true }), true);
  assert.equal(laNguoiLa({ nhanDien: 'tat', coMoKhoaHopLe: false }), false);
});

test('chỉ xét sự kiện khi log khoá đã phủ qua thời điểm + cửa sổ', () => {
  const sk = { thoi_gian: new Date(T0), khoa_cong_id: 1, khoa_dang_dung: true, dong_bo_den: new Date(T0 + 60e3) };
  const o = { tuyaBat: true, cuaSoMs: 120e3, nowMs: T0 + 3600e3 };
  assert.equal(duDuLieu(sk, o), false);
  assert.equal(duDuLieu({ ...sk, dong_bo_den: new Date(T0 + 120e3) }, o), true);
  assert.equal(duDuLieu({ ...sk, khoa_cong_id: null }, o), true);
  assert.equal(duDuLieu(sk, { ...o, tuyaBat: false }), true);
  assert.equal(duDuLieu(sk, { ...o, nowMs: T0 + 25 * 3600e3 }), true);
});

test('nội dung thông báo người lạ', () => {
  const n = noiDungThongBao([{ camera_ten: 'Cổng A', thoi_gian: new Date(Date.UTC(2026, 0, 1, 4, 20)) }]);
  assert.equal(n.title, 'Có người lạ ở cổng, cần kiểm tra');
  assert.match(n.body, /Cổng A lúc 11:20/);
  assert.equal(n.url, '/camera?tab=canh-bao');
});

(async () => {
  let ok = 0;
  for (const [ten, fn] of tests) {
    try { await fn(); ok += 1; console.log('✓', ten); } catch (e) { console.error('✗', ten, '\n', e); process.exitCode = 1; }
  }
  console.log(`\n${ok}/${tests.length} test camera đạt`);
  if (ok !== tests.length) process.exit(1);
})();
