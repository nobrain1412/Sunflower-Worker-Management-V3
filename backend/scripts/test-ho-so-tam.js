/**
 * Test tích hợp cho hồ sơ tạm ở KTX (chạy trên DB TRỐNG đã migrate — CI dùng).
 * KHÔNG chạy trên DB thật: script tạo dữ liệu thử.
 *   DATABASE_URL=... node backend/scripts/test-ho-so-tam.js
 */
const assert = require('node:assert/strict');
const db = require('../src/utils/db');
const ktxModel = require('../src/models/ktxModel');
const { themNguoiTam, ganHoSoTam } = require('../src/models/hoSoTamModel');

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '')) {
  console.error('Chỉ chạy trên DB local/CI.');
  process.exit(1);
}

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
let n = 0;
async function ok(ten, fn) { await fn(); n++; console.log('✓', ten); }
async function loi(fn, re) {
  let e = null;
  try { await fn(); } catch (err) { e = err; }
  assert.ok(e, 'phải báo lỗi');
  assert.match(e.message, re);
}
const cn = async (ten, trangThai = 'doi_viec') => (await q(
  `INSERT INTO cong_nhan (ho_ten, trang_thai) VALUES ($1, $2) RETURNING id`, [ten, trangThai],
))[0].id;
const ho = async (id) => (await q(`SELECT * FROM cong_nhan WHERE id = $1`, [id]))[0];
const luot = (id) => q(`SELECT * FROM thue_phong WHERE cong_nhan_id = $1 ORDER BY id`, [id]);

(async () => {
  const ktx = (await q(`INSERT INTO ky_tuc_xa (ten) VALUES ('KTX tạm') RETURNING id`))[0].id;
  const phong = (await q(`INSERT INTO phong (ktx_id, ten_phong, suc_chua, tien_phong) VALUES ($1, 'T1', 4, 1550000) RETURNING id`, [ktx]))[0].id;
  const [g1, g2, g3, g4] = (await q(
    `INSERT INTO giuong (phong_id, so_thu_tu) VALUES ($1, 1), ($1, 2), ($1, 3), ($1, 4) RETURNING id`, [phong],
  )).map((r) => r.id);

  let tam;
  await ok('thêm người mới chỉ với tên + giường: hồ sơ tạm, đang ở KTX, có trong danh sách đưa đón', async () => {
    const r = await themNguoiTam({ hoTen: 'Người mới A', giuongId: g1, ngayVao: '2026-12-01' });
    tam = r.cong_nhan_id;
    const h = await ho(tam);
    assert.equal(h.ho_so_tam, true);
    assert.equal(h.trang_thai, 'doi_viec');
    assert.equal(h.trang_thai_noi_o, 'ktx');
    assert.equal((await luot(tam))[0].giuong_id, g1);
    assert.equal((await q(`SELECT 1 FROM nhac_dua_don WHERE cong_nhan_id = $1`, [tam])).length, 1);
  });

  await ok('giường đã có người thì không tạo hồ sơ tạm', async () => {
    const truoc = (await q(`SELECT COUNT(*)::int AS c FROM cong_nhan`))[0].c;
    await loi(() => themNguoiTam({ hoTen: 'Người mới B', giuongId: g1, ngayVao: '2026-12-02' }), /Giường/);
    assert.equal((await q(`SELECT COUNT(*)::int AS c FROM cong_nhan`))[0].c, truoc);
  });

  await ok('gán vào hồ sơ thật: lượt ở và đưa đón chuyển sang, hồ sơ tạm bị ẩn', async () => {
    const that = await cn('Nguyễn Văn A');
    const r = await ganHoSoTam(tam, that);
    assert.equal(r.so_luot_o, 1);
    const l = await luot(that);
    assert.equal(l.length, 1);
    assert.equal(l[0].giuong_id, g1);
    assert.equal(iso(l[0].ngay_vao), '2026-12-01');
    assert.equal((await ho(that)).trang_thai_noi_o, 'ktx');
    assert.ok((await ho(tam)).deleted_at);
    assert.equal((await luot(tam)).length, 0);
    assert.equal((await q(`SELECT 1 FROM nhac_dua_don WHERE cong_nhan_id = $1`, [that])).length, 1);
    // Sơ đồ phòng: giường 1 giờ hiện tên hồ sơ thật, số người trong phòng không đổi
    const giuong = await ktxModel.findGiuongByPhong(phong);
    assert.equal(giuong.find((g) => g.id === g1).cong_nhan_ten, 'Nguyễn Văn A');
    assert.equal(giuong.filter((g) => g.cong_nhan_id).length, 1);
  });

  await ok('hồ sơ thật đang ở chỗ khác trùng ngày thì không gán, không đổi gì', async () => {
    const t = (await themNguoiTam({ hoTen: 'Người mới C', giuongId: g2, ngayVao: '2026-12-05' })).cong_nhan_id;
    const that = await cn('Trần Văn C');
    await ktxModel.xepGiuong(that, g3, '2026-12-01');
    await loi(() => ganHoSoTam(t, that), /trùng thời gian/);
    assert.equal((await luot(t)).length, 1);
    assert.equal((await ho(t)).deleted_at, null);
    assert.equal((await luot(that)).length, 1);
  });

  await ok('không gán vào một hồ sơ tạm khác', async () => {
    const t1 = (await themNguoiTam({ hoTen: 'Người mới D', giuongId: g4, ngayVao: '2026-12-05' })).cong_nhan_id;
    const t2 = (await q(`SELECT id FROM cong_nhan WHERE ho_ten = 'Người mới C'`))[0].id;
    await loi(() => ganHoSoTam(t1, t2), /hồ sơ công nhân thật/);
  });

  await ok('hồ sơ tạm đã trả phòng: chốt tiền chuyển sang hồ sơ thật', async () => {
    const t = (await q(`SELECT id FROM cong_nhan WHERE ho_ten = 'Người mới D'`))[0].id;
    const tp = (await luot(t))[0];
    await ktxModel.traPhong(tp.id, '2026-12-10');
    const that = await cn('Lê Văn D', 'nghi_viec');
    await ganHoSoTam(t, that);
    assert.equal((await q(`SELECT 1 FROM chot_tien_ktx WHERE cong_nhan_id = $1`, [t])).length, 0);
    assert.equal((await q(`SELECT 1 FROM chot_tien_ktx WHERE cong_nhan_id = $1`, [that])).length, 1);
    assert.equal(iso((await luot(that))[0].ngay_ra), '2026-12-10');
    assert.equal((await ho(that)).trang_thai_noi_o, 'chua_co_phong');
  });

  console.log(`\n${n} test hồ sơ tạm đều đạt`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
