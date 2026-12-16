// "Người lạ, cần kiểm tra": camera thấy mặt không khớp ai đã đăng ký và không ai mở cổng bằng
// vân tay hợp lệ quanh lúc đó. Đây là gợi ý để xem lại, không phải kết luận.
import { useState } from 'react';
import { useCanhBaoCamera, useXuLyCanhBaoCamera } from '../../hooks/useCamera';
import { fmtNgayGio, Nhan, S } from '../KhoaCong/chung';
import { AnhSuKien } from './Anh';

const TT = {
  can_kiem_tra: ['Cần kiểm tra', 'var(--amber)'],
  nguoi_quen: ['Người quen', 'var(--green)'],
  nguoi_la: ['Xác nhận người lạ', 'var(--red)'],
};

function The({ c }) {
  const [ghiChu, setGhiChu] = useState(c.ghi_chu ?? '');
  const xl = useXuLyCanhBaoCamera();
  const [err, setErr] = useState('');
  const doi = async (trang_thai) => {
    setErr('');
    try { await xl.mutateAsync({ id: c.id, trang_thai, ghi_chu: ghiChu.trim() || null }); } catch (e) { setErr(e?.message ?? 'Không lưu được'); }
  };
  const [ten, mau] = TT[c.trang_thai];
  return (
    <div style={{ ...S.card, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      {c.co_anh ? <AnhSuKien id={c.su_kien_id} kichThuoc={140} /> : <div style={{ ...S.note, width: 140 }}>Ảnh đã xoá (quá hạn giữ)</div>}
      <div style={{ flex: 1, minWidth: 220, display: 'grid', gap: 6, alignContent: 'start' }}>
        <div style={{ fontWeight: 700, fontSize: 13 }}>{fmtNgayGio(c.thoi_gian)} · {c.camera_ten}</div>
        <div style={S.note}>{c.camera_dia_chi || ''}</div>
        <div style={S.row}>
          <Nhan mau={mau}>{ten}</Nhan>
          {c.nhan_dien === 'khong_co_mat' && <span style={S.note}>không thấy rõ mặt</span>}
          {c.nguoi_xu_ly && <span style={S.note}>{c.nguoi_xu_ly} · {fmtNgayGio(c.xu_ly_luc)}</span>}
        </div>
        <input className="form-input" value={ghiChu} onChange={(e) => setGhiChu(e.target.value)} placeholder="Ghi chú (VD: thợ sửa điện, người nhà)" maxLength={500} />
        <div style={S.row}>
          {c.trang_thai !== 'nguoi_quen' && <button className="btn-ghost" disabled={xl.isPending} onClick={() => doi('nguoi_quen')}>Là người quen</button>}
          {c.trang_thai !== 'nguoi_la' && <button className="btn-ghost" disabled={xl.isPending} onClick={() => doi('nguoi_la')}>Xác nhận người lạ</button>}
          {c.trang_thai !== 'can_kiem_tra' && <button className="btn-ghost" disabled={xl.isPending} onClick={() => doi('can_kiem_tra')}>Đưa về cần kiểm tra</button>}
        </div>
        {err && <div style={S.loi}>{err}</div>}
      </div>
    </div>
  );
}

export default function CanhBao() {
  const [tt, setTt] = useState('can_kiem_tra');
  const { data, isLoading } = useCanhBaoCamera({ trang_thai: tt || undefined, limit: 50 });
  const ds = data?.data ?? [];
  return (
    <div>
      <div style={{ ...S.note, marginBottom: 8 }}>
        Báo khi camera thấy mặt không khớp ai đã đăng ký và không có ai mở cổng bằng vân tay đã gán quanh lúc đó.
        Hãy xem ảnh rồi đánh dấu; người mới chưa đăng ký mặt cũng có thể bị báo.
      </div>
      <div style={{ ...S.row, marginBottom: 8 }}>
        {[['can_kiem_tra', 'Cần kiểm tra'], ['nguoi_la', 'Người lạ'], ['nguoi_quen', 'Người quen'], ['', 'Tất cả']].map(([k, ten]) => (
          <button key={k} className={tt === k ? 'btn-primary' : 'btn-ghost'} onClick={() => setTt(k)}>{ten}</button>
        ))}
      </div>
      {isLoading && <div style={S.note}>Đang tải...</div>}
      {!isLoading && !ds.length && <div style={S.note}>Không có cảnh báo.</div>}
      {ds.map((c) => <The key={c.id} c={c} />)}
    </div>
  );
}
