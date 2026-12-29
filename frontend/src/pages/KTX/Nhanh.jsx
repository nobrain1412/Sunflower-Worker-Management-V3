// Vào/ra nhanh KTX (dùng tốt trên điện thoại): tìm công nhân (tên / CCCD / SĐT) rồi
// xếp vào, trả phòng hoặc chuyển phòng bằng vài chạm; thêm người chưa có trong hệ
// thống bằng hồ sơ tạm. Hiển thị như một tab của trang quản lý KTX (nhung = true).
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { useTimNhanh, useKtxList, usePhongNhanh, useXepNhanh, useTraNhanh, useChuyenNhanh } from '../../hooks/useKtx';
import api from '../../hooks/useApi';

function homNayVN() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
}
const fmtNgay = (v) => { if (!v) return ''; const [y, m, d] = String(v).slice(0, 10).split('-'); return `${d}/${m}/${y}`; };
const fmtTien = (n) => `${Number(n || 0).toLocaleString('vi-VN')}đ`;
const TT = { dang_lam: 'Đang làm', moi_vao: 'Mới vào', nghi_phep: 'Nghỉ phép', nghi_viec: 'Đã nghỉ việc', doi_viec: 'Đợi việc', cho_duyet: 'Chờ duyệt' };

// Chọn KTX trước, rồi chọn phòng trong KTX đó (không còn giường, không giới hạn
// số người: mỗi phòng hiện số người đang ở để người quản lý tự quyết).
// value / onChange là id phòng; boQuaPhongId ẩn phòng đang ở khi chuyển phòng.
function ChonPhong({ value, onChange, boQuaPhongId = null }) {
  const { data: ktxRes, isLoading: dangTaiKtx } = useKtxList();
  const dsKtx = ktxRes?.data ?? [];
  const [ktxId, setKtxId] = useState('');
  const ktxChon = ktxId || (dsKtx.length === 1 ? String(dsKtx[0].id) : '');
  const { data: phongRes, isLoading: dangTaiPhong } = usePhongNhanh(ktxChon ? Number(ktxChon) : null);
  const dsPhong = (phongRes?.data ?? []).filter((p) => p.phong_id !== boQuaPhongId);

  if (dangTaiKtx) return <div style={S.note}>Đang tải danh sách KTX...</div>;
  if (!dsKtx.length) return <div style={{ ...S.note, color: 'var(--amber)' }}>Chưa có khu KTX nào.</div>;
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <select className="form-input" value={ktxChon} onChange={(e) => { setKtxId(e.target.value); onChange(''); }}>
        <option value="">— Chọn KTX —</option>
        {dsKtx.map((k) => <option key={k.id} value={k.id}>{k.ten}</option>)}
      </select>
      {ktxChon && (
        dangTaiPhong ? <div style={S.note}>Đang tải phòng...</div>
          : !dsPhong.length ? <div style={{ ...S.note, color: 'var(--amber)' }}>KTX này chưa có phòng nào.</div>
            : (
              <select className="form-input" value={value} onChange={(e) => onChange(e.target.value)}>
                <option value="">— Chọn phòng —</option>
                {dsPhong.map((p) => (
                  <option key={p.phong_id} value={p.phong_id}>
                    P.{p.ten_phong} · tầng {p.tang} · {p.so_dang_o} người đang ở
                  </option>
                ))}
              </select>
            )
      )}
    </div>
  );
}

function ThaoTac({ cn, onXong }) {
  const [che, setChe] = useState(null); // 'xep' | 'tra' | 'chuyen'
  const [phong, setPhong] = useState('');
  const [ngay, setNgay] = useState(homNayVN());
  const [err, setErr] = useState('');
  const xep = useXepNhanh();
  const tra = useTraNhanh();
  const chuyen = useChuyenNhanh();
  const dangO = !!cn.thue_phong_id;
  const coTheXep = !dangO && !cn.phong_tro_ten && cn.trang_thai !== 'nghi_viec';
  const dangChay = xep.isPending || tra.isPending || chuyen.isPending;

  async function xacNhan() {
    setErr('');
    try {
      if (che === 'xep') {
        if (!phong) { setErr('Chọn KTX và phòng trước'); return; }
        const r = await xep.mutateAsync({ phongId: Number(phong), cong_nhan_id: cn.id, ngay_vao: ngay });
        const nhac = r?.data?.nhac_dua_don;
        onXong(`Đã xếp ${cn.ho_ten} vào phòng.${nhac ? ` Đã thêm vào danh sách đưa đi phỏng vấn ngày ${fmtNgay(nhac.ngay)}.` : ''}`);
      } else if (che === 'tra') {
        const r = await tra.mutateAsync({ thuephongId: cn.thue_phong_id, ngay_ra: ngay });
        const ct = r?.data?.chot_tien;
        onXong(`Đã trả phòng cho ${cn.ho_ten}.${ct ? ` Tiền KTX tháng ${ct.thang}: ${fmtTien(ct.tong)}${ct.thieu_hoa_don ? ' (chưa gồm điện nước vì chưa nhập hoá đơn)' : ''}.` : ''}`);
      } else if (che === 'chuyen') {
        if (!phong) { setErr('Chọn KTX và phòng mới trước'); return; }
        await chuyen.mutateAsync({ congNhanId: cn.id, phong_id: Number(phong), ngay_chuyen: ngay });
        onXong(`Đã chuyển ${cn.ho_ten} sang phòng mới.`);
      }
      setChe(null);
    } catch (e) { setErr(e?.message ?? 'Lỗi'); }
  }

  return (
    <div>
      {!che && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
          {coTheXep && <button className="btn-primary" onClick={() => setChe('xep')}>Xếp vào KTX</button>}
          {dangO && <button className="btn-ghost" onClick={() => setChe('chuyen')}>Chuyển phòng</button>}
          {dangO && <button className="btn-ghost" onClick={() => setChe('tra')}>Trả phòng</button>}
        </div>
      )}
      {che && (
        <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
          {(che === 'xep' || che === 'chuyen') && (
            <ChonPhong value={phong} onChange={setPhong} boQuaPhongId={che === 'chuyen' ? cn.phong_id : null} />
          )}
          <label className="form-label">
            {che === 'xep' ? 'Ngày vào' : che === 'tra' ? 'Ngày ra' : 'Ngày chuyển'}
            <input className="form-input" type="date" value={ngay} onChange={(e) => setNgay(e.target.value)} />
          </label>
          {che === 'tra' && <div style={S.note}>Tiền phòng và điện nước tháng này sẽ được chốt tới ngày ra.</div>}
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="btn-primary" onClick={xacNhan} disabled={dangChay}>{dangChay ? 'Đang lưu...' : 'Xác nhận'}</button>
            <button className="btn-ghost" onClick={() => { setChe(null); setErr(''); }}>Huỷ</button>
          </div>
        </div>
      )}
      {err && <div style={{ color: 'var(--red)', fontSize: 12, marginTop: 6 }}>{err}</div>}
    </div>
  );
}

// Người mới đến CHƯA có trong hệ thống: chỉ cần tên + phòng (số điện thoại tuỳ chọn). Lưu thành "hồ sơ tạm",
// sau này khi người đó có hồ sơ thật thì bấm "Gán vào hồ sơ" để chuyển lượt ở sang.
function goiYTen(q) {
  const t = (q || '').trim();
  return t.length >= 2 && !/^[\d\s.+-]+$/.test(t) ? t : '';
}

function ThemNguoiMoi({ tenGoiY, onXong, onHuy }) {
  const qc = useQueryClient();
  const [ten, setTen] = useState(tenGoiY || '');
  const [sdt, setSdt] = useState('');
  const [phong, setPhong] = useState('');
  const [ngay, setNgay] = useState(homNayVN());
  const [err, setErr] = useState('');
  const [dangChay, setDangChay] = useState(false);

  async function luu() {
    setErr('');
    const hoTen = ten.trim();
    if (hoTen.length < 2) { setErr('Nhập họ tên (ít nhất 2 ký tự)'); return; }
    const soDienThoai = sdt.replace(/[\s.-]/g, '');
    if (soDienThoai && !/^\+?\d{8,14}$/.test(soDienThoai)) { setErr('Số điện thoại không hợp lệ (8 đến 14 chữ số)'); return; }
    if (!phong) { setErr('Chọn KTX và phòng'); return; }
    setDangChay(true);
    try {
      const r = await api.post('/ktx/nhanh/nguoi-tam', {
        ho_ten: hoTen, so_dien_thoai: soDienThoai || null, phong_id: Number(phong), ngay_vao: ngay,
      });
      qc.invalidateQueries({ queryKey: ['ktx'] });
      const nhac = r?.data?.thue_phong?.nhac_dua_don;
      onXong(`Đã thêm ${hoTen} (hồ sơ tạm) và xếp phòng.${nhac ? ` Có trong danh sách đưa đi phỏng vấn ngày ${fmtNgay(nhac.ngay)}.` : ''}`, hoTen);
    } catch (e) {
      setErr(e?.message || 'Không thêm được');
    } finally {
      setDangChay(false);
    }
  }

  return (
    <div style={{ ...S.card, marginTop: 10 }}>
      <b>Thêm người chưa có trong hệ thống</b>
      <div style={{ ...S.note, margin: '4px 0 8px' }}>Chỉ cần tên và phòng, số điện thoại có thì nhập. Khi người này có hồ sơ thật, bấm “Gán vào hồ sơ” ở thẻ của họ.</div>
      <div style={{ display: 'grid', gap: 8 }}>
        <input className="form-input" placeholder="Họ tên *" value={ten} onChange={(e) => setTen(e.target.value)} style={{ fontSize: 16 }} />
        <input className="form-input" type="tel" inputMode="tel" placeholder="Số điện thoại (không bắt buộc)"
          value={sdt} onChange={(e) => setSdt(e.target.value)} style={{ fontSize: 16 }} />
        <ChonPhong value={phong} onChange={setPhong} />
        <label style={S.note}>Ngày vào
          <input type="date" className="form-input" value={ngay} onChange={(e) => setNgay(e.target.value)} />
        </label>
        {err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{err}</div>}
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn-primary" onClick={luu} disabled={dangChay}>{dangChay ? 'Đang lưu...' : 'Thêm và xếp phòng'}</button>
          <button className="btn-ghost" onClick={onHuy} disabled={dangChay}>Huỷ</button>
        </div>
      </div>
    </div>
  );
}

// Gán hồ sơ tạm vào hồ sơ công nhân thật đã có trong hệ thống
function GanHoSoTam({ tam, onXong }) {
  const qc = useQueryClient();
  const [mo, setMo] = useState(false);
  const [q, setQ] = useState('');
  const [chon, setChon] = useState(null);
  const [err, setErr] = useState('');
  const [dangChay, setDangChay] = useState(false);
  const { data, isFetching } = useTimNhanh(mo ? q : '');
  const ds = (data?.data ?? []).filter((x) => !x.ho_so_tam && x.id !== tam.id);

  async function gan() {
    setErr('');
    setDangChay(true);
    try {
      await api.post(`/ktx/nhanh/nguoi-tam/${tam.id}/gan`, { cong_nhan_id: chon.id });
      qc.invalidateQueries({ queryKey: ['ktx'] });
      qc.invalidateQueries({ queryKey: ['cong-nhan'] });
      onXong(`Đã gán ${tam.ho_ten} vào hồ sơ ${chon.ho_ten}. Lượt ở và tiền phòng chuyển sang hồ sơ này.`, chon.ho_ten);
    } catch (e) {
      setErr(e?.message || 'Không gán được');
    } finally {
      setDangChay(false);
    }
  }

  if (!mo) {
    return <button className="btn-ghost" style={{ marginTop: 8 }} onClick={() => setMo(true)}>🔗 Gán vào hồ sơ có sẵn</button>;
  }
  return (
    <div style={{ marginTop: 8, display: 'grid', gap: 8 }}>
      {!chon ? (
        <>
          <input className="form-input" autoFocus inputMode="search" placeholder="Tìm hồ sơ thật: tên, CCCD, SĐT"
            value={q} onChange={(e) => setQ(e.target.value)} style={{ fontSize: 16 }} />
          {isFetching && <div style={S.note}>Đang tìm...</div>}
          {!isFetching && q.trim().length >= 2 && ds.length === 0 && <div style={S.note}>Không thấy hồ sơ nào. Thêm hồ sơ ở trang Công nhân trước.</div>}
          {ds.slice(0, 8).map((x) => (
            <button key={x.id} className="btn-ghost" style={{ textAlign: 'left' }} onClick={() => setChon(x)}>
              {x.ho_ten}{x.cccd ? ` · ${x.cccd}` : ''}{x.so_dien_thoai ? ` · ${x.so_dien_thoai}` : ''}{x.ten_cong_ty ? ` · ${x.ten_cong_ty}` : ''}
              {x.thue_phong_id ? ' · đang ở KTX' : ''}
            </button>
          ))}
        </>
      ) : (
        <div style={S.note}>Gán <b>{tam.ho_ten}</b> vào hồ sơ <b>{chon.ho_ten}</b>{chon.cccd ? ` (CCCD ${chon.cccd})` : ''}? Lượt ở KTX của hồ sơ tạm chuyển sang hồ sơ này, hồ sơ tạm được ẩn đi.</div>
      )}
      {err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{err}</div>}
      <div style={{ display: 'flex', gap: 8 }}>
        {chon && <button className="btn-primary" onClick={gan} disabled={dangChay}>{dangChay ? 'Đang gán...' : 'Xác nhận gán'}</button>}
        <button className="btn-ghost" disabled={dangChay} onClick={() => { if (chon) setChon(null); else { setMo(false); setQ(''); } setErr(''); }}>{chon ? 'Chọn lại' : 'Huỷ'}</button>
      </div>
    </div>
  );
}

// nhung = true khi hiển thị như một tab trong trang quản lý KTX
export default function KtxNhanh({ nhung = false }) {
  const [q, setQ] = useState('');
  const [thongBao, setThongBao] = useState('');
  const [themMoi, setThemMoi] = useState(null); // null | tên gợi ý điền sẵn
  const { data, isFetching } = useTimNhanh(q);
  const ds = data?.data ?? [];

  return (
    <div style={{ maxWidth: 640, margin: nhung ? 0 : '0 auto', padding: nhung ? 0 : 12, width: '100%' }}>
      {!nhung && (
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>KTX nhanh</h2>
          <div style={{ display: 'flex', gap: 12, fontSize: 13 }}>
            <Link to="/dua-don">Đưa đón</Link>
            <Link to="/ktx/chot-tien">Chốt tiền</Link>
            <Link to="/ktx">Sơ đồ phòng</Link>
          </div>
        </div>
      )}
      <div style={{ display: 'flex', gap: 8 }}>
        <input className="form-input" autoFocus inputMode="search" placeholder="Tìm tên, CCCD hoặc số điện thoại"
          value={q} onChange={(e) => { setQ(e.target.value); setThongBao(''); }} style={{ fontSize: 16, flex: 1 }} />
        <button className="btn-primary" style={{ whiteSpace: 'nowrap' }}
          onClick={() => { setThemMoi(goiYTen(q)); setThongBao(''); }}>+ Thêm mới</button>
      </div>
      {themMoi !== null && (
        <ThemNguoiMoi key={themMoi} tenGoiY={themMoi}
          onHuy={() => setThemMoi(null)}
          onXong={(m, ten) => { setThemMoi(null); setThongBao(m); setQ(ten); }} />
      )}
      {thongBao && <div style={{ ...S.card, borderColor: 'var(--green)', marginTop: 10 }}>{thongBao}</div>}
      {q.trim().length < 2 && <div style={{ ...S.note, marginTop: 10 }}>Gõ ít nhất 2 ký tự để tìm.</div>}
      {isFetching && <div style={{ ...S.note, marginTop: 10 }}>Đang tìm...</div>}
      {!isFetching && q.trim().length >= 2 && ds.length === 0 && themMoi === null && (
        <div style={{ ...S.note, marginTop: 10 }}>
          Không tìm thấy ai.{' '}
          <button className="btn-ghost" onClick={() => setThemMoi(goiYTen(q))}>+ Thêm người chưa có trong hệ thống</button>
        </div>
      )}
      <div style={{ marginTop: 10 }}>
        {ds.map((cn) => (
          <div key={cn.id} style={S.card}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <b>{cn.ho_ten}{cn.ho_so_tam && <span style={{ marginLeft: 6, fontSize: 11, color: 'var(--amber)', fontWeight: 600 }}>Hồ sơ tạm</span>}</b>
              <span style={{ fontSize: 12, color: cn.trang_thai === 'nghi_viec' ? 'var(--red)' : 'var(--text2)' }}>{TT[cn.trang_thai] ?? cn.trang_thai}</span>
            </div>
            <div style={S.note}>
              {cn.so_dien_thoai && <a href={`tel:${cn.so_dien_thoai}`}>{cn.so_dien_thoai}</a>}
              {cn.ten_cong_ty ? ` · ${cn.ten_cong_ty}` : ''}
            </div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              {cn.thue_phong_id
                ? `Đang ở ${cn.ktx_ten} · P.${cn.ten_phong} từ ${fmtNgay(cn.ngay_vao)}`
                : cn.phong_tro_ten ? `Đang ở phòng trọ ${cn.phong_tro_ten}` : 'Chưa ở KTX'}
            </div>
            <ThaoTac cn={cn} onXong={(m) => setThongBao(m)} />
            {cn.ho_so_tam && <GanHoSoTam tam={cn} onXong={(m, ten) => { setThongBao(m); setQ(ten); }} />}
          </div>
        ))}
      </div>
    </div>
  );
}

const S = {
  card: { background: 'var(--bg1)', border: '1px solid var(--border)', borderRadius: 12, padding: 12, marginBottom: 10 },
  note: { fontSize: 12, color: 'var(--text2)' },
};
