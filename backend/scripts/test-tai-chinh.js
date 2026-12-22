/**
 * Test sổ tài chính: ngày theo giờ VN, quyền gắn CN, nợ ứng, riêng tư dashboard, nhập bằng AI.
 *   node backend/scripts/test-tai-chinh.js
 * Cần DATABASE_URL trỏ tới DB đã chạy migration (CI có sẵn). AI Gemini được giả lập, không gọi mạng.
 */
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-not-a-secret';
delete process.env.GEMINI_API_KEY;

const app = require('../src/app');
const db = require('../src/utils/db');
const { homNayVN } = require('../src/utils/gioVN');

let n = 0;
async function ok(ten, fn) { await fn(); n++; console.log('✓', ten); }
const token = (u) => jwt.sign(u, process.env.JWT_SECRET, { expiresIn: '5m' });

// Giả lập Gemini: chặn mọi fetch tới generativelanguage.googleapis.com
const realFetch = global.fetch;
let geminiTraVe = null;
let geminiGoi = 0;
global.fetch = async (url, opts) => {
  if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
    geminiGoi++;
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(geminiTraVe) }] } }],
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }
  return realFetch(url, opts);
};

async function main() {
  const tag = `ttc${Date.now()}`;
  const ids = { user: [], cty: [], cn: [], dm: [] };
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;

  async function call(method, path, user, body) {
    const res = await fetch(base + path, {
      method,
      headers: { Authorization: `Bearer ${token(user)}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
  }
  const taoUser = async (ten, vaiTro) => {
    const { rows } = await db.query(
      `INSERT INTO users (ten_dang_nhap, mat_khau_hash, ho_ten, vai_tro, active) VALUES ($1, 'x', $2, $3, TRUE) RETURNING id`,
      [`${tag}_${ten}`, `${ten} ${tag}`, vaiTro],
    );
    ids.user.push(rows[0].id); return { id: rows[0].id, vai_tro: vaiTro };
  };
  const taoCty = async (ten) => {
    const { rows } = await db.query('INSERT INTO cong_ty (ten_cong_ty) VALUES ($1) RETURNING id', [`${ten} ${tag}`]);
    ids.cty.push(rows[0].id); return rows[0].id;
  };
  const taoCn = async (ten, cty, nguoiTuyen) => {
    const { rows } = await db.query(
      `INSERT INTO cong_nhan (ho_ten, cong_ty_id, nguoi_tuyen_id, trang_thai) VALUES ($1, $2, $3, 'dang_lam') RETURNING id`,
      [`${ten} ${tag}`, cty, nguoiTuyen],
    );
    ids.cn.push(rows[0].id); return rows[0].id;
  };

  try {
    const admin = await taoUser('admin', 'admin');
    const ql = await taoUser('ql', 'quan_ly');
    const venA = await taoUser('venA', 'vender');
    const ctv = await taoUser('ctv', 'cong_tac_vien');
    const ctyX = await taoCty('X');
    const ctyY = await taoCty('Y');
    await db.query('INSERT INTO quan_ly_cong_ty (user_id, cong_ty_id) VALUES ($1, $2)', [ql.id, ctyX]);
    const cnX = await taoCn('CNX', ctyX, venA.id);
    const cnY = await taoCn('CNY', ctyY, null);

    await ok('không gửi ngày thì lưu theo ngày hôm nay giờ VN (không lỗi)', async () => {
      const r = await call('POST', '/tai-chinh', admin, { loai: 'tieu', so_tien: 30000, ghi_chu: tag });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      const { rows } = await db.query(`SELECT to_char(ngay, 'YYYY-MM-DD') AS d FROM giao_dich_tai_chinh WHERE id = $1`, [r.body.data.id]);
      assert.equal(rows[0].d, homNayVN());
    });

    await ok('vender ghi khoản Chi cho CN mình tuyển (nút Chuyển khoản) được', async () => {
      const r = await call('POST', '/tai-chinh', venA, { loai: 'chi', so_tien: 500000, cong_nhan_id: cnX });
      assert.equal(r.status, 201, JSON.stringify(r.body));
    });

    await ok('vender không ghi được cho CN người khác, không ghi được khoản Tiêu', async () => {
      assert.equal((await call('POST', '/tai-chinh', venA, { loai: 'chi', so_tien: 1000, cong_nhan_id: cnY })).status, 403);
      assert.equal((await call('POST', '/tai-chinh', venA, { loai: 'tieu', so_tien: 1000 })).status, 403);
      assert.equal((await call('POST', '/tai-chinh', venA, { loai: 'chi', so_tien: 1000 })).status, 403);
    });

    await ok('quản lý không gắn được khoản Chi vào CN công ty khác', async () => {
      assert.equal((await call('POST', '/tai-chinh', ql, { loai: 'chi', so_tien: 1000, cong_nhan_id: cnY })).status, 403);
      assert.equal((await call('POST', '/tai-chinh', ql, { loai: 'chi', so_tien: 200000, cong_nhan_id: cnX })).status, 201);
    });

    await ok('"Còn nợ ứng" tính cả khoản Chi gắn CN; quản lý công ty xem được', async () => {
      const r = await call('GET', `/cong-nhan/${cnX}/tong-ung`, ql);
      assert.equal(r.status, 200);
      assert.equal(Number(r.body.data.tong_ung), 700000);
      assert.equal(Number(r.body.data.con_no), 700000);
    });

    await ok('cộng tác viên vào được sổ tài chính của mình', async () => {
      assert.equal((await call('GET', '/tai-chinh', ctv)).status, 200);
    });

    await ok('ngày hoàn tiền theo giờ VN', async () => {
      const { rows } = await db.query(
        `SELECT id FROM giao_dich_tai_chinh WHERE created_by = $1 AND cong_nhan_id = $2`, [ql.id, cnX]);
      const r = await call('PATCH', `/tai-chinh/${rows[0].id}/hoan-tien`, ql, { so_tien_da_hoan: 50000 });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const d = await db.query(`SELECT to_char(ngay_hoan, 'YYYY-MM-DD') AS d FROM giao_dich_tai_chinh WHERE id = $1`, [rows[0].id]);
      assert.equal(d.rows[0].d, homNayVN());
    });

    await ok('trang chủ admin không hiện giao dịch trong sổ của người khác', async () => {
      const r = await call('GET', '/dashboard', admin);
      assert.equal(r.status, 200);
      const gd = r.body.data.hoat_dong.filter((h) => h.loai === 'giao_dich');
      const cuaNguoiKhac = await db.query(
        `SELECT id FROM giao_dich_tai_chinh WHERE created_by = ANY($1)`, [[ql.id, venA.id]]);
      for (const row of cuaNguoiKhac.rows) assert.ok(!gd.some((h) => h.id === row.id));
    });

    await ok('chưa có GEMINI_API_KEY thì AI tắt, không gọi ra ngoài', async () => {
      const t = await call('GET', '/tai-chinh/ai/trang-thai', admin);
      assert.equal(t.body.data.bat, false);
      const r = await call('POST', '/tai-chinh/ai/phan-tich', admin, { cau: 'tiêu 50k ăn sáng' });
      assert.equal(r.status, 503);
      assert.equal(geminiGoi, 0);
    });

    process.env.GEMINI_API_KEY = 'test-key';
    const { rows: dmRows } = await db.query(
      `INSERT INTO danh_muc_giao_dich (ten, loai, user_id) VALUES ($1, 'tieu', $2) RETURNING id`,
      [`Ăn uống ${tag}`, admin.id]);
    ids.dm.push(dmRows[0].id);

    await ok('AI tách câu nói thành khoản Tiêu đúng danh mục, chưa lưu gì', async () => {
      geminiTraVe = { loai: 'tieu', so_tien: 50000, danh_muc_id: dmRows[0].id, ghi_chu: 'ăn sáng', ngay: null };
      const truoc = await db.query('SELECT COUNT(*)::int AS c FROM giao_dich_tai_chinh WHERE created_by = $1', [admin.id]);
      const r = await call('POST', '/tai-chinh/ai/phan-tich', admin, { cau: 'tiêu 50k ăn sáng' });
      assert.equal(r.status, 200, JSON.stringify(r.body));
      assert.deepEqual(r.body.data, {
        loai: 'tieu', so_tien: 50000, danh_muc_id: dmRows[0].id,
        danh_muc_ten: `Ăn uống ${tag}`, ghi_chu: 'ăn sáng', ngay: homNayVN(),
      });
      const sau = await db.query('SELECT COUNT(*)::int AS c FROM giao_dich_tai_chinh WHERE created_by = $1', [admin.id]);
      assert.equal(sau.rows[0].c, truoc.rows[0].c);
    });

    await ok('AI trả danh mục lạ / sai loại / ngày tương lai thì bị bỏ', async () => {
      geminiTraVe = { loai: 'thu', so_tien: '1200000.4', danh_muc_id: dmRows[0].id, ghi_chu: 'x', ngay: '2999-01-01' };
      const r = await call('POST', '/tai-chinh/ai/phan-tich', admin, { cau: 'thu 1tr2' });
      assert.equal(r.status, 200);
      assert.equal(r.body.data.danh_muc_id, null);
      assert.equal(r.body.data.so_tien, 1200000);
      assert.equal(r.body.data.ngay, homNayVN());
    });

    await ok('AI trả rác thì báo chưa hiểu; vender không dùng được AI', async () => {
      geminiTraVe = { loai: 'abc' };
      assert.equal((await call('POST', '/tai-chinh/ai/phan-tich', admin, { cau: '???' })).status, 422);
      assert.equal((await call('POST', '/tai-chinh/ai/phan-tich', venA, { cau: 'tiêu 50k' })).status, 403);
    });

    console.log(`\n${n} ca đạt`);
  } finally {
    await db.query('DELETE FROM hoat_dong_log WHERE cong_nhan_id = ANY($1)', [ids.cn]).catch(() => {});
    await db.query('DELETE FROM giao_dich_tai_chinh WHERE created_by = ANY($1)', [ids.user]);
    await db.query('DELETE FROM danh_muc_giao_dich WHERE id = ANY($1)', [ids.dm]);
    await db.query('DELETE FROM quan_ly_cong_ty WHERE user_id = ANY($1)', [ids.user]);
    await db.query('DELETE FROM phan_cong WHERE cong_nhan_id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM cong_nhan WHERE id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM cong_ty WHERE id = ANY($1)', [ids.cty]);
    await db.query('DELETE FROM users WHERE id = ANY($1)', [ids.user]);
    server.close();
    await db.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
