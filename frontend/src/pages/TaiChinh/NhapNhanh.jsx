import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useDanhMuc, useGiaoDichList, useTaoGiaoDich, useAiTrangThai, usePhanTichCau } from '../../hooks/useTaiChinh';
import useGiongNoi from '../../hooks/useGiongNoi';
import { homNayVN } from '../../utils/ngayVN';

// Ghi nhanh 1 khoản Thu / Chi / Tiêu — mở thẳng từ lối tắt "Ghi chi tiêu" trên màn hình chính.
// Chi = tiền đưa ra sẽ lấy lại được; Tiêu = tiền tiêu không lấy lại.
const LOAI = [
  { key: 'tieu', label: 'Tiêu', mau: 'var(--accent)' },
  { key: 'chi',  label: 'Chi',  mau: 'var(--red)' },
  { key: 'thu',  label: 'Thu',  mau: 'var(--green)' },
];
const NHAN_LOAI = { thu: 'Thu', chi: 'Chi', tieu: 'Tiêu' };
const PHIM = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0', '⌫'];
const fmt = (n) => Number(n || 0).toLocaleString('vi-VN') + 'đ';
const LS_LOAI = 'swm_nhap_nhanh_loai';

export default function NhapNhanh() {
  const [loai, setLoai] = useState(() => localStorage.getItem(LS_LOAI) || 'tieu');
  const [soTien, setSoTien] = useState('');
  const [danhMucId, setDanhMucId] = useState(null);
  const [ghiChu, setGhiChu] = useState('');
  const [ngay, setNgay] = useState(homNayVN());
  const [cau, setCau] = useState('');
  const [thongBao, setThongBao] = useState(null); // { loai: 'ok'|'loi'|'ai', text }

  const { data: dmRes } = useDanhMuc();
  const { data: gdRes } = useGiaoDichList({ page: 1, limit: 100 });
  const { data: aiRes } = useAiTrangThai();
  const tao = useTaoGiaoDich();
  const phanTich = usePhanTichCau();
  const aiBat = aiRes?.data?.bat === true;

  const dmList = (dmRes?.data ?? []).filter((d) => ['thu', 'chi', 'tieu'].includes(d.loai));
  const ganDay = (gdRes?.data ?? []).filter((g) => ['thu', 'chi', 'tieu'].includes(g.loai) && !g.lien_ket_id);

  // Danh mục hay dùng của loại đang chọn (đếm trong 100 khoản gần nhất), rồi tới phần còn lại
  const dmTheoLoai = useMemo(() => {
    const dem = {};
    for (const g of ganDay) if (g.loai === loai && g.danh_muc_id) dem[g.danh_muc_id] = (dem[g.danh_muc_id] || 0) + 1;
    return dmList.filter((d) => d.loai === loai).sort((a, b) => (dem[b.id] || 0) - (dem[a.id] || 0));
  }, [dmList, ganDay, loai]);

  // 8 khoản gần đây không trùng nhau để chạm là điền lại
  const lapLai = useMemo(() => {
    const seen = new Set();
    const out = [];
    for (const g of ganDay) {
      const k = `${g.loai}|${g.danh_muc_id}|${Number(g.so_tien)}|${g.ghi_chu || ''}`;
      if (seen.has(k)) continue;
      seen.add(k); out.push(g);
      if (out.length >= 8) break;
    }
    return out;
  }, [ganDay]);

  function chonLoai(k) {
    setLoai(k); setDanhMucId(null); localStorage.setItem(LS_LOAI, k);
  }
  function bamPhim(p) {
    setThongBao(null);
    if (p === '⌫') return setSoTien((s) => s.slice(0, -1));
    setSoTien((s) => {
      const moi = (s + p).replace(/^0+/, '');
      return moi.length > 12 ? s : moi;
    });
  }
  function dienLai(g) {
    setLoai(g.loai); localStorage.setItem(LS_LOAI, g.loai);
    setSoTien(String(Math.round(Number(g.so_tien))));
    setDanhMucId(g.danh_muc_id ?? null);
    setGhiChu(g.ghi_chu || '');
    setNgay(homNayVN());
    setThongBao({ loai: 'ai', text: 'Đã điền lại khoản cũ với ngày hôm nay. Bấm Lưu để ghi.' });
  }

  async function guiCau(text) {
    const c = (text ?? cau).trim();
    if (!c) return;
    setThongBao(null);
    try {
      const res = await phanTich.mutateAsync(c);
      const d = res.data;
      setLoai(d.loai);
      if (d.so_tien) setSoTien(String(d.so_tien));
      setDanhMucId(d.danh_muc_id ?? null);
      setGhiChu(d.ghi_chu || '');
      setNgay(d.ngay || homNayVN());
      setCau('');
      setThongBao({ loai: 'ai', text: d.so_tien
        ? 'AI đã điền sẵn. Bạn xem lại rồi bấm Lưu.'
        : 'AI chưa nghe rõ số tiền, bạn bấm số giúp mình.' });
    } catch (e) {
      setThongBao({ loai: 'loi', text: e?.message ?? 'AI không xử lý được, bạn nhập tay nhé' });
    }
  }
  const giong = useGiongNoi((text) => { setCau(text); guiCau(text); });

  async function luu() {
    const n = Number(soTien);
    if (!n || n <= 0) return setThongBao({ loai: 'loi', text: 'Bạn nhập số tiền trước nhé' });
    try {
      await tao.mutateAsync({
        loai, so_tien: n, ngay,
        danh_muc_id: danhMucId ?? undefined,
        ghi_chu: ghiChu.trim() || undefined,
      });
      const dm = dmList.find((d) => d.id === danhMucId);
      setThongBao({ loai: 'ok', text: `Đã lưu ${NHAN_LOAI[loai]} ${fmt(n)}${dm ? ` · ${dm.ten}` : ''}` });
      setSoTien(''); setDanhMucId(null); setGhiChu(''); setNgay(homNayVN());
    } catch (e) {
      setThongBao({ loai: 'loi', text: e?.message ?? 'Không lưu được' });
    }
  }

  const mauLoai = LOAI.find((l) => l.key === loai)?.mau;
  const mauTB = { ok: 'var(--green)', loi: 'var(--red)', ai: 'var(--amber)' };

  return (
    <div style={s.wrap}>
      <div style={s.top}>
        <Link to="/tai-chinh" style={s.back}>‹ Sổ tài chính</Link>
        <span style={s.title}>Ghi nhanh</span>
      </div>

      <div style={s.loaiRow}>
        {LOAI.map((l) => (
          <button key={l.key} type="button" onClick={() => chonLoai(l.key)}
            style={{ ...s.loaiBtn, ...(loai === l.key ? { background: l.mau, color: '#fff', borderColor: l.mau } : {}) }}>
            {l.label}
          </button>
        ))}
      </div>
      <div style={s.goiY}>{loai === 'chi' ? 'Chi: tiền đưa ra sẽ lấy lại được' : loai === 'tieu' ? 'Tiêu: tiền tiêu không lấy lại' : 'Thu: tiền vào'}</div>

      <div style={{ ...s.soTien, color: mauLoai }}>{soTien ? fmt(soTien) : '0đ'}</div>

      {dmTheoLoai.length > 0 && (
        <div style={s.chips}>
          {dmTheoLoai.slice(0, 8).map((d) => (
            <button key={d.id} type="button" onClick={() => setDanhMucId(danhMucId === d.id ? null : d.id)}
              style={{ ...s.chip, ...(danhMucId === d.id ? { borderColor: mauLoai, color: 'var(--text1)', background: 'var(--bg3)' } : {}) }}>
              {d.ten}
            </button>
          ))}
        </div>
      )}

      <input className="form-input" style={s.input} placeholder="Ghi chú (không bắt buộc)" value={ghiChu}
        onChange={(e) => setGhiChu(e.target.value)} maxLength={500} />

      <div style={s.keypad}>
        {PHIM.map((p) => (
          <button key={p} type="button" style={s.phim} onClick={() => bamPhim(p)}>{p}</button>
        ))}
      </div>

      <div style={s.hang}>
        <input className="form-input" type="date" value={ngay} max={homNayVN()} onChange={(e) => setNgay(e.target.value)} style={{ flex: '0 0 150px' }} />
        <button className="btn-primary" type="button" style={s.luu} onClick={luu} disabled={tao.isPending}>
          {tao.isPending ? 'Đang lưu...' : 'Lưu'}
        </button>
      </div>

      {thongBao && <div style={{ ...s.tb, color: mauTB[thongBao.loai] }}>{thongBao.text}</div>}

      {aiBat && (
        <div style={s.aiBox}>
          <div style={s.nhom}>Nói hoặc gõ một câu, AI tự điền</div>
          <div style={s.hang}>
            {giong.hoTro && (
              <button type="button" onClick={giong.dangNghe ? giong.dung : giong.batDau} disabled={phanTich.isPending}
                style={{ ...s.mic, ...(giong.dangNghe ? { background: 'var(--red)', color: '#fff' } : {}) }}>
                {giong.dangNghe ? '■ Dừng' : '🎤 Nói'}
              </button>
            )}
            <input className="form-input" style={{ flex: 1 }} placeholder="VD: tiêu 50k ăn sáng"
              value={giong.dangNghe ? giong.tamThoi : cau} onChange={(e) => setCau(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') guiCau(); }} maxLength={300} />
            <button type="button" className="btn-ghost" onClick={() => guiCau()} disabled={phanTich.isPending || !cau.trim()}>
              {phanTich.isPending ? '...' : 'Điền'}
            </button>
          </div>
          {giong.loi && <div style={{ ...s.tb, color: 'var(--red)' }}>{giong.loi}</div>}
        </div>
      )}

      {lapLai.length > 0 && (
        <div>
          <div style={s.nhom}>Chạm để ghi lại khoản cũ</div>
          {lapLai.map((g) => (
            <button key={g.id} type="button" style={s.gd} onClick={() => dienLai(g)}>
              <span style={{ color: LOAI.find((l) => l.key === g.loai)?.mau, fontWeight: 600, minWidth: 34 }}>{NHAN_LOAI[g.loai]}</span>
              <span style={s.gdTen}>{g.danh_muc_ten || g.ghi_chu || '—'}{g.danh_muc_ten && g.ghi_chu ? ` · ${g.ghi_chu}` : ''}</span>
              <span style={s.gdTien}>{fmt(g.so_tien)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const s = {
  wrap:    { maxWidth: 460, margin: '0 auto', padding: '12px 16px 32px', display: 'flex', flexDirection: 'column', gap: 10 },
  top:     { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  back:    { color: 'var(--text2)', textDecoration: 'none', fontSize: 13 },
  title:   { fontWeight: 700, fontSize: 16, color: 'var(--text1)' },
  loaiRow: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 },
  loaiBtn: { padding: '10px 0', borderRadius: 10, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text2)', fontWeight: 600, fontSize: 15, fontFamily: "'Be Vietnam Pro', sans-serif", cursor: 'pointer' },
  goiY:    { fontSize: 11, color: 'var(--text3)', textAlign: 'center' },
  soTien:  { fontFamily: "'JetBrains Mono', monospace", fontSize: 34, fontWeight: 700, textAlign: 'center', padding: '6px 0' },
  chips:   { display: 'flex', flexWrap: 'wrap', gap: 6 },
  chip:    { padding: '6px 10px', borderRadius: 999, border: '1px solid var(--border2)', background: 'transparent', color: 'var(--text2)', fontSize: 12, cursor: 'pointer', fontFamily: "'Be Vietnam Pro', sans-serif" },
  input:   { width: '100%' },
  keypad:  { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 },
  phim:    { padding: '14px 0', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--bg2)', color: 'var(--text1)', fontSize: 20, fontFamily: "'JetBrains Mono', monospace", cursor: 'pointer' },
  hang:    { display: 'flex', gap: 8, alignItems: 'center' },
  // .btn-primary là inline-flex không căn giữa → căn chữ Lưu vào giữa nút rộng
  luu:     { flex: 1, padding: '12px 0', fontSize: 16, justifyContent: 'center' },
  tb:      { fontSize: 13, textAlign: 'center' },
  aiBox:   { borderTop: '1px solid var(--border)', paddingTop: 10, display: 'flex', flexDirection: 'column', gap: 6 },
  mic:     { padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border2)', background: 'var(--bg3)', color: 'var(--text1)', cursor: 'pointer', whiteSpace: 'nowrap' },
  nhom:    { fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: 0.5, margin: '6px 0 4px' },
  gd:      { display: 'flex', width: '100%', alignItems: 'center', gap: 10, padding: '10px 8px', background: 'transparent', border: 'none', borderBottom: '1px solid var(--border)', color: 'var(--text1)', fontSize: 13, cursor: 'pointer', textAlign: 'left', fontFamily: "'Be Vietnam Pro', sans-serif" },
  gdTen:   { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text2)' },
  gdTien:  { fontFamily: "'JetBrains Mono', monospace" },
};
