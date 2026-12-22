/**
 * Test thống kê người vào trong ngày trên dashboard của kế toán.
 *   node backend/scripts/test-dashboard-ke-toan.js
 * Cần DATABASE_URL trỏ tới DB đã chạy migration (CI có sẵn) và JWT_SECRET.
 * Tự tạo dữ liệu mẫu, gọi API thật qua app Express, rồi dọn sạch khi xong.
 */
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-not-a-secret';

const app = require('../src/app');
const db = require('../src/utils/db');

let n = 0;
async function ok(ten, fn) { await fn(); n++; console.log('✓', ten); }

function token(user) {
  return jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '5m' });
}

async function main() {
  const tag = `tdkt${Date.now()}`;
  const ids = { user: [], cty: [], cn: [] };
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function get(path, user) {
    const res = await fetch(base + path, { headers: { Authorization: `Bearer ${token(user)}` } });
    return { status: res.status, body: await res.json().catch(() => null) };
  }

  const taoUser = async (ten, vaiTro) => {
    const { rows } = await db.query(
      `INSERT INTO users (ten_dang_nhap, mat_khau_hash, ho_ten, vai_tro, active) VALUES ($1, 'x', $2, $3, TRUE) RETURNING id`,
      [`${tag}_${ten}`, `${ten} ${tag}`, vaiTro],
    );
    ids.user.push(rows[0].id); return rows[0].id;
  };
  const taoCty = async (ten) => {
    const { rows } = await db.query('INSERT INTO cong_ty (ten_cong_ty) VALUES ($1) RETURNING id', [`${ten} ${tag}`]);
    ids.cty.push(rows[0].id); return rows[0].id;
  };
  // lechNgay: 0 = vào hôm nay, -1 = vào hôm qua
  const taoCn = async (ten, cty, vender, lechNgay) => {
    const { rows } = await db.query(
      `INSERT INTO cong_nhan (ho_ten, cong_ty_id, nguoi_tuyen_id, trang_thai, ngay_vao_lam)
       VALUES ($1, $2, $3, 'dang_lam', CURRENT_DATE + $4::int) RETURNING id`,
      [`${ten} ${tag}`, cty, vender, lechNgay],
    );
    ids.cn.push(rows[0].id); return rows[0].id;
  };

  try {
    const vender = await taoUser('vender', 'vender');
    const keToanId = await taoUser('ketoan', 'ke_toan');
    const adminId = await taoUser('admin', 'admin');
    const ctyX = await taoCty('Cty X');
    const cnHomNay1 = await taoCn('CN hom nay 1', ctyX, vender, 0);
    const cnHomNay2 = await taoCn('CN hom nay 2', null, null, 0);
    const cnHomQua = await taoCn('CN hom qua', ctyX, vender, -1);

    const keToan = { id: keToanId, vai_tro: 'ke_toan' };
    const admin = { id: adminId, vai_tro: 'admin' };
    const venderUser = { id: vender, vai_tro: 'vender' };

    const rKt = await get('/dashboard', keToan);
    const rAd = await get('/dashboard', admin);

    await ok('kế toán mở được dashboard', async () => {
      assert.equal(rKt.status, 200);
    });

    await ok('kế toán thấy danh sách người vào hôm nay của toàn hệ thống, không có người vào hôm qua', async () => {
      const homNay = rKt.body.data.cn_vao_hom_nay.map((c) => c.id);
      assert.ok(homNay.includes(cnHomNay1));
      assert.ok(homNay.includes(cnHomNay2), 'người chưa gán công ty / người tuyển vẫn phải có');
      assert.ok(!homNay.includes(cnHomQua));
      assert.ok(rKt.body.data.kpi.cn_moi_hom_nay >= 2);
    });

    await ok('kế toán thấy số vào hôm nay theo công ty và theo vender', async () => {
      const cty = rKt.body.data.cn_theo_cong_ty.find((c) => c.id === ctyX);
      assert.equal(Number(cty.vao_hom_nay), 1);
      assert.equal(Number(cty.so_luong_cn), 2);
      const v = rKt.body.data.cn_theo_vender.find((u) => u.id === vender);
      assert.equal(Number(v.moi_hom_nay), 1);
      assert.ok(rKt.body.data.khong_nguoi_tuyen.moi_hom_nay >= 1);
      assert.ok(rKt.body.data.chua_phan_cong.vao_hom_nay >= 1);
    });

    await ok('số của kế toán khớp số của admin', async () => {
      assert.equal(rAd.status, 200);
      const { ktx_tong_giuong, ktx_dang_o, ktx_phan_tram, ...kpiAdmin } = rAd.body.data.kpi;
      assert.deepEqual(rKt.body.data.kpi, kpiAdmin);
      assert.deepEqual(rKt.body.data.cn_theo_cong_ty, rAd.body.data.cn_theo_cong_ty);
      assert.deepEqual(rKt.body.data.cn_vao_hom_nay, rAd.body.data.cn_vao_hom_nay);
    });

    await ok('kế toán chỉ xem thống kê người vào: không có KTX hay hoạt động hệ thống', async () => {
      assert.equal(rKt.body.data.phong_ktx, undefined);
      assert.equal(rKt.body.data.hoat_dong, undefined);
      assert.equal(rKt.body.data.kpi.ktx_phan_tram, undefined);
      assert.ok(Array.isArray(rAd.body.data.phong_ktx), 'admin vẫn có KTX');
    });

    await ok('vender vẫn chỉ thấy dashboard của mình, không có thống kê toàn hệ thống', async () => {
      const r = await get('/dashboard', venderUser);
      assert.equal(r.status, 200);
      assert.equal(r.body.data.cn_vao_hom_nay, undefined);
      assert.equal(r.body.data.kpi.cn_moi_hom_nay, 1);
      assert.equal(r.body.data.kpi.tong_cong_nhan, 2);
    });

    console.log(`\n${n} ca đạt`);
  } finally {
    await db.query('DELETE FROM hoat_dong_log WHERE cong_nhan_id = ANY($1)', [ids.cn]).catch(() => {});
    await db.query('DELETE FROM phan_cong WHERE cong_nhan_id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM cong_nhan WHERE id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM cong_ty WHERE id = ANY($1)', [ids.cty]);
    await db.query('DELETE FROM users WHERE id = ANY($1)', [ids.user]);
    server.close();
    await db.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
