// Cắt khuôn mặt khỏi ảnh: kéo chuột / ngón tay vẽ khung vuông quanh mặt rồi bấm "Dùng phần đã chọn".
// Ảnh được cắt ngay trên trình duyệt (canvas) → JPEG ≤ 400px, chỉ phần mặt được gửi lên máy chủ.
import { useRef, useState } from 'react';
import { S } from '../KhoaCong/chung';

const CANH_TOI_DA = 400;

export default function CatAnh({ src, onXong, onHuy }) {
  const imgRef = useRef(null);
  const [khung, setKhung] = useState(null); // { x, y, c } theo toạ độ hiển thị
  const [batDau, setBatDau] = useState(null);

  function viTri(e) {
    const r = imgRef.current.getBoundingClientRect();
    return { x: Math.min(Math.max(e.clientX - r.left, 0), r.width), y: Math.min(Math.max(e.clientY - r.top, 0), r.height), r };
  }
  function down(e) {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const p = viTri(e);
    setBatDau(p);
    setKhung({ x: p.x, y: p.y, c: 0 });
  }
  function move(e) {
    if (!batDau) return;
    const p = viTri(e);
    const c = Math.min(Math.max(Math.abs(p.x - batDau.x), Math.abs(p.y - batDau.y)),
      p.x >= batDau.x ? p.r.width - batDau.x : batDau.x, p.y >= batDau.y ? p.r.height - batDau.y : batDau.y);
    setKhung({ x: p.x >= batDau.x ? batDau.x : batDau.x - c, y: p.y >= batDau.y ? batDau.y : batDau.y - c, c });
  }
  function up() { setBatDau(null); }

  function dung() {
    const img = imgRef.current;
    const tiLe = img.naturalWidth / img.getBoundingClientRect().width;
    const sx = khung.x * tiLe; const sy = khung.y * tiLe; const sc = khung.c * tiLe;
    const out = Math.min(CANH_TOI_DA, Math.round(sc));
    const cv = document.createElement('canvas');
    cv.width = out; cv.height = out;
    cv.getContext('2d').drawImage(img, sx, sy, sc, sc, 0, 0, out, out);
    onXong(cv.toDataURL('image/jpeg', 0.9));
  }

  return (
    <div>
      <div style={S.note}>Kéo để vẽ khung vuông sát quanh khuôn mặt.</div>
      <div
        style={{ position: 'relative', display: 'inline-block', touchAction: 'none', userSelect: 'none', marginTop: 6, maxWidth: '100%' }}
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      >
        <img ref={imgRef} src={src} alt="Ảnh để cắt" draggable={false} style={{ display: 'block', maxWidth: '100%', maxHeight: 420 }} />
        {khung && khung.c > 0 && (
          <div style={{
            position: 'absolute', left: khung.x, top: khung.y, width: khung.c, height: khung.c,
            border: '2px solid var(--green)', boxShadow: '0 0 0 9999px rgba(0,0,0,0.45)', pointerEvents: 'none',
          }} />
        )}
      </div>
      <div style={{ ...S.row, marginTop: 8 }}>
        <button className="btn-primary" type="button" disabled={!khung || khung.c < 24} onClick={dung}>Dùng phần đã chọn</button>
        <button className="btn-ghost" type="button" onClick={onHuy}>Huỷ</button>
      </div>
    </div>
  );
}
