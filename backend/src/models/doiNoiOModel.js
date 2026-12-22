/**
 * Đổi chỗ ở của 1 công nhân giữa KTX và phòng trọ, trong MỘT transaction.
 *
 * Trước đây màn hồ sơ công nhân làm 2 bước rời: trả chỗ cũ (ngày ra = hôm nay)
 * rồi xếp chỗ mới (ngày vào = hôm nay). Bước 2 luôn bị chặn vì trùng ngày với
 * lượt vừa trả, nên công nhân bị bỏ lại không có chỗ ở. Ở đây:
 *   - lượt cũ kết thúc NGÀY TRƯỚC ngày đổi (không sớm hơn ngày vào của nó),
 *   - lượt mới bắt đầu đúng ngày đổi,
 *   - lỗi ở bất kỳ bước nào → không thay đổi gì.
 * Đổi giường KTX → KTX dùng ktxModel.chuyenPhong; phòng trọ → phòng trọ dùng
 * phongTroModel.chuyenPhongTro (giữ nguyên cách tính cũ của hai luồng đó).
 */
const db = require('../utils/db');
const ktxModel = require('./ktxModel');
const chotTienKtxModel = require('./chotTienKtxModel');
const { toIso, timChongLanNoiO, loiChongLan } = require('./noiOChungModel');

const { loiKtx: loi } = ktxModel;
const ddmmyyyy = (iso) => iso.split('-').reverse().join('/');

/** Lượt ở đang mở của công nhân (khoá dòng). */
async function luotDangO(client, congNhanId) {
  const ktx = await client.query(
    `SELECT id, giuong_id, ngay_vao FROM thue_phong
      WHERE cong_nhan_id = $1 AND ngay_ra IS NULL FOR UPDATE`,
    [congNhanId],
  );
  const tro = await client.query(
    `SELECT id, phong_tro_id, ngay_vao FROM thue_phong_tro
      WHERE cong_nhan_id = $1 AND ngay_ra IS NULL FOR UPDATE`,
    [congNhanId],
  );
  return { ktx: ktx.rows, tro: tro.rows };
}

/**
 * @param {number} congNhanId
 * @param {{loai: 'ktx'|'phong_tro', giuongId?: number, phongTroId?: number, ngay: string}} p
 */
async function doiNoiO(congNhanId, { loai, giuongId = null, phongTroId = null, ngay }) {
  try {
    return await db.withTransaction(async (client) => {
      const cn = await client.query(
        `SELECT id, trang_thai FROM cong_nhan
          WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`,
        [congNhanId],
      );
      if (!cn.rows[0]) throw loi(404, 'NOT_FOUND', 'Không tìm thấy công nhân');
      if (cn.rows[0].trang_thai === 'nghi_viec') {
        throw loi(400, 'DA_NGHI_VIEC', 'Công nhân đã nghỉ việc, không xếp chỗ ở được');
      }

      const cu = await luotDangO(client, congNhanId);
      if (loai === 'ktx' && cu.ktx.length && !cu.tro.length) {
        throw loi(400, 'DANG_O_KTX', 'Công nhân đang ở KTX, hãy dùng "Chuyển phòng"');
      }
      if (loai === 'phong_tro' && cu.tro.length && !cu.ktx.length) {
        throw loi(400, 'DANG_O_PHONG_TRO', 'Công nhân đang ở phòng trọ, hãy dùng "Chuyển phòng trọ"');
      }

      for (const r of [...cu.ktx, ...cu.tro]) {
        if (ngay < toIso(r.ngay_vao)) {
          throw loi(400, 'NGAY_DOI_TRUOC_NGAY_VAO',
            `Ngày đổi chỗ ở không được trước ngày vào chỗ hiện tại (${ddmmyyyy(toIso(r.ngay_vao))})`);
        }
      }

      // Đóng mọi lượt đang mở vào ngày trước ngày đổi
      for (const r of cu.ktx) {
        await client.query(
          `UPDATE thue_phong SET ngay_ra = GREATEST(ngay_vao, $1::date - 1) WHERE id = $2`,
          [ngay, r.id],
        );
      }
      for (const r of cu.tro) {
        await client.query(
          `UPDATE thue_phong_tro SET ngay_ra = GREATEST(ngay_vao, $1::date - 1) WHERE id = $2`,
          [ngay, r.id],
        );
      }

      // Lượt vừa đóng nếu bắt đầu đúng ngày đổi thì chạm ngày mới → bỏ qua khi
      // kiểm tra trùng (chỉ có tối đa 1 lượt mở mỗi loại).
      const trung = await timChongLanNoiO({
        congNhanId,
        ngayVao: ngay,
        boQuaKtxId: cu.ktx[0]?.id ?? null,
        boQuaTroId: cu.tro[0]?.id ?? null,
      }, client);
      if (trung) {
        const noi = trung.nguon === 'ktx' ? 'KTX' : 'phòng trọ';
        throw loiChongLan(`Ngày đổi trùng với lượt ở ${noi} khác của công nhân (${trung.mo_ta})`);
      }

      let moi;
      if (loai === 'ktx') {
        await ktxModel.khoaVaKiemTraGiuong(client, giuongId, ngay);
        moi = await client.query(
          `INSERT INTO thue_phong (cong_nhan_id, giuong_id, ngay_vao) VALUES ($1, $2, $3) RETURNING *`,
          [congNhanId, giuongId, ngay],
        );
      } else {
        const pt = await client.query(`SELECT id FROM phong_tro WHERE id = $1`, [phongTroId]);
        if (!pt.rows[0]) throw loi(404, 'NOT_FOUND', 'Không tìm thấy phòng trọ');
        moi = await client.query(
          `INSERT INTO thue_phong_tro (cong_nhan_id, phong_tro_id, ngay_vao) VALUES ($1, $2, $3) RETURNING *`,
          [congNhanId, phongTroId, ngay],
        );
      }
      await client.query(
        `UPDATE cong_nhan SET trang_thai_noi_o = $1 WHERE id = $2`,
        [loai, congNhanId],
      );

      // Rời KTX sang phòng trọ → chốt tiền KTX tháng đó (lỗi không chặn việc đổi)
      const chotTien = loai === 'phong_tro' && cu.ktx.length
        ? await chotTienKtxModel.chotTienAnToan(congNhanId, client)
        : null;

      return { luot_moi: moi.rows[0], chot_tien: chotTien };
    });
  } catch (err) {
    throw ktxModel.doiLoiTrungThuePhong(err);
  }
}

module.exports = { doiNoiO, luotDangO };
