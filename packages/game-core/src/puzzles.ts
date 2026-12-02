import type { Piece, PuzzleCategory, PuzzleDef, PuzzleDifficulty } from './types.js';

export const PUZZLE_DIFFICULTIES: PuzzleDifficulty[] = [
  'Cơ bản',
  'Trung cấp',
  'Cao thủ',
  'Đại sư',
];

export const PUZZLE_CATEGORIES: PuzzleCategory[] = [
  'Sát cục 1 nước',
  'Sát cục 2 nước',
  'Đòn Cờ Úp',
  'Khai cuộc lật quân',
  'Tàn cuộc',
];

export type PuzzleHintTier = 0 | 1 | 2;

export const PUZZLE_HINT_REWARD_MULTIPLIER: Record<PuzzleHintTier, number> = {
  0: 1,
  1: 0.8,
  2: 0.5,
};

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
  // =========================================================================
  // 1–6: CƠ BẢN (40 Xu · thưởng lần giải đầu tiên)
  // =========================================================================
  {
    id: 'puzzle-01-si-chien-pha-cung',
    title: 'Sĩ chiến phá cung',
    difficulty: 'Cơ bản',
    category: 'Đòn Cờ Úp',
    rewardCoins: 40,
    goalType: 'mate',
    description:
      'Trong Cờ Úp, Sĩ đã lật được phép xuất cung tham gia tấn công. Hãy tìm đòn phối hợp chiếu bí trong 1 nước.',
    strategicHint: 'Tận dụng Sĩ Đỏ đã áp sát cung Đen làm điểm tựa cho quân chủ lực đánh xuống hàng đáy.',
    hint: 'Đưa Xe từ cột 6, hàng 3 tiến thẳng lên cột 6, hàng 1 (có Sĩ cột 5, hàng 2 bảo vệ).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 0, 3),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'A', 1, 4),
      p(5, 'red', 'R', 2, 5),
    ],
    solution: [{ fromR: 2, fromC: 5, toR: 0, toC: 5 }],
  },
  {
    id: 'puzzle-02-tuong-qua-song',
    title: 'Tượng vượt hà diệt Xe',
    difficulty: 'Cơ bản',
    category: 'Đòn Cờ Úp',
    rewardCoins: 40,
    goalType: 'tactic',
    description:
      'Quân Tượng Đỏ đã lật ngửa và có quyền vượt sông sang đất đối phương. Hãy tìm nước đoạt quân chủ lực của Đen.',
    strategicHint: 'Kiểm tra các đường chéo hình điền của Tượng Đỏ đang ngắm vào trục giữa.',
    hint: 'Đưa Tượng từ cột 3, hàng 5 bay chéo lên cột 5, hàng 3 ăn gọn Xe Đen.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'R', 2, 4),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'E', 4, 2),
      p(5, 'red', 'C', 5, 4),
    ],
    solution: [{ fromR: 4, fromC: 2, toR: 2, toC: 4 }],
  },
  {
    id: 'puzzle-03-lo-mat-tuong',
    title: 'Bạch kiểm Tướng khóa lộ',
    difficulty: 'Cơ bản',
    category: 'Sát cục 1 nước',
    rewardCoins: 40,
    goalType: 'mate',
    description:
      'Tướng Đen đang bị kẹt sát biên cung khi mặt Tướng Đỏ trông sẵn lộ kế bên. Tìm nước dứt điểm trong 1 lượt.',
    strategicHint: 'Đánh vào hàng đáy để lợi dụng quy tắc hai Tướng không được đối mặt trực tiếp.',
    hint: 'Đưa Xe từ cột 1, hàng 3 tiến lên cột 1, hàng 1 chiếu bí hàng đáy.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 5),
      p(2, 'red', 'G', 9, 4),
      p(3, 'red', 'P', 2, 5),
      p(4, 'red', 'R', 2, 0),
    ],
    solution: [{ fromR: 2, fromC: 0, toR: 0, toC: 0 }],
  },
  {
    id: 'puzzle-04-song-xe-thac-sat',
    title: 'Song Xe thác sát',
    difficulty: 'Cơ bản',
    category: 'Sát cục 1 nước',
    rewardCoins: 40,
    goalType: 'mate',
    description:
      'Hai Xe Đỏ đang áp sát cung Đen trống trải. Tìm nước chiếu kết thúc ván cờ ngay lập tức.',
    strategicHint: 'Một Xe đã khóa tuyến hai; hãy đưa Xe còn lại khóa nốt hàng đáy.',
    hint: 'Đưa Xe từ cột 2, hàng 4 tiến thẳng lên cột 2, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'red', 'G', 9, 3),
      p(3, 'red', 'R', 1, 7),
      p(4, 'red', 'R', 3, 1),
    ],
    solution: [{ fromR: 3, fromC: 1, toR: 0, toC: 1 }],
  },
  {
    id: 'puzzle-05-phao-trung-khoa-cung',
    title: 'Pháo trùng công sát',
    difficulty: 'Cơ bản',
    category: 'Sát cục 1 nước',
    rewardCoins: 40,
    goalType: 'mate',
    description:
      'Đỏ sở hữu song Pháo kết hợp Xe khóa sườn cung Đen. Tìm thế chiếu bí chí mạng trong 1 nước.',
    strategicHint: 'Tạo đội hình hai Pháo nối đuôi nhau thẳng trục Tướng Đen.',
    hint: 'Bình Pháo sau từ cột 5, hàng 7 sang cột 6, hàng 7 bắn qua ngòi Pháo tại cột 6, hàng 5.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 5),
      p(2, 'red', 'G', 9, 4),
      p(3, 'red', 'R', 1, 8),
      p(4, 'red', 'C', 4, 5),
      p(5, 'red', 'C', 6, 4),
    ],
    solution: [{ fromR: 6, fromC: 4, toR: 6, toC: 5 }],
  },
  {
    id: 'puzzle-06-tot-lut-khai-lo',
    title: 'Tốt lụt áp sát cung tâm',
    difficulty: 'Cơ bản',
    category: 'Tàn cuộc',
    rewardCoins: 40,
    goalType: 'mate',
    description:
      'Tàn cuộc sát cung: lực lượng Đỏ đã vây kín đường thoát của Tướng Đen. Tìm nhát chiếu kết liễu trong 1 nước.',
    strategicHint: 'Đẩy quân áp sát ngay trước mặt Tướng Đen khi đã có Sĩ chiến bảo vệ phía sau.',
    hint: 'Đẩy Tốt từ cột 6, hàng 3 tiến lên cột 6, hàng 2 (có Sĩ cột 7, hàng 3 bảo vệ).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 5),
      p(2, 'black', 'P', 0, 3),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'A', 2, 6),
      p(5, 'red', 'P', 2, 5),
      p(6, 'red', 'R', 0, 1),
    ],
    solution: [{ fromR: 2, fromC: 5, toR: 1, toC: 5 }],
  },

  // =========================================================================
  // 7–12: TRUNG CẤP (60 Xu)
  // =========================================================================
  {
    id: 'puzzle-07-phao-ngoai-up',
    title: 'Mượn quân úp làm ngòi Pháo',
    difficulty: 'Trung cấp',
    category: 'Đòn Cờ Úp',
    rewardCoins: 60,
    goalType: 'mate',
    description:
      'Một quân úp của Đen đứng chắn ngay trục giữa trước mặt Tướng. Hãy khai thác chính quân úp đó để tung đòn sát cục 1 nước.',
    strategicHint: 'Quân úp đối phương có thể làm ngòi cho Pháo Đỏ ghim chặt Tướng Đen nếu Xe tiến vào tâm cung.',
    hint: 'Đưa Xe từ cột 1, hàng 2 bình sang cột 5, hàng 2 chiếu bí — Tướng Đen không thể ăn Xe vì hở Pháo Đỏ.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 0, 3),
      p(3, 'black', 'P', 0, 5),
      p(4, 'black', 'P', 2, 4, true, 'C'),
      p(5, 'red', 'G', 9, 3),
      p(6, 'red', 'C', 5, 4),
      p(7, 'red', 'R', 1, 0),
    ],
    solution: [{ fromR: 1, fromC: 0, toR: 1, toC: 4 }],
  },
  {
    id: 'puzzle-08-ma-ngoa-tao',
    title: 'Mã ngọa tào khóa cung',
    difficulty: 'Trung cấp',
    category: 'Sát cục 1 nước',
    rewardCoins: 60,
    goalType: 'mate',
    description:
      'Tướng Đen bị quân nhà chặn hai bên cánh, Xe Đỏ khóa tuyến dưới. Tìm đòn sát cục kinh điển trong 1 nước.',
    strategicHint: 'Tìm điểm nhảy Ngọa Tào cho quân Mã để vừa chiếu vừa không cho Tướng Đen thoát.',
    hint: 'Nhảy Mã từ cột 2, hàng 4 lên cột 3, hàng 2 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'H', 0, 3),
      p(3, 'black', 'R', 0, 5),
      p(4, 'red', 'G', 9, 3),
      p(5, 'red', 'H', 3, 1),
      p(6, 'red', 'R', 1, 5),
    ],
    solution: [{ fromR: 3, fromC: 1, toR: 1, toC: 2 }],
  },
  {
    id: 'puzzle-09-tuong-chien-khoa-cung',
    title: 'Tượng chiến khóa cung',
    difficulty: 'Trung cấp',
    category: 'Đòn Cờ Úp',
    rewardCoins: 60,
    goalType: 'mate',
    description:
      'Tượng Đỏ đã lật và vượt sông áp sát cung Đen. Hãy tận dụng điểm bảo vệ bất ngờ của Tượng để dứt điểm trong 1 nước.',
    strategicHint: 'Tượng ở đất địch có thể bảo vệ điểm chém đáy ngay sát Tướng Đen.',
    hint: 'Đưa Xe từ cột 6, hàng 4 tiến lên cột 6, hàng 1 (có Tượng tại cột 4, hàng 3 bảo vệ chéo).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 0, 3),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'E', 2, 3),
      p(5, 'red', 'P', 2, 4),
      p(6, 'red', 'R', 3, 5),
    ],
    solution: [{ fromR: 3, fromC: 5, toR: 0, toC: 5 }],
  },
  {
    id: 'puzzle-10-ma-hau-phao',
    title: 'Mã hậu Pháo kinh điển',
    difficulty: 'Trung cấp',
    category: 'Sát cục 1 nước',
    rewardCoins: 60,
    goalType: 'mate',
    description:
      'Mã Đỏ đã chiếm được vị trí hiểm góc cung Đen. Tìm nước phối hợp với Pháo tạo đòn sát cục kinh điển.',
    strategicHint: 'Đặt Pháo thẳng trục phía sau Mã để vừa mượn ngòi vừa khóa đường di chuyển của Tướng Đen.',
    hint: 'Bình Pháo từ cột 7, hàng 5 sang cột 4, hàng 5 hoàn tất thế Mã hậu Pháo.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 3),
      p(2, 'black', 'P', 0, 5),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'H', 2, 3),
      p(5, 'red', 'C', 4, 6),
    ],
    solution: [{ fromR: 4, fromC: 6, toR: 4, toC: 3 }],
  },
  {
    id: 'puzzle-11-khai-cuoc-lat-xe-bien',
    title: 'Khai cuộc mở Xe biên đoạt tiên',
    difficulty: 'Trung cấp',
    category: 'Khai cuộc lật quân',
    rewardCoins: 60,
    goalType: 'tactic',
    description:
      'Đầu ván Cờ Úp: cánh trái Đen đang trống lộ biên sau Chốt. Hãy chọn nước mở quân úp để chiếm tuyến hà và giành tiên thủ.',
    strategicHint: 'Kích hoạt quân úp ở góc biên tiến lên chiếm tuyến hà, vừa lật quân vừa gây sức ép dọc biên.',
    hint: 'Đi quân úp ở cột 1, hàng 10 tiến lên cột 1, hàng 5 theo đường Xe để lật quân và chiếm lộ biên.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'C', 0, 0, true, 'R'),
      p(3, 'black', 'P', 3, 0, false),
      p(4, 'red', 'G', 9, 4),
      p(5, 'red', 'R', 9, 0, true, 'R'),
      p(6, 'red', 'P', 6, 4, false),
    ],
    solution: [{ fromR: 9, fromC: 0, toR: 4, toC: 0 }],
  },
  {
    id: 'puzzle-12-song-xe-lien-hoan-2n',
    title: 'Song Xe liên hoàn (2 nước)',
    difficulty: 'Trung cấp',
    category: 'Sát cục 2 nước',
    rewardCoins: 60,
    goalType: 'mate',
    description:
      'Tướng Đen đang đứng giữa cung. Dùng song Xe chiếu ép liên hoàn để dứt điểm trong đúng 2 nước.',
    strategicHint: 'Nước đầu chiếu ép Tướng Đen lùi về hàng đáy, nước sau Xe thứ hai chém đáy kết liễu.',
    hint: 'Nước 1: Xe cột 2, hàng 3 lên cột 2, hàng 2 chiếu ép Tướng lùi đáy; Nước 2: Xe cột 3, hàng 4 lên cột 3, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 1, 4),
      p(2, 'red', 'G', 9, 3),
      p(3, 'red', 'R', 2, 1),
      p(4, 'red', 'R', 3, 2),
      p(5, 'red', 'P', 3, 4),
    ],
    solution: [
      { fromR: 2, fromC: 1, toR: 1, toC: 1 },
      { fromR: 1, fromC: 4, toR: 0, toC: 4 },
      { fromR: 3, fromC: 2, toR: 0, toC: 2 },
    ],
  },

  // =========================================================================
  // 13–18: CAO THỦ (80 Xu)
  // =========================================================================
  {
    id: 'puzzle-13-khai-cuoc-up',
    title: 'Lật quân úp hóa giải áp lực',
    difficulty: 'Cao thủ',
    category: 'Khai cuộc lật quân',
    rewardCoins: 80,
    goalType: 'tactic',
    description:
      'Pháo Đen xâm nhập sâu xuống trận địa Đỏ. Hãy tận dụng nước đi theo vị trí của quân úp nhà để phản đòn đoạt Pháo.',
    strategicHint: 'Quân úp ở vị trí Mã vẫn đi theo nước Mã ở lượt lật đầu tiên — hãy kiểm tra tầm ăn của nó.',
    hint: 'Đi quân úp ở cột 2, hàng 10 nhảy theo nước Mã lên cột 3, hàng 8 ăn Pháo Đen.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'C', 7, 2),
      p(3, 'black', 'R', 8, 8),
      p(4, 'red', 'G', 9, 3),
      p(5, 'red', 'R', 9, 1, true, 'H'),
    ],
    solution: [{ fromR: 9, fromC: 1, toR: 7, toC: 2 }],
  },
  {
    id: 'puzzle-14-lat-tot-chinh-an-tot-up',
    title: 'Quân úp ăn quân úp phá trung lộ',
    difficulty: 'Cao thủ',
    category: 'Đòn Cờ Úp',
    rewardCoins: 80,
    goalType: 'tactic',
    description:
      'Theo luật Cờ Úp, quân úp được phép ăn trực tiếp quân úp đối phương và tự lật ngay. Tìm nước khai hỏa đoạt quân trên trung lộ.',
    strategicHint: 'Dùng quân úp đứng ở vị trí Pháo mượn quân chắn giữa trục 5 để ăn thẳng quân úp Đen.',
    hint: 'Đi quân úp ở cột 5, hàng 8 bắn qua Sĩ Đen (cột 5, hàng 5) để ăn quân úp đối phương tại cột 5, hàng 3.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 3),
      p(2, 'black', 'R', 2, 4, true, 'P'),
      p(3, 'black', 'A', 4, 4, false),
      p(4, 'red', 'G', 9, 5),
      p(5, 'red', 'C', 7, 4, true, 'C'),
      p(6, 'red', 'P', 6, 2, false),
    ],
    solution: [{ fromR: 7, fromC: 4, toR: 2, toC: 4 }],
  },
  {
    id: 'puzzle-15-thiet-mon-thuyen',
    title: 'Thiết môn thuyên khóa cung',
    difficulty: 'Cao thủ',
    category: 'Sát cục 1 nước',
    rewardCoins: 80,
    goalType: 'mate',
    description:
      'Mặt Tướng Đỏ ghim chặt Sĩ Đen giữa cung. Tìm nước đánh sườn kết hợp Mã bảo vệ để hoàn tất đòn Thiết Môn Thuyên.',
    strategicHint: 'Sĩ Đen bị ghim không thể rời lộ giữa; đưa Xe chém vào sườn cung có Mã giữ.',
    hint: 'Đưa Xe từ cột 4, hàng 6 tiến thẳng lên cột 4, hàng 1 (có Mã tại cột 3, hàng 3 bảo vệ).',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'A', 1, 4),
      p(3, 'black', 'P', 0, 5),
      p(4, 'red', 'G', 9, 4),
      p(5, 'red', 'H', 2, 2),
      p(6, 'red', 'R', 5, 3),
    ],
    solution: [{ fromR: 5, fromC: 3, toR: 0, toC: 3 }],
  },
  {
    id: 'puzzle-16-thien-dia-phao-2n',
    title: 'Xe Tượng liên hoàn (2 nước)',
    difficulty: 'Cao thủ',
    category: 'Sát cục 2 nước',
    rewardCoins: 80,
    goalType: 'mate',
    description:
      'Tượng Đỏ vượt sông yểm trợ từ xa, hai Xe sẵn sàng đánh vào cung Đen. Tìm chuỗi chiếu bí chính xác trong 2 nước.',
    strategicHint: 'Chiếu hàng đáy trước để đẩy Tướng Đen xuống tuyến hai, rồi Xe còn lại khóa ngang dứt điểm.',
    hint: 'Nước 1: Xe cột 4, hàng 3 tiến cột 4, hàng 1 ép Tướng Đen tiến cột 5, hàng 2; Nước 2: Xe cột 2, hàng 3 lên cột 2, hàng 2 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 0, 5),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'E', 4, 2),
      p(5, 'red', 'P', 3, 4),
      p(6, 'red', 'R', 2, 3),
      p(7, 'red', 'R', 2, 1),
    ],
    solution: [
      { fromR: 2, fromC: 3, toR: 0, toC: 3 },
      { fromR: 0, fromC: 4, toR: 1, toC: 4 },
      { fromR: 2, fromC: 1, toR: 1, toC: 1 },
    ],
  },
  {
    id: 'puzzle-17-khai-cuoc-lat-ma-bat-xe',
    title: 'Lật Mã góc mở lộ Xe',
    difficulty: 'Cao thủ',
    category: 'Khai cuộc lật quân',
    rewardCoins: 80,
    goalType: 'tactic',
    description:
      'Khai cuộc cánh phải: Xe nhà đang bị kẹt phía sau quân úp trong khi Pháo Đen nhắm trung lộ. Tìm nước lật quân giúp thông đường Xe và kiểm soát trung tâm.',
    strategicHint: 'Bật quân úp ở ô Mã cánh phải nhảy vào trong để vừa mở lộ cho Xe vừa tránh rìa bàn.',
    hint: 'Đi quân úp ở cột 8, hàng 10 nhảy Mã lên cột 7, hàng 8.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'R', 3, 6),
      p(3, 'black', 'C', 2, 4),
      p(4, 'red', 'G', 9, 4),
      p(5, 'red', 'E', 9, 7, true, 'H'),
      p(6, 'red', 'R', 9, 8, false),
    ],
    solution: [{ fromR: 9, fromC: 7, toR: 7, toC: 6 }],
  },
  {
    id: 'puzzle-18-tot-lut-tan-cuoc-2n',
    title: 'Xe Tốt tàn cuộc công thành (2 nước)',
    difficulty: 'Cao thủ',
    category: 'Tàn cuộc',
    rewardCoins: 80,
    goalType: 'mate',
    description:
      'Tàn cuộc kinh điển: Tốt Đỏ đã áp sát mặt cung cùng Xe từ dưới lao lên. Tìm cách dồn Tướng Đen và chiếu bí trong đúng 2 nước.',
    strategicHint: 'Dùng Tốt chiếu thẳng mặt có Tướng Đỏ trông lộ để ép Tướng Đen dạt sang cánh, rồi Xe chém hàng đáy.',
    hint: 'Nước 1: Tốt cột 5, hàng 3 tiến cột 5, hàng 2 ép Tướng Đen né sang cột 4, hàng 1; Nước 2: Xe cột 2, hàng 5 tiến cột 2, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'red', 'G', 9, 4),
      p(3, 'red', 'P', 2, 4),
      p(4, 'red', 'P', 1, 5),
      p(5, 'red', 'P', 2, 3),
      p(6, 'red', 'R', 4, 1),
    ],
    solution: [
      { fromR: 2, fromC: 4, toR: 1, toC: 4 },
      { fromR: 0, fromC: 4, toR: 0, toC: 3 },
      { fromR: 4, fromC: 1, toR: 0, toC: 1 },
    ],
  },

  // =========================================================================
  // 19–24: ĐẠI SƯ (100 Xu)
  // =========================================================================
  {
    id: 'puzzle-19-phe-xe-dan-tuong-2n',
    title: 'Phế Xe dẫn Tướng (2 nước)',
    difficulty: 'Đại sư',
    category: 'Sát cục 2 nước',
    rewardCoins: 100,
    goalType: 'mate',
    description:
      'Tướng Đen đang được Tốt che mặt trước nhưng cánh phải hở sườn. Tìm đòn hy sinh dẫn Tướng vào bẫy chiếu bí trong 2 nước.',
    strategicHint: 'Phế một Xe chiếu sát mặt để kéo Tướng Đen rời trục giữa, mở đường cho Xe thứ hai chém đáy.',
    hint: 'Nước 1: Xe cột 6, hàng 2 tiến cột 6, hàng 1 buộc Tướng Đen ăn ra; Nước 2: Xe cột 9, hàng 3 tiến cột 9, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'P', 0, 3),
      p(3, 'red', 'G', 9, 3),
      p(4, 'red', 'R', 1, 5),
      p(5, 'red', 'R', 2, 8),
      p(6, 'red', 'P', 2, 4),
      p(7, 'red', 'P', 2, 5),
    ],
    solution: [
      { fromR: 1, fromC: 5, toR: 0, toC: 5 },
      { fromR: 0, fromC: 4, toR: 0, toC: 5 },
      { fromR: 2, fromC: 8, toR: 0, toC: 8 },
    ],
  },
  {
    id: 'puzzle-20-song-ma-am-tuyen-2n',
    title: 'Mã Xe ẩm tuyền (2 nước)',
    difficulty: 'Đại sư',
    category: 'Sát cục 2 nước',
    rewardCoins: 100,
    goalType: 'mate',
    description:
      'Thế sát cục Mã – Xe tinh tế: Tướng Đen đứng lưng chừng cung. Tìm nước nhảy Mã ép góc và kết liễu trong 2 nước.',
    strategicHint: 'Nhảy Mã chiếu đồng thời cắt đường tiến của Tướng Đen, buộc Tướng thoái đáy để Xe cánh phải dứt điểm.',
    hint: 'Nước 1: Mã cột 2, hàng 4 nhảy sang cột 4, hàng 3 chiếu ép Tướng thoái cột 6, hàng 1; Nước 2: Xe cột 9, hàng 4 tiến cột 9, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 1, 5),
      p(2, 'black', 'P', 2, 1),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'H', 3, 1),
      p(5, 'red', 'P', 3, 5),
      p(6, 'red', 'R', 3, 8),
    ],
    solution: [
      { fromR: 3, fromC: 1, toR: 2, toC: 3 },
      { fromR: 1, fromC: 5, toR: 0, toC: 5 },
      { fromR: 3, fromC: 8, toR: 0, toC: 8 },
    ],
  },
  {
    id: 'puzzle-21-an-phao-phan-sat',
    title: 'Lật Pháo ẩn tung đòn giết Tướng',
    difficulty: 'Đại sư',
    category: 'Đòn Cờ Úp',
    rewardCoins: 100,
    goalType: 'mate',
    description:
      'Quân úp ở vị trí Pháo trung lộ chưa mở nhưng đã ngắm thẳng trục Tướng Đen qua ngòi Tốt. Tìm đòn lật quân chiếu bí trong 1 nước.',
    strategicHint: 'Quân úp ở ô Pháo khi bắn ăn Sĩ Đen ở tâm cung sẽ tự lật thành quân mới gây sát cục trực tiếp.',
    hint: 'Đi quân úp cột 5, hàng 8 nhảy qua ngòi Tốt (cột 5, hàng 3) ăn Sĩ Đen tại cột 5, hàng 2 để lật Xe chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'A', 1, 4),
      p(3, 'black', 'P', 0, 3),
      p(4, 'black', 'P', 0, 5),
      p(5, 'red', 'G', 9, 3),
      p(6, 'red', 'R', 7, 4, true, 'C'),
      p(7, 'red', 'P', 2, 4, false),
      p(8, 'red', 'H', 3, 2, false),
    ],
    solution: [{ fromR: 7, fromC: 4, toR: 1, toC: 4 }],
  },
  {
    id: 'puzzle-22-song-si-tuong-co-up-2n',
    title: 'Sĩ Tượng Cờ Úp công thành (2 nước)',
    difficulty: 'Đại sư',
    category: 'Sát cục 2 nước',
    rewardCoins: 100,
    goalType: 'mate',
    description:
      'Thế cờ đặc trưng Cờ Úp: Sĩ và Song Tượng đã vượt sông vây chặt cung Đen. Tìm chuỗi chiếu bí độc đáo trong 2 nước.',
    strategicHint: 'Dùng Xe chiếu đáy buộc Tướng Đen bước xuống, rồi tung đòn chéo bằng Sĩ chiến có Tượng yểm trợ.',
    hint: 'Nước 1: Xe cột 2, hàng 2 tiến cột 2, hàng 1 ép Tướng Đen xuống cột 6, hàng 2; Nước 2: Sĩ cột 8, hàng 2 chéo lên cột 7, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 5),
      p(2, 'red', 'G', 9, 4),
      p(3, 'red', 'A', 1, 7),
      p(4, 'red', 'E', 2, 8),
      p(5, 'red', 'E', 4, 3),
      p(6, 'red', 'R', 1, 1),
    ],
    solution: [
      { fromR: 1, fromC: 1, toR: 0, toC: 1 },
      { fromR: 0, fromC: 5, toR: 1, toC: 5 },
      { fromR: 1, fromC: 7, toR: 0, toC: 6 },
    ],
  },
  {
    id: 'puzzle-23-khai-cuoc-song-phao-up',
    title: 'Khai cuộc Pháo úp phản công biên',
    difficulty: 'Đại sư',
    category: 'Khai cuộc lật quân',
    rewardCoins: 100,
    goalType: 'tactic',
    description:
      'Xe Đen lộ diện sớm trên cánh trái nhưng lại đứng sau một quân úp. Hãy khai thác đường bắn của quân úp nhà để đoạt Xe.',
    strategicHint: 'Dùng quân úp đứng tại vị trí Pháo mượn quân úp đối phương làm ngòi để ăn gọn Xe Đen.',
    hint: 'Đi quân úp cột 2, hàng 8 bắn qua quân úp cột 2, hàng 5 ăn Xe Đen tại cột 2, hàng 2.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 0, 4),
      p(2, 'black', 'R', 1, 1, false),
      p(3, 'black', 'C', 4, 1, true, 'P'),
      p(4, 'red', 'G', 9, 4),
      p(5, 'red', 'R', 7, 1, true, 'C'),
      p(6, 'red', 'P', 6, 4, false),
    ],
    solution: [{ fromR: 7, fromC: 1, toR: 1, toC: 1 }],
  },
  {
    id: 'puzzle-24-dai-su-tong-hop-2n',
    title: 'Đoản đao tuyệt sát (Đại sư 2 nước)',
    difficulty: 'Đại sư',
    category: 'Tàn cuộc',
    rewardCoins: 100,
    goalType: 'mate',
    description:
      'Tàn cuộc bậc Đại sư: kết hợp mặt Tướng Đỏ, Tốt khóa trung tâm và song Xe để khóa chết cung Đen trong đúng 2 nước.',
    strategicHint: 'Chiếu ngang ở tuyến hai để đẩy Tướng Đen lùi về hàng đáy, sau đó Xe cánh trái dứt điểm.',
    hint: 'Nước 1: Xe cột 6, hàng 3 tiến cột 6, hàng 2 ép Tướng Đen lùi về cột 5, hàng 1; Nước 2: Xe cột 3, hàng 4 tiến cột 3, hàng 1 chiếu bí.',
    turn: 'red',
    pieces: [
      p(1, 'black', 'G', 1, 4),
      p(2, 'black', 'P', 0, 3),
      p(3, 'red', 'G', 9, 4),
      p(4, 'red', 'R', 2, 5),
      p(5, 'red', 'R', 3, 2),
      p(6, 'red', 'P', 2, 4),
    ],
    solution: [
      { fromR: 2, fromC: 5, toR: 1, toC: 5 },
      { fromR: 1, fromC: 4, toR: 0, toC: 4 },
      { fromR: 3, fromC: 2, toR: 0, toC: 2 },
    ],
  },
];

const VALID_PUZZLE_ID_SET = new Set(CO_UP_PUZZLES.map((item) => item.id));

export function findPuzzleById(id: string): PuzzleDef | undefined {
  return CO_UP_PUZZLES.find((item) => item.id === id);
}

/**
 * Deduplicates and removes stale/unknown puzzle IDs so the solved counter
 * ALWAYS matches the exact solved count in CO_UP_PUZZLES.
 */
export function normalizeSolvedPuzzles(ids: readonly string[] | null | undefined): string[] {
  if (!Array.isArray(ids)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && VALID_PUZZLE_ID_SET.has(id) && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

/**
 * Calculates exact coin reward for a first-time puzzle solve taking hint penalties into account:
 * - Tier 0 (no hint): 100%
 * - Tier 1 (strategic hint): 80%
 * - Tier 2 (move coordinate hint): 50%
 */
export function calculatePuzzleReward(
  baseCoins: number,
  hintLevel: PuzzleHintTier = 0,
): number {
  const safeBase = Math.max(0, Math.round(baseCoins));
  const mult = PUZZLE_HINT_REWARD_MULTIPLIER[hintLevel] ?? 1;
  return Math.max(0, Math.round(safeBase * mult));
}
