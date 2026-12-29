/**
 * Test tích hợp cho luồng chỗ ở (chạy trên DB TRỐNG đã migrate — CI dùng).
 * KHÔNG chạy trên DB thật: script tạo và xoá dữ liệu thử.
 *   DATABASE_URL=... node backend/scripts/test-noi-o.js
 */
const assert = require('node:assert/strict');
const db = require('../src/utils/db');
const ktxModel = require('../src/models/ktxModel');
const chotTienKtxModel = require('../src/models/chotTienKtxModel');
const { doiNoiO } = require('../src/models/doiNoiOModel');

if (!/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL || '')) {
  console.error('Chỉ chạy trên DB local/CI.');
  process.exit(1);
}

const q = async (sql, p = []) => (await db.query(sql, p)).rows;
const iso = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
let n = 0;
async function ok(ten, fn) { await fn(); n++; console.log('✓', ten); }

async function cn(ten) {
  return (await q(`INSERT INTO cong_nhan (ho_ten, trang_thai) VALUES ($1, 'dang_lam') RETURNING id`, [ten]))[0].id;
}
const luotKtx = (id) => q(`SELECT * FROM thue_phong WHERE cong_nhan_id = $1 ORDER BY id`, [id]);
const luotTro = (id) => q(`SELECT * FROM thue_phong_tro WHERE cong_nhan_id = $1 ORDER BY id`, [id]);
const noiO = async (id) => (await q(`SELECT trang_thai_noi_o FROM cong_nhan WHERE id = $1`, [id]))[0].trang_thai_noi_o;

(async () => {
  const ktx = (await q(`INSERT INTO ky_tuc_xa (ten) VALUES ('KTX thử') RETURNING id`))[0].id;
  const phong = (await q(`INSERT INTO phong (ktx_id, ten_phong, suc_chua, tien_phong) VALUES ($1, 'P1', 2, 1550000) RETURNING id`, [ktx]))[0].id;
  const phong2 = (await q(`INSERT INTO phong (ktx_id, ten_phong, tien_phong) VALUES ($1, 'P2', 1550000) RETURNING id`, [ktx]))[0].id;
  const phongNgung = (await q(`INSERT INTO phong (ktx_id, ten_phong, active) VALUES ($1, 'P9', FALSE) RETURNING id`, [ktx]))[0].id;
  const tro = (await q(`INSERT INTO phong_tro (ten) VALUES ('Trọ thử') RETURNING id`))[0].id;

  await ok('báo nghỉ: trả cả phòng trọ, về "chưa có phòng"', async () => {
    const a = await cn('A');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-11-01')`, [a, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [a]);
    await ktxModel.dongLuotOKtxKhiNghi([a], '2026-12-10');
    assert.equal(iso((await luotTro(a))[0].ngay_ra), '2026-12-10');
    assert.equal(await noiO(a), 'chua_co_phong');
  });

  let b;
  await ok('KTX → phòng trọ: lượt KTX kết thúc hôm trước, có chốt tiền', async () => {
    b = await cn('B');
    await ktxModel.xepPhong(b, phong, '2026-11-01');
    await doiNoiO(b, { loai: 'phong_tro', phongTroId: tro, ngay: '2026-12-16' });
    assert.equal(iso((await luotKtx(b))[0].ngay_ra), '2026-12-15');
    const t = await luotTro(b);
    assert.equal(iso(t[0].ngay_vao), '2026-12-16');
    assert.equal(t[0].ngay_ra, null);
    assert.equal(await noiO(b), 'phong_tro');
    assert.equal((await q(`SELECT 1 FROM chot_tien_ktx WHERE cong_nhan_id = $1`, [b])).length, 1);
  });

  let c;
  await ok('phòng trọ → KTX: vào phòng', async () => {
    c = await cn('C');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-11-01')`, [c, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [c]);
    await doiNoiO(c, { loai: 'ktx', phongId: phong, ngay: '2026-12-16' });
    assert.equal(iso((await luotTro(c))[0].ngay_ra), '2026-12-15');
    const k = await luotKtx(c);
    assert.equal(k[0].phong_id, phong);
    assert.equal(k[0].giuong_id, null);
    assert.equal(await noiO(c), 'ktx');
  });

  await ok('phòng đã ngừng hoạt động: báo lỗi và KHÔNG đổi gì', async () => {
    const d = await cn('D');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-11-01')`, [d, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [d]);
    await assert.rejects(doiNoiO(d, { loai: 'ktx', phongId: phongNgung, ngay: '2026-12-16' }), /ngừng hoạt động/);
    assert.equal((await luotTro(d))[0].ngay_ra, null);
    assert.equal((await luotKtx(d)).length, 0);
    assert.equal(await noiO(d), 'phong_tro');
  });

  await ok('đổi ngay trong ngày vào: không bị chặn trùng ngày', async () => {
    const e = await cn('E');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-12-16')`, [e, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [e]);
    await doiNoiO(e, { loai: 'ktx', phongId: phong, ngay: '2026-12-16' });
    assert.equal(iso((await luotTro(e))[0].ngay_ra), '2026-12-16');
    assert.equal(await noiO(e), 'ktx');
  });

  await ok('đang ở KTX mà đổi sang KTX: bảo dùng "Chuyển phòng"', async () => {
    await assert.rejects(doiNoiO(c, { loai: 'ktx', phongId: phong2, ngay: '2026-12-17' }), /Chuyển phòng/);
  });

  await ok('không giới hạn số người: xếp vượt sức chứa cũ vẫn được', async () => {
    // P1 có suc_chua cũ = 2 và đang có C, E ở; xếp thêm 3 người nữa
    for (const ten of ['G1', 'G2', 'G3']) {
      await ktxModel.xepPhong(await cn(ten), phong, '2026-12-18');
    }
    const nguoi = await ktxModel.findNguoiOByPhong(phong);
    assert.equal(nguoi.length, 5);
    const ds = await ktxModel.findPhongByKtx(ktx);
    assert.equal(ds.find((p) => p.id === phong).so_dang_o, 5);
  });

  await ok('chuyển phòng: lượt cũ ra hôm trước, lượt mới ở phòng mới; cùng phòng thì báo lỗi', async () => {
    await ktxModel.chuyenPhong(c, phong2, '2026-12-20');
    const k = await luotKtx(c);
    assert.equal(iso(k[0].ngay_ra), '2026-12-19');
    assert.equal(k[1].phong_id, phong2);
    assert.equal(k[1].ngay_ra, null);
    await assert.rejects(ktxModel.chuyenPhong(c, phong2, '2026-12-21'), /khác phòng hiện tại/);
  });

  await ok('chuyển ngay trong ngày vào: chỉ đổi phòng của lượt đó', async () => {
    const h = await cn('H');
    await ktxModel.xepPhong(h, phong, '2026-12-22');
    await ktxModel.chuyenPhong(h, phong2, '2026-12-22');
    const k = await luotKtx(h);
    assert.equal(k.length, 1);
    assert.equal(k[0].phong_id, phong2);
  });

  await ok('dòng cũ chỉ ghi giường (bản code cũ) vẫn tự có phòng', async () => {
    const g = (await q(`INSERT INTO giuong (phong_id, so_thu_tu) VALUES ($1, 1) RETURNING id`, [phong2]))[0].id;
    const i = await cn('I');
    const r = (await q(
      `INSERT INTO thue_phong (cong_nhan_id, giuong_id, ngay_vao) VALUES ($1, $2, '2026-12-01') RETURNING phong_id`, [i, g],
    ))[0];
    assert.equal(r.phong_id, phong2);
  });

  await ok('báo cáo tháng chia tiền theo phòng như cũ', async () => {
    const { rows } = await ktxModel.findHoaDonKtxReport(12, 2026);
    const p2 = rows.filter((r) => r.ten_phong === 'P2');
    assert.ok(p2.length >= 2);
    assert.ok(p2.every((r) => r.so_ngay > 0));
  });

  await ok('chốt tiền lỗi trong transaction không làm mất việc đang làm', async () => {
    const f = await cn('F');
    await db.withTransaction(async (client) => {
      await client.query(`UPDATE cong_nhan SET ghi_chu = 'đã lưu' WHERE id = $1`, [f]);
      const r = await chotTienKtxModel.chotTienAnToan('khong-phai-so', client);
      assert.equal(r, null);
    });
    assert.equal((await q(`SELECT ghi_chu FROM cong_nhan WHERE id = $1`, [f]))[0].ghi_chu, 'đã lưu');
  });

  console.log(`${n} test chỗ ở đều đạt`);
  await db.end();
})().catch(async (err) => {
  console.error('✗', err);
  try { await db.end(); } catch { /* bỏ qua */ }
  process.exit(1);
});
