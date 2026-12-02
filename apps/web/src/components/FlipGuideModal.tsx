import React from 'react';

interface FlipGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const GUIDE_STEPS = [
  {
    step: 'Bước 1 · 10 giây',
    title: 'Nước đầu tiên: đi theo ô đứng rồi tự lật',
    body: 'Chỉ 2 Tướng đặt ngửa sẵn, 30 quân còn lại úp mặt và xáo ngẫu nhiên. Ở nước đi đầu tiên của mỗi quân úp, quân đi theo luật vị trí gốc (VD: quân úp đứng ô Xe đi thẳng như Xe) và tự lật ngửa khi tới ô đích.',
  },
  {
    step: 'Bước 2 · 10 giây',
    title: 'Sau khi lật: đi theo mặt thật — Sĩ & Tượng mở khóa',
    body: 'Từ nước kế tiếp, quân đi theo đúng mặt thật vừa lộ. Đặc trưng Cờ Úp Việt: Sĩ đã lật được phép ra khỏi cung, còn Tượng đã lật được vượt sông tấn công khắp bàn cờ.',
  },
  {
    step: 'Bước 3 · 10 giây',
    title: 'Quân úp ăn quân úp & đọc bảng Quân lật',
    body: 'Quân úp được ăn thẳng quân úp đối phương và tự lật ngay khi ăn. Hãy mở thẻ "Quân lật" bên cạnh bàn cờ để theo dõi danh sách quân còn ẩn khả dĩ của hai bên.',
  },
];

export const FlipGuideModal: React.FC<FlipGuideModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Hướng dẫn lật quân Cờ Úp trong 30 giây"
      onClick={onClose}
    >
      <div className="glass-modal modal-card onboarding-card stack-gap" onClick={(e) => e.stopPropagation()}>
        <div className="section-head" style={{ marginBottom: 2 }}>
          <div>
            <h2 style={{ margin: 0 }}>Hướng Dẫn Lật Quân Cờ Úp (30 Giây)</h2>
            <p className="hint-note" style={{ marginTop: 2 }}>
              3 quy tắc cốt lõi giúp bạn chơi đúng luật Cờ Úp ngay từ ván đầu tiên.
            </p>
          </div>
          <button type="button" className="glass-btn slim" onClick={onClose}>
            Đóng
          </button>
        </div>

        <div className="stack-gap" style={{ gap: 10 }}>
          {GUIDE_STEPS.map((item) => (
            <div key={item.step} className="guide-step-card">
              <span className="glass-dot-tag compact">
                <span className="dot" style={{ background: 'var(--primary)' }} />
                {item.step}
              </span>
              <strong>{item.title}</strong>
              <p className="hint-note">{item.body}</p>
            </div>
          ))}
        </div>

        <button type="button" className="glass-cta" onClick={onClose}>
          Đã hiểu — Vào bàn lật quân đầu tiên
        </button>
      </div>
    </div>
  );
};
