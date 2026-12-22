// Admin tải danh sách công nhân đã trả đồng phục (Excel) → app đánh dấu đã trả
// rồi báo từng vendor / quản lý: ai vừa trả, ai đã nghỉ mà chưa trả.
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../hooks/useApi';
import { useCongTyList } from '../../hooks/useCongNhan';

const THEO = { cccd: 'CCCD', ma_van_tay: 'Mã vân tay', ho_ten: 'Họ tên' };

export default function DongPhuc() {
  const qc = useQueryClient();
  const congTyArr = useCongTyList().data?.data ?? [];
  const [file, setFile] = useState(null);
  const [congTyId, setCongTyId] = useState('');
  const [preview, setPreview] = useState(null);
  const [ketQua, setKetQua] = useState(null);
  const [dangChay, setDangChay] = useState(false);
  const [loi, setLoi] = useState('');
  const { data: dotRes } = useQuery({ queryKey: ['dong-phuc', 'dot'], queryFn: () => api.get('/dong-phuc/dot') });
  const dots = dotRes?.data ?? [];

  function formData() {
    const fd = new FormData();
    fd.append('file', file);
    if (congTyId) fd.append('cong_ty_id', congTyId);
    return fd;
  }

  async function xemTruoc() {
    if (!file) { setLoi('Chọn file Excel trước'); return; }
    setLoi(''); setKetQua(null); setDangChay(true);
    try { const r = await api.post('/dong-phuc/preview', formData()); setPreview(r.data); }
    catch (e) { setLoi(e?.message || 'Không đọc được file'); }
    finally { setDangChay(false); }
  }

  async function ghi() {
    setLoi(''); setDangChay(true);
    try {
      const r = await api.post('/dong-phuc/commit', formData());
      setKetQua({ ...r.data, message: r.message });
      setPreview(null);
      qc.invalidateQueries({ queryKey: ['dong-phuc', 'dot'] });
      qc.invalidateQueries({ queryKey: ['cong-nhan'] });
    } catch (e) { setLoi(e?.message || 'Không cập nhật được'); }
    finally { setDangChay(false); }
  }

  function lamLai() { setFile(null); setPreview(null); setKetQua(null); setLoi(''); }

  return (
    <div style={{ maxWidth: 820, margin: '0 auto' }}>
      <div style={S.card}>
        <div style={{ fontWeight: 600, marginBottom: 4 }}>Cập nhật danh sách trả đồng phục</div>
        <div style={S.sub}>
          File Excel có cột <b>CCCD</b>, <b>Mã vân tay</b> hoặc <b>Họ tên</b> (dòng tiêu đề nằm trong 10 dòng đầu).
          Mỗi dòng là một người đã trả. Có thể thêm cột <b>Ngày trả</b>; cột <b>Đã trả</b> ghi “chưa” thì dòng đó bị bỏ qua.
          Sau khi xác nhận, vendor và quản lý nhận thông báo ai vừa trả và ai đã nghỉ mà chưa trả.
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <input type="file" accept=".xlsx,.xlsm" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setKetQua(null); }} />
          <select className="form-input" style={{ maxWidth: 260 }} value={congTyId} onChange={(e) => { setCongTyId(e.target.value); setPreview(null); }}>
            <option value="">Mọi công ty (khớp mã vân tay khi không trùng)</option>
            {congTyArr.map((c) => <option key={c.id} value={c.id}>{c.ten_cong_ty}</option>)}
          </select>
          <button className="btn-primary" onClick={xemTruoc} disabled={!file || dangChay}>{dangChay && !preview ? 'Đang đọc...' : 'Xem trước'}</button>
        </div>
        {loi && <div style={{ ...S.sub, color: 'var(--red)', marginTop: 8 }}>{loi}</div>}
      </div>

      {preview && (
        <div style={S.card}>
          <div style={{ fontWeight: 600 }}>
            Khớp {preview.da_khop.length}/{preview.so_dong} dòng · {preview.so_moi_tra} người mới trả
          </div>
          {preview.so_dong_bo_qua > 0 && <div style={S.sub}>Bỏ qua {preview.so_dong_bo_qua} dòng ghi “chưa trả”.</div>}
          {preview.trung_nhieu.length > 0 && (
            <div style={{ ...S.sub, color: 'var(--amber)', marginTop: 6 }}>
              {preview.trung_nhieu.length} dòng khớp nhiều người, chưa ghi (chọn công ty hoặc thêm CCCD): {preview.trung_nhieu.slice(0, 10).map((x) => `dòng ${x.dong}`).join(', ')}
            </div>
          )}
          {preview.khong_khop.length > 0 && (
            <div style={{ ...S.sub, color: 'var(--red)', marginTop: 6 }}>
              {preview.khong_khop.length} dòng không tìm thấy hồ sơ: {preview.khong_khop.slice(0, 10).map((x) => `dòng ${x.dong} (${x.gia_tri})`).join(', ')}
              {preview.khong_khop.length > 10 ? '...' : ''}
            </div>
          )}
          <div style={{ maxHeight: 320, overflow: 'auto', marginTop: 8 }}>
            {preview.da_khop.map((x) => (
              <div key={x.cong_nhan_id} style={S.row}>
                <span>{x.ho_ten} <span style={S.sub}>{x.cong_ty || ''}</span></span>
                <span style={S.sub}>
                  theo {THEO[x.theo]}{x.da_nghi ? ' · đã nghỉ' : ''}{x.da_tra_truoc ? ' · đã ghi nhận trước đó' : ''}
                </span>
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
            <button className="btn-primary" onClick={ghi} disabled={dangChay || preview.da_khop.length === 0}>
              {dangChay ? 'Đang cập nhật...' : `Xác nhận và gửi thông báo`}
            </button>
            <button className="btn-ghost" onClick={lamLai} disabled={dangChay}>Huỷ</button>
          </div>
        </div>
      )}

      {ketQua && (
        <div style={S.card}>
          <div style={{ fontWeight: 600, color: 'var(--green)' }}>✓ {ketQua.message}</div>
          <div style={S.sub}>
            {ketQua.thong_bao.so_thiet_bi} thiết bị đã nhận thông báo đẩy. Người chưa bật thông báo vẫn xem được trong mục Thông báo.
          </div>
          <button className="btn-ghost" style={{ marginTop: 8 }} onClick={lamLai}>Tải file khác</button>
        </div>
      )}

      {dots.length > 0 && (
        <div style={S.card}>
          <div style={{ fontWeight: 600, marginBottom: 6 }}>Các lần cập nhật gần đây</div>
          {dots.map((d) => (
            <div key={d.id} style={S.row}>
              <span>{new Date(d.created_at).toLocaleString('vi-VN')} <span style={S.sub}>{d.ten_file || ''}</span></span>
              <span style={S.sub}>{d.so_moi_tra} mới trả · khớp {d.so_khop}/{d.so_dong} · báo {d.so_nguoi_nhan} người</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 14, marginBottom: 12 },
  sub: { fontSize: 12, color: 'var(--text2)', lineHeight: 1.5 },
  row: {
    display: 'flex', justifyContent: 'space-between', gap: 8, padding: '6px 10px', marginTop: 4,
    background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 13,
  },
};
