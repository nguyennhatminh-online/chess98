// Verified Chess Learning Lessons & Tactical Puzzles
(function (global) {
  const PUZZLES = [
    {
      id: 'puz_backrank',
      title: '1. Chiếu hết hàng cuối (Mate in 1)',
      difficulty: 'Cơ bản',
      rating: 850,
      theme: 'Back-Rank Mate',
      fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1',
      solution: ['d1d8'],
      hint: 'Xe Trắng ở d1 có thể kiểm soát toàn bộ hàng ngang số 8.',
      explanation: '1. Rd8# — Vua Đen không thể thoát do 3 tốt f7, g7, h7 cản đường.'
    },
    {
      id: 'puz_scholar',
      title: '2. Điểm yếu f7 kinh điển (Mate in 1)',
      difficulty: 'Cơ bản',
      rating: 900,
      theme: 'Tấn công ô f7',
      fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4',
      solution: ['h5f7'],
      hint: 'Cả Hậu h5 và Tượng c4 đều đang hướng về ô f7.',
      explanation: '1. Qxf7# — Chiếu hết vì Vua không thể ăn Hậu do có Tượng c4 bảo vệ.'
    },
    {
      id: 'puz_arabian',
      title: '3. Chiếu hết Ả Rập (Mate in 1)',
      difficulty: 'Cơ bản',
      rating: 1050,
      theme: 'Xe + Mã phối hợp',
      fen: '7k/8/5N2/8/8/8/8/6RK w - - 0 1',
      solution: ['g1g8'],
      hint: 'Mã f6 kiểm soát cả ô g8 và ô h7.',
      explanation: '1. Rg8# — Vua ở góc h8 bị Mã khóa đường thoát h7 và Xe chiếu thẳng từ g8.'
    },
    {
      id: 'puz_smothered',
      title: '4. Chiếu hết ngạt (Smothered Mate)',
      difficulty: 'Trung bình',
      rating: 1200,
      theme: 'Mã chiếu hết',
      fen: '6rk/6pp/7N/8/8/8/6PP/6K1 w - - 0 1',
      solution: ['h6f7'],
      hint: 'Vua Đen ở h8 bị vây kín bởi Xe g8 và hai tốt g7, h7. Chỉ cần một cú nhảy Mã!',
      explanation: '1. Nf7# — Chiếu hết ngạt (Smothered Mate): không quân Đen nào ăn được Mã f7.'
    },
    {
      id: 'puz_opera_mate',
      title: '5. Đòn Opera bất hủ của Paul Morphy (Mate in 2)',
      difficulty: 'Trung bình',
      rating: 1350,
      theme: 'Hy sinh Hậu',
      fen: '4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 1 16',
      solution: ['b3b8', 'd7b8', 'd1d8'],
      hint: 'Hãy hy sinh Hậu xuống b8 để kéo Mã d7 rời khỏi vị trí phòng thủ ô d8!',
      explanation: '1. Qb8+ Nxb8 2. Rd8# — Đòn hy sinh Hậu kinh điển nổi tiếng nhất lịch sử cờ vua (Paris, 1858).'
    },
    {
      id: 'puz_queen_sac_smothered',
      title: '6. Hy sinh Hậu tạo chiếu hết ngạt (Mate in 2)',
      difficulty: 'Nâng cao',
      rating: 1550,
      theme: 'Phối hợp Hậu + Mã',
      fen: '5r1k/6pp/7N/8/8/1Q6/6PP/6K1 w - - 0 1',
      solution: ['b3g8', 'f8g8', 'h6f7'],
      hint: 'Dùng Hậu chiếu ở g8 để ép Xe Đen tự chui vào lấp ô thoát của Vua!',
      explanation: '1. Qg8+ Rxg8 2. Nf7# — Đòn hy sinh Hậu kinh điển Philidor Legacy.'
    },
    {
      id: 'puz_knight_royal_fork',
      title: '7. Đòn chĩa đôi Vua & Xe (Knight Fork)',
      difficulty: 'Trung bình',
      rating: 1280,
      theme: 'Bắt đôi (Fork)',
      fen: 'r3k2r/ppp2ppp/2n5/1N1p4/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
      solution: ['b5c7'],
      hint: 'Tìm nước đi vừa chiếu Vua vừa tấn công Xe góc bàn cờ của Đen.',
      explanation: '1. Nxc7+ vừa chiếu Vua e8 vừa tấn công Xe a8, giành ưu thế chất quyết định.'
    },
    {
      id: 'puz_backrank_mate2',
      title: '8. Xuyên phá hàng ngang 8 (Mate in 2)',
      difficulty: 'Nâng cao',
      rating: 1450,
      theme: 'Thu hút & Chiếu hết',
      fen: '2rr2k1/5ppp/8/8/8/8/3Q1PPP/3R2K1 w - - 0 1',
      solution: ['d2d8', 'c8d8', 'd1d8'],
      hint: 'Hậu và Xe Trắng đang xếp chồng trên cột d — hãy hy sinh Hậu đánh đổi cặp Xe Đen!',
      explanation: '1. Qxd8+ Rxd8 2. Rxd8# — Dùng đòn xếp chồng cột mở để đè bẹp phòng thủ hàng cuối.'
    }
  ];

  const LESSONS = [
    {
      id: 'lesson_italian',
      title: 'Khai cuộc Ý (Italian Game)',
      level: 'Cơ bản',
      category: 'Khai cuộc',
      summary: 'Khai cuộc cổ điển giúp Trắng phát triển nhanh quân nhẹ, kiểm soát trung tâm và tấn công điểm yếu f7.',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      steps: [
        { move: 'e2e4', text: '1. e4 — Chiếm trung tâm ngay lập tức, mở đường cho Tượng và Hậu.' },
        { move: 'e7e5', text: '1... e5 — Đen đáp trả đối xứng, tranh giành ô trung tâm d4 và f4.' },
        { move: 'g1f3', text: '2. Nf3 — Phát triển Mã tấn công tốt e5 và chuẩn bị nhập thành ngắn.' },
        { move: 'b8c6', text: '2... Nc6 — Phát triển quân tự nhiên đồng thời bảo vệ tốt e5.' },
        { move: 'f1c4', text: '3. Bc4 — Nước đi đặc trưng của Khai cuộc Ý, nhắm thẳng vào ô yếu f7 của Đen.' },
        { move: 'f8c5', text: '3... Bc5 — Biến Giuoco Piano (Ván cờ êm ả), hai bên phát triển cân bằng và sắc bén.' }
      ]
    },
    {
      id: 'lesson_sicilian',
      title: 'Phòng thủ Sicilia (Sicilian Defense)',
      level: 'Trung bình',
      category: 'Khai cuộc',
      summary: 'Vũ khí phản công mạnh nhất cho Đen trước 1.e4, tạo thế trận bất đối xứng giàu tính chiến đấu.',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      steps: [
        { move: 'e2e4', text: '1. e4 — Trắng mở cờ bằng tốt Vua.' },
        { move: 'c7c5', text: '1... c5 — Đen dùng tốt cánh kiểm soát ô d4, tránh đối xứng.' },
        { move: 'g1f3', text: '2. Nf3 — Chuẩn bị đẩy d4 mở cột trung tâm.' },
        { move: 'd7d6', text: '2... d6 — Kiểm soát ô e5 và mở đường cho Tượng c8.' },
        { move: 'd2d4', text: '3. d4 — Sicilia Mở (Open Sicilian), đổi tốt cánh lấy không gian.' },
        { move: 'c5d4', text: '3... cxd4 — Đen đổi tốt c lấy tốt d trung tâm của Trắng.' },
        { move: 'f3d4', text: '4. Nxd4 — Mã Trắng đứng mạnh giữa bàn cờ, đổi lại Đen có đa số tốt trung tâm.' }
      ]
    },
    {
      id: 'lesson_queens_gambit',
      title: 'Gambit Hậu (Queen’s Gambit)',
      level: 'Trung bình',
      category: 'Khai cuộc',
      summary: 'Một trong những khai cuộc vững chắc nhất cho Trắng, gây áp lực liên tục lên trung tâm d5.',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      steps: [
        { move: 'd2d4', text: '1. d4 — Chiếm lĩnh trung tâm chắc chắn với sự bảo vệ của Hậu.' },
        { move: 'd7d5', text: '1... d5 — Đen ngăn Trắng đẩy e4 tự do.' },
        { move: 'c2c4', text: '2. c4 — Gambit Hậu: đề nghị đổi tốt cánh c lấy tốt trung tâm d5.' },
        { move: 'e7e6', text: '2... e6 — Gambit Hậu từ chối (QGD): bảo vệ vững chắc điểm d5.' },
        { move: 'b1c3', text: '3. Nc3 — Tăng cường áp lực vào d5 và kiểm soát ô e4.' },
        { move: 'g8f6', text: '3... Nf6 — Phát triển Mã và chuẩn bị nhập thành an toàn.' }
      ]
    },
    {
      id: 'lesson_london',
      title: 'Hệ thống London (London System)',
      level: 'Cơ bản',
      category: 'Khai cuộc',
      summary: 'Hệ thống khai cuộc dễ học, cực kỳ bền vững và phù hợp với mọi cấp độ Elo.',
      fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      steps: [
        { move: 'd2d4', text: '1. d4 — Kiểm soát trung tâm.' },
        { move: 'd7d5', text: '1... d5 — Đen chiếm ô d5.' },
        { move: 'c1f4', text: '2. Bf4 — Đưa Tượng ô đen ra ngoài chuỗi tốt trước khi đóng e3.' },
        { move: 'g8f6', text: '2... Nf6 — Đen phát triển Mã.' },
        { move: 'e2e3', text: '3. e3 — Xây kim tự tháp tốt vững chắc c3-d4-e3.' },
        { move: 'e7e6', text: '3... e6 — Đen củng cố trung tâm.' },
        { move: 'g1f3', text: '4. Nf3 — Hoàn thiện thế trận London ổn định, sẵn sàng triển khai Bd3 và Nbd2.' }
      ]
    },
    {
      id: 'lesson_endgame_kq',
      title: 'Tàn cuộc cơ bản: Vua + Hậu chiếu hết Vua',
      level: 'Cơ bản',
      category: 'Tàn cuộc',
      summary: 'Kỹ thuật ép Vua đối phương vào cạnh bàn cờ theo hình chữ L (bước Mã) mà không bị Hoà hết nước (Stalemate).',
      fen: '8/8/4k3/8/8/3Q4/8/4K3 w - - 0 1',
      steps: [
        { move: 'd3e4', text: '1. Qe4+ — Cắt không gian và đẩy Vua Đen lùi về cạnh bàn cờ.' },
        { move: 'e6d6', text: '1... Kd6 — Vua Đen cố gắng bám trụ khu vực trung tâm.' },
        { move: 'e4f5', text: '2. Qf5 — Giữ khoảng cách 1 bước Mã với Vua Đen để thu hẹp hộp giam.' },
        { move: 'd6c6', text: '2... Kc6 — Vua Đen tiếp tục bị dồn sang góc.' },
        { move: 'e1d2', text: '3. Kd2 — Khi Vua Đen đã bị nhốt sát cạnh, đưa Vua Trắng áp sát để hỗ trợ chiếu hết!' }
      ]
    }
  ];

  const PIECE_GUIDE = [
    { type: 'k', name: 'Vua (King)', value: 'Vô giá', desc: 'Di chuyển 1 ô theo mọi hướng. Nếu bị chiếu không thể thoát sẽ thua cuộc (Chiếu hết).' },
    { type: 'q', name: 'Hậu (Queen)', value: '9 điểm', desc: 'Quân mạnh nhất bàn cờ, kết hợp sức mạnh của Xe và Tượng theo hàng ngang, cột dọc và đường chéo.' },
    { type: 'r', name: 'Xe (Rook)', value: '5 điểm', desc: 'Đi thẳng theo hàng ngang và cột dọc. Rất mạnh ở cột mở và giai đoạn tàn cuộc.' },
    { type: 'b', name: 'Tượng (Bishop)', value: '3 điểm', desc: 'Di chuyển theo đường chéo trên cùng một màu ô. Cặp Tượng rất mạnh trong thế trận mở.' },
    { type: 'n', name: 'Mã (Knight)', value: '3 điểm', desc: 'Đi theo hình chữ L và là quân duy nhất có thể nhảy qua đầu các quân khác. Cực lợi hại cho đòn bắt đôi.' },
    { type: 'p', name: 'Tốt (Pawn)', value: '1 điểm', desc: 'Đi thẳng 1 ô (hoặc 2 ô ở nước đầu), ăn chéo 1 ô. Khi lên tới hàng cuối được phong cấp thành Hậu, Xe, Tượng hoặc Mã.' }
  ];

  const VIDEO_LESSONS = [
    {
      id: 'vid_fundamentals',
      title: 'Nguyên tắc vàng trong Khai cuộc Cờ Vua',
      instructor: 'HLV Chiến thuật · Chess98 Academy',
      duration: '12:40',
      level: 'Cơ bản',
      category: 'Khai cuộc',
      youtubeId: 'OCSbzArwB10',
      summary: '3 quy tắc cốt lõi: kiểm soát trung tâm (e4, d4, e5, d5), phát triển quân nhẹ nhanh và nhập thành bảo vệ Vua sớm.',
      practiceFen: 'r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 4',
      variant: 'standard'
    },
    {
      id: 'vid_tactics_fork',
      title: 'Chiến thuật Bắt Đôi (Fork), Ghim (Pin) & Xiên (Skewer)',
      instructor: 'GM Tactical Lab',
      duration: '15:18',
      level: 'Trung bình',
      category: 'Chiến thuật',
      youtubeId: 'Ao9iOeK_jvU',
      summary: 'Cách nhận diện mô hình chiến thuật ngay trong 5 giây để ăn quân và tạo đòn phối hợp quyết định.',
      practiceFen: 'r3k2r/ppp2ppp/2n5/1N1p4/8/8/PPP2PPP/R3K2R w KQkq - 0 1',
      variant: 'standard'
    },
    {
      id: 'vid_endgame_mastery',
      title: 'Tàn cuộc thiết yếu: Đối Vua & Phong Cấp Tốt',
      instructor: 'Endgame Studio',
      duration: '14:05',
      level: 'Trung bình',
      category: 'Tàn cuộc',
      youtubeId: 'mCsc24k-Q8M',
      summary: 'Nắm vững khái niệm Đối Vua (Opposition), ô then chốt và cách biến ưu thế 1 tốt thành chiến thắng tuyệt đối.',
      practiceFen: '8/8/4k3/8/4P3/4K3/8/8 w - - 0 1',
      variant: 'standard'
    },
    {
      id: 'vid_variants_guide',
      title: 'Làm chủ Biến Thể: Chess960, Crazyhouse, Antichess, KOTH & 3-Check',
      instructor: 'Variant Masters',
      duration: '11:22',
      level: 'Nâng cao',
      category: 'Biến thể',
      youtubeId: '6Pqd7GhKo7U',
      summary: 'Tư duy chiến lược cho 5 biến thể cờ vua hấp dẫn nhất: thả quân Crazyhouse, ép ăn Antichess, lên đồi KOTH và chiếu 3 lần.',
      practiceFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      variant: 'koth'
    }
  ];

  global.ChessLearnData = {
    PUZZLES,
    LESSONS,
    PIECE_GUIDE,
    VIDEO_LESSONS
  };
})(typeof window !== 'undefined' ? window : globalThis);
