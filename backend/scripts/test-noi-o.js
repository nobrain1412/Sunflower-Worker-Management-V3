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
  const phong = (await q(`INSERT INTO phong (ktx_id, ten_phong, suc_chua, tien_phong) VALUES ($1, 'P1', 4, 1550000) RETURNING id`, [ktx]))[0].id;
  // Tạo phòng thì DB tự sinh giường theo sức chứa; lấy 2 giường đầu
  const [g1, g2] = (await q(`SELECT id FROM giuong WHERE phong_id = $1 ORDER BY so_thu_tu LIMIT 2`, [phong])).map((r) => r.id);
  assert.ok(g1 && g2, 'phòng thử phải có ít nhất 2 giường');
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
    await ktxModel.xepGiuong(b, g1, '2026-11-01');
    await doiNoiO(b, { loai: 'phong_tro', phongTroId: tro, ngay: '2026-12-16' });
    assert.equal(iso((await luotKtx(b))[0].ngay_ra), '2026-12-15');
    const t = await luotTro(b);
    assert.equal(iso(t[0].ngay_vao), '2026-12-16');
    assert.equal(t[0].ngay_ra, null);
    assert.equal(await noiO(b), 'phong_tro');
    assert.equal((await q(`SELECT 1 FROM chot_tien_ktx WHERE cong_nhan_id = $1`, [b])).length, 1);
  });

  let c;
  await ok('phòng trọ → KTX: vào giường vừa trống', async () => {
    c = await cn('C');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-11-01')`, [c, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [c]);
    await doiNoiO(c, { loai: 'ktx', giuongId: g1, ngay: '2026-12-16' });
    assert.equal(iso((await luotTro(c))[0].ngay_ra), '2026-12-15');
    const k = await luotKtx(c);
    assert.equal(k[0].giuong_id, g1);
    assert.equal(await noiO(c), 'ktx');
  });

  await ok('giường đã có người: báo lỗi và KHÔNG đổi gì', async () => {
    const d = await cn('D');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-11-01')`, [d, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [d]);
    await assert.rejects(doiNoiO(d, { loai: 'ktx', giuongId: g1, ngay: '2026-12-16' }));
    assert.equal((await luotTro(d))[0].ngay_ra, null);
    assert.equal((await luotKtx(d)).length, 0);
    assert.equal(await noiO(d), 'phong_tro');
  });

  await ok('đổi ngay trong ngày vào: không bị chặn trùng ngày', async () => {
    const e = await cn('E');
    await q(`INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, '2026-12-16')`, [e, tro]);
    await q(`UPDATE cong_nhan SET trang_thai_noi_o = 'phong_tro' WHERE id = $1`, [e]);
    await doiNoiO(e, { loai: 'ktx', giuongId: g2, ngay: '2026-12-16' });
    assert.equal(iso((await luotTro(e))[0].ngay_ra), '2026-12-16');
    assert.equal(await noiO(e), 'ktx');
  });

  await ok('đang ở KTX mà đổi sang KTX: bảo dùng "Chuyển phòng"', async () => {
    await assert.rejects(doiNoiO(c, { loai: 'ktx', giuongId: g2, ngay: '2026-12-17' }), /Chuyển phòng/);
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
