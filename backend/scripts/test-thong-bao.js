/**
 * Test thông báo cho vendor / quản lý (nghỉ việc, bảng vân tay, trả đồng phục).
 *   node backend/scripts/test-thong-bao.js
 * Phần 1 không cần DB. Phần 2 cần DATABASE_URL trỏ tới DB đã chạy migration
 * (CI có sẵn); tự tạo dữ liệu mẫu rồi dọn sạch khi xong. Không gửi đẩy thật:
 * hàm gửi được thay bằng hàm giả ghi lại ai nhận gì.
 */
const assert = require('node:assert/strict');
const ExcelJS = require('exceljs');
const tb = require('../src/services/thongBaoService');

let n = 0;
async function ok(ten, fn) { await fn(); n++; console.log('✓', ten); }

async function phanKhongDb() {
  await ok('gom người nhận: người tuyển + quản lý công ty, bỏ người thao tác, không trùng', () => {
    const cns = [
      { id: 1, nguoi_tuyen_id: 10, cong_ty_id: 100 },
      { id: 2, nguoi_tuyen_id: 11, cong_ty_id: 100 },
      { id: 3, nguoi_tuyen_id: 20, cong_ty_id: 200 }, // người tuyển 20 không hợp lệ (đã khoá / admin)
      { id: 4, nguoi_tuyen_id: 30, cong_ty_id: 300 }, // quản lý 30 tự tuyển ở công ty mình quản lý
    ];
    const hopLe = new Set([10, 11, 30]);
    const ql = new Map([[100, [30, 31]], [300, [30]]]);
    const nhom = tb.nhomTheoNguoiNhan(cns, hopLe, ql, new Set([31]));
    assert.deepEqual([...nhom.get(10)].map((c) => c.id), [1]);
    assert.deepEqual([...nhom.get(11)].map((c) => c.id), [2]);
    assert.deepEqual([...nhom.get(30)].map((c) => c.id).sort(), [1, 2, 4]);
    assert.equal(nhom.has(20), false);
    assert.equal(nhom.has(31), false);
  });

  await ok('liệt kê tên gọn khi nhiều người', () => {
    assert.equal(tb.lietKeTen(['A', 'B']), 'A, B');
    assert.equal(tb.lietKeTen(['A', 'B', 'C', 'D', 'E', 'F', 'G']), 'A, B, C, D, E và 2 người khác');
  });

  await ok('tin nghỉ việc 1 người có công ty, ngày, nhắc đồng phục, link hồ sơ', () => {
    const t = tb.soanTinNghiViec([{ id: 7, ho_ten: 'Lê Văn A', ten_cong_ty: 'Cty X', ngay_nghi_viec: '2026-12-18', da_tra_dong_phuc: false }]);
    assert.equal(t.noi_dung, 'Lê Văn A (Cty X) đã nghỉ việc từ ngày 18/12/2026. Chưa trả đồng phục.');
    assert.equal(t.url, '/cong-nhan/7');
  });

  await ok('tin nghỉ việc nhiều người gộp 1 tin', () => {
    const t = tb.soanTinNghiViec([
      { id: 1, ho_ten: 'A', da_tra_dong_phuc: true },
      { id: 2, ho_ten: 'B', da_tra_dong_phuc: false },
    ]);
    assert.equal(t.tieu_de, '2 công nhân nghỉ việc');
    assert.match(t.noi_dung, /A, B\. 1 người chưa trả đồng phục\./);
    assert.equal(t.url, null);
  });

  await ok('tin đồng phục nêu cả người vừa trả và người chưa trả', () => {
    const t = tb.soanTinDongPhuc([{ ho_ten: 'A' }], [{ ho_ten: 'B' }, { ho_ten: 'C' }]);
    assert.equal(t.noi_dung, '1 người vừa trả đồng phục (A). 2 người đã nghỉ nhưng chưa trả (B, C).');
  });

  const dp = require('../src/services/dongPhucService');
  await ok('nhận diện tiêu đề cột file đồng phục', () => {
    assert.equal(dp.loaiCot('Số CCCD'), 'cccd');
    assert.equal(dp.loaiCot('Mã vân tay'), 'ma');
    assert.equal(dp.loaiCot('Mã thẻ'), 'ma');
    assert.equal(dp.loaiCot('Họ và tên'), 'ten');
    assert.equal(dp.loaiCot('Ngày trả'), 'ngay');
    assert.equal(dp.loaiCot('Đã trả'), 'trang_thai');
    assert.equal(dp.loaiCot('Ghi chú'), null);
    assert.equal(dp.laChuaTra('Chưa trả'), true);
    assert.equal(dp.laChuaTra('Đã trả'), false);
    assert.equal(dp.laChuaTra(''), false);
  });
}

async function taoFileDongPhuc(dong) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('DS');
  ws.addRow(['DANH SÁCH TRẢ ĐỒNG PHỤC']);
  ws.addRow(['STT', 'Họ và tên', 'Số CCCD', 'Mã vân tay', 'Ngày trả', 'Đã trả']);
  dong.forEach((d, i) => ws.addRow([i + 1, ...d]));
  return Buffer.from(await wb.xlsx.writeBuffer());
}

async function phanCoDb() {
  const db = require('../src/utils/db');
  const dp = require('../src/services/dongPhucService');
  const bvt = require('../src/services/bangVanTayService');
  const daGui = [];
  tb._datHamGuiDay(async (userId, payload) => { daGui.push({ userId, payload }); return 1; });

  const tag = `tbtest${Date.now()}`;
  const ids = { users: [], cty: [], cn: [] };
  const taoUser = async (ten, vaiTro, active = true) => {
    const { rows } = await db.query(
      `INSERT INTO users (ten_dang_nhap, mat_khau_hash, ho_ten, vai_tro, active) VALUES ($1, 'x', $2, $3, $4) RETURNING id`,
      [`${tag}_${ten}`, ten, vaiTro, active],
    );
    ids.users.push(rows[0].id); return rows[0].id;
  };
  const taoCty = async (ten) => {
    const { rows } = await db.query('INSERT INTO cong_ty (ten_cong_ty) VALUES ($1) RETURNING id', [`${ten} ${tag}`]);
    ids.cty.push(rows[0].id); return rows[0].id;
  };
  const taoCn = async (o) => {
    const { rows } = await db.query(
      `INSERT INTO cong_nhan (ho_ten, cccd, ma_van_tay, cong_ty_id, nguoi_tuyen_id, trang_thai, ngay_nghi_viec, da_tra_dong_phuc)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [o.ho_ten, o.cccd ?? null, o.ma ?? null, o.cty, o.vender ?? null, o.trang_thai ?? 'dang_lam', o.nghi ?? null, o.dp ?? false],
    );
    ids.cn.push(rows[0].id); return rows[0].id;
  };

  try {
    const admin = await taoUser('admin', 'admin');
    const venA = await taoUser('venA', 'vender');
    const venB = await taoUser('venB', 'vender');
    const venKhoa = await taoUser('venKhoa', 'vender', false);
    const ql1 = await taoUser('ql1', 'quan_ly');
    const ctyX = await taoCty('Cty X');
    const ctyY = await taoCty('Cty Y');
    await db.query('INSERT INTO quan_ly_cong_ty (user_id, cong_ty_id) VALUES ($1, $2)', [ql1, ctyX]);

    const cn1 = await taoCn({ ho_ten: `An ${tag}`, cccd: '012345678901', ma: '101', cty: ctyX, vender: venA });
    const cn2 = await taoCn({ ho_ten: `Bình ${tag}`, cccd: '012345678902', ma: '102', cty: ctyX, vender: venB });
    const cn3 = await taoCn({ ho_ten: `Cường ${tag}`, ma: '103', cty: ctyY, vender: venA });
    const cn4 = await taoCn({ ho_ten: `Dũng ${tag}`, ma: '104', cty: ctyX, vender: venKhoa });
    // đã nghỉ, chưa trả đồng phục
    const cn5 = await taoCn({ ho_ten: `Em ${tag}`, ma: '105', cty: ctyY, vender: venB, trang_thai: 'nghi_viec', nghi: new Date().toISOString().slice(0, 10) });

    const thongBaoCua = async (uid, loai) => (await db.query(
      'SELECT * FROM thong_bao WHERE user_id = $1 AND loai = $2 ORDER BY id', [uid, loai])).rows;

    // ── Nghỉ việc qua luồng sửa hồ sơ thật ──
    const congNhanService = require('../src/services/congNhanService');
    await ok('báo nghỉ việc qua sửa hồ sơ → vendor + quản lý công ty nhận, admin thao tác không nhận', async () => {
      await congNhanService.capNhat(cn1, { trang_thai: 'nghi_viec', ngay_nghi_viec: '2026-12-18' }, admin, { type: 'all' });
      // Gửi chạy nền, lần lượt từng người nhận → đợi tới khi CẢ vendor và quản lý đều có tin
      // (chỉ đợi người đầu tiên thì quản lý có thể chưa kịp có tin → test chập chờn).
      for (let i = 0; i < 100; i++) {
        const [x, y] = await Promise.all([thongBaoCua(venA, 'nghi_viec'), thongBaoCua(ql1, 'nghi_viec')]);
        if (x.length > 0 && y.length > 0) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      const a = await thongBaoCua(venA, 'nghi_viec');
      const q = await thongBaoCua(ql1, 'nghi_viec');
      assert.equal(a.length, 1);
      assert.equal(q.length, 1);
      assert.match(a[0].noi_dung, /đã nghỉ việc từ ngày 18\/12\/2026\. Chưa trả đồng phục\./);
      assert.equal(a[0].url, `/cong-nhan/${cn1}`);
      assert.equal((await thongBaoCua(admin, 'nghi_viec')).length, 0);
      assert.equal((await thongBaoCua(venB, 'nghi_viec')).length, 0);
      assert.equal(a[0].du_lieu.cong_nhan[0].ho_ten, `An ${tag}`);
      assert.equal('cccd' in a[0].du_lieu.cong_nhan[0], false, 'không lưu CCCD trong thông báo');
    });

    await ok('quản lý tự báo nghỉ → chỉ vendor nhận, quản lý không tự nhận', async () => {
      const r = await tb.baoNghiViec([cn2], ql1);
      assert.equal(r.so_nguoi_nhan, 1);
      assert.equal((await thongBaoCua(venB, 'nghi_viec')).length, 1);
      assert.equal((await thongBaoCua(ql1, 'nghi_viec')).length, 1); // vẫn chỉ tin cũ
    });

    await ok('tài khoản vendor bị khoá không nhận', async () => {
      const r = await tb.baoNghiViec([cn4], admin);
      assert.equal((await thongBaoCua(venKhoa, 'nghi_viec')).length, 0);
      assert.equal(r.so_nguoi_nhan, 1); // chỉ quản lý Cty X
    });

    // ── Bảng vân tay ──
    await ok('tải bảng vân tay → báo đúng người có công nhân trong bảng, không báo lại khi tải lại ngay', async () => {
      const parsed = {
        headers: ['Mã thẻ', 'Ngày'], rows: [{ 'Mã thẻ': '101' }, { 'Mã thẻ': '102' }, { 'Mã thẻ': '999' }],
        maHeader: 'Mã thẻ', ngayHeader: 'Ngày', maSet: new Set(['101', '102', '999']), soDong: 3, soCongNhan: 3,
      };
      const kq = await bvt.commit(ctyX, 12, 2026, parsed, admin);
      assert.equal(kq.thong_bao.so_cong_nhan, 2);
      assert.equal(kq.thong_bao.so_nguoi_nhan, 3); // venA, venB, ql1
      const q = await thongBaoCua(ql1, 'bang_van_tay');
      assert.equal(q.length, 1);
      assert.match(q[0].noi_dung, /tháng 12\/2026 vừa cập nhật, có 2 công nhân của bạn/);
      const a = await thongBaoCua(venA, 'bang_van_tay');
      assert.equal(a[0].du_lieu.cong_nhan.length, 1);
      const kq2 = await bvt.commit(ctyX, 12, 2026, parsed, admin);
      assert.equal(kq2.thong_bao.so_nguoi_nhan, 0);
      assert.equal((await thongBaoCua(ql1, 'bang_van_tay')).length, 1);
      await db.query('DELETE FROM bang_van_tay_thang WHERE cong_ty_id = $1', [ctyX]);
    });

    // ── Đồng phục ──
    await ok('xem trước file đồng phục: khớp theo CCCD (mất số 0 đầu), mã vân tay, bỏ dòng "chưa trả", báo dòng không khớp', async () => {
      const buf = await taoFileDongPhuc([
        [`An ${tag}`, 12345678901, '', '17/12/2026', 'x'],   // CCCD dạng số mất số 0
        ['Ai đó', '', '103', '', ''],                          // mã của cn3 (Cty Y)
        [`Bình ${tag}`, '', '', '', 'Chưa trả'],                // bỏ qua
        ['Không có ai', '099999999999', '', '', ''],
      ]);
      const p = await dp.preview(buf, {});
      assert.equal(p.so_dong, 3);
      assert.equal(p.so_dong_bo_qua, 1);
      assert.deepEqual(p.da_khop.map((x) => [x.cong_nhan_id, x.theo]), [[cn1, 'cccd'], [cn3, 'ma_van_tay']]);
      assert.equal(p.khong_khop.length, 1);
      const { rows } = await db.query('SELECT da_tra_dong_phuc FROM cong_nhan WHERE id = $1', [cn1]);
      assert.equal(rows[0].da_tra_dong_phuc, false, 'xem trước không được ghi');
    });

    await ok('ghi đồng phục: đánh dấu đã trả + báo ai vừa trả và ai đã nghỉ chưa trả', async () => {
      const buf = await taoFileDongPhuc([
        [`An ${tag}`, '012345678901', '', '17/12/2026', ''],
        ['', '', '103', '', ''],
      ]);
      daGui.length = 0;
      const r = await dp.commit(buf, { actorId: admin, tenFile: 'dp.xlsx' });
      assert.equal(r.so_moi_tra, 2);
      const { rows } = await db.query(
        `SELECT id, da_tra_dong_phuc, to_char(ngay_tra_dong_phuc, 'YYYY-MM-DD') AS ngay FROM cong_nhan WHERE id = ANY($1) ORDER BY id`, [[cn1, cn3]]);
      assert.deepEqual(rows.map((x) => [x.da_tra_dong_phuc, x.ngay]), [[true, '2026-12-17'], [true, new Date().toISOString().slice(0, 10)]]);
      const a = (await thongBaoCua(venA, 'tra_dong_phuc'))[0];
      assert.equal(a.du_lieu.moi_tra.length, 2);
      assert.equal(a.du_lieu.chua_tra.length, 0);
      const b = (await thongBaoCua(venB, 'tra_dong_phuc'))[0];
      assert.equal(b.du_lieu.moi_tra.length, 0);
      assert.ok(b.du_lieu.chua_tra.some((x) => x.id === cn5), 'vendor B được nhắc Em chưa trả');
      const q = (await thongBaoCua(ql1, 'tra_dong_phuc'))[0];
      assert.ok(q.du_lieu.moi_tra.some((x) => x.id === cn1));
      assert.ok(!q.du_lieu.moi_tra.some((x) => x.id === cn3), 'Cty Y không thuộc quản lý này');
      assert.ok(daGui.some((g) => g.userId === venA && g.payload.url.startsWith('/thong-bao?id=')));
      const r2 = await dp.commit(buf, { actorId: admin });
      assert.equal(r2.so_moi_tra, 0, 'tải lại không tính trùng');
    });

    await ok('hộp thư: đếm chưa đọc, đánh dấu đọc, không đọc được của người khác', async () => {
      const truoc = await tb.demChuaDoc(venA);
      assert.ok(truoc >= 3);
      const { rows } = await tb.danhSach(venA, { page: 1, limit: 50 });
      assert.equal(await tb.danhDauDaDoc(venB, rows[0].id), null);
      assert.ok(await tb.danhDauDaDoc(venA, rows[0].id));
      assert.equal(await tb.demChuaDoc(venA), truoc - 1);
      await tb.danhDauDocHet(venA);
      assert.equal(await tb.demChuaDoc(venA), 0);
    });
  } finally {
    // Dọn dữ liệu mẫu (thứ tự theo khoá ngoại)
    const u = ids.users;
    await db.query('DELETE FROM thong_bao WHERE user_id = ANY($1)', [u]);
    await db.query('DELETE FROM dot_tra_dong_phuc WHERE created_by = ANY($1)', [u]);
    await db.query('DELETE FROM hoat_dong_log WHERE created_by = ANY($1) OR cong_nhan_id = ANY($2)', [u, ids.cn]);
    await db.query('DELETE FROM bang_van_tay_thang WHERE cong_ty_id = ANY($1)', [ids.cty]);
    await db.query('DELETE FROM phan_cong WHERE cong_nhan_id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM cong_nhan WHERE id = ANY($1)', [ids.cn]);
    await db.query('DELETE FROM quan_ly_cong_ty WHERE user_id = ANY($1)', [u]);
    await db.query('DELETE FROM cong_ty WHERE id = ANY($1)', [ids.cty]);
    await db.query('DELETE FROM users WHERE id = ANY($1)', [u]);
    tb._datHamGuiDay(null);
    await db.end();
  }
}

(async () => {
  await phanKhongDb();
  if (process.env.DATABASE_URL || process.env.PGHOST || process.env.DB_HOST) {
    await phanCoDb();
  } else {
    console.log('(bỏ qua phần cần DB: chưa có DATABASE_URL)');
  }
  console.log(`\n${n} ca đạt`);
  process.exit(0);
})().catch((err) => {
  console.error('✗', err);
  process.exit(1);
});
