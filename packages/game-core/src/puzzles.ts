import type { Piece, PuzzleDef } from './types.js';

function p(
  id: number,
  side: 'red' | 'black',
  type: Piece['type'],
  row: number,
  col: number,
  faceDown = false,
  posType?: Piece['posType'],
): Piece {
  return {
    id,
    side,
    type,
    posType: posType ?? type ?? 'P',
    faceDown,
    row,
    col,
    captured: false,
    capturedBy: null,
    capSeq: 0,
  };
}

export const CO_UP_PUZZLES: PuzzleDef[] = [
  {
    id: 'puzzle-1-si-chien',
    title: 'Sĩ chiến phá cung',
    difficulty: 'Cơ bản',
    description: 'Trong Cờ Úp, quân Sĩ đã lật được ra khỏi cung. Hãy dùng Sĩ chiến kết hợp Xe tạo đòn chiếu bí ngay trong 1 nước!',
    hint: 'Đưa Xe đỏ thẳng xuống hàng đáy bên phải Tướng Đen để chiếu hết.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'A', 0, 3),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'A', 1, 3), // Sĩ đã lật lên sát cung địch
      p(5, 'red', 'R', 2, 5),
    ],
    solution: [{ fromR: 2, fromC: 5, toR: 0, toC: 5 }],
  },
  {
    id: 'puzzle-2-tuong-qua-song',
    title: 'Tượng vượt hà diệt Xe',
    difficulty: 'Cơ bản',
    description: 'Quân Tượng Đỏ đã lật ngửa và vượt sông sang đất Đen. Tìm nước Tượng ăn Xe đối phương và giải nguy.',
    hint: 'Tượng đi chéo 2 ô không bị chèn mắt — kiểm tra đường chéo từ (4,2) tới (2,4).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'R', 2, 4),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'E', 4, 2), // Tượng đã lật sang sông
      p(5, 'red', 'C', 5, 4),
    ],
    solution: [{ fromR: 4, fromC: 2, toR: 2, toC: 4 }],
  },
  {
    id: 'puzzle-3-phao-ngoai-up',
    title: 'Mượn quân úp làm ngòi Pháo',
    difficulty: 'Trung cấp',
    description: 'Pháo Đỏ đứng cột giữa có quân úp của Đen làm ngòi. Hãy tung đòn Pháo trùng (hoặc ăn thẳng) chiếu bí!',
    hint: 'Pháo ở (5,4) nhảy qua quân úp ở (2,4) ăn quân bảo vệ hoặc chiếu Tướng.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'A', 0, 3),
      p(3, 'black', 'A', 0, 5),
      p(4, 'black', 'P', 2, 4, true, 'C'), // Quân úp làm ngòi
      p(5, 'red', 'G', 9, 3),
      p(6, 'red', 'C', 5, 4),
      p(7, 'red', 'R', 1, 0),
    ],
    solution: [{ fromR: 1, fromC: 0, toR: 1, toC: 4 }],
  },
  {
    id: 'puzzle-4-ma-ngoa-tao',
    title: 'Mã ngọa tào kết hợp Tốt lụt',
    difficulty: 'Trung cấp',
    description: 'Mã Đỏ áp sát cung kết hợp Tốt đã qua sông. Tìm nước Mã nhảy chiếu bí trong 1 nước.',
    hint: 'Đưa Mã từ (3,2) nhảy lên (1,3) chiếu Tướng không còn cửa thoát.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'A', 1, 4),
      p(3, 'black', 'R', 0, 5),
      p(4, 'red', 'G', 9, 3),
      p(5, 'red', 'H', 3, 2),
      p(6, 'red', 'P', 1, 4),
      p(7, 'red', 'R', 2, 5),
    ],
    solution: [{ fromR: 3, fromC: 2, toR: 1, toC: 3 }],
  },
  {
    id: 'puzzle-5-lo-mat-tuong',
    title: 'Tướng giữ lộ chiếu sát',
    difficulty: 'Cơ bản',
    description: 'Hai Tướng đang đối diện trên cột 5, chỉ bị chặn bởi 1 quân Xe Đỏ. Di chuyển Xe tạo đòn Tướng trợ công chiếu bí!',
    hint: 'Kéo Xe từ (4,4) sang (0,4)? Không được vì Tướng Đen ăn lại. Hãy đưa Xe sang (0,8)? Không, kéo Xe từ (4,4) sang (1,4)? Tướng không đối mặt: đưa Xe từ (2,0) vào (0,0) khi lộ 5 khóa Tướng Đen!',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 2, 4),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'R', 2, 0),
      p(5, 'red', 'H', 2, 2),
    ],
    solution: [{ fromR: 2, fromC: 0, toR: 0, toC: 0 }],
  },
  {
    id: 'puzzle-6-khai-cuoc-up',
    title: 'Lật quân úp hóa giải sát cục',
    difficulty: 'Cao thủ',
    description: 'Quân úp ở vị trí Mã (9,1) đang ngắm thẳng Pháo Đen. Hãy đi nước mở quân úp ở (9,1) chuẩn vị trí Mã để ăn Pháo Đen và lộ Xe phản công!',
    hint: 'Quân úp ở (9,1) đi theo nước Mã lên (7,2) để ăn Pháo Đen ở (7,2).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'C', 7, 2),
      p(3, 'black', 'R', 8, 8),
      p(4, 'red', 'G', 9, 3),
      p(5, 'red', 'R', 9, 1, true, 'H'), // Quân úp tại ô Mã (9,1)
    ],
    solution: [{ fromR: 9, fromC: 1, toR: 7, toC: 2 }],
  },
];
