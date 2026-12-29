-- ╔══════════════════════════════════════════════════════════════════╗
-- ║  Migration 042: KTX xếp người theo PHÒNG, bỏ giường                ║
-- ║                                                                  ║
-- ║  - thue_phong có thêm cột phong_id: lượt ở gắn thẳng vào phòng.    ║
-- ║  - Mọi lượt ở cũ (đang ở và lịch sử) được điền phong_id từ giường  ║
-- ║    của nó, nên tiền phòng / điện nước các tháng cũ không đổi.      ║
-- ║  - giuong_id thôi bắt buộc. Lượt ở mới không gắn giường nữa.       ║
-- ║  - KHÔNG xoá gì: bảng giuong, cột giuong_id, giá trị giuong_id cũ  ║
-- ║    và cột phong.suc_chua vẫn giữ nguyên (chỉ thôi dùng).           ║
-- ║  - Trigger tự điền phong_id khi có dòng chỉ ghi giuong_id, để nếu  ║
-- ║    phải quay lại bản code cũ thì dữ liệu vẫn đúng.                ║
-- ║  Gỡ lại: backend/scripts/sql/rollback_042_ktx_gan_phong.sql        ║
-- ╚══════════════════════════════════════════════════════════════════╝
BEGIN;

ALTER TABLE thue_phong
  ADD COLUMN IF NOT EXISTS phong_id INT REFERENCES phong(id) ON DELETE RESTRICT;

UPDATE thue_phong tp
   SET phong_id = g.phong_id
  FROM giuong g
 WHERE g.id = tp.giuong_id
   AND tp.phong_id IS NULL;

ALTER TABLE thue_phong ALTER COLUMN phong_id SET NOT NULL;
ALTER TABLE thue_phong ALTER COLUMN giuong_id DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_thue_phong_phong ON thue_phong(phong_id);

-- Dòng nào chỉ có giuong_id (bản code cũ ghi) → tự lấy phòng của giường đó.
CREATE OR REPLACE FUNCTION fn_thue_phong_dien_phong() RETURNS trigger AS $$
BEGIN
  IF NEW.phong_id IS NULL AND NEW.giuong_id IS NOT NULL THEN
    SELECT phong_id INTO NEW.phong_id FROM giuong WHERE id = NEW.giuong_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_thue_phong_dien_phong ON thue_phong;
CREATE TRIGGER trg_thue_phong_dien_phong BEFORE INSERT OR UPDATE OF giuong_id, phong_id ON thue_phong
  FOR EACH ROW EXECUTE FUNCTION fn_thue_phong_dien_phong();

COMMIT;
