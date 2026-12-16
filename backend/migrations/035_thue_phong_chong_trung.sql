-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 035: chống xếp trùng giường KTX                        ║
-- ║  - Mỗi giường chỉ có 1 lượt đang ở (ngay_ra IS NULL)               ║
-- ║  - Mỗi công nhân chỉ có 1 lượt KTX đang ở                         ║
-- ║  - Ngày ra không được trước ngày vào (chỉ áp dụng cho dữ liệu mới) ║
-- ║  Nếu DB đang có dữ liệu trùng, migration DỪNG và báo rõ để xử lý   ║
-- ║  tay (xem câu SQL kiểm tra trong mô tả PR), không tự sửa dữ liệu.  ║
-- ╚══════════════════════════════════════════════════════════════════╝
BEGIN;

DO $$
DECLARE
  so_giuong_trung INT;
  so_cn_trung     INT;
BEGIN
  SELECT COUNT(*) INTO so_giuong_trung FROM (
    SELECT giuong_id FROM thue_phong WHERE ngay_ra IS NULL
    GROUP BY giuong_id HAVING COUNT(*) > 1
  ) x;
  SELECT COUNT(*) INTO so_cn_trung FROM (
    SELECT cong_nhan_id FROM thue_phong WHERE ngay_ra IS NULL
    GROUP BY cong_nhan_id HAVING COUNT(*) > 1
  ) x;
  IF so_giuong_trung > 0 OR so_cn_trung > 0 THEN
    RAISE EXCEPTION 'Migration 035: có % giường và % công nhân đang có hơn 1 lượt ở KTX mở. Hãy trả phòng/gỡ các lượt thừa rồi chạy lại.',
      so_giuong_trung, so_cn_trung;
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_giuong_dang_o
  ON thue_phong(giuong_id) WHERE ngay_ra IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_cn_dang_o
  ON thue_phong(cong_nhan_id) WHERE ngay_ra IS NULL;

-- NOT VALID: không kiểm tra các dòng cũ (có thể đã có dòng ngày ra < ngày vào),
-- chỉ chặn dữ liệu ghi mới / cập nhật từ nay về sau.
ALTER TABLE thue_phong
  ADD CONSTRAINT chk_thue_phong_ngay_ra
  CHECK (ngay_ra IS NULL OR ngay_ra >= ngay_vao) NOT VALID;

COMMIT;
