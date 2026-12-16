// =============================================================================
// BESPOKE VIETNAMESE DUOTONE ICON KIT, CERAMIC MASCOTS & EDITORIAL PORTAL SHELLS
// =============================================================================

window.UI_KIT = {
  icon(name, cls = 'w-4 h-4') {
    const a = 'var(--tov-primary, #C85225)';
    const s = 'var(--tov-primary-soft, #FCEEE7)';
    const paths = {
      // Tô Phở bốc khói & đôi đũa (Trang chủ)
      home: `<path d="M4 12.5h16a8 8 0 0 1-16 0Z" fill="${s}" stroke="currentColor"/><path d="M7.5 19.5h9" stroke="currentColor"/><path d="M13 4.5 19 8.5M15.5 3.5 20.5 7" stroke="${a}"/><path d="M8.5 9c0-1.3.9-1.8.9-3M12 8.5c0-1.3.9-1.8.9-3" stroke="${a}"/>`,
      // Nón lá la bàn (Khám phá)
      compass: `<path d="M12 4.5 3.5 16.5c4.5 2.2 12.5 2.2 17 0L12 4.5Z" fill="${s}" stroke="currentColor"/><path d="M8.5 15.2c2.2.8 4.8.8 7 0" stroke="${a}"/><circle cx="12" cy="12.2" r="1.6" fill="${a}" stroke="none"/>`,
      // Hạt gạo AI cười kèm sao (Măm AI)
      chefHat: `<path d="M12 4.5c3.4 0 5.6 3 5.6 7.5s-2.2 7.5-5.6 7.5-5.6-3-5.6-7.5S8.6 4.5 12 4.5Z" fill="${s}" stroke="currentColor"/><circle cx="10.2" cy="11.2" r=".9" fill="currentColor" stroke="none"/><circle cx="13.8" cy="11.2" r=".9" fill="currentColor" stroke="none"/><path d="M10.4 14.2c.9.9 2.3.9 3.2 0" stroke="currentColor"/><path d="M19.2 4.2v3M17.7 5.7h3" stroke="${a}"/>`,
      // Dải ruy-băng thực đơn trái tim (Đã lưu)
      bookmark: `<path d="M6.5 4h11a1.5 1.5 0 0 1 1.5 1.5V20l-7-3.6L5 20V5.5A1.5 1.5 0 0 1 6.5 4Z" fill="${s}" stroke="currentColor"/><path d="M12 12.8s-2.6-1.7-2.6-3.3a1.5 1.5 0 0 1 2.6-1 1.5 1.5 0 0 1 2.6 1c0 1.6-2.6 3.3-2.6 3.3Z" fill="${a}" stroke="none"/>`,
      // Mâm vị & đũa (Hồ sơ khẩu vị)
      user: `<circle cx="12" cy="12" r="8" fill="${s}" stroke="currentColor"/><circle cx="12" cy="10.2" r="2.7" stroke="currentColor"/><path d="M7.6 17.4a5.2 5.2 0 0 1 8.8 0" stroke="${a}"/>`,
      // Hoa sen 3 cánh (AI / Gợi ý / Quay món)
      sparkles: `<path d="M12 4c2.4 3.4 2.4 7.6 0 11-2.4-3.4-2.4-7.6 0-11Z" fill="${s}" stroke="currentColor"/><path d="M12 15c-4.2-.2-7.2-2.6-8-6.2 3.4.4 6.2 2.4 8 6.2Z" stroke="currentColor"/><path d="M12 15c4.2-.2 7.2-2.6 8-6.2-3.4.4-6.2 2.4-8 6.2Z" stroke="currentColor"/><path d="M7 18.8h10" stroke="${a}"/>`,
      // Kính lúp tìm món
      search: `<circle cx="10.5" cy="10.5" r="6.5" fill="${s}" stroke="currentColor"/><path d="m15.6 15.6 4.4 4.4" stroke="${a}"/>`,
      // Thanh lọc
      sliders: `<path d="M4 7h16M4 12h16M4 17h16" stroke="currentColor"/><circle cx="9" cy="7" r="2" fill="${s}" stroke="${a}"/><circle cx="15" cy="12" r="2" fill="${s}" stroke="${a}"/><circle cx="10" cy="17" r="2" fill="${s}" stroke="${a}"/>`,
      // Chuông thông báo
      bell: `<path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 4.5 2 6.5 2 6.5h-15s2-2 2-6.5Z" fill="${s}" stroke="currentColor"/><path d="M10 19.5a2 2 0 0 0 4 0" stroke="${a}"/>`,
      // Mặt trời bữa sáng
      sun: `<circle cx="12" cy="12" r="4.2" fill="${s}" stroke="${a}"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" stroke="currentColor"/>`,
      // Nồi đất kho tộ Bát Tràng (Bữa trưa / Nấu ăn / Đặt bàn)
      utensils: `<path d="M5 10.5h14v3.2a6.2 6.2 0 0 1-6.2 6.2h-1.6A6.2 6.2 0 0 1 5 13.7v-3.2Z" fill="${s}" stroke="currentColor"/><path d="M3 11.5h2M19 11.5h2M7.5 10.5c.8-2.2 2.4-3.2 4.5-3.2s3.7 1 4.5 3.2" stroke="currentColor"/><path d="M10 4.5c0-1 .7-1.4.7-2M14 4.5c0-1 .7-1.4.7-2" stroke="${a}"/>`,
      // Trăng khuyết bữa tối
      moon: `<path d="M19.5 14.2A7.5 7.5 0 0 1 9.8 4.5a7.5 7.5 0 1 0 9.7 9.7Z" fill="${s}" stroke="currentColor"/><path d="M17.5 5.5v3M16 7h3" stroke="${a}"/>`,
      // Bánh mì Việt Nam (Ăn vặt)
      snack: `<rect x="3.5" y="7.5" width="17" height="9" rx="4.5" fill="${s}" stroke="currentColor"/><path d="M8 10.2 10.5 13.8M12 10.2l2.5 3.6M16 10.2l1.5 2.2" stroke="${a}"/>`,
      // Chén chè Việt Nam (Tráng miệng)
      dessert: `<path d="M5 11.5h14a7 7 0 0 1-14 0Z" fill="${s}" stroke="currentColor"/><path d="M8.5 19.5h7" stroke="currentColor"/><circle cx="10" cy="9.2" r="1.3" fill="${a}" stroke="none"/><circle cx="14" cy="8.5" r="1.5" stroke="${a}"/>`,
      // Đồng hồ hẹn giờ
      clock: `<circle cx="12" cy="12" r="8.5" fill="${s}" stroke="currentColor"/><path d="M12 7.5v4.8l3.2 2" stroke="${a}"/>`,
      // Ngọn lửa bếp (Dinh dưỡng / Món đặc biệt)
      flame: `<path d="M12 3.2c2.8 3.2 6.5 6 6.5 10.3a6.5 6.5 0 1 1-13 0c0-2.1.9-3.9 2.2-5.4.1 1.6 1 2.7 2.2 2.7.5-2.6 1-5.2 2.1-7.6Z" fill="${s}" stroke="currentColor"/><path d="M12 12.2c1.4 1.4 2.2 2.5 2.2 3.8a2.2 2.2 0 1 1-4.4 0c0-1.3.8-2.4 2.2-3.8Z" fill="${a}" stroke="none"/>`,
      // Trái tim yêu thích
      heart: `<path d="M12 19.8s-7.2-4.6-7.2-10a4.2 4.2 0 0 1 7.2-2.9 4.2 4.2 0 0 1 7.2 2.9c0 5.4-7.2 10-7.2 10Z" fill="${s}" stroke="currentColor"/>`,
      // Micro giọng nói Măm
      mic: `<rect x="9" y="3.5" width="6" height="10" rx="3" fill="${s}" stroke="currentColor"/><path d="M6 11.5a6 6 0 0 0 12 0M12 17.5V21M9 21h6" stroke="${a}"/>`,
      // Khiên lá rau thơm (Tủ lạnh / An toàn dị ứng)
      leaf: `<path d="M12 3.5 19 6.5v5.2c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6.5l7-3Z" fill="${s}" stroke="currentColor"/><path d="M9.2 13.8c1.2-3 3.4-4.5 6-4.8-.4 2.8-2 5-5 5.6" stroke="${a}"/>`,
      // Ghim quán mái ngói Việt (Quán gần)
      pin: `<path d="M12 20.5s6.5-5.6 6.5-10.5a6.5 6.5 0 1 0-13 0c0 4.9 6.5 10.5 6.5 10.5Z" fill="${s}" stroke="currentColor"/><path d="M8.8 10.4 12 7.8l3.2 2.6" stroke="${a}"/><rect x="10.2" y="10.4" width="3.6" height="2.8" stroke="${a}"/>`,
      // Nồi lẩu ăn chung (Bình chọn nhóm / Nhân viên)
      users: `<path d="M4.5 13h15v1.5a6 6 0 0 1-6 6h-3a6 6 0 0 1-6-6V13Z" fill="${s}" stroke="currentColor"/><path d="M2.8 13.8h1.7M19.5 13.8h1.7" stroke="currentColor"/><circle cx="9.2" cy="8" r="1.8" stroke="${a}"/><circle cx="14.8" cy="8" r="1.8" stroke="${a}"/>`,
      plus: `<path d="M12 5v14M5 12h14" stroke="currentColor"/>`,
      arrowLeft: `<path d="m14.5 6.5-5.5 5.5 5.5 5.5" stroke="currentColor"/>`,
      arrowRight: `<path d="m9.5 6.5 5.5 5.5-5.5 5.5" stroke="currentColor"/>`,
      send: `<path d="M5 12h13.5M13 6.5 18.5 12 13 17.5" stroke="currentColor"/>`,
      star: `<polygon points="12 3 14.9 8.8 21.2 9.7 16.6 14.1 17.7 20.4 12 17.4 6.3 20.4 7.4 14.1 2.8 9.7 9.1 8.8 12 3" fill="#D4842A" stroke="#D4842A"/>`,
      // Lưới bảng điều khiển
      dashboard: `<rect x="3.5" y="3.5" width="7" height="8.5" rx="2" fill="${s}" stroke="currentColor"/><rect x="13.5" y="3.5" width="7" height="5.5" rx="2" stroke="currentColor"/><rect x="13.5" y="12" width="7" height="8.5" rx="2" fill="${s}" stroke="${a}"/><rect x="3.5" y="15" width="7" height="5.5" rx="2" stroke="currentColor"/>`,
      // Mái hiên quán ăn Việt (Cổng Quán)
      store: `<path d="M4 9.5 5.8 4.5h12.4L20 9.5" fill="${s}" stroke="currentColor"/><path d="M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0" stroke="${a}"/><path d="M5.5 11.5v8h13v-8M10 19.5v-4.2h4v4.2" stroke="currentColor"/>`,
      // Khung quét OCR / Dịch menu
      scan: `<path d="M4.5 8V5.5A1.5 1.5 0 0 1 6 4h2.5M15.5 4H18a1.5 1.5 0 0 1 1.5 1.5V8M19.5 16v2.5A1.5 1.5 0 0 1 18 20h-2.5M8.5 20H6a1.5 1.5 0 0 1-1.5-1.5V16" stroke="currentColor"/><path d="M6.5 12h11" stroke="${a}"/><circle cx="12" cy="12" r="2" fill="${s}" stroke="${a}"/>`,
      // Loa quảng bá
      megaphone: `<path d="M4 10.5 18.5 6v12L4 13.5v-3Z" fill="${s}" stroke="currentColor"/><path d="M8.5 14.8 10 19.5" stroke="${a}"/>`,
      // Biểu đồ tăng trưởng
      chart: `<path d="M4 19.5h16" stroke="currentColor"/><rect x="5.5" y="12" width="3" height="7.5" rx="1" fill="${s}" stroke="currentColor"/><rect x="10.5" y="8" width="3" height="11.5" rx="1" fill="${s}" stroke="currentColor"/><rect x="15.5" y="4.5" width="3" height="15" rx="1" fill="${s}" stroke="${a}"/>`,
      // Khiên bảo vệ (Quản trị / An toàn)
      shield: `<path d="M12 3.5 19 6.5v5.2c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6.5l7-3Z" fill="${s}" stroke="currentColor"/><path d="m9.2 12.2 2 2 3.8-4.2" stroke="${a}"/>`,
      alert: `<path d="M12 4 3.5 19h17L12 4Z" fill="${s}" stroke="currentColor"/><path d="M12 9.5v4.2M12 16.5h.01" stroke="${a}"/>`,
      phone: `<path d="M6.5 4.5h3l1.5 4-2 1.5a11 11 0 0 0 5 5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A14 14 0 0 1 4.5 6.5a2 2 0 0 1 2-2Z" fill="${s}" stroke="currentColor"/>`,
      check: `<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor"/>`,
      // Di sản / Văn hoá 3 miền
      globe: `<circle cx="12" cy="12" r="8.5" fill="${s}" stroke="currentColor"/><path d="M3.8 12h16.4M12 3.5c2.6 2.5 3.6 5.5 3.6 8.5s-1 6-3.6 8.5c-2.6-2.5-3.6-5.5-3.6-8.5s1-6 3.6-8.5Z" stroke="${a}"/>`,
      // Mâm cơm tròn 3 món (Thực đơn tuần)
      calendar: `<circle cx="12" cy="12" r="8.5" fill="${s}" stroke="currentColor"/><circle cx="12" cy="8.5" r="2.1" stroke="${a}"/><circle cx="8.8" cy="14.2" r="2" stroke="currentColor"/><circle cx="15.2" cy="14.2" r="2" stroke="currentColor"/>`
    };
    return `<svg class="${cls} tov-vn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.sparkles}</svg>`;
  },

  categoryRow() {
    const cats = [
      { label: 'Bữa sáng', scr: 'M2-S01' },
      { label: 'Bữa trưa', scr: 'M3-S01' },
      { label: 'Bữa tối', scr: 'M3-S04' },
      { label: 'Ăn vặt', scr: 'M2-S02' },
      { label: 'Tráng miệng', scr: 'M2-S03' }
    ];
    return `
      <div class="tov-meal-tabs flex items-center justify-between gap-3 overflow-x-auto no-scrollbar border-b border-[#E8E0D5]">
        ${cats.map((c, idx) => `
          <button onclick="goScreen('${c.scr}')" class="tov-tap tov-meal-tab shrink-0 pb-2.5 pt-0.5 text-[13px] ${idx === 0 ? 'font-bold text-[#0F172A] border-b-2 border-[#C85225]' : 'font-medium text-[#64748B] border-b-2 border-transparent hover:text-[#0F172A]'} transition-colors">
            ${c.label}
          </button>
        `).join('')}
      </div>
    `;
  },

  mascotSVG(type = 'mam', size = 'w-20 h-20') {
    const meta = {
      mam: { file: '/assets/mascot_mam.jpg', alt: 'Mascot Măm — Trợ lý ẩm thực AI', ring: 'border-[#E8DFD3]' },
      miu: { file: '/assets/mascot_miu.jpg', alt: 'Mascot Miu — Thổ địa khám phá quán ngon', ring: 'border-[#E8DFD3]' },
      la:  { file: '/assets/mascot_la.jpg',  alt: 'Mascot Lá — Vệ sĩ an toàn dị ứng', ring: 'border-[#C6E2D1]' },
      bep: { file: '/assets/mascot_bep.jpg', alt: 'Mascot Bếp — Hướng dẫn nấu ăn', ring: 'border-[#F0D5C8]' }
    };
    const m = meta[type] || meta.mam;
    const sq = String(size || 'w-16 h-16')
      .replace(/(^|\s)w-20 h-24(\s|$)/g, '$1w-20 h-20$2')
      .replace(/(^|\s)w-24 h-28(\s|$)/g, '$1w-24 h-24$2')
      .replace(/(^|\s)w-28 h-32(\s|$)/g, '$1w-28 h-28$2')
      .replace(/(^|\s)w-16 h-20(\s|$)/g, '$1w-16 h-16$2')
      .replace(/(^|\s)w-16 h-18(\s|$)/g, '$1w-16 h-16$2')
      .replace(/(^|\s)w-12 h-14(\s|$)/g, '$1w-12 h-12$2');
    return `<span data-mascot="${type}" class="tov-mascot-ceramic inline-flex items-center justify-center ${sq} rounded-full overflow-hidden bg-[#F5F1EA] border ${m.ring} shadow-sm shrink-0 select-none"><img src="${m.file}" alt="${m.alt}" loading="lazy" decoding="async" class="w-full h-full object-cover scale-[1.06]" /></span>`;
  },

  tagPill(label, variant = 'yellow') {
    const styles = {
      yellow: 'bg-[#FEF3C7] text-[#B45309]',
      blue:   'bg-[#DBEAFE] text-[#1D4ED8]',
      green:  'bg-[#DCFCE7] text-[#15803D]',
      purple: 'bg-[#EDE9FE] text-[#6D28D9]',
      mint:   'bg-[#D1FAE5] text-[#047857]',
      orange: 'bg-[#FFEDD5] text-[#C2410C]',
      rose:   'bg-[#FFE4E6] text-[#BE123C]',
      dark:   'bg-[#18181B] text-[#FBBF24]'
    };
    return `<span class="px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold inline-flex items-center gap-1 ${styles[variant] || styles.yellow}">${label}</span>`;
  },

  // Custom Vector Bar Chart for Admin & Merchant Dashboards
  barChart(bars = [45, 68, 52, 84, 76, 95, 88], labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'], color = '#C85225', highlightIdx = 5) {
    return `
      <div class="pt-3 pb-1">
        <div class="grid grid-cols-7 gap-2 items-end h-32 px-2">
          ${bars.map((val, i) => `
            <div class="flex flex-col items-center gap-1.5 h-full justify-end group">
              <span class="text-[9.5px] font-bold ${i === highlightIdx ? 'text-[#0F172A] bg-[#FEF3C7] px-1.5 py-0.2 rounded' : 'text-[#64748B] opacity-0 group-hover:opacity-100'}">${val}%</span>
              <div class="w-full max-w-[28px] rounded-t-lg transition-transform duration-200" style="height:${val}%; background:${i === highlightIdx ? '#161311' : color}"></div>
              <span class="text-[10px] font-semibold text-[#64748B]">${labels[i] || ''}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  // Custom Vector Smooth Line Chart for ROAS / Impressions / Latency
  lineChart(title = 'Xu hướng 7 ngày', valueLabel = '+24.8%', stroke = '#235B3A') {
    return `
      <div class="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
        <div class="flex justify-between items-center text-xs">
          <span class="font-bold text-[#0F172A]">${title}</span>
          <span class="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold">${valueLabel}</span>
        </div>
        <svg viewBox="0 0 320 90" class="w-full h-24 overflow-visible">
          <defs>
            <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${stroke}" stop-opacity="0.22"/>
              <stop offset="100%" stop-color="${stroke}" stop-opacity="0.0"/>
            </linearGradient>
          </defs>
          <line x1="0" y1="20" x2="320" y2="20" stroke="#E8E0D5" stroke-dasharray="3 3"/>
          <line x1="0" y1="50" x2="320" y2="50" stroke="#E8E0D5" stroke-dasharray="3 3"/>
          <line x1="0" y1="80" x2="320" y2="80" stroke="#E8E0D5"/>
          <path d="M0,72 Q45,62 80,54 T160,38 T240,24 T320,12 L320,85 L0,85 Z" fill="url(#lineGrad)"/>
          <path d="M0,72 Q45,62 80,54 T160,38 T240,24 T320,12" fill="none" stroke="${stroke}" stroke-width="2.5" stroke-linecap="round"/>
          <circle cx="80" cy="54" r="3.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.2"/>
          <circle cx="160" cy="38" r="3.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.2"/>
          <circle cx="240" cy="24" r="3.5" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.2"/>
          <circle cx="320" cy="12" r="4.5" fill="${stroke}" stroke="#FFFFFF" stroke-width="2"/>
        </svg>
      </div>
    `;
  },

  // Custom Vector Donut Chart for Category / Conversion Split
  donutChart(centerTop = 'Tổng', centerBig = '10.8k', items = [
    { label: 'Chỉ đường Maps', pct: '42%', color: '#C85225' },
    { label: 'GrabFood', pct: '23%', color: '#235B3A' },
    { label: 'ShopeeFood', pct: '18%', color: '#D4842A' },
    { label: 'Xanh SM / Gọi', pct: '17%', color: '#5C534A' }
  ]) {
    return `
      <div class="flex items-center gap-4 p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
        <div class="relative w-24 h-24 shrink-0">
          <svg viewBox="0 0 36 36" class="w-full h-full -rotate-90">
            <circle cx="18" cy="18" r="14" fill="none" stroke="#E8E0D5" stroke-width="4.5"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#C85225" stroke-width="4.5" stroke-dasharray="38 62" stroke-dashoffset="0"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#235B3A" stroke-width="4.5" stroke-dasharray="24 76" stroke-dashoffset="-38"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#D4842A" stroke-width="4.5" stroke-dasharray="19 81" stroke-dashoffset="-62"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#5C534A" stroke-width="4.5" stroke-dasharray="19 81" stroke-dashoffset="-81"/>
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center text-center">
            <span class="text-[9px] text-[#64748B] font-bold">${centerTop}</span>
            <span class="text-xs font-extrabold text-[#0F172A]">${centerBig}</span>
          </div>
        </div>
        <div class="flex-1 space-y-1.5 text-[11px]">
          ${items.map(it => `
            <div class="flex items-center justify-between">
              <span class="flex items-center gap-1.5 text-[#334155] font-medium">
                <span class="w-2.5 h-2.5 rounded-full" style="background:${it.color}"></span>
                <span>${it.label}</span>
              </span>
              <b class="text-[#0F172A]">${it.pct}</b>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  // Mobile Top Header Bar — Editorial Left-Aligned (keeps .pb-1 & .text-center > div:last-child hooks)
  mobileHeader(title, subtitle, backScreen = 'M3-S01', rightBadge = '') {
    return `
      <div class="tov-mobile-header flex items-center justify-between gap-2.5 pb-1">
        <button onclick="goScreen('${backScreen}')" aria-label="Quay lại" class="tov-tap w-9 h-9 rounded-full bg-white border border-[#E2E8F0] flex items-center justify-center text-[#0F172A] shrink-0 hover:border-[#C85225] transition-colors">
          ${this.icon('arrowLeft', 'w-4 h-4')}
        </button>
        <div class="text-center !text-left min-w-0 flex-1 flex flex-col-reverse">
          <div class="tov-editorial-title font-medium text-[22px] text-[#0F172A] leading-tight truncate">${title}</div>
          <div class="text-[10px] font-bold uppercase tracking-[0.11em] text-[#C85225] truncate">${subtitle}</div>
        </div>
        <div class="shrink-0">
          ${rightBadge || `<button onclick="goScreen('M3-S04')" aria-label="Hỏi Măm" class="tov-tap w-9 h-9 rounded-full bg-white border border-[#E2E8F0] text-[#161311] flex items-center justify-center hover:border-[#C85225] transition-colors">${this.icon('chefHat', 'w-[18px] h-[18px]')}</button>`}
        </div>
      </div>
    `;
  },

  // Mascot Speech Banner — Ceramic Portrait + Editorial Callout (keeps .rounded-bl-sm & .text-[#334155] hooks)
  mascotTip(mascotType, title, message, bubbleBg = 'bg-[#EFF6FF] border-[#DBEAFE]') {
    return `
      <div class="flex items-center gap-3">
        <div class="shrink-0">${this.mascotSVG(mascotType, 'w-14 h-14')}</div>
        <div class="tov-mascot-bubble flex-1 ${bubbleBg} border rounded-2xl rounded-bl-sm p-3 text-[11.5px] text-[#0F172A] leading-relaxed">
          <div class="font-extrabold text-xs mb-0.5">${title}</div>
          <div class="text-[#334155]">${message}</div>
        </div>
      </div>
    `;
  },

  // ===========================================================================
  // MERCHANT PORTAL MANAGEMENT SHELL (M6 & M7 — EDITORIAL UNIFIED PORTAL)
  // ===========================================================================
  merchantShell(activeId, pageTitle, pageSubtitle, kpis, mainContentHtml) {
    const navItems = [
      { id: 'M6-S02', label: 'Tổng quan Quán', icon: 'dashboard' },
      { id: 'M6-S03', label: 'Hồ sơ & Giờ mở', icon: 'store' },
      { id: 'M6-S04', label: 'Chi nhánh (2)', icon: 'pin' },
      { id: 'M6-S05', label: 'Thực đơn & Giá', icon: 'utensils' },
      { id: 'M6-S06', label: 'AI Menu OCR', icon: 'scan', badge: 'AI' },
      { id: 'M6-S07', label: 'Món đặc biệt & KM', icon: 'flame' },
      { id: 'M6-S08', label: 'Thống kê Quán', icon: 'chart' },
      { id: 'M6-S09', label: 'Nhân viên & Quyền', icon: 'users' },
      { id: 'M7-S01', label: 'Quảng bá (ROAS)', icon: 'megaphone' },
      { id: 'M7-S02', label: 'DS Chiến dịch', icon: 'calendar' },
      { id: 'M7-S03', label: 'Tạo Quảng cáo', icon: 'plus' },
      { id: 'M7-S06', label: 'Preview Tài trợ', icon: 'sparkles' },
      { id: 'M7-S08', label: 'Thanh toán VietQR', icon: 'shield' }
    ];

    return `
      <div class="tov-portal-shell bg-[#F8FAFC] text-[#0F172A] rounded-3xl border border-[#E2E8F0] shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px] text-xs">
        <!-- Left Sidebar (turns into unified horizontal portal bar in web-app-mode & mobile) -->
        <aside class="lg:col-span-3 bg-[#18181B] text-white p-4 flex flex-col justify-between">
          <div class="space-y-4">
            <!-- Brand Header (keeps text-[#4ADE80] hook for live/m6.js & live/m7.js!) -->
            <div class="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <div class="w-9 h-9 rounded-xl bg-[#C85225] text-white flex items-center justify-center font-extrabold shadow-xs">
                ${this.icon('store', 'w-5 h-5')}
              </div>
              <div class="min-w-0">
                <div class="font-extrabold text-sm leading-none truncate">Cổng Quán</div>
                <div class="text-[10px] text-[#4ADE80] font-semibold mt-1 truncate">● Phở Phát Tài (Đã xác minh)</div>
              </div>
            </div>

            <!-- Navigation Menu -->
            <nav class="space-y-1">
              ${navItems.map(item => {
                const isAct = item.id === activeId;
                return `
                  <button onclick="goScreen('${item.id}')" class="tov-tap w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition-colors ${isAct ? 'bg-[#C85225] text-white font-bold shadow-xs' : 'text-gray-300 hover:bg-white/10 font-medium'}">
                    <span class="flex items-center gap-2 truncate">
                      ${this.icon(item.icon, 'w-4 h-4 shrink-0')}
                      <span class="truncate">${item.label}</span>
                    </span>
                    ${item.badge ? `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-bold ${isAct ? 'bg-[#161311] text-[#FCFBF8]' : 'bg-[#235B3A] text-white'}">${item.badge}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </nav>
          </div>

          <!-- Ceramic Bếp Helper Box -->
          <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-2.5 mt-4">
            <div class="shrink-0">${this.mascotSVG('bep', 'w-11 h-11')}</div>
            <div class="text-[10px] text-gray-300 leading-snug">
              <b class="text-[#FCEEE7] block">Bếp AI Hỗ trợ Quán</b>
              Dán chữ trên bảng giá để AI tách món & giá, món chưa chắc sẽ chờ duyệt.
            </div>
          </div>
        </aside>

        <!-- Main Workspace (9 cols; expands to 12 cols in unified desktop web-app-mode) -->
        <div class="lg:col-span-9 p-5 space-y-5 bg-[#F8FAFC]">
          <!-- Top Bar -->
          <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold">✨ ${activeId}</span>
                <h3 class="tov-editorial-title text-lg font-bold text-[#0F172A]">${pageTitle}</h3>
              </div>
              <p class="text-[11.5px] text-[#64748B] mt-0.5">${pageSubtitle}</p>
            </div>
            <div class="flex items-center gap-2">
              <label class="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center gap-1.5 text-[11px] text-[#64748B]">
                ${this.icon('search', 'w-3.5 h-3.5')}
                <input type="search" data-merchant-search aria-label="Tìm trong trang" placeholder="Tìm món, chi nhánh, chiến dịch..." oninput="window.MERCHANT_SEARCH&&window.MERCHANT_SEARCH(this)" class="bg-transparent outline-none min-w-0 w-44 text-[11.5px] text-[#0F172A] placeholder:text-[#64748B]"/>
              </label>
              <button onclick="goScreen('M6-S06')" class="tov-tap px-3.5 py-2 rounded-full bg-[#FBBF24] text-[#0F172A] font-bold text-[11px] flex items-center gap-1.5 shadow-xs">
                ${this.icon('scan', 'w-3.5 h-3.5')}
                <span>Quét Menu OCR</span>
              </button>
            </div>
          </div>

          <!-- KPI Row -->
          ${kpis && kpis.length ? `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              ${kpis.map(k => `
                <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-xs flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl ${k.bg || 'bg-[#FEF3C7] text-[#B45309]'} flex items-center justify-center shrink-0">
                    ${this.icon(k.icon || 'sparkles', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <div class="text-[10.5px] text-[#64748B] truncate">${k.label}</div>
                    <div class="text-base font-extrabold text-[#0F172A] flex items-baseline gap-1.5 tabular-nums">
                      <span>${k.value}</span>
                      ${k.delta ? `<span class="text-[10px] font-bold text-[#16A34A]">${k.delta}</span>` : ''}
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <!-- Dynamic Body -->
          <div class="space-y-4">
            ${mainContentHtml}
          </div>
        </div>
      </div>
    `;
  },

  // ===========================================================================
  // ADMIN CMS & ANALYTICS MANAGEMENT SHELL (M9, M10, M17 — EDITORIAL UNIFIED)
  // ===========================================================================
  adminShell(activeId, pageTitle, pageSubtitle, kpis, mainContentHtml) {
    const navItems = [
      { id: 'M9-S01', label: 'Admin Dashboard', icon: 'dashboard' },
      { id: 'M9-S02', label: 'Thư viện Món (542)', icon: 'utensils' },
      { id: 'M9-S03', label: 'Công thức & Kcal', icon: 'flame' },
      { id: 'M9-S04', label: 'Duyệt Quán Mới', icon: 'store', badge: '8' },
      { id: 'M9-S05', label: 'Duyệt AI Menu OCR', icon: 'scan', badge: '12' },
      { id: 'M9-S06', label: 'Báo sai từ User', icon: 'alert', badge: '5' },
      { id: 'M9-S07', label: 'Kiểm duyệt quảng cáo', icon: 'megaphone' },
      { id: 'M9-S08', label: 'Người dùng & RBAC', icon: 'users' },
      { id: 'M9-S09', label: 'Audit Log & AI Config', icon: 'shield' },
      { id: 'M10-S01', label: 'Analytics Tổng quan', icon: 'chart' },
      { id: 'M10-S02', label: 'Phễu Chuyển đổi', icon: 'sliders' },
      { id: 'M10-S03', label: 'Độ chính xác AI (94%)', icon: 'sparkles' },
      { id: 'M10-S04', label: 'Conversion Đối tác', icon: 'pin' },
      { id: 'M10-S05', label: 'Hiệu quả Quảng cáo', icon: 'megaphone' },
      { id: 'M10-S06', label: 'Sự kiện trực tiếp', icon: 'clock' },
      { id: 'M17-S01', label: 'B2G Du lịch & Brand', icon: 'globe' },
      { id: 'M17-S02', label: 'Chiến dịch Thương hiệu', icon: 'star' }
    ];

    return `
      <div class="tov-portal-shell bg-[#F8FAFC] text-[#0F172A] rounded-3xl border border-[#E2E8F0] shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px] text-xs">
        <!-- Left Sidebar -->
        <aside class="lg:col-span-3 bg-[#18181B] text-white p-4 flex flex-col justify-between">
          <div class="space-y-4">
            <div class="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <div class="w-9 h-9 rounded-xl bg-[#235B3A] text-white flex items-center justify-center font-extrabold shadow-xs">
                ${this.icon('shield', 'w-5 h-5')}
              </div>
              <div class="min-w-0">
                <div class="font-extrabold text-sm leading-none truncate">Admin CMS & Ops</div>
                <div class="text-[10px] text-[#FCEEE7] font-semibold mt-1 truncate">● Taste of Vietnam Core</div>
              </div>
            </div>

            <nav class="space-y-1 max-h-[420px] overflow-y-auto no-scrollbar">
              ${navItems.map(item => {
                const isAct = item.id === activeId;
                return `
                  <button onclick="goScreen('${item.id}')" class="tov-tap w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition-colors ${isAct ? 'bg-[#C85225] text-white font-bold shadow-xs' : 'text-slate-300 hover:bg-white/10 font-medium'}">
                    <span class="flex items-center gap-2 truncate">
                      ${this.icon(item.icon, 'w-4 h-4 shrink-0')}
                      <span class="truncate">${item.label}</span>
                    </span>
                    ${item.badge ? `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-bold ${isAct ? 'bg-[#161311] text-[#FCFBF8]' : 'bg-[#B92D26] text-white'}">${item.badge}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </nav>
          </div>

          <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-2.5 mt-4">
            <div class="shrink-0">${this.mascotSVG('la', 'w-11 h-11')}</div>
            <div class="text-[10px] text-slate-300 leading-snug">
              <b class="text-[#86EFAC] block">Lá Safety Guard</b>
              0.00% vi phạm dị ứng cứng trên toàn bộ 48.200 phiên gợi ý!
            </div>
          </div>
        </aside>

        <!-- Main Admin Workspace (9 cols; expands to 12 cols in unified desktop web-app-mode) -->
        <div class="lg:col-span-9 p-5 space-y-5 bg-[#F8FAFC]">
          <!-- Top Header -->
          <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold">🛡️ ${activeId}</span>
                <h3 class="tov-editorial-title text-lg font-bold text-[#0F172A]">${pageTitle}</h3>
              </div>
              <p class="text-[11.5px] text-[#64748B] mt-0.5">${pageSubtitle}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-3 py-1.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-bold">● LiteLLM p95: 1.12s</span>
              <button onclick="goScreen('M9-S05')" class="tov-tap px-3.5 py-2 rounded-full bg-[#18181B] text-white font-bold text-[11px] flex items-center gap-1.5">
                ${this.icon('sparkles', 'w-3.5 h-3.5')}
                <span>Hàng đợi Duyệt AI</span>
              </button>
            </div>
          </div>

          <!-- KPI Row -->
          ${kpis && kpis.length ? `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              ${kpis.map(k => `
                <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-xs flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl ${k.bg || 'bg-[#DCFCE7] text-[#15803D]'} flex items-center justify-center shrink-0">
                    ${this.icon(k.icon || 'chart', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <div class="text-[10.5px] text-[#64748B] truncate">${k.label}</div>
                    <div class="text-base font-extrabold text-[#0F172A] flex items-baseline gap-1.5 tabular-nums">
                      <span>${k.value}</span>
                      ${k.delta ? `<span class="text-[10px] font-bold text-[#16A34A]">${k.delta}</span>` : ''}
                    </div>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          <!-- Dynamic Admin Content -->
          <div class="space-y-4">
            ${mainContentHtml}
          </div>
        </div>
      </div>
    `;
  }
};
