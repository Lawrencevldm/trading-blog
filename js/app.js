/**
 * TRADING — Client Application
 * Automatically loads Markdown posts from /posts/ (via /api/posts, directory listing,
 * or posts/manifest.json), supports Vietnamese accent-insensitive search,
 * sidebar archive & label filtering, responsive drawer, and macro report rendering.
 */

(function () {
  'use strict';

  const state = {
    posts: [],
    activeTag: 'Tất cả',
    activeMonth: null, // Format: "YYYY-MM"
    searchQuery: '',
    currentSlug: null,
    tocObserver: null,
    toastTimer: null
  };

  // DOM References
  const el = {
    homeView: document.getElementById('home-view'),
    articleView: document.getElementById('article-view'),
    postsList: document.getElementById('posts-list'),
    tagFilters: document.getElementById('tag-filters'),
    searchInput: document.getElementById('search-input'),
    searchClear: document.getElementById('search-clear'),
    searchToolbar: document.getElementById('search-toolbar'),
    resultsMeta: document.getElementById('results-meta'),
    emptyState: document.getElementById('empty-state'),
    resetFiltersBtn: document.getElementById('reset-filters-btn'),
    statusBanner: document.getElementById('status-banner'),
    readingProgress: document.getElementById('reading-progress'),

    // Archive & Label filter banners
    featuredMacroCard: document.getElementById('featured-macro-card'),
    labelViewBar: document.getElementById('label-view-bar'),
    labelViewName: document.getElementById('label-view-name'),
    labelViewCount: document.getElementById('label-view-count'),
    emptyTitle: document.getElementById('empty-title'),
    emptyDesc: document.getElementById('empty-desc'),
    archiveFilterBar: document.getElementById('archive-filter-bar'),
    archiveFilterLabel: document.getElementById('archive-filter-label'),
    archiveFilterClear: document.getElementById('archive-filter-clear'),

    // Featured macro report toggle
    toggleMacroCard: document.getElementById('toggle-macro-card'),
    macroReportBody: document.getElementById('macro-report-body'),

    // Sidebar elements
    sidebar: document.getElementById('site-sidebar'),
    sidebarBackdrop: document.getElementById('sidebar-backdrop'),
    sidebarToggleBtn: document.getElementById('sidebar-toggle-btn'),
    sidebarCloseBtn: document.getElementById('sidebar-close-btn'),
    sidebarArchiveList: document.getElementById('sidebar-archive-list'),
    sidebarLabelsList: document.getElementById('sidebar-labels-list'),
    followersCount: document.getElementById('followers-count'),
    followBtn: document.getElementById('follow-btn'),
    profileModalBtn: document.getElementById('profile-modal-btn'),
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

  function extractPlainExcerpt(markdown) {
    const cleaned = markdown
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
        .then(() => showToast('Đã sao chép liên kết bài viết!'))
        .catch(() => showToast('Liên kết: ' + targetUrl));
    } else {
      showToast('Liên kết: ' + targetUrl);
    }
  }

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

  const NAV_MODAL_CONTENT = {
    about: {
      title: 'Hồ sơ & Giới thiệu — TRADING',
      body: `
        <p><strong>TRADING</strong> là trang nhật ký nghiên cứu và phân tích thị trường tài chính chuyên sâu về kinh tế vĩ mô, đồng USD (DXY), Vàng (XAUUSD) và chứng khoán Việt Nam (VN-Index).</p>
        <p>Mỗi báo cáo hàng tuần tập trung vào lịch kinh tế tác động cao, lý do &amp; tác động cốt lõi cũng như đánh giá cơ hội – rủi ro để hỗ trợ kỷ luật quản trị vốn.</p>
        <div class="modal-tip"><strong>Cập nhật bài viết mới:</strong> Chỉ cần thêm tệp <code>.md</code> mới vào thư mục <code>posts/</code> (đồng bộ qua <code>posts/manifest.json</code>), bài viết sẽ tự động hiển thị trên trang chủ và trong mục Lưu trữ / Nhãn.</div>
      `
    },
    community: {
      title: 'Cộng đồng TRADING',
      body: `
        <p>Không gian trao đổi góc nhìn vĩ mô, cập nhật lịch kinh tế hàng tuần và thảo luận kỷ luật quản trị rủi ro giữa các nhà giao dịch độc lập.</p>
        <p>Hãy bấm nút <strong>Theo dõi</strong> ở thanh bên trái để không bỏ lỡ các bản tin phân tích mới nhất mỗi tuần.</p>
      `
    },
    signals: {
      title: 'Chia sẻ Kịch bản & Lệnh Giao Dịch',
      body: `
        <p>Các kịch bản giao dịch trên <strong>TRADING</strong> luôn đi kèm bối cảnh vĩ mô, vùng thanh khoản quan trọng và nguyên tắc quản trị rủi ro (tỷ lệ R:R, khối lượng phù hợp).</p>
        <div class="modal-tip">Sử dụng bộ lọc <strong>Nhãn</strong> (<code>Vĩ mô</code>, <code>XAUUSD</code>, <code>VN-Index</code>) trên trang chủ để xem nhanh các phân tích theo từng thị trường.</div>
      `
    },
    brokers: {
      title: 'Tiêu chí chọn Sàn Giao Dịch',
      body: `
        <p>Khi giao dịch trong các tuần tin tức mạnh hoặc thanh khoản mỏng cuối năm, yếu tố quan trọng nhất là:</p>
        <p>&bull; Giấy phép quản lý uy tín và cơ chế tách biệt tài khoản khách hàng.<br />
        &bull; Độ ổn định khớp lệnh, mức giãn spread hợp lý và kiểm soát trượt giá (slippage).<br />
        &bull; Nạp/rút minh bạch và lịch nghỉ lễ cập nhật rõ ràng.</p>
      `
    },
    contact: {
      title: 'Liên hệ TRADING',
      body: `
        <p>Mọi góp ý về nội dung phân tích vĩ mô, đề xuất chủ đề bài viết hàng tuần hoặc hợp tác chia sẻ dữ liệu nghiên cứu, bạn có thể để lại phản hồi trực tiếp qua kênh chính thức của blog <strong>TRADING</strong>.</p>
        <div class="modal-tip">Lưu ý: Blog chỉ chia sẻ kiến thức và góc nhìn vĩ mô độc lập, không nhận ủy thác đầu tư dưới mọi hình thức.</div>
      `
    },
    report: {
      title: 'Báo cáo vi phạm / Phản hồi nội dung',
      body: `
        <p>Nếu bạn phát hiện lỗi hiển thị dữ liệu kinh tế, sai sót trích dẫn hoặc vấn đề bản quyền nội dung trên trang, vui lòng ghi chú tiêu đề bài viết để quản trị viên rà soát và điều chỉnh kịp thời.</p>
      `
    }
  };

  function openInfoModal(key) {
    const data = NAV_MODAL_CONTENT[key] || NAV_MODAL_CONTENT.about;
    el.infoModalTitle.textContent = data.title;
    el.infoModalBody.innerHTML = data.body;
    el.infoModal.hidden = false;
  }

  function closeInfoModal() {
    el.infoModal.hidden = true;
  }

  function setActiveNav(navKey, activeLabel) {
    const normLabel = activeLabel ? normalizeVietnamese(activeLabel) : '';
    document.querySelectorAll('[data-nav]').forEach((item) => {
      item.classList.toggle('active', !normLabel && item.dataset.nav === navKey);
    });
    document.querySelectorAll('[data-label]').forEach((item) => {
      item.classList.toggle(
        'active',
        Boolean(normLabel) && normalizeVietnamese(item.dataset.label) === normLabel
      );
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
      readingTime,
      content: bodyContent,
      searchIndex: normalizeVietnamese([title, summary, tags.join(' '), data.week || '', bodyContent].join(' '))
    };
  }

  async function discoverAndLoadPosts() {
    // Tier 1: Local preview server live endpoint (/api/posts)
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
    } catch (_) {
      // Fallback to directory listing or manifest
    }

    // Tier 2: Static manifest.json (supports subfolders on GitHub Pages / Netlify / Vercel)
    let filenames = [];
    try {
      const manRes = await fetch('posts/manifest.json', { cache: 'no-store' });
      if (manRes.ok) {
        const manifest = await manRes.json();
        filenames = Array.isArray(manifest) ? manifest : (manifest.files || []);
      }
    } catch (_) {
      // Proceed to Tier 3 directory listing
    }

    // Tier 3: Static server directory listing on /posts/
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
     Rendering: Sidebar Archive & Labels + Home View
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
    // Archive list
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

    // Labels list
    const tags = getAllTagsWithCounts();
    const labelButtons = [
      `<button type="button" class="sidebar-list-btn ${state.activeTag === 'Tất cả' ? 'active' : ''}" data-sidebar-tag="Tất cả">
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
    const activeNorm =
      state.activeTag === 'Tất cả' ? '' : normalizeVietnamese(state.activeTag);
    return state.posts.filter((post) => {
      const matchesTag =
        !activeNorm ||
        post.tags.some((t) => normalizeVietnamese(t) === activeNorm);
      const matchesMonth = !state.activeMonth || post.monthKey === state.activeMonth;
      const matchesQuery = !q || post.searchIndex.includes(q);
      return matchesTag && matchesMonth && matchesQuery;
    });
  }

  function renderPostsList() {
    const filtered = getFilteredPosts();
    const isLabelView = state.activeTag !== 'Tất cả';
    const isUnfiltered =
      !isLabelView && !state.activeMonth && !state.searchQuery.trim();

    if (el.featuredMacroCard) {
      el.featuredMacroCard.hidden = isLabelView || Boolean(state.activeMonth);
    }

    if (el.labelViewBar) {
      if (isLabelView) {
        el.labelViewBar.hidden = false;
        el.labelViewName.textContent = state.activeTag;
        el.labelViewCount.textContent = `(${filtered.length} bài viết)`;
      } else {
        el.labelViewBar.hidden = true;
      }
    }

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
      .map((post, index) => {
        const isFeatured = isUnfiltered && index === 0;
        const tagsHtml = post.tags
          .map(
            (t) =>
              `<span class="tag-chip" data-filter-tag="${escapeHtml(t)}">${escapeHtml(t)}</span>`
          )
          .join('');

        return `
          <article class="post-card ${isFeatured ? 'featured' : ''}" data-slug="${escapeHtml(post.slug)}" tabindex="0" role="link" aria-label="Đọc bài viết: ${escapeHtml(post.title)}">
            <div class="post-card-top">
              <div class="post-card-meta">
                ${isFeatured ? '<span class="featured-badge">Mới nhất</span>' : ''}
                ${post.week ? `<span class="week-badge">${escapeHtml(post.week)}</span><span class="meta-dot">&bull;</span>` : ''}
                <time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDateVi(post.date))}</time>
                <span class="meta-dot">&bull;</span>
                <span>${post.readingTime} phút đọc</span>
              </div>

              <button type="button" class="icon-share-btn" data-card-share="${escapeHtml(post.slug)}" data-share-title="${escapeHtml(post.title)}" aria-label="Chia sẻ bài viết">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3"></circle>
                  <circle cx="6" cy="12" r="3"></circle>
                  <circle cx="18" cy="19" r="3"></circle>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                </svg>
              </button>
            </div>

            <h2 class="post-card-title">${escapeHtml(post.title)}</h2>
            <p class="post-card-summary">${escapeHtml(post.summary)}</p>

            <div class="post-card-footer">
              <div class="tag-list">${tagsHtml}</div>
              <span class="read-more">
                Đọc phân tích
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                  <polyline points="12 5 19 12 12 19"></polyline>
                </svg>
              </span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* --------------------------------------------------------------------------
     Rendering: Article Detail View
     -------------------------------------------------------------------------- */

  /**
   * Automatically pairs consecutive "Lý do & Tác động" and "Cơ hội & Rủi ro"
   * sections inside a rendered Markdown article into a clean 2-column grid.
   */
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

    document.title = `${post.title} — TRADING`;
    el.homeView.hidden = true;
    el.articleView.hidden = false;
    setActiveNav('');
    el.readingProgress.classList.add('active');

    const metaParts = [];
    if (post.week) metaParts.push(`<span class="week-badge">${escapeHtml(post.week)}</span>`);
    metaParts.push(`<time datetime="${escapeHtml(post.date)}">${escapeHtml(formatDateVi(post.date))}</time>`);
    metaParts.push(`<span>${post.readingTime} phút đọc</span>`);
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
    updateReadingProgress();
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
    const isLabelView = state.activeTag !== 'Tất cả';
    document.title = isLabelView
      ? `${state.activeTag} — TRADING`
      : 'Trading — Phân tích Kinh tế Vĩ mô & Thị trường Tài chính';
    el.articleView.hidden = true;
    el.homeView.hidden = false;
    setActiveNav(isLabelView ? '' : 'home', isLabelView ? state.activeTag : '');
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

  function updateReadingProgress() {
    if (el.articleView.hidden) return;
    const scrollTop = window.scrollY || document.documentElement.scrollTop;
    const docHeight = document.documentElement.scrollHeight - window.innerHeight;
    const pct = docHeight > 0 ? Math.min(100, Math.max(0, (scrollTop / docHeight) * 100)) : 0;
    el.readingProgress.style.width = pct.toFixed(1) + '%';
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

  function bindEvents() {
    window.addEventListener('hashchange', handleRoute);
    window.addEventListener('scroll', updateReadingProgress, { passive: true });

    // Mobile sidebar drawer
    el.sidebarToggleBtn.addEventListener('click', openSidebar);
    el.sidebarCloseBtn.addEventListener('click', closeSidebar);
    el.sidebarBackdrop.addEventListener('click', closeSidebar);

    // Top & Banner Nav items (Home resets filters; Label tabs route to #/label/<Label>)
    document.querySelectorAll('[data-nav="home"]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        navigateHome();
      });
    });

    document.querySelectorAll('[data-label]').forEach((item) => {
      item.addEventListener('click', (e) => {
        e.preventDefault();
        state.searchQuery = '';
        el.searchInput.value = '';
        el.searchClear.hidden = true;
        navigateToLabel(item.dataset.label);
      });
    });

    // Sidebar Profile & Report Abuse buttons
    el.profileModalBtn.addEventListener('click', () => {
      closeSidebar();
      openInfoModal('about');
    });
    el.reportAbuseBtn.addEventListener('click', () => {
      closeSidebar();
      openInfoModal('report');
    });

    // Top search icon button
    el.topSearchBtn.addEventListener('click', () => {
      if (state.currentSlug) {
        navigateHome();
      }
      setTimeout(() => {
        el.searchToolbar.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.searchInput.focus();
      }, 60);
    });

    // Featured Macro Report collapse/expand
    if (el.toggleMacroCard && el.macroReportBody) {
      el.toggleMacroCard.addEventListener('click', () => {
        const isHidden = el.macroReportBody.hidden;
        el.macroReportBody.hidden = !isHidden;
        el.toggleMacroCard.textContent = isHidden ? 'Thu gọn' : 'Mở báo cáo';
        el.toggleMacroCard.setAttribute('aria-expanded', String(isHidden));
      });
    }

    // Featured card share button
    document.querySelectorAll('.macro-feature-card [data-share-title]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shareLink(btn.dataset.shareTitle, window.location.href);
      });
    });

    // Article share button
    el.articleShareBtn.addEventListener('click', () => {
      shareLink(el.articleTitle.textContent, window.location.href);
    });

    // Sidebar Archive filter clicks
    el.sidebarArchiveList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-archive-month]');
      if (!btn) return;
      const month = btn.dataset.archiveMonth;
      state.activeMonth = state.activeMonth === month ? null : month;
      closeSidebar();
      if (state.currentSlug) {
        window.location.hash = '#/';
      } else {
        renderSidebarWidgets();
        renderPostsList();
        el.searchToolbar.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });

    // Sidebar Label filter clicks
    el.sidebarLabelsList.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sidebar-tag]');
      if (!btn) return;
      closeSidebar();
      navigateToLabel(btn.dataset.sidebarTag);
    });

    // Clear archive month filter
    el.archiveFilterClear.addEventListener('click', () => {
      state.activeMonth = null;
      renderSidebarWidgets();
      renderPostsList();
    });

    // Tag filter pill clicks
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

    // Post card click, share, & tag filter
    el.postsList.addEventListener('click', (e) => {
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

    el.postsList.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const card = e.target.closest('.post-card');
        if (card) {
          e.preventDefault();
          window.location.hash = '#/post/' + encodeURIComponent(card.dataset.slug);
        }
      }
    });

    // Clicking tag inside article jumps to Blogger-style label view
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
        !el.homeView.hidden &&
        document.activeElement.tagName !== 'INPUT' &&
        document.activeElement.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        el.searchInput.focus();
      }
    });

    // Info Modal close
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
