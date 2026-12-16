// Việc cần kiểm tra: công nhân mở cổng trong giờ làm, hoặc khoá không nhận diện được
// nhiều lần liên tiếp. Đây là gợi ý để hỏi lại, KHÔNG phải kết luận.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCanhBaoList, useXuLyCanhBao } from '../../hooks/useKhoaCong';
import { fmtNgayGio, TT_CANH_BAO, Nhan, S } from './chung';

function TheCanhBao({ c }) {
  const xuLy = useXuLyCanhBao();
  const [ghiChu, setGhiChu] = useState(c.ghi_chu ?? '');
  const [err, setErr] = useState('');
  const [nhan, mau] = TT_CANH_BAO[c.trang_thai];

  async function luu(trangThai) {
    setErr('');
    try { await xuLy.mutateAsync({ id: c.id, trang_thai: trangThai, ghi_chu: ghiChu.trim() || null }); }
    catch (e) { setErr(e?.message ?? 'Không lưu được'); }
  }

  return (
    <div style={S.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>
            {c.loai === 'gio_lam'
              ? <><Link to={`/cong-nhan/${c.cong_nhan_id}`}>{c.ho_ten}</Link> mở cổng trong giờ làm</>
              : `${c.so_lan} lần không nhận diện được liên tiếp`}
          </div>
          <div style={S.note}>
            {fmtNgayGio(c.thoi_gian)} · {c.khoa_ten}{c.khoa_dia_chi ? ` (${c.khoa_dia_chi})` : ''}
            {c.ten_ca ? ` · ${c.ten_ca}` : ''}
          </div>
          {c.trang_thai !== 'can_kiem_tra' && (
            <div style={S.note}>Đã xem bởi {c.nguoi_xu_ly || '—'} lúc {fmtNgayGio(c.xu_ly_luc)}</div>
          )}
        </div>
        <div><Nhan mau={mau}>{nhan}</Nhan></div>
      </div>
      <input className="form-input" style={{ marginTop: 8 }} value={ghiChu} onChange={(e) => setGhiChu(e.target.value)}
        placeholder={c.loai === 'gio_lam' ? 'Ghi chú (VD: nghỉ giữa ca, xin về sớm, đổi ca...)' : 'Ghi chú'} maxLength={500} />
      <div style={{ ...S.row, marginTop: 8 }}>
        <button className="btn-ghost" disabled={xuLy.isPending} onClick={() => luu('hop_le')}>Có lý do</button>
        {c.loai === 'gio_lam' && (
          <button className="btn-ghost" disabled={xuLy.isPending} onClick={() => luu('khong_di_lam')}>Xác nhận không đi làm</button>
        )}
        {c.trang_thai !== 'can_kiem_tra' && (
          <button className="btn-ghost" disabled={xuLy.isPending} onClick={() => luu('can_kiem_tra')}>Đưa về cần kiểm tra</button>
        )}
      </div>
      {err && <div style={S.loi}>{err}</div>}
    </div>
  );
}

export default function CanhBao() {
  const [trangThai, setTrangThai] = useState('can_kiem_tra');
  const { data, isLoading } = useCanhBaoList({ trang_thai: trangThai || undefined, limit: 100 });
  const ds = data?.data ?? [];

  return (
    <div>
      <div style={{ ...S.note, marginBottom: 8 }}>
        Hệ thống chỉ báo để bạn hỏi lại. Mở cổng trong giờ làm có thể do nghỉ giữa ca, nghỉ phép, đổi ca hoặc làm ca đêm.
      </div>
      <div style={{ ...S.row, marginBottom: 10 }}>
        {[['can_kiem_tra', 'Cần kiểm tra'], ['hop_le', 'Có lý do'], ['khong_di_lam', 'Không đi làm'], ['', 'Tất cả']].map(([k, ten]) => (
          <button key={k || 'all'} className={trangThai === k ? 'btn-primary' : 'btn-ghost'} onClick={() => setTrangThai(k)}>{ten}</button>
        ))}
      </div>
      {isLoading && <div style={S.note}>Đang tải...</div>}
      {!isLoading && !ds.length && <div style={S.note}>Không có việc nào.</div>}
      {ds.map((c) => <TheCanhBao key={c.id} c={c} />)}
    </div>
  );
}
