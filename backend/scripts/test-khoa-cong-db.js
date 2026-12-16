/**
 * Test khoá cổng CÓ DB (chạy trong CI sau migration), dùng client Tuya giả (TUYA_MOCK).
 * Kiểm tra: đồng bộ, chống trùng, gắn công nhân theo số vân tay, cảnh báo giờ làm,
 * cảnh báo sai nhiều lần, gán sau thì nhận lại log cũ, và các API chính.
 *   DATABASE_URL=... JWT_SECRET=... node backend/scripts/test-khoa-cong-db.js
 */
process.env.TUYA_MOCK = 'true';
process.env.TUYA_SYNC_NGAY_DAU = '7';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

if (!process.env.DATABASE_URL && !process.env.PGHOST && !process.env.DB_HOST) {
  console.log('Bỏ qua test-khoa-cong-db: không có DATABASE_URL');
  process.exit(0);
}
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'test-only';

const db = require('../src/utils/db');
const app = require('../src/app');
const { dongBo } = require('../src/services/khoaCong/khoaCongService');

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const token = jwt.sign({ id: 1, vai_tro: 'admin' }, process.env.JWT_SECRET, { expiresIn: '5m' });
  const api = async (method, path, body) => {
    const r = await fetch(base + path, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json() };
  };
  let n = 0;
  const ok = (ten) => { n++; console.log('✓', ten); };

  try {
    const tag = `test-${Date.now()}`;
    const cn = (await db.query(
      `INSERT INTO cong_nhan (ho_ten, trang_thai) VALUES ($1, 'dang_lam'), ($2, 'dang_lam') RETURNING id`,
      [`CN A ${tag}`, `CN B ${tag}`],
    )).rows;
    // Chỉ để khoá test được đồng bộ: tắt các khoá khác (DB test)
    await db.query('UPDATE khoa_cong SET dang_hoat_dong = FALSE');

    const tao = await api('POST', '/khoa-cong/cai-dat/khoa', { ten: `Cổng KTX ${tag}`, dia_chi: 'Số 1 đường A', chieu: 'vao' });
    assert.equal(tao.status, 201, JSON.stringify(tao.body));
    const khoaId = tao.body.data.id;
    ok('thêm khoá có tên + địa chỉ');

    const gan = await api('POST', '/khoa-cong/van-tay', { khoa_cong_id: khoaId, ma_so: 3, cong_nhan_id: cn[0].id, tu_ngay: '2020-01-01' });
    assert.equal(gan.status, 201, JSON.stringify(gan.body));
    const trung = await api('POST', '/khoa-cong/van-tay', { khoa_cong_id: khoaId, ma_so: '3', cong_nhan_id: cn[1].id });
    assert.equal(trung.status, 409);
    ok('gán vân tay số 3, gán trùng bị chặn');

    const kq1 = await dongBo();
    assert.equal(kq1.chay, true, JSON.stringify(kq1));
    assert.ok(kq1.so_log_moi > 20, `ít log: ${kq1.so_log_moi}`);
    ok(`đồng bộ lần đầu: ${kq1.so_log_moi} lượt, ${kq1.so_canh_bao_moi} cảnh báo`);

    await db.query('UPDATE khoa_cong SET dong_bo_den = NULL WHERE id = $1', [khoaId]);
    const kq2 = await dongBo();
    assert.equal(kq2.so_log_moi, 0);
    ok('đồng bộ lại cùng khoảng thời gian không tạo trùng');

    const log3 = await api('GET', `/khoa-cong/log?khoa_cong_id=${khoaId}&cong_nhan_id=${cn[0].id}`);
    assert.ok(log3.body.data.length > 0 && log3.body.data.every((l) => l.ma_so === '3' && l.khoa_dia_chi === 'Số 1 đường A'));
    ok('log vân tay số 3 gắn đúng công nhân A, kèm địa chỉ khoá');

    const sai = await api('GET', `/khoa-cong/log?khoa_cong_id=${khoaId}&loai_su_kien=khong_nhan_dien`);
    assert.ok(sai.body.data.length >= 3 && sai.body.data.every((l) => l.cong_nhan_id === null));
    ok('lần vân tay không nhận diện được có log, không gắn ai');

    const cb = (await db.query(
      `SELECT c.loai, c.cong_nhan_id, to_char(c.thoi_gian AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') AS gio
         FROM khoa_cong_canh_bao c WHERE c.khoa_cong_id = $1`, [khoaId],
    )).rows;
    const gioLam = cb.filter((c) => c.loai === 'gio_lam');
    assert.ok(gioLam.length > 0 && gioLam.every((c) => c.gio === '10:12' && c.cong_nhan_id === cn[0].id),
      JSON.stringify(gioLam));
    assert.ok(cb.some((c) => c.loai === 'sai_nhieu_lan'));
    ok('cảnh báo: A mở cổng 10:12 (trong ca 08–17) + chuỗi vân tay sai');

    const chuaGan = await api('GET', '/khoa-cong/chua-gan');
    assert.ok(chuaGan.body.data.some((x) => x.khoa_cong_id === khoaId && x.ma_so === '1'));
    const gan1 = await api('POST', '/khoa-cong/van-tay', { khoa_cong_id: khoaId, ma_so: '1', cong_nhan_id: cn[1].id, tu_ngay: '2020-01-01' });
    assert.ok(gan1.body.data.so_log_gan_lai > 0);
    ok(`gán sau: số 1 → B nhận lại ${gan1.body.data.so_log_gan_lai} lượt cũ`);

    const ds = await api('GET', `/khoa-cong/canh-bao?trang_thai=can_kiem_tra&cong_nhan_id=${cn[0].id}`);
    const xl = await api('PUT', `/khoa-cong/canh-bao/${ds.body.data[0].id}`, { trang_thai: 'hop_le', ghi_chu: 'Nghỉ giữa ca' });
    assert.equal(xl.body.data.trang_thai, 'hop_le');
    ok('đánh dấu cảnh báo đã kiểm tra, có ghi chú');

    const hs = await api('GET', `/khoa-cong/cong-nhan/${cn[0].id}`);
    assert.ok(hs.body.data.log.length > 0 && hs.body.data.van_tay.length === 1);
    const tt = await api('GET', '/khoa-cong/trang-thai');
    assert.equal(tt.body.data.mock, true);
    ok('API hồ sơ công nhân + trạng thái');

    const ca = await api('POST', '/khoa-cong/cai-dat/ca', { ten: 'Ca đêm', gio_bat_dau: '22:00', gio_ket_thuc: '06:00', ngay_trong_tuan: [1, 2, 3, 4, 5], phut_dem: 10 });
    assert.equal(ca.status, 201);
    const apDung = await api('POST', '/khoa-cong/cai-dat/ap-dung-ca', { cong_nhan_id: cn[1].id, ca_lam_id: ca.body.data.id });
    assert.equal(apDung.status, 201);
    ok('thêm ca đêm và gán cho công nhân B');

    await db.query('UPDATE khoa_cong SET dang_hoat_dong = FALSE WHERE id = $1', [khoaId]);
  } finally {
    server.close();
    await db.end();
  }
  console.log(`\n${n} test khoá cổng (DB) đều đạt`);
}

main().catch((err) => { console.error('✗', err); process.exit(1); });
