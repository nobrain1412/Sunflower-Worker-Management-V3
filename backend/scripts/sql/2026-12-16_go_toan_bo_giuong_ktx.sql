-- ════════════════════════════════════════════════════════════════════
-- Gỡ TOÀN BỘ công nhân khỏi giường KTX (dữ liệu ở KTX cũ đã lỗi thời).
-- Chạy TAY một lần bằng psql. File này KHÔNG nằm trong backend/migrations
-- nên app không tự chạy khi deploy.
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/sql/2026-12-16_go_toan_bo_giuong_ktx.sql
--
-- Chạy được cả trước và sau khi deploy PR #39 (bảng nhac_dua_don,
-- chot_tien_ktx chỉ có sau PR; chưa có thì bỏ qua).
--
-- XOÁ:
--   thue_phong       : mọi lượt ở KTX (đang ở và lịch sử)
--   nhac_dua_don     : danh sách đưa đi phỏng vấn (nếu có bảng)
--   chot_tien_ktx    : tiền KTX đã chốt khi nghỉ (nếu có bảng)
-- SỬA ĐÚNG 1 CỘT:
--   cong_nhan.trang_thai_noi_o: 'ktx' → 'chua_co_phong' (chỉ người không
--   đang ở phòng trọ), để họ xếp lại giường được. Không đụng cột nào khác
--   của công nhân (tên, CCCD, SĐT, địa chỉ, ảnh, trạng thái làm việc...).
-- GIỮ NGUYÊN: khu KTX, phòng, giường, hoá đơn điện nước phòng (hoa_don_ktx),
--   phòng trọ, giao dịch tài chính.
--
-- Mọi thay đổi nằm trong 1 transaction: lỗi ở bất kỳ bước nào thì không
-- có gì bị đổi. Bản sao lưu được tạo trong cùng transaction.
-- ════════════════════════════════════════════════════════════════════

\echo '--- TRƯỚC KHI GỠ ---'
SELECT 'thue_phong (tất cả)'      AS bang, COUNT(*) AS so_dong FROM thue_phong
UNION ALL
SELECT 'thue_phong (đang ở)',      COUNT(*) FROM thue_phong WHERE ngay_ra IS NULL
UNION ALL
SELECT 'cong_nhan noi_o = ktx',    COUNT(*) FROM cong_nhan WHERE trang_thai_noi_o = 'ktx'
UNION ALL
SELECT 'cong_nhan (tổng, không đổi)', COUNT(*) FROM cong_nhan;

BEGIN;

-- 1) Sao lưu (xoá các bảng *_backup_20261216 khi chắc không cần nữa)
CREATE TABLE thue_phong_backup_20261216 AS SELECT * FROM thue_phong;
-- Chỉ lưu id + trạng thái nơi ở, không sao chép thông tin cá nhân
CREATE TABLE cong_nhan_noi_o_backup_20261216 AS
  SELECT id, trang_thai_noi_o FROM cong_nhan WHERE trang_thai_noi_o = 'ktx';

DO $$
BEGIN
  IF to_regclass('public.nhac_dua_don') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE nhac_dua_don_backup_20261216 AS SELECT * FROM nhac_dua_don';
  END IF;
  IF to_regclass('public.chot_tien_ktx') IS NOT NULL THEN
    EXECUTE 'CREATE TABLE chot_tien_ktx_backup_20261216 AS SELECT * FROM chot_tien_ktx';
  END IF;
END $$;

-- 2) Xoá dữ liệu suy ra từ lượt ở (chỉ khi bảng tồn tại)
DO $$
DECLARE n BIGINT;
BEGIN
  IF to_regclass('public.nhac_dua_don') IS NOT NULL THEN
    EXECUTE 'DELETE FROM nhac_dua_don';
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE 'Đã xoá % dòng nhac_dua_don', n;
  END IF;
  IF to_regclass('public.chot_tien_ktx') IS NOT NULL THEN
    EXECUTE 'DELETE FROM chot_tien_ktx';
    GET DIAGNOSTICS n = ROW_COUNT;
    RAISE NOTICE 'Đã xoá % dòng chot_tien_ktx', n;
  END IF;
END $$;

-- 3) Xoá mọi lượt ở KTX (không bảng nào tham chiếu tới thue_phong)
DELETE FROM thue_phong;

-- 4) Trả trạng thái nơi ở về "chưa có phòng" cho người đang ghi là KTX
--    (người đang ở phòng trọ thì để nguyên)
UPDATE cong_nhan cn
   SET trang_thai_noi_o = 'chua_co_phong'
 WHERE cn.trang_thai_noi_o = 'ktx'
   AND NOT EXISTS (
     SELECT 1 FROM thue_phong_tro tpt
      WHERE tpt.cong_nhan_id = cn.id AND tpt.ngay_ra IS NULL
   );

-- 5) Tạo chỉ mục chống xếp trùng (nếu migration 035 đã phải bỏ qua vì dữ liệu cũ trùng)
CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_giuong_dang_o
  ON thue_phong(giuong_id) WHERE ngay_ra IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_thue_phong_cn_dang_o
  ON thue_phong(cong_nhan_id) WHERE ngay_ra IS NULL;

COMMIT;

\echo '--- SAU KHI GỠ ---'
SELECT 'thue_phong (tất cả)'      AS bang, COUNT(*) AS so_dong FROM thue_phong
UNION ALL
SELECT 'cong_nhan noi_o = ktx',    COUNT(*) FROM cong_nhan WHERE trang_thai_noi_o = 'ktx'
UNION ALL
SELECT 'cong_nhan (tổng, không đổi)', COUNT(*) FROM cong_nhan
UNION ALL
SELECT 'giuong (giữ nguyên)',      COUNT(*) FROM giuong
UNION ALL
SELECT 'phong (giữ nguyên)',       COUNT(*) FROM phong;

-- KHÔI PHỤC nếu cần (chạy tay):
--   BEGIN;
--   INSERT INTO thue_phong SELECT * FROM thue_phong_backup_20261216;
--   UPDATE cong_nhan cn SET trang_thai_noi_o = b.trang_thai_noi_o
--     FROM cong_nhan_noi_o_backup_20261216 b WHERE b.id = cn.id;
--   -- (nếu có) INSERT INTO nhac_dua_don SELECT * FROM nhac_dua_don_backup_20261216;
--   -- (nếu có) INSERT INTO chot_tien_ktx SELECT * FROM chot_tien_ktx_backup_20261216;
--   COMMIT;
