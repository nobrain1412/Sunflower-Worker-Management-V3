/**
 * Test bộ lọc vender + công ty ở danh sách công nhân cho vai trò kế toán.
 *   node backend/scripts/test-loc-ke-toan.js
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
  const tag = `tlkt${Date.now()}`;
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
  const taoCn = async (ten, cty, vender) => {
    const { rows } = await db.query(
      `INSERT INTO cong_nhan (ho_ten, cong_ty_id, nguoi_tuyen_id, trang_thai) VALUES ($1, $2, $3, 'dang_lam') RETURNING id`,
      [`${ten} ${tag}`, cty, vender],
    );
    ids.cn.push(rows[0].id); return rows[0].id;
  };

  try {
    const venderA = await taoUser('venderA', 'vender');
    const venderB = await taoUser('venderB', 'vender');
    const keToanId = await taoUser('ketoan', 'ke_toan');
    const ctyX = await taoCty('Cty X');
    const ctyY = await taoCty('Cty Y');
    const cn1 = await taoCn('CN1', ctyX, venderA);
    const cn2 = await taoCn('CN2', ctyY, venderA);
    const cn3 = await taoCn('CN3', ctyX, venderB);
    const cn4 = await taoCn('CN4', null, null);

    const keToan = { id: keToanId, vai_tro: 'ke_toan' };
    const vender = { id: venderA, vai_tro: 'vender' };

    const danhSach = async (query) => {
      const r = await get(`/cong-nhan?limit=100&search=${tag}${query}`, keToan);
      assert.equal(r.status, 200);
      return r.body.data.map((c) => c.id).sort((a, b) => a - b);
    };

    await ok('kế toán lấy được danh sách vender để đổ vào bộ lọc', async () => {
      const r = await get('/users/venders', keToan);
      assert.equal(r.status, 200);
      const venderIds = r.body.data.map((u) => u.id);
      assert.ok(venderIds.includes(venderA));
      assert.ok(venderIds.includes(venderB));
    });

    await ok('kế toán lấy được danh sách công ty để đổ vào bộ lọc', async () => {
      const r = await get('/cong-ty?limit=100', keToan);
      assert.equal(r.status, 200);
      const ctyIds = r.body.data.map((c) => c.id);
      assert.ok(ctyIds.includes(ctyX));
      assert.ok(ctyIds.includes(ctyY));
    });

    await ok('vender vẫn không xem được danh sách vender', async () => {
      const r = await get('/users/venders', vender);
      assert.equal(r.status, 403);
    });

    await ok('kế toán không lọc thì thấy mọi công nhân', async () => {
      assert.deepEqual(await danhSach(''), [cn1, cn2, cn3, cn4]);
    });

    await ok('kế toán lọc theo vender', async () => {
      assert.deepEqual(await danhSach(`&vender_id=${venderA}`), [cn1, cn2]);
      assert.deepEqual(await danhSach('&vender_id=__empty__'), [cn4]);
    });

    await ok('kế toán lọc theo công ty', async () => {
      assert.deepEqual(await danhSach(`&cong_ty_id=${ctyX}`), [cn1, cn3]);
      assert.deepEqual(await danhSach('&cong_ty_id=__empty__'), [cn4]);
    });

    await ok('kế toán lọc theo cả vender và công ty', async () => {
      assert.deepEqual(await danhSach(`&vender_id=${venderA}&cong_ty_id=${ctyX}`), [cn1]);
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
