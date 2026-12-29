/**
 * Hồ sơ tạm ở KTX: người mới đến, chưa có trong hệ thống.
 *
 * - themNguoiTam: tạo hồ sơ tối thiểu (chỉ họ tên, trạng thái "đợi việc") và xếp phòng
 *   luôn trong cùng một transaction. Tiền phòng tính như mọi người ở khác vì lượt ở là
 *   một dòng thue_phong bình thường.
 * - ganHoSoTam: khi người đó đã có hồ sơ thật, chuyển mọi dữ liệu của hồ sơ tạm (lượt ở,
 *   danh sách đưa đón...) sang hồ sơ thật rồi ẩn hồ sơ tạm. Lượt ở giữ nguyên phòng,
 *   ngày vào/ra nên tiền phòng của cả phòng không đổi.
 */
const db = require('../utils/db');
const { toIso, timChongLanNoiO, loiChongLan } = require('./noiOChungModel');
const ktxModel = require('./ktxModel');
const chotTienKtxModel = require('./chotTienKtxModel');

const { loiKtx, doiLoiTrungThuePhong } = ktxModel;

function ddmmyyyy(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

async function themNguoiTam({ hoTen, soDienThoai = null, phongId, ngayVao }) {
  try {
    return await db.withTransaction(async (client) => {
      const cn = await client.query(
        `INSERT INTO cong_nhan (ho_ten, so_dien_thoai, trang_thai, trang_thai_noi_o, ho_so_tam, ghi_chu)
         VALUES ($1, $2, 'doi_viec', 'chua_co_phong', TRUE, 'Hồ sơ tạm thêm từ KTX, chờ gán vào hồ sơ thật')
         RETURNING id, ho_ten, so_dien_thoai`,
        [hoTen, soDienThoai || null],
      );
      const nguoi = cn.rows[0];
      const thuePhong = await ktxModel.xepPhongTrongGiaoDich(client, nguoi.id, phongId, ngayVao);
      return { cong_nhan_id: nguoi.id, ho_ten: nguoi.ho_ten, so_dien_thoai: nguoi.so_dien_thoai, thue_phong: thuePhong };
    });
  } catch (err) {
    throw doiLoiTrungThuePhong(err);
  }
}

// Người mới chưa có trong hệ thống, chưa có chỗ ở, chỉ cần đưa đi phỏng vấn: tạo hồ sơ tạm
// rồi thêm vào danh sách đưa đón ngày đã chọn, cùng một transaction. Sau này xếp phòng
// hoặc "Gán vào hồ sơ" như hồ sơ tạm thêm từ KTX.
async function themNguoiTamDuaDon({ hoTen, soDienThoai = null, ngay, congTyId = null, userId = null }) {
  return db.withTransaction(async (client) => {
    const cn = await client.query(
      `INSERT INTO cong_nhan (ho_ten, so_dien_thoai, trang_thai, trang_thai_noi_o, ho_so_tam, ghi_chu)
       VALUES ($1, $2, 'doi_viec', 'chua_co_phong', TRUE, 'Hồ sơ tạm thêm từ Đưa đón, chờ gán vào hồ sơ thật')
       RETURNING id, ho_ten, so_dien_thoai`,
      [hoTen, soDienThoai || null],
    );
    const nguoi = cn.rows[0];
    const nhac = await client.query(
      `INSERT INTO nhac_dua_don (cong_nhan_id, loai, ngay, cong_ty_id, nguon, created_by)
       VALUES ($1, 'phong_van', $2, $3, 'thu_cong', $4)
       RETURNING *`,
      [nguoi.id, ngay, congTyId, userId],
    );
    return { cong_nhan_id: nguoi.id, ho_ten: nguoi.ho_ten, so_dien_thoai: nguoi.so_dien_thoai, nhac_dua_don: nhac.rows[0] };
  });
}

// Các bảng tham chiếu cong_nhan(id), trừ những bảng xử lý riêng bên dưới
async function cacCotThamChieu(client) {
  const { rows } = await client.query(
    `SELECT c.conrelid::regclass::text AS bang, a.attname AS cot
       FROM pg_constraint c
       JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = c.conkey[1]
      WHERE c.contype = 'f'
        AND c.confrelid = 'cong_nhan'::regclass
        AND array_length(c.conkey, 1) = 1`,
  );
  return rows.filter((r) => !['chot_tien_ktx', 'nhac_dua_don'].includes(r.bang));
}

const ident = (s) => `"${String(s).replace(/"/g, '""')}"`;
const bangSql = (s) => String(s).split('.').map(ident).join('.');

async function ganHoSoTam(tamId, congNhanId) {
  if (tamId === congNhanId) throw loiKtx(400, 'CUNG_HO_SO', 'Chọn một hồ sơ khác để gán');
  try {
    return await db.withTransaction(async (client) => {
      // Khoá cả hai hồ sơ theo thứ tự id để tránh deadlock
      const ds = await client.query(
        `SELECT id, ho_ten, ho_so_tam, trang_thai, deleted_at
           FROM cong_nhan WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
        [[tamId, congNhanId]],
      );
      const tam = ds.rows.find((r) => r.id === tamId);
      const that = ds.rows.find((r) => r.id === congNhanId);
      if (!tam || tam.deleted_at) throw loiKtx(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ tạm');
      if (!tam.ho_so_tam) throw loiKtx(400, 'KHONG_PHAI_HO_SO_TAM', 'Người này đã có hồ sơ thật, không cần gán');
      if (!that || that.deleted_at) throw loiKtx(404, 'NOT_FOUND', 'Không tìm thấy hồ sơ công nhân để gán vào');
      if (that.ho_so_tam) throw loiKtx(400, 'DICH_LA_HO_SO_TAM', 'Hãy chọn hồ sơ công nhân thật, không phải hồ sơ tạm');

      const luotKtx = await client.query(
        `SELECT id, ngay_vao, ngay_ra FROM thue_phong WHERE cong_nhan_id = $1`, [tamId],
      );
      const luotTro = await client.query(
        `SELECT id, ngay_vao, ngay_ra FROM thue_phong_tro WHERE cong_nhan_id = $1`, [tamId],
      );
      const tatCa = [...luotKtx.rows, ...luotTro.rows];
      const conDangO = tatCa.some((r) => !r.ngay_ra);
      if (conDangO && that.trang_thai === 'nghi_viec') {
        throw loiKtx(400, 'DA_NGHI_VIEC',
          `${that.ho_ten} đã nghỉ việc nên không nhận lượt ở đang mở. Trả phòng cho hồ sơ tạm trước rồi gán.`);
      }
      // Hồ sơ thật không được có lượt ở trùng ngày với các lượt sẽ chuyển sang
      for (const r of tatCa) {
        const trung = await timChongLanNoiO(
          { congNhanId, ngayVao: toIso(r.ngay_vao), ngayRa: toIso(r.ngay_ra) }, client,
        );
        if (trung) {
          const noi = trung.nguon === 'ktx' ? 'KTX' : 'phòng trọ';
          const ra = toIso(trung.ngay_ra);
          throw loiChongLan(
            `${that.ho_ten} đã có lượt ở ${noi} trùng thời gian (${trung.mo_ta}, vào ${ddmmyyyy(toIso(trung.ngay_vao))}`
            + `${ra ? `, ra ${ddmmyyyy(ra)}` : ', đang ở'}). Trả phòng hoặc sửa lượt ở đó trước rồi gán.`,
          );
        }
      }

      // Chốt tiền của hồ sơ tạm (nếu đã trả phòng) sẽ tính lại cho hồ sơ thật
      const xoaChot = await client.query(`DELETE FROM chot_tien_ktx WHERE cong_nhan_id = $1`, [tamId]);
      // Danh sách đưa đón: chuyển dòng chưa trùng ngày, bỏ dòng trùng
      await client.query(
        `UPDATE nhac_dua_don n SET cong_nhan_id = $2
          WHERE n.cong_nhan_id = $1
            AND NOT EXISTS (SELECT 1 FROM nhac_dua_don x
                             WHERE x.cong_nhan_id = $2 AND x.loai = n.loai AND x.ngay = n.ngay)`,
        [tamId, congNhanId],
      );
      await client.query(`DELETE FROM nhac_dua_don WHERE cong_nhan_id = $1`, [tamId]);
      // Mọi bảng khác (lượt ở KTX, phòng trọ, nhật ký...) chuyển hết sang hồ sơ thật
      for (const { bang, cot } of await cacCotThamChieu(client)) {
        await client.query(
          `UPDATE ${bangSql(bang)} SET ${ident(cot)} = $2 WHERE ${ident(cot)} = $1`,
          [tamId, congNhanId],
        );
      }

      // Trạng thái nơi ở của hồ sơ thật theo lượt ở đang mở vừa nhận
      const moKtx = luotKtx.rows.some((r) => !r.ngay_ra);
      const moTro = luotTro.rows.some((r) => !r.ngay_ra);
      if (moKtx || moTro) {
        await client.query(`UPDATE cong_nhan SET trang_thai_noi_o = $2 WHERE id = $1`,
          [congNhanId, moKtx ? 'ktx' : 'phong_tro']);
      } else {
        await ktxModel.dongBoTrangThaiNoiO(congNhanId, client);
      }
      await client.query(
        `UPDATE cong_nhan
            SET deleted_at = NOW(), trang_thai_noi_o = 'chua_co_phong',
                ghi_chu = concat_ws(E'\\n', ghi_chu, 'Đã gán vào hồ sơ #' || $2::text)
          WHERE id = $1`,
        [tamId, congNhanId],
      );

      // Hồ sơ tạm đã trả phòng trước khi gán → chốt lại tiền cho hồ sơ thật
      let chotTien = null;
      if (xoaChot.rowCount > 0 && !conDangO) {
        // Lỗi chốt tiền không được làm hỏng việc gán: chạy trong savepoint
        await client.query('SAVEPOINT chot_tien_gan');
        try {
          chotTien = await chotTienKtxModel.chotTien(congNhanId, client);
          await client.query('RELEASE SAVEPOINT chot_tien_gan');
        } catch (e) {
          await client.query('ROLLBACK TO SAVEPOINT chot_tien_gan');
          console.error('[ho-so-tam] chốt tiền sau khi gán lỗi:', e.message);
        }
      }
      return {
        cong_nhan_id: congNhanId,
        ho_ten: that.ho_ten,
        so_luot_o: tatCa.length,
        chot_tien: chotTien,
      };
    });
  } catch (err) {
    if (err && err.code === '23505') {
      throw loiKtx(409, 'TRUNG_DU_LIEU', 'Hồ sơ thật đã có dữ liệu trùng với hồ sơ tạm, không gán được');
    }
    throw doiLoiTrungThuePhong(err);
  }
}

module.exports = { themNguoiTam, themNguoiTamDuaDon, ganHoSoTam };
