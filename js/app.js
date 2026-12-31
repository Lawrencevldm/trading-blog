/**
 * TRADING — Client Application (Synced 1:1 with tradinglqn.blogspot.com)
 * Automatically loads Markdown posts from /posts/ (including subfolders & manifest.json),
 * renders Blogger-matching cover cards, 4 dedicated static pages (Hồ Sơ, Cộng Đồng,
 * Sàn Giao Dịch, Liên Hệ) with embedded Zalo & Discord QR codes, quick topic strip,
 * reading time, TOC, end-of-post CTA, and back-to-top button.
 */

(function () {
  'use strict';

  const state = {
    posts: [],
    activeTag: 'Tất cả',
    activeMonth: null, // Format: "YYYY-MM"
    searchQuery: '',
    currentSlug: null,
    currentPage: null,
    tocObserver: null,
    toastTimer: null
  };

  // DOM References
  const el = {
    homeView: document.getElementById('home-view'),
    staticPageView: document.getElementById('static-page-view'),
    staticPageBadge: document.getElementById('static-page-badge'),
    staticPageBody: document.getElementById('static-page-body'),
    staticPageShareBtn: document.getElementById('static-page-share-btn'),
    staticPageRelated: document.getElementById('static-page-related'),
    staticPageRelatedTitle: document.getElementById('static-page-related-title'),
    staticPageRelatedList: document.getElementById('static-page-related-list'),
    articleView: document.getElementById('article-view'),

    postsList: document.getElementById('posts-list'),
    topicStrip: document.getElementById('tr-topic-strip'),
    tagFilters: document.getElementById('tag-filters'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    searchToolbar: document.getElementById('search-toolbar'),
    resultsMeta: document.getElementById('results-meta'),
    emptyState: document.getElementById('empty-state'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDesc: document.getElementById('empty-desc'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    statusBanner: document.getElementById('status-banner'),
    readingProgress: document.getElementById('reading-progress'),
    backToTopBtn: document.getElementById('tr-back-to-top'),

    // Archive filter banner
    archiveFilterBar: document.getElementById('archive-filter-bar'),
    archiveFilterLabel: document.getElementById('archive-filter-label'),
    archiveFilterClear: document.getElementById('archive-filter-clear'),

    // Sidebar elements
    sidebar: document.getElementById('site-sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    sidebarToggleBtn: document.getElementById('sidebar-toggle-btn'),
    sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
    sidebarArchiveList: document.getElementById('sidebar-archive-list'),
    sidebarLabelsList: document.getElementById('sidebar-labels-list'),
    followersCount: document.getElementById('followers-count'),
    followBtn: document.getElementById('follow-btn'),
    reportAbuseBtn: document.getElementById('report-abuse-btn'),

    // Top bar search
    topSearchBtn: document.getElementById('top-search-btn'),

    // Article elements
    articleLayout: document.querySelector('.article-layout'),
    articleMetaTop: document.getElementById('article-meta-top'),
    articleTitle: document.getElementById('article-title'),
    articleSummary: document.getElementById('article-summary'),
    articleTags: document.getElementById('article-tags'),
    articleBody: document.getElementById('article-body'),
    articlePagination: document.getElementById('article-pagination'),
    articleSidebar: document.getElementById('article-sidebar'),
    articleShareBtn: document.getElementById('article-share-btn'),
    copyPostLinkBtn: document.getElementById('tr-copy-post-link'),
    tocDesktopList: document.getElementById('toc-desktop-list'),
    tocMobile: document.getElementById('toc-mobile'),
    tocMobileList: document.getElementById('toc-mobile-list'),

    // Info Modal & Toast
    infoModal: document.getElementById('info-modal'),
    infoModalTitle: document.getElementById('info-modal-title'),
    infoModalBody: document.getElementById('info-modal-body'),
    infoModalClose: document.getElementById('info-modal-close'),
    toast: document.getElementById('toast')
  };

  /* --------------------------------------------------------------------------
     Utilities
     -------------------------------------------------------------------------- */

  function normalizeVietnamese(str) {
    return (str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .trim();
  }

  function formatDateVi(dateStr) {
    if (!dateStr) return 'Chưa ghi ngày';
    const parts = String(dateStr).split('-').map(Number);
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const [y, m, d] = parts;
      return `Tháng ${m} ${String(d).padStart(2, '0')}, ${y}`;
    }
    const dt = new Date(dateStr);
    if (Number.isNaN(dt.getTime())) return dateStr;
    return dt.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  function formatMonthKeyVi(ym) {
    const [y, m] = String(ym).split('-').map(Number);
    if (!y || !m) return ym;
    return `Tháng ${m}, ${y}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const FOLDER_LABEL_MAP = {
    'gioi-thieu': 'GIỚI THIỆU',
    'cong-dong': 'CỘNG ĐỒNG',
    'chia-se-lenh-giao-dich': 'CHIA SẺ LỆNH GIAO DỊCH',
    'san-giao-dich': 'SÀN GIAO DỊCH',
    'lien-he': 'LIÊN HỆ'
  };

  // Smart alias mapping so Blogger's top menu & quick topic pills match local posts seamlessly
  const TOPIC_ALIASES = {
    'phan tich thi truong': ['phan tich thi truong', 'vi mo', 'usd', 'dxy', 'vn-index', 'xauusd', 'kinh te viet nam', 'giao dich', 'ty gia'],
    'vi mo my & usd': ['vi mo my & usd', 'vi mo', 'usd', 'dxy', 'fed', 'trader'],
    'kinh te viet nam': ['kinh te viet nam', 'vn-index', 'hose', 'ty gia', 'viet nam'],
    'vang (xauusd)': ['vang (xauusd)', 'xauusd', 'vang', 'vang sjc'],
    'chia se lenh giao dich': ['chia se lenh giao dich', 'chia se lenh', 'giao dich']
  };

  function postMatchesTag(post, targetTag) {
    if (!targetTag || targetTag === 'Tất cả') return true;
    const targetNorm = normalizeVietnamese(targetTag);
    const aliases = TOPIC_ALIASES[targetNorm] || [targetNorm];
    return post.tags.some((t) => {
      const tn = normalizeVietnamese(t);
      return tn === targetNorm || aliases.includes(tn);
    });
  }

  function getFolderAutoLabel(relPath) {
    const clean = String(relPath || '').replace(/\\/g, '/').replace(/^posts\//i, '');
    const parts = clean.split('/');
    if (parts.length < 2) return '';
    const folderKey = normalizeVietnamese(parts[0]).replace(/\s+/g, '-');
    return FOLDER_LABEL_MAP[folderKey] || '';
  }

  function filenameToSlug(filename) {
    return String(filename || '')
      .replace(/\\/g, '/')
      .replace(/^posts\//i, '')
      .replace(/\.md$/i, '')
      .replace(/\//g, '--');
  }

  function filenameToTitle(filename) {
    const base = String(filename || '')
      .replace(/\\/g, '/')
      .split('/')
      .pop()
      .replace(/\.md$/i, '');
    return base
      .replace(/^\d{4}-\d{2}-\d{2}-/, '')
      .replace(/-/g, ' ')
      .replace(/^\w/, (c) => c.toUpperCase());
  }

  function extractFirstImage(markdown) {
    const m = String(markdown || '').match(/!\[[^\]]*\]\(([^)\s]+)/);
    return m ? m[1].trim() : '';
  }

  function extractPlainExcerpt(markdown) {
    const cleaned = markdown
      .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
      .replace(/^#+\s+.*$/gm, '')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\|.*\|/g, '')
      .replace(/[*_`>#-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.length > 180 ? cleaned.slice(0, 177).trim() + '...' : cleaned;
  }

  function showToast(message) {
    if (!el.toast) return;
    el.toast.textContent = message;
    el.toast.hidden = false;
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2600);
  }

  function shareLink(title, url) {
    const targetUrl = url || window.location.href;
    if (navigator.share) {
      navigator.share({ title, url: targetUrl }).catch(() => {});
      return;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(targetUrl)
        .then(() => showToast('Đã sao chép liên kết!'))
        .catch(() => showToast('Liên kết: ' + targetUrl));
    } else {
      showToast('Liên kết: ' + targetUrl);
    }
  }

  /* --------------------------------------------------------------------------
     4 Dedicated Static Pages Matching tradinglqn.blogspot.com 1:1
     -------------------------------------------------------------------------- */

  const AVATAR_SVG_MARKUP = `
    <svg class="avatar-wave-svg" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="pAvatarBg" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#3E0D17" />
          <stop offset="68%" stop-color="#19080C" />
          <stop offset="100%" stop-color="#0D0D0F" />
        </radialGradient>
        <linearGradient id="pWaveMain" x1="0" y1="60" x2="120" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#800020" stop-opacity="0.3" />
          <stop offset="30%" stop-color="#E11D48" />
          <stop offset="60%" stop-color="#FDA4AF" />
          <stop offset="85%" stop-color="#BE123C" />
          <stop offset="100%" stop-color="#722F37" stop-opacity="0.3" />
        </linearGradient>
      </defs>
      <circle cx="60" cy="60" r="57" fill="url(#pAvatarBg)" stroke="#C43B54" stroke-width="2" />
      <path d="M4 62 Q18 38, 30 62 T54 58 T78 66 T102 52 T116 62" stroke="#800020" stroke-width="2.5" stroke-opacity="0.65" fill="none" />
      <path d="M4 66 Q16 82, 28 54 T52 72 T76 48 T98 68 T116 56" stroke="#BE123C" stroke-width="1.6" stroke-opacity="0.7" fill="none" />
      <path d="M6 60 L16 56 L23 70 L31 44 L40 66 L48 52 L57 74 L66 42 L74 63 L83 50 L92 71 L101 47 L114 60" stroke="url(#pWaveMain)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <path d="M8 60 Q22 50, 35 62 T62 56 T88 64 T112 58" stroke="#FFE4E6" stroke-width="1" stroke-opacity="0.7" fill="none" />
    </svg>
  `;

  const SOCIAL_CHANNELS_GRID_HTML = `
    <div class="profile-focus-grid">
      <div class="profile-focus-card">
        <div>
          <h4>👥 Nhóm Zalo Cộng đồng (FOREX TRADING)</h4>
          <p>Bấm nút bên dưới để hiện ngay <strong>mã QR Nhóm Zalo</strong> — quét bằng điện thoại vào thẳng nhóm không cần đăng nhập web.</p>
        </div>
        <div>
          <details class="qr-toggle">
            <summary class="profile-btn-primary">📱 Hiện mã QR Nhóm Zalo →</summary>
            <div class="qr-dropdown-panel">
              <div class="qr-card-frame"><div class="qr-box qr-img-zalo" role="img" aria-label="Mã QR Nhóm Zalo FOREX TRADING"></div></div>
              <p class="qr-caption">Mở Zalo trên điện thoại và quét mã để vào nhóm</p>
              <a href="https://zalo.me/g/nmv2lzqjsbrsfrmiwcth" target="_blank" rel="noopener noreferrer" class="qr-direct-link">Hoặc mở trực tiếp trên điện thoại (zalo.me) →</a>
            </div>
          </details>
        </div>
      </div>

      <div class="profile-focus-card">
        <div>
          <h4>🎮 Cộng đồng Discord</h4>
          <p>Tham gia server <strong>Discord Trading</strong> để thảo luận vĩ mô, lịch kinh tế và giao lưu cùng cộng đồng.</p>
        </div>
        <div class="profile-cta-row">
          <a href="https://discord.gg/pJxuFV6k" target="_blank" rel="noopener noreferrer" class="profile-btn-primary">Tham gia Discord →</a>
          <details class="qr-toggle">
            <summary class="profile-btn-secondary">📱 Mã QR</summary>
            <div class="qr-dropdown-panel">
              <div class="qr-card-frame"><div class="qr-box qr-img-discord" role="img" aria-label="Mã QR Server Discord Trading"></div></div>
              <p class="qr-caption">Quét mã QR để tham gia Discord</p>
            </div>
          </details>
        </div>
      </div>

      <div class="profile-focus-card">
        <div>
          <h4>💬 Zalo Cá Nhân</h4>
          <p>Trao đổi trực tiếp, đặt câu hỏi hoặc đóng góp ý kiến về nội dung bài viết qua số <strong>0926 331 880</strong>.</p>
        </div>
        <div>
          <a href="https://zalo.me/0926331880" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">Nhắn Zalo 0926 331 880 →</a>
        </div>
      </div>

      <div class="profile-focus-card">
        <div>
          <h4>📘 Facebook</h4>
          <p>Theo dõi các cập nhật nhanh, góc nhìn thị trường hàng ngày và kết nối cá nhân trên trang Facebook chính thức.</p>
        </div>
        <div>
          <a href="https://www.facebook.com/share/1Kuj9y7jKZ/" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">Mở trang Facebook →</a>
        </div>
      </div>

      <div class="profile-focus-card">
        <div>
          <h4>▶ Kênh YouTube</h4>
          <p>Xem video phân tích thị trường, nhận định vĩ mô và các chia sẻ thực chiến trên kênh YouTube <strong>@19.quocnhanle22</strong>.</p>
        </div>
        <div>
          <a href="https://youtube.com/@19.quocnhanle22?si=aDBAG2tRmN5tLPks" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">Xem kênh YouTube →</a>
        </div>
      </div>
    </div>
  `;

  const STATIC_PAGES = {
    'ho-so-gioi-thieu': {
      title: 'Hồ Sơ & Giới Thiệu',
      relatedLabel: 'GIỚI THIỆU',
      relatedHeading: 'BÀI VIẾT KIẾN THỨC NỀN TẢNG (GIỚI THIỆU)',
      html: `
        <div class="profile-page-wrap">
          <div class="profile-hero-card">
            <div class="profile-avatar-halo">${AVATAR_SVG_MARKUP}</div>
            <div class="profile-hero-right">
              <div class="profile-badge-row">
                <span class="profile-status-pill"><span class="profile-live-dot"></span>HOẠT ĐỘNG TỪ THÁNG 9 NĂM 2026</span>
              </div>
              <h2 class="profile-hero-name">TRADING</h2>
              <p class="profile-hero-role">Nhà giao dịch &middot; Nghiên cứu Kinh tế Vĩ mô &amp; Thị trường Tài chính</p>
              <p class="profile-hero-bio">
                Ghi chép độc lập và chia sẻ góc nhìn chuyên sâu về vĩ mô toàn cầu, chu kỳ lãi suất, đồng USD, Vàng (XAUUSD) và thị trường chứng khoán Việt Nam — lấy dữ liệu nền tảng và kỷ luật quản trị rủi ro làm trọng tâm.
              </p>
              <div class="profile-cta-row">
                <a href="#/page/cong-dong" class="profile-btn-primary">👥 Nhóm Zalo (Mã QR)</a>
                <a href="https://discord.gg/pJxuFV6k" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">🎮 Discord</a>
                <a href="https://zalo.me/0926331880" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">💬 Zalo: 0926 331 880</a>
                <a href="https://www.facebook.com/share/1Kuj9y7jKZ/" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">📘 Facebook</a>
                <a href="https://youtube.com/@19.quocnhanle22?si=aDBAG2tRmN5tLPks" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">▶ YouTube</a>
                <a href="#/" class="profile-btn-secondary">Xem bài viết →</a>
              </div>
            </div>
          </div>

          <div class="profile-section-title">THÔNG TIN HỒ SƠ</div>
          <div class="profile-info-grid">
            <div class="profile-info-item"><span class="profile-info-label">Giới tính</span><strong class="profile-info-value">Nam</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Nghề nghiệp</span><strong class="profile-info-value">Nhà giao dịch</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Ngành</span><strong class="profile-info-value">Tiếp thị</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Vị trí</span><strong class="profile-info-value">TP.HCM, Việt Nam</strong></div>
          </div>

          <div class="profile-section-title">TRỌNG TÂM PHÂN TÍCH</div>
          <div class="profile-focus-grid">
            <div class="profile-focus-card">
              <div><h4>🌐 Vĩ mô Mỹ &amp; Toàn cầu</h4><p>Theo dõi lộ trình lãi suất Fed, dữ liệu lạm phát (PCE, CPI), thị trường lao động, lợi suất trái phiếu Mỹ và dòng vốn liên thị trường.</p></div>
            </div>
            <div class="profile-focus-card">
              <div><h4>💵 Đồng USD &amp; Ngoại hối (FX)</h4><p>Đánh giá động lượng chỉ số DXY, phân hóa chính sách giữa Fed – ECB – BoJ và lịch kinh tế tác động cao hàng tuần.</p></div>
            </div>
            <div class="profile-focus-card">
              <div><h4>🪙 Vàng (XAUUSD)</h4><p>Phân tích cấu trúc cung – cầu thực, lợi suất thực, dòng tiền trú ẩn và nhận diện các vùng thanh khoản trọng yếu.</p></div>
            </div>
            <div class="profile-focus-card">
              <div><h4>📈 Kinh tế &amp; Chứng khoán Việt Nam</h4><p>Cập nhật vĩ mô nội địa, áp lực tỷ giá USD/VND, mặt bằng định giá và sự phân hóa dòng tiền trên HOSE / VN-Index.</p></div>
            </div>
          </div>

          <div class="profile-section-title">NGUYÊN TẮC GIAO DỊCH &amp; QUẢN TRỊ RỦI RO</div>
          <div class="profile-principles-grid">
            <div class="profile-principle-card"><span class="principle-num">01</span><h4>Dữ liệu trước, cảm xúc sau</h4><p>Mọi kịch bản giao dịch đều xuất phát từ bối cảnh vĩ mô và cấu trúc thị trường rõ ràng, tránh FOMO chạy theo nến đột biến.</p></div>
            <div class="profile-principle-card"><span class="principle-num">02</span><h4>Bảo toàn vốn là ưu tiên số 1</h4><p>Luôn kiểm soát chặt khối lượng vị thế (lot size), xác định sẵn điểm dừng lỗ và tỷ lệ R:R hợp lý trước khi vào lệnh.</p></div>
            <div class="profile-principle-card"><span class="principle-num">03</span><h4>Kỷ luật &amp; chọn lọc thời điểm</h4><p>Không giao dịch cũng là một vị thế — ưu tiên ít lệnh nhưng xác suất cao, đặc biệt thận trọng trong các tuần thanh khoản mỏng.</p></div>
          </div>

          <div class="profile-section-title">KÊNH KẾT NỐI &amp; MẠNG XÃ HỘI</div>
          ${SOCIAL_CHANNELS_GRID_HTML}

          <p class="profile-disclaimer"><em>Lưu ý miễn trừ trách nhiệm: Toàn bộ nội dung trên blog Trading thể hiện góc nhìn nghiên cứu và phân tích cá nhân mang tính tham khảo, không phải khuyến nghị đầu tư hay tư vấn tài chính.</em></p>
        </div>
      `
    },

    'cong-dong': {
      title: 'Cộng Đồng',
      relatedLabel: 'CỘNG ĐỒNG',
      relatedHeading: 'BÀI VIẾT TRONG MỤC CỘNG ĐỒNG',
      html: `
        <div class="profile-page-wrap">
          <div class="profile-hero-card">
            <div class="profile-hero-right">
              <div class="profile-badge-row">
                <span class="profile-status-pill"><span class="profile-live-dot"></span>CỘNG ĐỒNG FOREX TRADING</span>
              </div>
              <h2 class="profile-hero-name">CỘNG ĐỒNG TRADING</h2>
              <p class="profile-hero-role">Không gian trao đổi Vĩ mô, Lịch kinh tế &amp; Kỷ luật giao dịch</p>
              <p class="profile-hero-bio">
                Quét trực tiếp mã QR bằng điện thoại để vào ngay <strong>Nhóm Zalo FOREX TRADING</strong> hoặc <strong>Server Discord</strong> — không cần đăng nhập rườm rà trên trình duyệt máy tính.
              </p>
            </div>
          </div>

          <div class="profile-section-title">THAM GIA NHÓM ZALO &amp; DISCORD</div>
          <div class="profile-focus-grid">
            <div class="profile-focus-card qr-community-card" id="qr-zalo">
              <div>
                <h4>👥 Nhóm Zalo — FOREX TRADING</h4>
                <p>Mở ứng dụng <strong>Zalo</strong> trên điện thoại và quét mã QR bên dưới để tham gia nhóm ngay lập tức.</p>
                <div class="qr-card-frame"><div class="qr-box qr-img-zalo" role="img" aria-label="Mã QR Nhóm Zalo FOREX TRADING"></div></div>
                <p class="qr-caption">Quét mã QR bằng camera Zalo (không cần đăng nhập web)</p>
              </div>
              <div class="qr-card-actions">
                <a href="https://zalo.me/g/nmv2lzqjsbrsfrmiwcth" target="_blank" rel="noopener noreferrer" class="profile-btn-primary">Mở trực tiếp trên điện thoại →</a>
              </div>
            </div>

            <div class="profile-focus-card qr-community-card" id="qr-discord">
              <div>
                <h4>🎮 Cộng đồng Discord — Trading</h4>
                <p>Quét mã QR hoặc bấm nút tham gia trực tiếp để vào server <strong>Discord</strong> trao đổi cùng anh em trader.</p>
                <div class="qr-card-frame"><div class="qr-box qr-img-discord" role="img" aria-label="Mã QR Server Discord Trading"></div></div>
                <p class="qr-caption">Quét mã QR hoặc mở nhanh link mời Discord</p>
              </div>
              <div class="qr-card-actions">
                <a href="https://discord.gg/pJxuFV6k" target="_blank" rel="noopener noreferrer" class="profile-btn-primary">Tham gia Server Discord →</a>
              </div>
            </div>
          </div>

          <p class="profile-disclaimer"><em>Lưu ý: Cộng đồng chỉ chia sẻ góc nhìn vĩ mô, lịch kinh tế và kỷ luật quản trị rủi ro — tôn trọng nhau và không spam hay kêu gọi đầu tư trái phép.</em></p>
        </div>
      `
    },

    'san-giao-dich': {
      title: 'Sàn Giao Dịch',
      relatedLabel: 'SÀN GIAO DỊCH',
      relatedHeading: 'BÀI PHÂN TÍCH & SO SÁNH SÀN GIAO DỊCH',
      html: `
        <div class="profile-page-wrap">
          <div class="profile-hero-card">
            <div class="profile-hero-right">
              <div class="profile-badge-row">
                <span class="profile-status-pill"><span class="profile-live-dot"></span>HƯỚNG DẪN ĐÁNH GIÁ &amp; CHỌN SÀN AN TOÀN</span>
              </div>
              <h2 class="profile-hero-name">SÀN GIAO DỊCH</h2>
              <p class="profile-hero-role">Bộ tiêu chí cốt lõi giúp nhà giao dịch chọn nền tảng minh bạch &amp; ổn định</p>
              <p class="profile-hero-bio">
                Trước khi quan tâm đến chiến lược vào lệnh, việc lựa chọn một sàn giao dịch uy tín, khớp lệnh ổn định và minh bạch nạp – rút là lớp phòng thủ đầu tiên để bảo vệ vốn của bạn — đặc biệt trong các tuần tin tức mạnh (CPI, FOMC, NFP) hoặc dịp lễ thanh khoản mỏng.
              </p>
              <div class="profile-cta-row">
                <a href="#/page/cong-dong" class="profile-btn-primary">👥 Hỏi đáp trong Cộng đồng →</a>
                <a href="#/page/lien-he" class="profile-btn-secondary">💬 Liên hệ trực tiếp</a>
              </div>
            </div>
          </div>

          <div class="profile-section-title">4 TIÊU CHÍ BẮT BUỘC KHI ĐÁNH GIÁ SÀN GIAO DỊCH</div>
          <div class="profile-focus-grid">
            <div class="profile-focus-card"><div><h4>🛡️ 1. Giấy phép &amp; Quản lý Pháp lý</h4><p>Ưu tiên các đơn vị có lịch sử hoạt động lâu năm, được cấp phép bởi cơ quan quản lý uy tín (FCA, ASIC, CySEC, hoặc công ty chứng khoán được UBCKNN cấp phép tại Việt Nam) và áp dụng cơ chế tách biệt tiền gửi khách hàng.</p></div></div>
            <div class="profile-focus-card"><div><h4>⚡ 2. Spread, Phí &amp; Khớp lệnh</h4><p>Kiểm tra mức chênh lệch mua – bán (spread), phí qua đêm (swap), hoa hồng (commission) và tốc độ khớp lệnh thực tế — đặc biệt chú ý độ trượt giá (slippage) khi ra tin kinh tế mạnh.</p></div></div>
            <div class="profile-focus-card"><div><h4>💳 3. Nạp – Rút Minh bạch &amp; Hỗ trợ</h4><p>Quy trình nạp và rút tiền rõ ràng, xử lý ổn định, không ẩn phí bất thường và có kênh hỗ trợ khách hàng tiếng Việt phản hồi nhanh khi phát sinh sự cố kỹ thuật.</p></div></div>
            <div class="profile-focus-card"><div><h4>🔐 4. Bảo mật &amp; Lịch nghỉ lễ rõ ràng</h4><p>Hỗ trợ bảo mật 2 lớp (2FA), thông báo sớm thay đổi giờ giao dịch dịp lễ quốc tế, và hiển thị minh bạch tỷ lệ ký quỹ (margin level / stop-out).</p></div></div>
          </div>

          <div class="profile-section-title">QUY TRÌNH 3 BƯỚC KIỂM TRA TRƯỚC KHI GIAO DỊCH THẬT</div>
          <div class="profile-principles-grid">
            <div class="profile-principle-card"><span class="principle-num">01</span><h4>Thử tài khoản Demo trước</h4><p>Kiểm tra nền tảng (MT4/MT5, TradingView, app chứng khoán), độ mượt biểu đồ và mức giãn spread vào phiên Mỹ – Âu.</p></div>
            <div class="profile-principle-card"><span class="principle-num">02</span><h4>Thử nạp – rút số vốn nhỏ</h4><p>Thực hiện một vòng nạp và rút thử với số tiền nhỏ để kiểm chứng tốc độ xử lý và tỷ giá quy đổi thực tế trước khi nâng quy mô.</p></div>
            <div class="profile-principle-card"><span class="principle-num">03</span><h4>Quản trị đòn bẩy thận trọng</h4><p>Không dùng đòn bẩy quá cao dù sàn cho phép — luôn tính toán rủi ro tối đa trên mỗi lệnh theo kỷ luật quản trị vốn cá nhân.</p></div>
          </div>

          <p class="profile-disclaimer"><em>Lưu ý: Trang này cung cấp bộ tiêu chí đánh giá khách quan nhằm giúp nhà đầu tư tự kiểm chứng và bảo vệ tài khoản, không phải lời mời chào mở tài khoản hay khuyến nghị đầu tư tài chính.</em></p>
        </div>
      `
    },

    'lien-he': {
      title: 'Liên Hệ',
      relatedLabel: 'LIÊN HỆ',
      relatedHeading: 'THÔNG BÁO & LIÊN HỆ',
      html: `
        <div class="profile-page-wrap">
          <div class="profile-hero-card">
            <div class="profile-hero-right">
              <div class="profile-badge-row">
                <span class="profile-status-pill"><span class="profile-live-dot"></span>KẾT NỐI TRỰC TIẾP &middot; TP.HCM, VIỆT NAM</span>
              </div>
              <h2 class="profile-hero-name">LIÊN HỆ TRADING</h2>
              <p class="profile-hero-role">Trao đổi góc nhìn Vĩ mô, Lịch kinh tế &amp; Cộng đồng Nhà giao dịch</p>
              <p class="profile-hero-bio">
                Bạn muốn trao đổi về nhận định thị trường, đóng góp chủ đề bài viết hàng tuần hoặc tham gia cộng đồng chia sẻ kỷ luật giao dịch? Hãy chọn kênh kết nối thuận tiện nhất bên dưới.
              </p>
              <div class="profile-cta-row">
                <a href="#/page/cong-dong" class="profile-btn-primary">👥 Nhóm Zalo (Mã QR)</a>
                <a href="https://discord.gg/pJxuFV6k" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">🎮 Discord</a>
                <a href="https://zalo.me/0926331880" target="_blank" rel="noopener noreferrer" class="profile-btn-secondary">💬 Zalo: 0926 331 880</a>
                <a href="#/page/ho-so-gioi-thieu" class="profile-btn-secondary">Xem Hồ sơ &amp; Giới thiệu →</a>
              </div>
            </div>
          </div>

          <div class="profile-section-title">CÁC KÊNH LIÊN HỆ CHÍNH THỨC</div>
          ${SOCIAL_CHANNELS_GRID_HTML}

          <div class="profile-section-title">THÔNG TIN NHANH</div>
          <div class="profile-info-grid">
            <div class="profile-info-item"><span class="profile-info-label">Tác giả</span><strong class="profile-info-value">Trading</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Zalo trực tiếp</span><strong class="profile-info-value">0926 331 880</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Khu vực</span><strong class="profile-info-value">TP.HCM, Việt Nam</strong></div>
            <div class="profile-info-item"><span class="profile-info-label">Hoạt động</span><strong class="profile-info-value">Từ tháng 9/2026</strong></div>
          </div>

          <p class="profile-disclaimer"><em>Lưu ý: Blog Trading chỉ chia sẻ góc nhìn nghiên cứu vĩ mô và kinh nghiệm quản trị rủi ro cá nhân — không nhận ủy thác đầu tư hay kêu gọi góp vốn dưới mọi hình thức.</em></p>
        </div>
      `
    }
  };

  /* --------------------------------------------------------------------------
     Sidebar Drawer & Modal Helpers
     -------------------------------------------------------------------------- */

  function openSidebar() {
    el.sidebar.classList.add('open');
    el.sidebarBackdrop.hidden = false;
    el.sidebarToggleBtn.setAttribute('aria-expanded', 'true');
  }

  function closeSidebar() {
    el.sidebar.classList.remove('open');
    el.sidebarBackdrop.hidden = true;
    el.sidebarToggleBtn.setAttribute('aria-expanded', 'false');
  }

  function openReportModal() {
    el.infoModalTitle.textContent = 'Báo cáo vi phạm / Phản hồi nội dung';
    el.infoModalBody.innerHTML =
      '<p>Nếu bạn phát hiện lỗi hiển thị dữ liệu kinh tế, sai sót trích dẫn hoặc vấn đề bản quyền nội dung trên trang, vui lòng liên hệ trực tiếp qua <strong>Zalo: 0926 331 880</strong> hoặc mục <strong>Liên Hệ</strong> để quản trị viên rà soát và điều chỉnh kịp thời.</p>';
    el.infoModal.hidden = false;
  }

  function closeInfoModal() {
    el.infoModal.hidden = true;
  }

  function setActiveNav({ navKey = '', activeLabel = '', activePage = '' } = {}) {
    const normLabel = activeLabel ? normalizeVietnamese(activeLabel) : '';
    document.querySelectorAll('[data-nav]').forEach((item) => {
      item.classList.toggle('active', !normLabel && !activePage && item.dataset.nav === navKey);
    });
    document.querySelectorAll('[data-label]').forEach((item) => {
      item.classList.toggle(
        'active',
        Boolean(normLabel) && normalizeVietnamese(item.dataset.label) === normLabel
      );
    });
    document.querySelectorAll('[data-page]').forEach((item) => {
      item.classList.toggle('active', Boolean(activePage) && item.dataset.page === activePage);
    });
  }

  function updateTopicStripActive() {
    if (!el.topicStrip) return;
    const activeNorm = state.activeTag === 'Tất cả' ? '' : normalizeVietnamese(state.activeTag);
    el.topicStrip.querySelectorAll('[data-quick-topic]').forEach((btn) => {
      const topic = btn.dataset.quickTopic;
      const isMatch =
        topic === 'Tất cả'
          ? !activeNorm
          : normalizeVietnamese(topic) === activeNorm;
      btn.classList.toggle('active', isMatch);
    });
  }

  function navigateToLabel(label) {
    if (!label || label === 'Tất cả') {
      navigateHome();
      return;
    }
    const targetHash = '#/label/' + encodeURIComponent(label);
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      state.activeTag = label;
      state.activeMonth = null;
      showHomeView();
    }
  }

  /* --------------------------------------------------------------------------
     Auto-discovery & Loading of posts/*.md (Preserves posts/ & manifest.json)
     -------------------------------------------------------------------------- */

  function parsePostDocument(filename, rawMarkdown, fallbackDate) {
    const { data, content } = window.MarkdownEngine.parseFrontmatter(rawMarkdown);
    const slug = filenameToSlug(filename);

    let title = data.title;
    let bodyContent = content;
    if (!title) {
      const h1 = content.match(/^#\s+(.+)$/m);
      if (h1) {
        title = h1[1].trim();
        bodyContent = content.replace(/^#\s+.+\n?/, '').trim();
      } else {
        title = filenameToTitle(filename);
      }
    }

    const baseTags = Array.isArray(data.tags) && data.tags.length
      ? [...data.tags]
      : (typeof data.tags === 'string' && data.tags ? [data.tags] : []);

    const folderLabel = getFolderAutoLabel(filename);
    const tags = [...baseTags];
    if (folderLabel) {
      const folderNorm = normalizeVietnamese(folderLabel);
      const alreadyHas = tags.some((t) => normalizeVietnamese(t) === folderNorm);
      if (!alreadyHas) {
        tags.unshift(folderLabel);
      }
    }
    if (!tags.length) {
      tags.push('Nhận định');
    }

    const baseName = String(filename || '').replace(/\\/g, '/').split('/').pop();
    const dateMatch = baseName.match(/(\d{4}-\d{2}-\d{2})/);
    const date = data.date || (dateMatch ? dateMatch[1] : fallbackDate || '');
    const monthKey = date && /^\d{4}-\d{2}/.test(date) ? date.slice(0, 7) : '';
    const summary = data.summary || extractPlainExcerpt(bodyContent);
    const coverImage = data.image || extractFirstImage(bodyContent);
    const readingTime = window.MarkdownEngine.estimateReadingTime(bodyContent);

    return {
      slug,
      filename,
      title,
      date,
      monthKey,
      week: data.week || '',
      tags,
      summary,
      coverImage,
      readingTime,
      content: bodyContent,
      searchIndex: normalizeVietnamese([title, summary, tags.join(' '), data.week || '', bodyContent].join(' '))
    };
  }

  async function discoverAndLoadPosts() {
    try {
      const res = await fetch('/api/posts', { cache: 'no-store' });
      if (res.ok) {
        const payload = await res.json();
        if (Array.isArray(payload.posts)) {
          return payload.posts.map((item) =>
            parsePostDocument(item.filename, item.raw, item.lastModified)
          );
        }
      }
    } catch (_) {}

    let filenames = [];
    try {
      const manRes = await fetch('posts/manifest.json', { cache: 'no-store' });
      if (manRes.ok) {
        const manifest = await manRes.json();
        filenames = Array.isArray(manifest) ? manifest : (manifest.files || []);
      }
    } catch (_) {}

    if (!filenames.length) {
      const dirRes = await fetch('posts/', { cache: 'no-store' });
      if (!dirRes.ok) {
        throw new Error('Không thể tải danh sách bài viết từ thư mục posts/.');
      }
      const htmlText = await dirRes.text();
      const matches = [...htmlText.matchAll(/href=["']([^"']+\.md)["']/gi)];
      filenames = [...new Set(
        matches
          .map((m) => decodeURIComponent(m[1]).split('/').pop())
          .filter((name) => name && !name.startsWith('.'))
      )];
    }

    const loaded = await Promise.all(
      filenames.map(async (file) => {
        const cleanName = file.replace(/\\/g, '/').replace(/^posts\//i, '');
        const encodedPath = cleanName.split('/').map(encodeURIComponent).join('/');
        const mdRes = await fetch('posts/' + encodedPath, { cache: 'no-store' });
        if (!mdRes.ok) return null;
        const raw = await mdRes.text();
        return parsePostDocument(cleanName, raw);
      })
    );

    return loaded.filter(Boolean);
  }

  /* --------------------------------------------------------------------------
     Rendering: Sidebar Widgets & Post Cards (Blogger-Matched Cover Layout)
     -------------------------------------------------------------------------- */

  function getAllTagsWithCounts() {
    const map = new Map();
    for (const post of state.posts) {
      for (const tag of post.tags) {
        map.set(tag, (map.get(tag) || 0) + 1);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'vi'));
  }

  function getArchiveMonthsWithCounts() {
    const map = new Map();
    for (const post of state.posts) {
      if (!post.monthKey) continue;
      map.set(post.monthKey, (map.get(post.monthKey) || 0) + 1);
    }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }

  function renderSidebarWidgets() {
    const months = getArchiveMonthsWithCounts();
    if (!months.length) {
      el.sidebarArchiveList.innerHTML = '<span class="sidebar-followers-count">Chưa có bài lưu trữ</span>';
    } else {
      el.sidebarArchiveList.innerHTML = months
        .map(
          ([ym, count]) => `
            <button type="button" class="sidebar-list-btn ${state.activeMonth === ym ? 'active' : ''}" data-archive-month="${escapeHtml(ym)}">
              <span>${escapeHtml(formatMonthKeyVi(ym))}</span>
              <span class="sidebar-count-badge">${count}</span>
            </button>
          `
        )
        .join('');
    }

    const tags = getAllTagsWithCounts();
    const labelButtons = [
      `<button type="button" class="sidebar-list-btn ${state.activeTag === 'Tất cả' && !state.currentPage ? 'active' : ''}" data-sidebar-tag="Tất cả">
        <span>Tất cả nhãn</span>
        <span class="sidebar-count-badge">${state.posts.length}</span>
      </button>`
    ];
    const activeNorm = state.activeTag === 'Tất cả' ? '' : normalizeVietnamese(state.activeTag);
    for (const [tag, count] of tags) {
      const isMatch = Boolean(activeNorm) && normalizeVietnamese(tag) === activeNorm;
      labelButtons.push(
        `<button type="button" class="sidebar-list-btn ${isMatch ? 'active' : ''}" data-sidebar-tag="${escapeHtml(tag)}">
          <span>${escapeHtml(tag)}</span>
          <span class="sidebar-count-badge">${count}</span>
        </button>`
      );
    }
    el.sidebarLabelsList.innerHTML = labelButtons.join('');
  }

  function renderTagFilters() {
    const tags = getAllTagsWithCounts();
    const allCount = state.posts.length;

    const buttons = [
      `<button type="button" class="filter-pill ${state.activeTag === 'Tất cả' ? 'active' : ''}" data-tag="Tất cả">
        <span>Tất cả</span><span class="filter-count">${allCount}</span>
      </button>`
    ];

    const activeNorm = state.activeTag === 'Tất cả' ? '' : normalizeVietnamese(state.activeTag);
    for (const [tag, count] of tags) {
      const activeClass = Boolean(activeNorm) && normalizeVietnamese(tag) === activeNorm ? 'active' : '';
      buttons.push(
        `<button type="button" class="filter-pill ${activeClass}" data-tag="${escapeHtml(tag)}">
          <span>${escapeHtml(tag)}</span><span class="filter-count">${count}</span>
        </button>`
      );
    }

    el.tagFilters.innerHTML = buttons.join('');
  }

  function getFilteredPosts() {
    const q = normalizeVietnamese(state.searchQuery);
    return state.posts.filter((post) => {
      const matchesTag = postMatchesTag(post, state.activeTag);
      const matchesMonth = !state.activeMonth || post.monthKey === state.activeMonth;
      const matchesQuery = !q || post.searchIndex.includes(q);
      return matchesTag && matchesMonth && matchesQuery;
    });
  }

  function renderPostCardHtml(post, isFeatured) {
    const tagsHtml = post.tags
      .slice(0, 4)
      .map(
        (t) =>
          `<span class="tag-chip" data-filter-tag="${escapeHtml(t)}">${escapeHtml(t)}</span>`
      )
      .join('');

    const shareIcon = `
      <button type="button" class="icon-share-btn" data-card-share="${escapeHtml(post.slug)}" data-share-title="${escapeHtml(post.title)}" aria-label="Chia sẻ bài viết">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="18" cy="5" r="3"></circle>
          <circle cx="6" cy="12" r="3"></circle>
          <circle cx="18" cy="19" r="3"></circle>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
        </svg>
      </button>
    `;

    let bodyMarkup = '';
    if (isFeatured && post.coverImage) {
      bodyMarkup = `
        <img class="post-card-featured-cover" src="${escapeHtml(post.coverImage)}" alt="${escapeHtml(post.title)}" loading="eager" />
        <p class="post-card-summary">${escapeHtml(post.summary)}</p>
      `;
    } else if (post.coverImage) {
      bodyMarkup = `
        <div class="post-card-row-body">
          <img class="post-card-thumb" src="${escapeHtml(post.coverImage)}" alt="${escapeHtml(post.title)}" loading="lazy" />
          <p class="post-card-summary">${escapeHtml(post.summary)}</p>
        </div>
      `;
    } else {
      bodyMarkup = `<p class="post-card-summary">${escapeHtml(post.summary)}</p>`;
    }

    return `
      <article class="post-card ${isFeatured ? 'featured' : ''}" data-slug="${escapeHtml(post.slug)}" tabindex="0" role="link" aria-label="Đọc bài viết: ${escapeHtml(post.title)}">
        <div class="post-card-top">
          <div>
            <h2 class="post-card-title">${escapeHtml(post.title)}</h2>
            <div class="post-card-meta">
              ${isFeatured ? '<span class="featured-badge">Mới nhất</span>' : ''}
              ${post.week ? `<span class="week-badge">${escapeHtml(post.week)}</span><span class="meta-dot">&bull;</span>` : ''}
              <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDateVi(post.date))}</time>
              <span class="meta-dot">&bull;</span>
              <span>&#9201; ~${post.readingTime} phút đọc</span>
            </div>
          </div>
          ${shareIcon}
        </div>

        ${bodyMarkup}

        <div class="post-card-footer">
          <div class="tag-list">${tagsHtml}</div>
          <span class="read-more-btn">ĐỌC THÊM</span>
        </div>
      </article>
    `;
  }

  function renderPostsList() {
    const filtered = getFilteredPosts();
    const isLabelView = state.activeTag !== 'Tất cả';
    const isUnfiltered = !isLabelView && !state.activeMonth && !state.searchQuery.trim();

    updateTopicStripActive();

    if (state.activeMonth) {
      el.archiveFilterBar.hidden = false;
      el.archiveFilterLabel.textContent = `Đang xem lưu trữ: ${formatMonthKeyVi(state.activeMonth)}`;
    } else {
      el.archiveFilterBar.hidden = true;
    }

    el.resultsMeta.textContent =
      filtered.length === state.posts.length
        ? `${state.posts.length} bài nhận định`
        : `${filtered.length} / ${state.posts.length} bài viết`;

    if (!filtered.length) {
      el.postsList.innerHTML = '';
      if (el.emptyTitle && el.emptyDesc) {
        if (isLabelView && !state.searchQuery.trim()) {
          el.emptyTitle.textContent = `Chưa có bài đăng nào mang nhãn "${state.activeTag}"`;
          el.emptyDesc.innerHTML = `Khi bạn thêm bài <code>.md</code> mới vào thư mục <code>posts/</code> có gắn <code>tags: ["${escapeHtml(state.activeTag)}"]</code>, bài viết sẽ tự động hiển thị tại đây.`;
        } else {
          el.emptyTitle.textContent = 'Không tìm thấy bài viết phù hợp';
          el.emptyDesc.textContent = 'Thử từ khóa khác hoặc đặt lại bộ lọc chủ đề để xem toàn bộ các bài nhận định.';
        }
      }
      el.emptyState.hidden = false;
      return;
    }

    el.emptyState.hidden = true;
    el.postsList.innerHTML = filtered
      .map((post, index) => renderPostCardHtml(post, isUnfiltered && index === 0))
      .join('');
  }

  /* --------------------------------------------------------------------------
     Rendering: Dedicated Static Pages (Hồ Sơ, Cộng Đồng, Sàn Giao Dịch, Liên Hệ)
     -------------------------------------------------------------------------- */

  function renderStaticPage(pageKey) {
    const page = STATIC_PAGES[pageKey];
    if (!page) {
      navigateHome();
      return;
    }

    state.currentPage = pageKey;
    state.currentSlug = null;
    state.activeTag = 'Tất cả';

    document.title = `${page.title} — TRADING`;
    el.homeView.hidden = true;
    el.articleView.hidden = true;
    el.staticPageView.hidden = false;
    el.readingProgress.classList.remove('active');
    el.readingProgress.style.width = '0%';

    setActiveNav({ activePage: pageKey });
    renderSidebarWidgets();

    el.staticPageBadge.textContent = page.title;
    el.staticPageBody.innerHTML = page.html;

    // Render any Markdown posts belonging to this page's matching subfolder/label
    const related = page.relatedLabel
      ? state.posts.filter((p) =>
          p.tags.some((t) => normalizeVietnamese(t) === normalizeVietnamese(page.relatedLabel))
        )
      : [];

    if (related.length) {
      el.staticPageRelated.hidden = false;
      el.staticPageRelatedTitle.textContent = page.relatedHeading;
      el.staticPageRelatedList.innerHTML = related
        .map((p) => renderPostCardHtml(p, false))
        .join('');
    } else {
      el.staticPageRelated.hidden = true;
      el.staticPageRelatedList.innerHTML = '';
    }

    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  /* --------------------------------------------------------------------------
     Rendering: Article Detail View
     -------------------------------------------------------------------------- */

  function enhanceSplitAnalysisSections(container) {
    const headings = Array.from(container.querySelectorAll('h2, h3'));
    for (let i = 0; i < headings.length - 1; i++) {
      const h1 = headings[i];
      const h2 = headings[i + 1];
      const t1 = normalizeVietnamese(h1.textContent);
      const t2 = normalizeVietnamese(h2.textContent);

      const isImpactHeading = t1.includes('ly do') || t1.includes('tac dong');
      const isRiskHeading = t2.includes('co hoi') || t2.includes('rui ro');

      if (h1.tagName === h2.tagName && isImpactHeading && isRiskHeading) {
        const collectUntil = (startEl, stopTag) => {
          const nodes = [];
          let cur = startEl.nextElementSibling;
          while (cur && cur.tagName !== stopTag && cur.tagName !== 'H2') {
            nodes.push(cur);
            cur = cur.nextElementSibling;
          }
          return nodes;
        };

        const group1Nodes = collectUntil(h1, h2.tagName);
        if (!group1Nodes.length || group1Nodes[group1Nodes.length - 1].nextElementSibling !== h2) {
          continue;
        }
        const group2Nodes = collectUntil(h2, h2.tagName);

        const grid = document.createElement('div');
        grid.className = 'analysis-split-grid';

        const leftPanel = document.createElement('div');
        leftPanel.className = 'analysis-panel analysis-panel-impact';
        const rightPanel = document.createElement('div');
        rightPanel.className = 'analysis-panel analysis-panel-risk';

        h1.parentNode.insertBefore(grid, h1);
        leftPanel.appendChild(h1);
        group1Nodes.forEach((n) => leftPanel.appendChild(n));

        rightPanel.appendChild(h2);
        group2Nodes.forEach((n) => rightPanel.appendChild(n));

        grid.appendChild(leftPanel);
        grid.appendChild(rightPanel);
        i++;
      }
    }
  }

  function renderArticle(slug) {
    const idx = state.posts.findIndex((p) => p.slug === slug);
    if (idx === -1) {
      navigateHome();
      return;
    }

    const post = state.posts[idx];
    state.currentSlug = slug;
    state.currentPage = null;

    document.title = `${post.title} — TRADING`;
    el.homeView.hidden = true;
    el.staticPageView.hidden = true;
    el.articleView.hidden = false;
    setActiveNav({});
    el.readingProgress.classList.add('active');

    const metaParts = [];
    if (post.week) metaParts.push(`<span class="week-badge">${escapeHtml(post.week)}</span>`);
    metaParts.push(`<time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDateVi(post.date))}</time>`);
    metaParts.push(`<span class="tr-read-time-badge">\u23F1 ~${post.readingTime} phút đọc</span>`);
    el.articleMetaTop.innerHTML = metaParts.join('<span class="meta-dot">&bull;</span>');

    el.articleTitle.textContent = post.title;
    el.articleSummary.textContent = post.summary;
    el.articleTags.innerHTML = post.tags
      .map((t) => `<button type="button" class="tag-chip" data-jump-tag="${escapeHtml(t)}">${escapeHtml(t)}</button>`)
      .join('');

    const { html, toc } = window.MarkdownEngine.renderMarkdown(post.content);
    el.articleBody.innerHTML = html;
    enhanceSplitAnalysisSections(el.articleBody);

    renderToc(toc);
    renderPagination(idx);
    renderSidebarWidgets();

    window.scrollTo({ top: 0, behavior: 'instant' });
    updateScrollWidgets();
  }

  function renderToc(toc) {
    if (state.tocObserver) {
      state.tocObserver.disconnect();
      state.tocObserver = null;
    }

    if (toc.length < 2) {
      el.articleSidebar.hidden = true;
      el.tocMobile.hidden = true;
      el.articleLayout.classList.add('no-toc');
      return;
    }

    el.articleLayout.classList.remove('no-toc');
    el.articleSidebar.hidden = false;
    el.tocMobile.hidden = false;
    el.tocMobile.open = false;

    const linksHtml = toc
      .map(
        (item) =>
          `<a href="#${escapeHtml(item.id)}" class="toc-link level-${item.level}" data-toc-id="${escapeHtml(item.id)}">${escapeHtml(item.text)}</a>`
      )
      .join('');

    el.tocDesktopList.innerHTML = linksHtml;
    el.tocMobileList.innerHTML = linksHtml;

    const onTocClick = (e) => {
      const link = e.target.closest('a[data-toc-id]');
      if (!link) return;
      e.preventDefault();
      const target = document.getElementById(link.dataset.tocId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.tocMobile.open = false;
      }
    };
    el.tocDesktopList.onclick = onTocClick;
    el.tocMobileList.onclick = onTocClick;

    const headings = toc.map((t) => document.getElementById(t.id)).filter(Boolean);
    if ('IntersectionObserver' in window && headings.length) {
      state.tocObserver = new IntersectionObserver(
        (entries) => {
          const visible = entries.find((entry) => entry.isIntersecting);
          if (!visible) return;
          el.tocDesktopList.querySelectorAll('.toc-link').forEach((a) => {
            a.classList.toggle('active', a.dataset.tocId === visible.target.id);
          });
        },
        { rootMargin: '-90px 0px -70% 0px', threshold: 0.1 }
      );
      headings.forEach((h) => state.tocObserver.observe(h));
    }
  }

  function renderPagination(currentIndex) {
    const newerPost = currentIndex > 0 ? state.posts[currentIndex - 1] : null;
    const olderPost = currentIndex < state.posts.length - 1 ? state.posts[currentIndex + 1] : null;

    const cards = [];
    if (olderPost) {
      cards.push(`
        <a href="#/post/${encodeURIComponent(olderPost.slug)}" class="page-nav-card prev">
          <span class="page-nav-label">&larr; Bài trước đó</span>
          <span class="page-nav-title">${escapeHtml(olderPost.title)}</span>
        </a>
      `);
    } else {
      cards.push('<div></div>');
    }

    if (newerPost) {
      cards.push(`
        <a href="#/post/${encodeURIComponent(newerPost.slug)}" class="page-nav-card next">
          <span class="page-nav-label">Bài mới hơn &rarr;</span>
          <span class="page-nav-title">${escapeHtml(newerPost.title)}</span>
        </a>
      `);
    }

    el.articlePagination.innerHTML = cards.join('');
  }

  function showHomeView() {
    state.currentSlug = null;
    state.currentPage = null;
    const isLabelView = state.activeTag !== 'Tất cả';
    document.title = isLabelView
      ? `${state.activeTag} — TRADING`
      : 'Trading — Phân tích Kinh tế Vĩ mô & Thị trường Tài chính';
    el.articleView.hidden = true;
    el.staticPageView.hidden = true;
    el.homeView.hidden = false;
    setActiveNav({
      navKey: isLabelView ? '' : 'home',
      activeLabel: isLabelView ? state.activeTag : ''
    });
    el.readingProgress.classList.remove('active');
    el.readingProgress.style.width = '0%';
    renderSidebarWidgets();
    renderTagFilters();
    renderPostsList();
  }

  /* --------------------------------------------------------------------------
     Routing & Events
     -------------------------------------------------------------------------- */

  function navigateHome() {
    state.activeTag = 'Tất cả';
    state.activeMonth = null;
    if (window.location.hash !== '#/' && window.location.hash !== '') {
      window.location.hash = '#/';
    } else {
      showHomeView();
    }
  }

  function handleRoute() {
    const hash = window.location.hash || '#/';

    const pageMatch = hash.match(/^#\/page\/([^/?#]+)/);
    if (pageMatch) {
      renderStaticPage(decodeURIComponent(pageMatch[1]));
      return;
    }

    const postMatch = hash.match(/^#\/post\/(.+)$/);
    if (postMatch) {
      renderArticle(decodeURIComponent(postMatch[1]));
      return;
    }

    const labelMatch = hash.match(/^#\/label\/(.+)$/);
    if (labelMatch) {
      state.activeTag = decodeURIComponent(labelMatch[1]);
      state.activeMonth = null;
      showHomeView();
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    state.activeTag = 'Tất cả';
    showHomeView();
  }

  function updateScrollWidgets() {
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    if (el.backToTopBtn) {
      el.backToTopBtn.classList.toggle('visible', scrollTop > 320);
    }
    if (!el.articleView.hidden) {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
      el.readingProgress.style.width = pct.toFixed(1) + '%';
    }
  }

  function initFollowButton() {
    const key = 'trading_blog_following';
    const renderFollow = () => {
      const following = localStorage.getItem(key) === '1';
      el.followersCount.textContent = following ? '1' : '0';
      el.followBtn.textContent = following ? 'Đang theo dõi ✓' : 'Theo dõi';
      el.followBtn.classList.toggle('is-following', following);
    };
    renderFollow();

    el.followBtn.addEventListener('click', () => {
      const next = localStorage.getItem(key) !== '1';
      localStorage.setItem(key, next ? '1' : '0');
      renderFollow();
      showToast(next ? 'Đã theo dõi blog TRADING!' : 'Đã hủy theo dõi.');
    });
  }

  function bindCardContainerEvents(container) {
    if (!container) return;
    container.addEventListener('click', (e) => {
      const shareBtn = e.target.closest('[data-card-share]');
      if (shareBtn) {
        e.stopPropagation();
        const url =
          window.location.origin +
          window.location.pathname +
          '#/post/' +
          encodeURIComponent(shareBtn.dataset.cardShare);
        shareLink(shareBtn.dataset.shareTitle, url);
        return;
      }

      const tagChip = e.target.closest('[data-filter-tag]');
      if (tagChip) {
        e.stopPropagation();
        navigateToLabel(tagChip.dataset.filterTag);
        return;
      }

      const card = e.target.closest('.post-card');
      if (card) {
        window.location.hash = '#/post/' + encodeURIComponent(card.dataset.slug);
      }
    });

    container.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.post-card');
        if (card) {
          e.preventDefault();
          window.location.hash = '#/post/' + encodeURIComponent(card.dataset.slug);
        }
      }
    });
  }

  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);
    window.addEventListener('scroll', updateScrollWidgets, { passive: true });

    if (el.backToTopBtn) {
      el.backToTopBtn.addEventListener('click', () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    // Mobile sidebar drawer
    el.sidebarToggleBtn.addEventListener('click', openSidebar);
    el.sidebarCloseBtn.addEventListener('click', closeSidebar);
    el.sidebarBackdrop.addEventListener('click', closeSidebar);

    // Home nav links
    document.querySelectorAll('[data-nav="home"]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        navigateHome();
      });
    });

    // Label nav links
    document.querySelectorAll('[data-label]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        navigateToLabel(item.dataset.label);
      });
    });

    // Close mobile sidebar when clicking profile link
    document.querySelectorAll('#site-sidebar a[href^="#/page/"]').forEach((a) => {
      a.addEventListener('click', closeSidebar);
    });

    el.reportAbuseBtn.addEventListener('click', () => {
      closeSidebar();
      openReportModal();
    });

    // Quick Topic Filter Strip
    if (el.topicStrip) {
      el.topicStrip.addEventListener('click', (e) => {
        const pill = e.target.closest('[data-quick-topic]');
        if (!pill) return;
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        navigateToLabel(pill.dataset.quickTopic);
      });
    }

    // Top search icon button toggles & focuses compact search toolbar
    el.topSearchBtn.addEventListener('click', () => {
      if (state.currentSlug || state.currentPage) {
        navigateHome();
        el.searchToolbar.hidden = false;
      } else {
        el.searchToolbar.hidden = !el.searchToolbar.hidden;
      }
      if (!el.searchToolbar.hidden) {
        setTimeout(() => {
          el.searchToolbar.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.searchInput.focus();
        }, 60);
      }
    });

    // Share buttons
    el.staticPageShareBtn.addEventListener('click', () => {
      shareLink(el.staticPageBadge.textContent, window.location.href);
    });

    el.articleShareBtn.addEventListener('click', () => {
      shareLink(el.articleTitle.textContent, window.location.href);
    });

    if (el.copyPostLinkBtn) {
      el.copyPostLinkBtn.addEventListener('click', () => {
        shareLink(el.articleTitle.textContent, window.location.href);
        el.copyPostLinkBtn.textContent = '\u2713 Đã sao chép link!';
        setTimeout(() => {
          el.copyPostLinkBtn.textContent = '\uD83D\uDD17 Sao chép link';
        }, 2200);
      });
    }

    // Sidebar Archive filter clicks
    el.sidebarArchiveList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-archive-month]');
      if (!btn) return;
      const month = btn.dataset.archiveMonth;
      state.activeMonth = state.activeMonth === month ? null : month;
      closeSidebar();
      if (state.currentSlug || state.currentPage) {
        window.location.hash = '#/';
      } else {
        renderSidebarWidgets();
        renderPostsList();
      }
    });

    // Sidebar Label filter clicks
    el.sidebarLabelsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sidebar-tag]');
      if (!btn) return;
      closeSidebar();
      navigateToLabel(btn.dataset.sidebarTag);
    });

    el.archiveFilterClear.addEventListener('click', () => {
      state.activeMonth = null;
      renderSidebarWidgets();
      renderPostsList();
    });

    el.tagFilters.addEventListener('click', (e) => {
      const btn = e.target.closest('.filter-pill');
      if (!btn) return;
      navigateToLabel(btn.dataset.tag);
    });

    // Search input
    el.searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      el.searchClear.hidden = !state.searchQuery;
      renderPostsList();
    });

    el.searchClear.addEventListener('click', () => {
      state.searchQuery = '';
      el.searchInput.value = '';
      el.searchClear.hidden = true;
      renderPostsList();
      el.searchInput.focus();
    });

    el.resetFiltersBtn.addEventListener('click', () => {
      state.searchQuery = '';
      el.searchInput.value = '';
      el.searchClear.hidden = true;
      navigateHome();
    });

    // Post card interactions (Home feed & Static page related feeds)
    bindCardContainerEvents(el.postsList);
    bindCardContainerEvents(el.staticPageRelatedList);

    el.articleTags.addEventListener('click', (e) => {
      const tagBtn = e.target.closest('[data-jump-tag]');
      if (!tagBtn) return;
      state.searchQuery = '';
      el.searchInput.value = '';
      el.searchClear.hidden = true;
      navigateToLabel(tagBtn.dataset.jumpTag);
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (!el.infoModal.hidden) {
          closeInfoModal();
          return;
        }
        if (el.sidebar.classList.contains('open')) {
          closeSidebar();
          return;
        }
        if (document.activeElement === el.searchInput) {
          el.searchInput.blur();
        }
      }
      if (
        e.key === '/' &&
        document.activeElement.tagName !== 'INPUT' &&
        document.activeElement.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        if (state.currentSlug || state.currentPage) navigateHome();
        el.searchToolbar.hidden = false;
        el.searchInput.focus();
      }
    });

    el.infoModalClose.addEventListener('click', closeInfoModal);
    el.infoModal.addEventListener('click', (e) => {
      if (e.target === el.infoModal) {
        closeInfoModal();
      }
    });
  }

  /* --------------------------------------------------------------------------
     Initialization
     -------------------------------------------------------------------------- */

  async function init() {
    bindEvents();
    initFollowButton();

    if (window.location.protocol === 'file:') {
      el.statusBanner.hidden = false;
      el.statusBanner.innerHTML =
        'Trình duyệt chặn tải file Markdown khi mở trực tiếp bằng đường dẫn <code>file://</code>. Hãy nhấp đúp vào tệp <strong>preview.bat</strong> trong thư mục dự án để khởi chạy trang web và tự động đọc mọi bài viết trong <code>posts/</code>.';
      el.postsList.innerHTML = '';
      return;
    }

    try {
      const posts = await discoverAndLoadPosts();
      posts.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      state.posts = posts;
      handleRoute();
    } catch (err) {
      el.statusBanner.hidden = false;
      el.statusBanner.innerHTML =
        'Không thể đọc thư mục <code>posts/</code>. Hãy đảm bảo bạn đang chạy qua <strong>preview.bat</strong> hoặc một máy chủ web cục bộ.';
      el.postsList.innerHTML = '';
      console.error(err);
    }
  }

  init();
})();
