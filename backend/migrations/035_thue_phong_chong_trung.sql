-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 035: chống xếp trùng giường KTX                        ║
-- ║  - Mỗi giường chỉ có 1 lượt đang ở (ngay_ra IS NULL)               ║
-- ║  - Mỗi công nhân chỉ có 1 lượt KTX đang ở                         ║
-- ║  - Ngày ra không được trước ngày vào (chỉ áp dụng cho dữ liệu mới) ║
-- ║  KHÔNG BAO GIỜ làm hỏng deploy: nếu DB đang có lượt ở trùng thì    ║
-- ║  chỉ ghi cảnh báo và BỎ QUA chỉ mục tương ứng. Code vẫn khoá dòng   ║
-- ║  khi xếp giường nên không sinh thêm trùng. Sau khi dọn dữ liệu,    ║
-- ║  chạy backend/scripts/sql/2026-12-16_go_toan_bo_giuong_ktx.sql     ║
-- ║  (hoặc 2 câu CREATE UNIQUE INDEX bên dưới) để tạo chỉ mục.         ║
-- ║  Gỡ lại: backend/scripts/sql/rollback_pr39_ktx.sql                 ║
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

  IF so_giuong_trung = 0 THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_giuong_dang_o
               ON thue_phong(giuong_id) WHERE ngay_ra IS NULL';
  ELSE
    RAISE WARNING 'Migration 035: % giường đang có hơn 1 người ở, BỎ QUA chỉ mục uq_thue_phong_giuong_dang_o. Dọn dữ liệu rồi tạo lại sau.', so_giuong_trung;
  END IF;

  IF so_cn_trung = 0 THEN
    EXECUTE 'CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_cn_dang_o
               ON thue_phong(cong_nhan_id) WHERE ngay_ra IS NULL';
  ELSE
    RAISE WARNING 'Migration 035: % công nhân đang có hơn 1 lượt ở KTX mở, BỎ QUA chỉ mục uq_thue_phong_cn_dang_o. Dọn dữ liệu rồi tạo lại sau.', so_cn_trung;
  END IF;

  -- NOT VALID: không kiểm tra các dòng cũ, chỉ chặn dữ liệu ghi mới / cập nhật.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_thue_phong_ngay_ra') THEN
    EXECUTE 'ALTER TABLE thue_phong ADD CONSTRAINT chk_thue_phong_ngay_ra
               CHECK (ngay_ra IS NULL OR ngay_ra >= ngay_vao) NOT VALID';
  END IF;
END $$;

COMMIT;
