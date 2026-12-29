-- ════════════════════════════════════════════════════════════════════
-- Gỡ migration 042 (KTX xếp theo phòng) — CHỈ chạy khi phải quay lại bản code
-- cũ xếp theo giường. Chạy TAY bằng psql, không nằm trong backend/migrations:
--
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/scripts/sql/rollback_042_ktx_gan_phong.sql
--
-- Không xoá lượt ở nào. Lượt ở tạo sau 042 chưa có giường → mỗi lượt được gắn
-- một giường MỚI trong đúng phòng của nó (số thứ tự nối tiếp), để bản code cũ
-- đọc được. Cột thue_phong.phong_id được giữ lại (bản code cũ không dùng).
-- Mọi thứ trong 1 transaction: lỗi ở bước nào thì không có gì bị đổi.
-- ════════════════════════════════════════════════════════════════════
BEGIN;

DO $$
DECLARE r RECORD; g_id INT;
BEGIN
  FOR r IN SELECT id, phong_id FROM thue_phong WHERE giuong_id IS NULL ORDER BY id LOOP
    INSERT INTO giuong (phong_id, so_thu_tu, ghi_chu)
    VALUES (r.phong_id,
            (SELECT COALESCE(MAX(so_thu_tu), 0) + 1 FROM giuong WHERE phong_id = r.phong_id),
            'Tạo khi gỡ migration 042')
    RETURNING id INTO g_id;
    UPDATE thue_phong SET giuong_id = g_id WHERE id = r.id;
  END LOOP;
END $$;

DROP TRIGGER IF EXISTS trg_thue_phong_dien_phong ON thue_phong;
DROP FUNCTION IF EXISTS fn_thue_phong_dien_phong();
ALTER TABLE thue_phong ALTER COLUMN phong_id DROP NOT NULL;
ALTER TABLE thue_phong ALTER COLUMN giuong_id SET NOT NULL;
DELETE FROM schema_migrations WHERE filename = '042_ktx_gan_phong_bo_giuong.sql';

COMMIT;
