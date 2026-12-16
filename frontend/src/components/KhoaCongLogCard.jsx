// Thẻ "Ra vào cổng" trên hồ sơ công nhân: số vân tay đã gán, tóm tắt 30 ngày, các lần mở khoá gần nhất.
// Chỉ admin hoặc người có quyền KTX thấy (API cũng chặn như vậy).
import { Link } from 'react-router-dom';
import { useKhoaCongCuaCongNhan } from '../hooks/useKhoaCong';
import { DanhSachLog } from '../pages/KhoaCong/NhatKy';
import { fmtNgayGio, LOAI_MO } from '../pages/KhoaCong/chung';

export default function KhoaCongLogCard({ congNhanId, style, titleStyle }) {
  const { data, isLoading } = useKhoaCongCuaCongNhan(congNhanId);
  const d = data?.data;
  const tt = d?.tom_tat ?? {};
  const vanTay = d?.van_tay ?? [];
  const log = d?.log ?? [];

  return (
    <div className="cn-detail-card" style={style}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={titleStyle}>Ra vào cổng</div>
        <Link to="/khoa-cong?tab=nhat-ky" style={{ fontSize: 12 }}>Xem tất cả</Link>
      </div>
      {isLoading && <div style={{ fontSize: 12, color: 'var(--text3)' }}>Đang tải...</div>}
      {!isLoading && (
        <>
          <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 6 }}>
            {vanTay.length
              ? vanTay.map((v) => `${v.khoa_ten}: ${LOAI_MO[v.loai_mo_khoa] ?? v.loai_mo_khoa} số ${v.ma_so}`).join(' · ')
              : 'Chưa gán số vân tay nào.'}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 8 }}>
            30 ngày: {tt.so_lan_30_ngay ?? 0} lượt
            {tt.lan_cuoi ? ` · lần cuối ${fmtNgayGio(tt.lan_cuoi)}` : ''}
            {tt.so_can_kiem_tra ? ` · ${tt.so_can_kiem_tra} lượt cần kiểm tra` : ''}
          </div>
          {log.length ? <DanhSachLog ds={log.slice(0, 20)} anTen /> : (
            <div style={{ fontSize: 12, color: 'var(--text3)' }}>Chưa có lượt ra vào nào.</div>
          )}
        </>
      )}
    </div>
  );
}
