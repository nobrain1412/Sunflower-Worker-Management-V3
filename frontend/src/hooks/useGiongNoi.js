import { useEffect, useRef, useState } from 'react';

// Nhận giọng nói tiếng Việt bằng trình duyệt (Web Speech API) — miễn phí, chạy trên máy.
// Chrome Android hỗ trợ tốt. iPhone (Safari) hỗ trợ một phần, có thể không chạy khi mở
// từ biểu tượng màn hình chính → khi đó dùng ô gõ câu (có thể bấm micro trên bàn phím).
const SR = typeof window !== 'undefined'
  ? (window.SpeechRecognition || window.webkitSpeechRecognition)
  : null;

export default function useGiongNoi(onXong) {
  const [dangNghe, setDangNghe] = useState(false);
  const [tamThoi, setTamThoi] = useState('');
  const [loi, setLoi] = useState('');
  const recRef = useRef(null);
  const cbRef = useRef(onXong);
  cbRef.current = onXong;

  useEffect(() => () => recRef.current?.abort?.(), []);

  function batDau() {
    if (!SR) return;
    setLoi(''); setTamThoi('');
    const rec = new SR();
    rec.lang = 'vi-VN';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let cuoi = '';
    rec.onresult = (e) => {
      let tam = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) cuoi += t; else tam += t;
      }
      setTamThoi((cuoi + tam).trim());
    };
    rec.onerror = (e) => {
      setLoi(e.error === 'not-allowed'
        ? 'Chưa cho phép dùng micro. Bạn bật quyền micro cho trang này nhé.'
        : 'Không nghe rõ, bạn thử lại hoặc gõ câu bên dưới.');
    };
    rec.onend = () => {
      setDangNghe(false);
      recRef.current = null;
      if (cuoi.trim()) cbRef.current?.(cuoi.trim());
    };
    recRef.current = rec;
    setDangNghe(true);
    rec.start();
  }

  function dung() { recRef.current?.stop?.(); }

  return { hoTro: Boolean(SR), dangNghe, tamThoi, loi, batDau, dung };
}
