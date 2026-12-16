/**
 * Test nhanh cho utils/tinhTienKtx.js (không cần DB, không cần thư viện test).
 *   node backend/scripts/test-tinh-tien-ktx.js
 */
const assert = require('node:assert/strict');
const { tinhTienPhong, kyThang } = require('../src/utils/tinhTienKtx');

const ky = { startISO: '2026-12-01', endISO: '2026-12-31' };
const tien = (o) => tinhTienPhong({ ...ky, tienDien: 310000, tienNuoc: 62000, ...o });
let n = 0;
const ok = (ten, fn) => { fn(); n++; console.log('✓', ten); };

ok('kỳ tháng 2/2028 có 29 ngày', () => {
  assert.deepEqual(kyThang(2, 2028), { startISO: '2028-02-01', endISO: '2028-02-29' });
});

ok('theo phòng: 2 người đủ tháng chia đôi', () => {
  const r = tien({ giaPhong: 1550000, occupants: [{ ngay_vao: '2026-11-01' }, { ngay_vao: '2026-11-15' }] });
  assert.deepEqual(r.map((x) => x.tien_phong), [775000, 775000]);
  assert.equal(r[0].tien_dien + r[1].tien_dien, 310000);
});

ok('theo phòng: người nghỉ 15/12 trả ít hơn, mỗi ngày chia đều cho người có mặt', () => {
  const r = tien({ giaPhong: 1550000, occupants: [{ ngay_vao: '2026-11-01' }, { ngay_vao: '2026-11-01', ngay_ra: '2026-12-15' }] });
  // 15 ngày chung: mỗi người 25.000/ngày; 16 ngày còn lại người A trả 50.000/ngày
  assert.deepEqual(r.map((x) => x.tien_phong), [1175000, 375000]);
  assert.deepEqual(r.map((x) => x.so_ngay), [31, 15]);
});

ok('theo phòng: phòng trống nửa tháng thì ngày trống không ai trả', () => {
  const r = tien({ giaPhong: 1550000, occupants: [{ ngay_vao: '2026-12-01', ngay_ra: '2026-12-10' }] });
  assert.equal(r[0].tien_phong, 500000);
});

ok('theo phòng: chia lẻ vẫn khớp tổng', () => {
  const r = tien({ giaPhong: 1000000, occupants: [{ ngay_vao: '2026-11-01' }, { ngay_vao: '2026-11-01' }, { ngay_vao: '2026-11-01' }] });
  assert.equal(r.reduce((s, x) => s + x.tien_phong, 0), 1000000);
});

ok('theo đầu người: giá/người × số ngày ở', () => {
  const r = tien({ cachTinh: 'theo_dau_nguoi', giaPhong: 620000, occupants: [{ ngay_vao: '2026-11-01' }, { ngay_vao: '2026-12-22' }] });
  assert.deepEqual(r.map((x) => x.tien_phong), [620000, 200000]);
});

ok('lượt ở ngoài kỳ không tính ngày nào', () => {
  const r = tien({ giaPhong: 1000000, occupants: [{ ngay_vao: '2026-10-01', ngay_ra: '2026-10-31' }] });
  assert.equal(r[0].so_ngay, 0);
  assert.equal(r[0].tong, 0);
});

console.log(`${n} test đều đạt`);
