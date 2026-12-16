/**
 * Test camera CÓ DB, dùng Imou giả (IMOU_MOCK), Tuya giả (TUYA_MOCK) và bộ nhận diện giả.
 * Kiểm tra: chỉ admin, bắt buộc đồng ý trước khi lưu mặt, đồng bộ + nhận diện, quy tắc
 * người lạ có xét vân tay hợp lệ, chọn ảnh camera làm ảnh đăng ký, hết hạn ảnh,
 * rút đồng ý / nghỉ việc thì xoá mặt.
 *   DATABASE_URL=... node backend/scripts/test-camera-db.js
 */
process.env.IMOU_MOCK = 'true';
process.env.TUYA_MOCK = 'true';
process.env.NHAN_DIEN_MAT = 'gia';
process.env.IMOU_SYNC_GIO_DAU = '48';
process.env.CAMERA_GOI_DONG_BO_KHOA_PHUT = 'off';
process.env.LOG_LEVEL = process.env.LOG_LEVEL || 'warn';
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');

if (!process.env.DATABASE_URL && !process.env.PGHOST && !process.env.DB_HOST) {
  console.log('Bỏ qua test-camera-db: không có DATABASE_URL');
  process.exit(0);
}
if (!process.env.JWT_SECRET) process.env.JWT_SECRET = 'test-only';

const db = require('../src/utils/db');
const app = require('../src/app');
const { dongBo: dongBoKhoa } = require('../src/services/khoaCong/khoaCongService');
const { dongBo: dongBoCamera } = require('../src/services/camera/cameraService');
const { donDepRiengTu } = require('../src/services/camera/khuonMatService');
const { anhGia } = require('../src/services/imou/clientGiaImou');

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const tkAdmin = jwt.sign({ id: 1, vai_tro: 'admin' }, process.env.JWT_SECRET, { expiresIn: '5m' });
  const tkKhac = jwt.sign({ id: 2, vai_tro: 'quan_ly', quyen_ktx: true }, process.env.JWT_SECRET, { expiresIn: '5m' });
  const api = async (method, path, body, token = tkAdmin) => {
    const r = await fetch(base + path, {
      method, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: r.status, body: await r.json() };
  };
  const b64 = (nhan) => anhGia(nhan).toString('base64');
  let n = 0;
  const ok = (ten) => { n++; console.log('✓', ten); };

  try {
    // Dọn ảnh mặt của các lần chạy test trước bị dừng giữa chừng (ảnh giả giống nhau)
    await db.query(`DELETE FROM camera_khuon_mat WHERE cong_nhan_id IN (SELECT id FROM cong_nhan WHERE ho_ten LIKE '% test-cam-%')`);
    await db.query(`UPDATE camera_dong_y SET rut_luc = NOW() WHERE rut_luc IS NULL
      AND cong_nhan_id IN (SELECT id FROM cong_nhan WHERE ho_ten LIKE '% test-cam-%')`);
    const tag = `test-cam-${Date.now()}`;
    const [a, b] = (await db.query(
      `INSERT INTO cong_nhan (ho_ten, trang_thai) VALUES ($1, 'dang_lam'), ($2, 'dang_lam') RETURNING id`,
      [`CN A ${tag}`, `CN B ${tag}`],
    )).rows.map((r) => r.id);
    await db.query('UPDATE khoa_cong SET dang_hoat_dong = FALSE');
    await db.query('UPDATE camera SET dang_hoat_dong = FALSE');

    assert.equal((await api('GET', '/camera/trang-thai', null, tkKhac)).status, 403);
    assert.equal((await api('GET', '/camera/dang-ky/dong-y', null, tkKhac)).status, 403);
    ok('chỉ admin xem được camera và khuôn mặt');

    // Khoá Tuya giả: vân tay số 3 = A (mở cổng 06:52, 10:12)
    const khoa = (await api('POST', '/khoa-cong/cai-dat/khoa', { ten: `Cổng ${tag}`, dia_chi: 'Số 2 đường B' })).body.data;
    await api('POST', '/khoa-cong/van-tay', { khoa_cong_id: khoa.id, ma_so: '3', cong_nhan_id: a, tu_ngay: '2020-01-01' });
    assert.equal((await dongBoKhoa()).chay, true);

    const cam = await api('POST', '/camera/camera', { ten: `Camera ${tag}`, dia_chi: 'Cổng chính', khoa_cong_id: khoa.id });
    assert.equal(cam.status, 201, JSON.stringify(cam.body));
    const camId = cam.body.data.id;
    ok('thêm camera gắn với khoá cổng');

    const chuaDongY = await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: a, anh_base64: b64('mat-1'), nguon: 'tai_len' });
    assert.equal(chuaDongY.status, 409);
    assert.equal(chuaDongY.body.error?.code ?? chuaDongY.body.code ?? 'CHUA_DONG_Y', 'CHUA_DONG_Y');
    ok('chưa có bản đồng ý thì không lưu được ảnh mặt');

    const dy = await api('POST', '/camera/dang-ky/dong-y', { cong_nhan_id: a, ngay_dong_y: '2026-12-01', so_van_ban: 'Tủ hồ sơ KTX, bản số 12' });
    assert.equal(dy.status, 201, JSON.stringify(dy.body));
    assert.equal((await api('POST', '/camera/dang-ky/dong-y', { cong_nhan_id: a, ngay_dong_y: '2026-12-01', so_van_ban: 'x' })).status, 409);
    const mat = await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: a, anh_base64: `data:image/jpeg;base64,${b64('mat-1')}`, nguon: 'tai_len' });
    assert.equal(mat.status, 201, JSON.stringify(mat.body));
    assert.equal(mat.body.data.co_vector, true);
    assert.equal((await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: a, anh_base64: b64('khong-mat'), nguon: 'tai_len' })).status, 422);
    assert.equal((await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: a, anh_base64: Buffer.from('GIF89a-day-la-anh-gif-khong-hop-le').toString('base64'), nguon: 'tai_len' })).status, 400);
    ok('ghi nhận đồng ý rồi lưu ảnh mặt; ảnh không thấy mặt / sai định dạng bị từ chối');

    const kq = await dongBoCamera();
    assert.equal(kq.chay, true, JSON.stringify(kq));
    assert.ok(kq.so_su_kien_moi >= 7, `ít sự kiện: ${kq.so_su_kien_moi}`);
    const sk = (await db.query(
      `SELECT s.id, s.nhan_dien, s.cong_nhan_id, s.anh IS NOT NULL AS co_anh, s.xet_nguoi_la,
              to_char(s.thoi_gian AT TIME ZONE 'Asia/Ho_Chi_Minh', 'HH24:MI') AS gio, cb.id AS cb
         FROM camera_su_kien s LEFT JOIN camera_canh_bao cb ON cb.su_kien_id = s.id
        WHERE s.camera_id = $1`, [camId],
    )).rows;
    const theoGio = (g) => sk.filter((s) => s.gio === g);
    assert.ok(theoGio('06:45').every((s) => s.nhan_dien === 'khop' && s.cong_nhan_id === a && !s.co_anh));
    assert.ok(theoGio('06:50').every((s) => s.nhan_dien === 'khong_khop' && s.co_anh));
    assert.ok(theoGio('14:30').every((s) => s.nhan_dien === 'khong_co_mat' && s.co_anh && !s.cb));
    ok(`đồng bộ ${kq.so_su_kien_moi} sự kiện: khớp A thì bỏ ảnh, không khớp / không thấy mặt thì giữ ảnh`);

    const daXet = (g) => theoGio(g).filter((s) => s.xet_nguoi_la === 'da_xet');
    assert.ok(daXet('11:20').length > 0 && daXet('11:20').every((s) => s.cb), 'người lạ 11:20 phải có cảnh báo');
    assert.ok(daXet('10:13').length > 0 && daXet('10:13').every((s) => !s.cb), 'A mở bằng vân tay 10:12 → không báo');
    assert.ok(daXet('21:40').every((s) => s.cb), 'vân tay chưa gán không tính là hợp lệ');
    ok('người lạ: báo khi không ai mở bằng vân tay hợp lệ, không báo khi có');

    const lai = await dongBoCamera();
    await db.query('UPDATE camera SET dong_bo_den = NULL WHERE id = $1', [camId]);
    assert.equal((await dongBoCamera()).so_su_kien_moi, 0);
    assert.equal(lai.so_su_kien_moi, 0);
    ok('đồng bộ lại không tạo trùng');

    const cbList = await api('GET', '/camera/canh-bao?trang_thai=can_kiem_tra');
    const cb1 = cbList.body.data.find((c) => c.camera_id === camId);
    assert.ok(cb1 && cb1.co_anh);
    const anh = await api('GET', `/camera/su-kien/${cb1.su_kien_id}/anh`);
    assert.match(anh.body.data.data_url, /^data:image\/jpeg;base64,/);
    const xl = await api('PUT', `/camera/canh-bao/${cb1.id}`, { trang_thai: 'nguoi_quen', ghi_chu: 'Thợ sửa điện' });
    assert.equal(xl.body.data?.trang_thai, 'nguoi_quen', JSON.stringify(xl.body));
    ok('xem ảnh cảnh báo, đánh dấu là người quen');

    // Chọn ảnh camera (06:50, chưa ai đăng ký) làm ảnh mặt cho B
    const anh0650 = await api('GET', `/camera/su-kien/${theoGio('06:50')[0].id}/anh`);
    await api('POST', '/camera/dang-ky/dong-y', { cong_nhan_id: b, ngay_dong_y: '2026-12-02', so_van_ban: 'Bản số 13' });
    const matB = await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: b, anh_base64: anh0650.body.data.data_url, nguon: 'anh_camera' });
    assert.equal(matB.status, 201, JSON.stringify(matB.body));
    ok('chọn ảnh camera làm ảnh đăng ký cho công nhân B');

    await db.query("UPDATE camera_su_kien SET thoi_gian = NOW() - INTERVAL '10 days' WHERE id = $1", [theoGio('14:30')[0].id]);
    const don1 = await donDepRiengTu();
    assert.ok(don1.so_anh_camera_qua_han >= 1);
    assert.equal((await api('GET', `/camera/su-kien/${theoGio('14:30')[0].id}/anh`)).status, 404);
    ok('ảnh camera quá hạn giữ bị xoá');

    const rut = await api('POST', '/camera/dang-ky/dong-y/rut', { cong_nhan_id: a });
    assert.equal(rut.status, 200, JSON.stringify(rut.body));
    assert.equal(rut.body.data.so_anh_da_xoa, 1);
    assert.equal((await api('GET', `/camera/dang-ky/khuon-mat?cong_nhan_id=${a}`)).body.data.length, 0);
    assert.equal((await api('POST', '/camera/dang-ky/khuon-mat', { cong_nhan_id: a, anh_base64: b64('mat-1'), nguon: 'tai_len' })).status, 409);
    ok('rút đồng ý: ảnh mặt bị xoá hẳn, không lưu thêm được');

    await db.query("UPDATE cong_nhan SET trang_thai = 'nghi_viec' WHERE id = $1", [b]);
    const don2 = await donDepRiengTu();
    assert.ok(don2.so_cong_nhan >= 1 && don2.so_anh_da_xoa >= 1);
    const dyB = (await db.query('SELECT ly_do_rut FROM camera_dong_y WHERE cong_nhan_id = $1', [b])).rows[0];
    assert.equal(dyB.ly_do_rut, 'nghi_viec');
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM camera_khuon_mat WHERE cong_nhan_id = $1', [b])).rows[0].n, 0);
    ok('nghỉ việc: tự rút đồng ý và xoá ảnh mặt');

    const tt = await api('GET', '/camera/trang-thai');
    assert.equal(tt.body.data.mock, true);
    assert.equal(tt.body.data.nhan_dien.che_do, 'gia');
    ok('API trạng thái camera');

    await db.query('UPDATE camera SET dang_hoat_dong = FALSE WHERE id = $1', [camId]);
    await db.query('UPDATE khoa_cong SET dang_hoat_dong = FALSE WHERE id = $1', [khoa.id]);
  } finally {
    server.close();
    await db.end();
  }
  console.log(`\n${n} test camera (DB) đều đạt`);
}

main().catch((err) => { console.error('✗', err); process.exit(1); });
