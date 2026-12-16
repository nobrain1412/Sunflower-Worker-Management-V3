-- ════════════════════════════════════════════════════════════════════
-- GỠ LẠI các migration 035, 036, 037 của PR #39 (chạy TAY, chỉ khi cần).
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/sql/rollback_pr39_ktx.sql
--
-- Thường KHÔNG cần: code cũ bỏ qua các bảng/cột mới. Chỉ chạy nếu muốn
-- đưa schema về như trước PR. Phải deploy lại code cũ TRƯỚC khi chạy,
-- nếu không code mới sẽ lỗi vì thiếu bảng.
--
-- MẤT DỮ LIỆU: danh sách đưa đi phỏng vấn, đăng ký thông báo, tiền chốt
-- khi nghỉ, cách tính tiền của từng phòng. Lượt ở KTX (thue_phong),
-- công nhân, phòng, giường, hoá đơn KHÔNG bị đụng.
-- ════════════════════════════════════════════════════════════════════
BEGIN;

-- 037
DROP TABLE IF EXISTS chot_tien_ktx;
ALTER TABLE phong DROP CONSTRAINT IF EXISTS chk_phong_cach_tinh_tien;
ALTER TABLE phong DROP COLUMN IF EXISTS cach_tinh_tien;

-- 036
DROP TABLE IF EXISTS nhac_dua_don_da_gui;
DROP TABLE IF EXISTS push_subscription;
DROP TABLE IF EXISTS nhac_dua_don;

-- 035
DROP INDEX IF EXISTS uq_thue_phong_giuong_dang_o;
DROP INDEX IF EXISTS uq_thue_phong_cn_dang_o;
ALTER TABLE thue_phong DROP CONSTRAINT IF EXISTS chk_thue_phong_ngay_ra;

-- Cho phép migrate chạy lại 3 file này nếu deploy lại PR
DELETE FROM schema_migrations
 WHERE filename IN ('035_thue_phong_chong_trung.sql',
                    '036_nhac_dua_don_push.sql',
                    '037_cach_tinh_tien_va_chot_tien_ktx.sql');

COMMIT;
