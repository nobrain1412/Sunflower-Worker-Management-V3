/**
 * Test tích hợp cho hồ sơ tạm ở KTX (chạy trên DB TRỐNG đã migrate — CI dùng).
 * KHÔNG chạy trên DB thật: script tạo dữ liệu thử.
 *   DATABASE_URL=... node backend/scripts/test-ho-so-tam.js
 */
const assert = require('node:assert/strict');
const db = require('../src/utils/db');
const ktxModel = require('../src/models/ktxModel');
const { themNguoiTam, themNguoiTamDuaDon, ganHoSoTam } = require('../src/models/hoSoTamModel');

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
  const phong2 = (await q(`INSERT INTO phong (ktx_id, ten_phong, tien_phong) VALUES ($1, 'T2', 1550000) RETURNING id`, [ktx]))[0].id;
  const phongNgung = (await q(`INSERT INTO phong (ktx_id, ten_phong, active) VALUES ($1, 'T9', FALSE) RETURNING id`, [ktx]))[0].id;

  let tam;
  await ok('thêm người mới chỉ với tên + phòng: hồ sơ tạm, đang ở KTX, có trong danh sách đưa đón', async () => {
    const r = await themNguoiTam({ hoTen: 'Người mới A', phongId: phong, ngayVao: '2026-12-01' });
    tam = r.cong_nhan_id;
    const h = await ho(tam);
    assert.equal(h.ho_so_tam, true);
    assert.equal(h.trang_thai, 'doi_viec');
    assert.equal(h.trang_thai_noi_o, 'ktx');
    assert.equal((await luot(tam))[0].phong_id, phong);
    assert.equal(h.so_dien_thoai, null);
    assert.equal((await q(`SELECT 1 FROM nhac_dua_don WHERE cong_nhan_id = $1`, [tam])).length, 1);
  });

  await ok('có số điện thoại thì lưu vào hồ sơ tạm', async () => {
    const r = await themNguoiTam({ hoTen: 'Người mới E', soDienThoai: '0912345678', phongId: phong2, ngayVao: '2026-12-01' });
    assert.equal(r.so_dien_thoai, '0912345678');
    assert.equal((await ho(r.cong_nhan_id)).so_dien_thoai, '0912345678');
  });

  await ok('phòng ngừng hoạt động thì không tạo hồ sơ tạm', async () => {
    const truoc = (await q(`SELECT COUNT(*)::int AS c FROM cong_nhan`))[0].c;
    await loi(() => themNguoiTam({ hoTen: 'Người mới B', phongId: phongNgung, ngayVao: '2026-12-02' }), /ngừng hoạt động/);
    assert.equal((await q(`SELECT COUNT(*)::int AS c FROM cong_nhan`))[0].c, truoc);
  });

  await ok('gán vào hồ sơ thật: lượt ở và đưa đón chuyển sang, hồ sơ tạm bị ẩn', async () => {
    const that = await cn('Nguyễn Văn A');
    const r = await ganHoSoTam(tam, that);
    assert.equal(r.so_luot_o, 1);
    const l = await luot(that);
    assert.equal(l.length, 1);
    assert.equal(l[0].phong_id, phong);
    assert.equal(iso(l[0].ngay_vao), '2026-12-01');
    assert.equal((await ho(that)).trang_thai_noi_o, 'ktx');
    assert.ok((await ho(tam)).deleted_at);
    assert.equal((await luot(tam)).length, 0);
    assert.equal((await q(`SELECT 1 FROM nhac_dua_don WHERE cong_nhan_id = $1`, [that])).length, 1);
    // Phòng giờ hiện tên hồ sơ thật, số người trong phòng không đổi
    const nguoi = await ktxModel.findNguoiOByPhong(phong);
    assert.equal(nguoi.length, 1);
    assert.equal(nguoi[0].cong_nhan_ten, 'Nguyễn Văn A');
  });

  await ok('hồ sơ thật đang ở chỗ khác trùng ngày thì không gán, không đổi gì', async () => {
    const t = (await themNguoiTam({ hoTen: 'Người mới C', phongId: phong, ngayVao: '2026-12-05' })).cong_nhan_id;
    const that = await cn('Trần Văn C');
    await ktxModel.xepPhong(that, phong, '2026-12-01');
    await loi(() => ganHoSoTam(t, that), /trùng thời gian/);
    assert.equal((await luot(t)).length, 1);
    assert.equal((await ho(t)).deleted_at, null);
    assert.equal((await luot(that)).length, 1);
  });

  await ok('không gán vào một hồ sơ tạm khác', async () => {
    const t1 = (await themNguoiTam({ hoTen: 'Người mới D', phongId: phong, ngayVao: '2026-12-05' })).cong_nhan_id;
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

  await ok('thêm người mới từ Đưa đón: hồ sơ tạm chưa có phòng, có trong danh sách ngày đã chọn', async () => {
    const r = await themNguoiTamDuaDon({ hoTen: 'Người mới F', soDienThoai: '0987654321', ngay: '2026-12-30' });
    const h = await ho(r.cong_nhan_id);
    assert.equal(h.ho_so_tam, true);
    assert.equal(h.trang_thai, 'doi_viec');
    assert.equal(h.trang_thai_noi_o, 'chua_co_phong');
    assert.equal(h.so_dien_thoai, '0987654321');
    assert.equal((await luot(r.cong_nhan_id)).length, 0);
    const nhac = await q(`SELECT * FROM nhac_dua_don WHERE cong_nhan_id = $1`, [r.cong_nhan_id]);
    assert.equal(nhac.length, 1);
    assert.equal(iso(nhac[0].ngay), '2026-12-30');
    assert.equal(nhac[0].trang_thai, 'cho');
  });

  await ok('hồ sơ tạm từ Đưa đón hiện trong danh sách xếp phòng, xếp được và gán được vào hồ sơ thật', async () => {
    const t = (await q(`SELECT id FROM cong_nhan WHERE ho_ten = 'Người mới F'`))[0].id;
    const ds = await ktxModel.findUngVienXepPhong({ search: 'Người mới F' });
    assert.ok(ds.some((x) => x.id === t && x.ho_so_tam === true));
    await ktxModel.xepPhong(t, phong2, '2026-12-30');
    const that = await cn('Phạm Văn F', 'moi_vao');
    await ganHoSoTam(t, that);
    assert.equal((await luot(that)).length, 1);
    assert.equal((await q(`SELECT 1 FROM nhac_dua_don WHERE cong_nhan_id = $1`, [that])).length >= 1, true);
    assert.ok((await ho(t)).deleted_at);
  });

  await ok('người đợi việc có hồ sơ thật vẫn không vào danh sách xếp phòng (giữ như cũ)', async () => {
    const id = await cn('Đợi Việc G', 'doi_viec');
    const ds = await ktxModel.findUngVienXepPhong({ search: 'Đợi Việc G' });
    assert.ok(!ds.some((x) => x.id === id));
  });

  console.log(`\n${n} test hồ sơ tạm đều đạt`);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
