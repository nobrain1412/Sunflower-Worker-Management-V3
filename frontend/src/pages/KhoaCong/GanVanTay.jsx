// Gán số vân tay (số thứ tự khoá cấp khi đăng ký vân tay) cho công nhân, theo TỪNG khoá:
// cùng số 5 ở 2 khoá khác nhau có thể là 2 người khác nhau.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useKhoaCongTrangThai, useVanTayList, useChuaGan, useGanVanTay, useBoGanVanTay } from '../../hooks/useKhoaCong';
import { homNayVN, fmtNgay, fmtNgayGio, LOAI_MO, ChonCongNhan, S } from './chung';

function FormGan({ dsKhoa, macDinh, onXong }) {
  const [khoaId, setKhoaId] = useState(macDinh?.khoa_cong_id ?? dsKhoa[0]?.id ?? '');
  const [loai, setLoai] = useState(macDinh?.loai_mo_khoa ?? 'van_tay');
  const [maSo, setMaSo] = useState(macDinh?.ma_so ?? '');
  const [cn, setCn] = useState(null);
  const [tuNgay, setTuNgay] = useState(macDinh ? homNayVN(-30) : homNayVN(0));
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const gan = useGanVanTay();

  async function luu(e) {
    e.preventDefault();
    setErr(''); setMsg('');
    if (!khoaId || !maSo.trim() || !cn) { setErr('Chọn khoá, nhập số vân tay và chọn công nhân'); return; }
    try {
      const r = await gan.mutateAsync({ khoa_cong_id: Number(khoaId), loai_mo_khoa: loai, ma_so: maSo.trim(), cong_nhan_id: cn.id, tu_ngay: tuNgay });
      setMsg(r?.message ?? 'Đã gán'); setMaSo(''); setCn(null);
      onXong?.();
    } catch (e2) { setErr(e2?.message ?? 'Không gán được'); }
  }

  if (!dsKhoa.length) return <div style={S.note}>Chưa có khoá nào. Thêm khoá ở tab “Khoá” trước.</div>;
  return (
    <form onSubmit={luu}>
      <div style={{ ...S.row, marginBottom: 8 }}>
        <select className="form-input" style={{ width: 'auto' }} value={khoaId} onChange={(e) => setKhoaId(e.target.value)}>
          {dsKhoa.map((k) => <option key={k.id} value={k.id}>{k.ten}</option>)}
        </select>
        <select className="form-input" style={{ width: 'auto' }} value={loai} onChange={(e) => setLoai(e.target.value)}>
          {['van_tay', 'the', 'mat_khau', 'khuon_mat'].map((k) => <option key={k} value={k}>{LOAI_MO[k]}</option>)}
        </select>
        <input className="form-input" style={{ width: 110 }} value={maSo} onChange={(e) => setMaSo(e.target.value)} placeholder="Số (VD: 5)" maxLength={32} />
        <label style={S.note}>Từ ngày <input type="date" className="form-input" style={{ width: 'auto' }} value={tuNgay} onChange={(e) => setTuNgay(e.target.value)} /></label>
      </div>
      <ChonCongNhan value={cn} onChon={setCn} />
      <div style={{ ...S.row, marginTop: 8 }}>
        <button className="btn-primary" type="submit" disabled={gan.isPending}>{gan.isPending ? 'Đang gán...' : 'Gán'}</button>
        {msg && <span style={{ ...S.note, color: 'var(--green)' }}>{msg}</span>}
      </div>
      {err && <div style={S.loi}>{err}</div>}
      <div style={{ ...S.note, marginTop: 6 }}>Lượt mở cổng cũ của số này từ ngày đã chọn sẽ được gắn luôn cho người này.</div>
    </form>
  );
}

export default function GanVanTay() {
  const { data: ttRes } = useKhoaCongTrangThai();
  const dsKhoa = (ttRes?.data?.khoa ?? []).filter((k) => k.dang_hoat_dong);
  const [khoaLoc, setKhoaLoc] = useState('');
  const { data: vtRes } = useVanTayList({ khoa_cong_id: khoaLoc || undefined });
  const { data: cgRes } = useChuaGan();
  const boGan = useBoGanVanTay();
  const [dangGan, setDangGan] = useState(null);
  const dsVanTay = vtRes?.data ?? [];
  const chuaGan = cgRes?.data ?? [];

  async function bo(v) {
    if (!window.confirm(`Bỏ gán ${LOAI_MO[v.loai_mo_khoa].toLowerCase()} số ${v.ma_so} của ${v.ho_ten}?`)) return;
    try { await boGan.mutateAsync(v.id); } catch (e) { window.alert(e?.message ?? 'Không bỏ gán được'); }
  }

  return (
    <div>
      <div style={S.card}>
        <div style={S.title}>Gán số vân tay cho công nhân</div>
        <FormGan key={dangGan ? `${dangGan.khoa_cong_id}-${dangGan.ma_so}` : 'moi'} dsKhoa={dsKhoa} macDinh={dangGan} onXong={() => setDangGan(null)} />
      </div>

      {chuaGan.length > 0 && (
        <div style={S.card}>
          <div style={S.title}>Số đã mở cổng nhưng chưa gán ai ({chuaGan.length})</div>
          {chuaGan.map((x) => (
            <div key={`${x.khoa_cong_id}-${x.loai_mo_khoa}-${x.ma_so}`} style={{ ...S.row, justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
              <div>
                <b style={{ fontSize: 13 }}>{LOAI_MO[x.loai_mo_khoa]} số {x.ma_so}</b>
                <span style={S.note}> · {x.khoa_ten} · {x.so_lan} lần, gần nhất {fmtNgayGio(x.lan_cuoi)}</span>
              </div>
              <button className="btn-ghost" onClick={() => { setDangGan(x); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Gán</button>
            </div>
          ))}
        </div>
      )}

      <div style={S.card}>
        <div style={{ ...S.row, justifyContent: 'space-between', marginBottom: 6 }}>
          <div style={S.title}>Đã gán ({dsVanTay.length})</div>
          <select className="form-input" style={{ width: 'auto' }} value={khoaLoc} onChange={(e) => setKhoaLoc(e.target.value)}>
            <option value="">Tất cả khoá</option>
            {dsKhoa.map((k) => <option key={k.id} value={k.id}>{k.ten}</option>)}
          </select>
        </div>
        {!dsVanTay.length && <div style={S.note}>Chưa gán số nào.</div>}
        {dsVanTay.map((v) => (
          <div key={v.id} style={{ ...S.row, justifyContent: 'space-between', padding: '6px 0', borderTop: '1px solid var(--border)' }}>
            <div>
              <b style={{ ...S.mono, fontSize: 13 }}>{v.ma_so}</b>
              <span style={{ fontSize: 13 }}> · <Link to={`/cong-nhan/${v.cong_nhan_id}`}>{v.ho_ten}</Link></span>
              <span style={S.note}> · {LOAI_MO[v.loai_mo_khoa]} · {v.khoa_ten} · từ {fmtNgay(v.tu_ngay)}</span>
              {v.trang_thai_cong_nhan === 'nghi_viec' && <span style={{ ...S.note, color: 'var(--amber)' }}> · đã nghỉ việc, nên bỏ gán</span>}
            </div>
            <button className="btn-ghost" onClick={() => bo(v)} disabled={boGan.isPending}>Bỏ gán</button>
          </div>
        ))}
      </div>
    </div>
  );
}
