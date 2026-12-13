// =============================================================================
// CUSTOM SVG ICON KIT, 3D MASCOTS & DESKTOP MANAGEMENT PANEL SHELLS (AI CHEF STYLE)
// =============================================================================

window.UI_KIT = {
  icon(name, cls = 'w-4 h-4') {
    const paths = {
      chefHat: '<path d="M6 13.87A4 4 0 0 1 7.41 6a5.11 5.11 0 0 1 1.05-1.54 5 5 0 0 1 7.08 0A5.11 5.11 0 0 1 16.59 6 4 4 0 0 1 18 13.87V21H6Z"/><line x1="6" y1="17" x2="18" y2="17"/>',
      sparkles: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z"/><path d="M5 3v4M3 5h4M19 17v4M17 19h4"/>',
      search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
      sliders: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="2" y1="14" x2="6" y2="14"/><line x1="10" y1="8" x2="14" y2="8"/><line x1="18" y1="16" x2="22" y2="16"/>',
      bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
      sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
      utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/>',
      moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M19 3v4M17 5h4"/>',
      snack: '<path d="M12 2a4 4 0 0 1 4 4c0 1.95-1.4 3.58-3.25 3.93L12 22l-.75-12.07A4.001 4.001 0 0 1 12 2Z"/><path d="M5 10h14l-1.5 10h-11Z"/>',
      dessert: '<path d="M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8"/><path d="M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1"/><path d="M2 21h20"/><path d="M7 8v3M12 8v3M17 8v3"/>',
      clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
      flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
      heart: '<path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>',
      bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
      mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/>',
      leaf: '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
      home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
      compass: '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
      pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
      user: '<path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
      users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
      plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
      arrowLeft: '<path d="m15 18-6-6 6-6"/>',
      arrowRight: '<path d="m9 18 6-6-6-6"/>',
      send: '<line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/>',
      star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="#FACC15" stroke="#FACC15"/>',
      dashboard: '<rect width="7" height="9" x="3" y="3" rx="1"/><rect width="7" height="5" x="14" y="3" rx="1"/><rect width="7" height="9" x="14" y="12" rx="1"/><rect width="7" height="5" x="3" y="16" rx="1"/>',
      store: '<path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/>',
      scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><line x1="7" y1="12" x2="17" y2="12"/>',
      megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
      chart: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
      shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
      alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
      phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
      check: '<polyline points="20 6 9 17 4 12"/>',
      globe: '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
      calendar: '<rect width="18" height="18" x="3" y="4" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
      // ── Bộ icon riêng "Hôm nay ăn gì" (feat/ui-moi): cùng nét 1.75, đầu tròn; thay emoji trong nút/nhãn ──
      mealBreakfast: '<path d="M4 13.5h16a8 8 0 0 1-16 0Z"/><path d="M12 3.5v2.2M6.2 5.9l1.5 1.5M17.8 5.9l-1.5 1.5M3.5 10.5h2M18.5 10.5h2"/>',
      mealLunch: '<path d="M3.5 12.5h17a8.5 8.5 0 0 1-17 0Z"/><path d="m8.5 11 6-8M11.5 11l6-8"/><path d="M7 21h10"/>',
      mealDinner: '<path d="M3.5 14h17a8.5 8.5 0 0 1-17 0Z"/><path d="M15 3.2a4.2 4.2 0 1 0 4.8 4.8A3.2 3.2 0 0 1 15 3.2Z"/>',
      mealSnack: '<path d="m5 19 3-3"/><path d="m16.5 7.5 2.5-2.5"/><circle cx="9.8" cy="14.2" r="2.1"/><circle cx="13.2" cy="10.8" r="2.1"/><path d="m11.3 12.7 1.4-1.4"/><path d="M19 9.5 14.5 5"/>',
      mealDessert: '<path d="M6.5 10h11l-1.4 8.2a2 2 0 0 1-2 1.8H9.9a2 2 0 0 1-2-1.8Z"/><path d="M8 10a4 4 0 0 1 8 0"/><path d="M12 6V3.5c0-.8.7-1.5 1.5-1.5"/>',
      checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.3 12.4 2.4 2.4 5-5.2"/>',
      map: '<path d="m3 6.5 5.5-2 7 2 5.5-2v13l-5.5 2-7-2-5.5 2Z"/><path d="M8.5 4.5v13M15.5 6.5v13"/>',
      bulb: '<path d="M9.5 18h5"/><path d="M10.5 21h3"/><path d="M8.2 14.6A5.8 5.8 0 1 1 15.8 14.6c-.7.7-1.3 1.5-1.3 2.4h-5c0-.9-.6-1.7-1.3-2.4Z"/>',
      bowl: '<path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="M8 11V6M12 11V4M16 11V6"/><path d="M7 21h10"/>',
      chili: '<path d="M16.5 3.5c0 2-1 3.6-2.6 4.6"/><path d="M14 8c3.2 0 4.4 2.6 3.2 5.4C15.6 17.4 11 20.4 4 21.5c3-3 5.2-6.4 6.4-9.2C11.4 9.8 12.2 8 14 8Z"/>',
      ban: '<circle cx="12" cy="12" r="9"/><path d="m5.7 5.7 12.6 12.6"/>',
      wallet: '<rect x="3" y="6" width="18" height="13" rx="3"/><path d="M3 10.5h18"/><circle cx="16.5" cy="14.8" r="1"/>',
      lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
      wheel: '<circle cx="12" cy="12" r="9"/><path d="M12 12V3M12 12l7.8 4.5M12 12l-7.8 4.5"/><circle cx="12" cy="12" r="2"/>',
      cloche: '<path d="M4 16h16"/><path d="M5 16a7 7 0 0 1 14 0"/><path d="M12 9V7"/><path d="M3 19.5h18"/>',
      lantern: '<path d="M9 4h6M12 4v2M12 18v2"/><path d="M7 10.5a5 5 0 0 1 10 0v3a5 5 0 0 1-10 0Z"/><path d="M12 6v12"/>',
      route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h4.5a3.5 3.5 0 0 0 0-7h-1a3.5 3.5 0 0 1 0-7H16"/>',
      translate: '<path d="M4 5h9M8.5 3v2"/><path d="M11 5c-.8 4-3.2 7.2-7 9"/><path d="M6 9c1.3 2.5 3.3 4.2 5.5 5"/><path d="m13 20 3.5-8 3.5 8"/><path d="M14.3 17h4.4"/>',
      fridge: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M6 10h12"/><path d="M9 6.5V8M9 13v3"/>',
      nutrition: '<path d="M12 7.5c-1.6-1.6-4.6-1.6-6 .8-2 3.4 0 8.6 3 10.6 1 .7 2 .7 3 0 1 .7 2 .7 3 0 3-2 5-7.2 3-10.6-1.4-2.4-4.4-2.4-6-.8Z"/><path d="M12 7.5c0-2 1-3.5 3-4.5"/>',
      pot: '<path d="M4 10.5h16v5.5a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4Z"/><path d="M2 10.5h20"/><path d="M9.5 7c0-1.5 1-2 1-3.5M14.5 7c0-1.5 1-2 1-3.5"/>',
      monitor: '<rect x="3" y="4" width="18" height="12" rx="2.5"/><path d="M8 20h8M12 16v4"/>',
      camera: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.2l1.3-2h6l1.3 2h1.2A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5Z"/><circle cx="12" cy="12.5" r="3.2"/>',
      thumbsUp: '<path d="M7 11v9"/><path d="M3.5 11H7l3.5-7.5a2 2 0 0 1 2.5 1.6V9h4.6a2 2 0 0 1 2 2.3l-1 6a2 2 0 0 1-2 1.7H7"/>',
      salad: '<path d="M3 12.5h18a9 9 0 0 1-18 0Z"/><path d="M7 12.5c0-3 2-5 5-5s5 2 5 5"/><path d="M12 7.5c0-2 1.5-3.5 3.5-3.5"/>',
      coins: '<ellipse cx="9" cy="7" rx="6" ry="2.5"/><path d="M3 7v4c0 1.4 2.7 2.5 6 2.5s6-1.1 6-2.5V7"/><path d="M3 11v4c0 1.4 2.7 2.5 6 2.5 1 0 2-.1 2.8-.3"/><path d="M14 13.5c2.4.4 4 1.4 4 2.5 0 1.4-2.7 2.5-6 2.5"/>',

      // Glyph bổ sung (vòng 3): đích/mục tiêu, vẫy tay, mưa, nhiệt kế, xúc xắc, làm mới, xe máy, loa, tạm dừng, đồng hồ cát,
      // bút, thùng rác, liên kết, chìa khóa, bảng kẹp, sách, cúp, giỏ hàng, cửa, nhãn, ống nghiệm, em bé, cá, bánh mì, trứng, điện thoại di động, mắt, bánh răng, ghim
      target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
      wave: '<path d="M7.5 11.5 5.3 9.3a1.6 1.6 0 0 0-2.3 2.3l5.6 5.6a6 6 0 0 0 8.5 0l2.6-2.6a1.6 1.6 0 0 0-2.3-2.3"/><path d="m9.5 13.5-4.6-4.6a1.6 1.6 0 0 1 2.3-2.3l4.6 4.6"/><path d="m12.4 10.6-3.6-3.6a1.6 1.6 0 0 1 2.3-2.3l4.6 4.6"/><path d="m15.2 9.4-2.1-2.1a1.6 1.6 0 0 1 2.3-2.3l3.8 3.8c.9.9 1.3 2 1.3 3.2"/>',
      cloudRain: '<path d="M7 15a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17.5 15H7Z"/><path d="M8.5 18v2M12 18v3M15.5 18v2"/>',
      thermometer: '<path d="M10 14.2V5a2 2 0 1 1 4 0v9.2a3.5 3.5 0 1 1-4 0Z"/><path d="M12 10v6"/>',
      dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="8.5" cy="8.5" r="1" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1" fill="currentColor"/>',
      refresh: '<path d="M20 11a8 8 0 0 0-14.5-4.2L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.5 4.2l1.5-1.7"/><path d="M20 20v-4.5h-4.5"/>',
      scooter: '<circle cx="6" cy="17" r="2.5"/><circle cx="18" cy="17" r="2.5"/><path d="M8.5 17h4l2.5-7h3"/><path d="M13.5 6.5h2.5l2 10.5"/><path d="M3 12.5h6.5"/>',
      speaker: '<path d="M4 10v4h3.5L12 18V6L7.5 10H4Z"/><path d="M15.5 9.5a3.5 3.5 0 0 1 0 5"/><path d="M18 7a7 7 0 0 1 0 10"/>',
      pause: '<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>',
      hourglass: '<path d="M7 3h10M7 21h10"/><path d="M8 3v3.5c0 2 1.6 3.3 4 5.5-2.4 2.2-4 3.5-4 5.5V21M16 3v3.5c0 2-1.6 3.3-4 5.5 2.4 2.2 4 3.5 4 5.5V21"/>',
      pencil: '<path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3Z"/><path d="m13.5 7.5 3 3"/>',
      trash: '<path d="M4 7h16M9.5 7V4.5h5V7"/><path d="M6.5 7l1 13h9l1-13"/><path d="M10 11v6M14 11v6"/>',
      link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.2 1.2"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.2-1.2"/>',
      key: '<circle cx="8" cy="14" r="4.5"/><path d="m11.5 10.5 8-8M16 6l2.5 2.5M13.5 8.5 16 11"/>',
      clipboard: '<rect x="6" y="5" width="12" height="16" rx="2"/><path d="M9.5 5V3.5h5V5"/><path d="M9 11h6M9 15h4"/>',
      book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5V5.5Z"/><path d="M4 18.5A2.5 2.5 0 0 1 6.5 16H20"/>',
      trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0V4Z"/><path d="M8 6H5.5a2.5 2.5 0 0 0 2.6 3M16 6h2.5a2.5 2.5 0 0 1-2.6 3"/><path d="M12 13v3.5M8.5 20h7M10 16.5h4"/>',
      cart: '<path d="M3 4h2.5l2 11h10l2-7.5H7"/><circle cx="9" cy="19" r="1.5"/><circle cx="16.5" cy="19" r="1.5"/>',
      door: '<path d="M5 21V4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5V21"/><path d="M3 21h18"/><circle cx="14.5" cy="12.5" r="1" fill="currentColor"/>',
      tag: '<path d="M3.5 12.5V4.5a1 1 0 0 1 1-1h8l8 8-9 9-8-8Z"/><circle cx="8" cy="8" r="1.3" fill="currentColor"/>',
      flask: '<path d="M9.5 3h5M10.5 3v6l-5.5 9.5a1.5 1.5 0 0 0 1.3 2.3h11.4a1.5 1.5 0 0 0 1.3-2.3L13.5 9V3"/><path d="M7.5 15.5h9"/>',
      baby: '<circle cx="12" cy="13" r="7.5"/><path d="M12 5.5c0-1.8 1-2.5 2.2-2.5"/><circle cx="9.5" cy="12.5" r=".9" fill="currentColor"/><circle cx="14.5" cy="12.5" r=".9" fill="currentColor"/><path d="M9.8 16a3 3 0 0 0 4.4 0"/>',
      fish: '<path d="M3.5 12c2.5-4 6-6 9.5-6s6.5 2.5 8 6c-1.5 3.5-4.5 6-8 6s-7-2-9.5-6Z"/><path d="M3.5 12 7 8.5M3.5 12 7 15.5"/><circle cx="15.5" cy="10.5" r="1" fill="currentColor"/>',
      bread: '<path d="M4 10.5a3.5 3.5 0 0 1 3.5-3.5h9a3.5 3.5 0 0 1 1.5 6.7V19H6v-5.3A3.5 3.5 0 0 1 4 10.5Z"/><path d="M9 7v12M13 7v12"/>',
      egg: '<path d="M12 3c3.5 0 7 5.5 7 10.5a7 7 0 0 1-14 0C5 8.5 8.5 3 12 3Z"/>',
      mobile: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
      eye: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6Z"/><circle cx="12" cy="12" r="2.5"/>',
      gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3.5v2M12 18.5v2M3.5 12h2M18.5 12h2M6 6l1.4 1.4M16.6 16.6 18 18M6 18l1.4-1.4M16.6 7.4 18 6"/>',
      pinTack: '<path d="M9 3.5h6l-.8 6 2.8 2.5v1.5H7V12l2.8-2.5-.8-6Z"/><path d="M12 13.5V21"/>',
      bank: '<path d="M3.5 9.5 12 4l8.5 5.5H3.5Z"/><path d="M5.5 9.5V17M10 9.5V17M14 9.5V17M18.5 9.5V17"/><path d="M3.5 20h17"/>',
      ticket: '<path d="M4 8.5a2.5 2.5 0 0 0 0 5V17h16v-3.5a2.5 2.5 0 0 1 0-5V5H4v3.5Z"/><path d="M13 5v12" stroke-dasharray="2 2"/>',
      building: '<rect x="5" y="3.5" width="14" height="17" rx="1.5"/><path d="M9 7.5h2M13 7.5h2M9 11h2M13 11h2M9 14.5h2M13 14.5h2M10.5 20.5V17h3v3.5"/>',
      celebrate: '<path d="m4 20 4.5-12 7.5 7.5L4 20Z"/><path d="m8.5 8 .5-2.5M13 5.5 15 4M16.5 10.5l2.5-.5M14 7.5l2.5-2.5"/>',
      shieldCheck: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m8.5 12 2.3 2.3L15.5 9.5"/>',
      heartHand: '<path d="M11.5 12.5 8.9 9.9a2.1 2.1 0 0 1 3-3l.6.6.6-.6a2.1 2.1 0 0 1 3 3l-2.6 2.6"/><path d="M3 14h3l3 1.5h5a1.5 1.5 0 0 1 0 3H9"/><path d="M3 20h3l4 1 7.5-2.3a1.5 1.5 0 0 0-.8-2.9"/>',
      run: '<circle cx="14" cy="4.5" r="1.5"/><path d="m6 20 3.5-6 3 2-1 5"/><path d="m9.5 14 1.5-5.5 3.5 1 2 3.5h3"/><path d="M11 8.5 7.5 10 6 13"/>',
      recycle: '<path d="m7 16.5-2.8.2 1.4-2.5"/><path d="M4.2 16.7 8 10l2.2 3.8"/><path d="m17 16.5 2.8.2-1.4-2.5"/><path d="M19.8 16.7 16 10l-2.2 3.8"/><path d="M8.5 20h7l-1.5-2.5"/><path d="M12 4.5 9.5 8.8"/>',
      list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4.5" cy="6" r=".9" fill="currentColor"/><circle cx="4.5" cy="12" r=".9" fill="currentColor"/><circle cx="4.5" cy="18" r=".9" fill="currentColor"/>',
      upload: '<path d="M12 16V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
      antenna: '<circle cx="12" cy="12" r="2"/><path d="M8.5 15.5a5 5 0 0 1 0-7M15.5 8.5a5 5 0 0 1 0 7"/><path d="M5.6 18.4a9 9 0 0 1 0-12.8M18.4 5.6a9 9 0 0 1 0 12.8"/>',
      save: '<path d="M5 3.5h11l3 3V20.5H5V3.5Z"/><path d="M8 3.5V9h7V3.5"/><rect x="8" y="14" width="8" height="6.5"/>',
      share: '<path d="M8 12v7h8v-7"/><path d="M12 15V3.5M8 7.5 12 3.5l4 4"/>',
      lotus: '<path d="M12 20c-4 0-8-3-8-7 2 0 3.5.6 4.8 1.6C9 11 10.2 7.5 12 5c1.8 2.5 3 6 3.2 9.6C16.5 13.6 18 13 20 13c0 4-4 7-8 7Z"/><path d="M12 20V11"/>',
      stethoscope: '<path d="M6 3.5v6a4 4 0 0 0 8 0v-6"/><path d="M10 13.5v2a4 4 0 0 0 8 0v-2"/><circle cx="18" cy="12" r="1.7"/>',
      apple: '<path d="M12 7.5c-1.5-1.5-4.5-1.5-6 1S4.5 15 7 18s4 2 5 2 2.5 1 5-2 2.5-7 1-9.5-4.5-2.5-6-1Z"/><path d="M12 7.5c0-2 1-3.5 3-4"/>',
      siren: '<path d="M6 19v-6a6 6 0 0 1 12 0v6"/><path d="M4 19h16M12 3.5v1.5M5 6l1 1M19 6l-1 1"/>',
      cross: '<path d="m7 7 10 10M17 7 7 17"/>',
      undo: '<path d="M8 8H4V4"/><path d="M4.5 8.5A8 8 0 1 1 6 16.5"/>',
      circle: '<circle cx="12" cy="12" r="7"/>',
      dot: '<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none"/>',
      palette: '<path d="M12 3a9 9 0 1 0 0 18c1.3 0 2-.9 2-2 0-.6-.3-1-.6-1.4-.3-.4-.6-.8-.6-1.4a2 2 0 0 1 2-2h2.2A4 4 0 0 0 21 10.4C20.6 6.3 16.7 3 12 3Z"/><circle cx="7.5" cy="11.5" r="1.1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1.1" fill="currentColor"/><circle cx="15.5" cy="7.5" r="1.1" fill="currentColor"/>',
      spark: '<path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2"/><circle cx="12" cy="12" r="3"/>'
    };
    return `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.sparkles}</svg>`;
  },

  // Token hình học của bộ icon: ô bo góc 12px nền tint, icon màu theo tone (CSS .tov-tile trong theme_moi.css).
  // tone: amber | emerald | sky | violet | rose | orange | slate
  iconTile(name, tone = 'amber', cls = 'w-11 h-11', iconCls = 'w-5 h-5') {
    return `<span class="tov-tile ${cls}" data-tone="${tone}">${this.icon(name, iconCls)}</span>`;
  },

  // Nhãn trạng thái có icon SVG cùng họ (thay emoji ✅/✓): <span class="tov-badge" data-tone>…</span>
  badge(label, tone = 'emerald', icon = 'checkCircle') {
    return `<span class="tov-badge" data-tone="${tone}">${icon ? this.icon(icon, 'w-3.5 h-3.5') : ''}<span>${label}</span></span>`;
  },


  // ---------------------------------------------------------------------------
  // Lớp glyph (vòng 3): emoji dùng làm icon trong nút / nhãn / tiêu đề trên route sản phẩm
  // được vẽ lại bằng SVG cùng họ (stroke 1.75, tone amber/emerald/sky/rose/slate). Chuỗi nguồn
  // giữ nguyên (test, polish, dữ liệu pill đọc chuỗi), chỉ DOM hiển thị đổi — consumer_mode.js
  // gọi glyphSweep sau mỗi lần render. Chữ hội thoại (bong bóng Măm) và ô nhập không bị đụng.
  // ---------------------------------------------------------------------------
  GLYPHS: {
    '📍': ['pin', 'amber'], '📌': ['pinTack', 'amber'], '🗺️': ['map', 'amber'], '🧭': ['compass', 'amber'],
    '✨': ['sparkles', 'amber'], '⭐': ['star', 'amber'], '🌟': ['star', 'amber'], '🏆': ['trophy', 'amber'], '🎖️': ['trophy', 'amber'],
    '🔥': ['flame', 'amber'], '⚠️': ['alert', 'amber'], '🚨': ['siren', 'rose'], '🚫': ['ban', 'rose'], '⛔': ['ban', 'rose'], '🙅': ['ban', 'rose'],
    '🌶️': ['chili', 'rose'], '❤️': ['heart', 'rose'], '♥': ['heart', 'rose'], '🤍': ['heart', 'slate'], '🔴': ['dot', 'rose'], '🟢': ['dot', 'emerald'], '⚪': ['circle', 'slate'],
    '✅': ['checkCircle', 'emerald'], '🌿': ['leaf', 'emerald'], '🥬': ['leaf', 'emerald'], '🥦': ['leaf', 'emerald'], '🥗': ['salad', 'emerald'], '♻️': ['recycle', 'emerald'], '🪷': ['lotus', 'emerald'], '🍎': ['apple', 'emerald'],
    '🧊': ['fridge', 'sky'], '❄️': ['fridge', 'sky'], '🌧️': ['cloudRain', 'sky'], '🌤️': ['sun', 'amber'], '☀️': ['sun', 'amber'], '🌙': ['moon', 'sky'], '🌡️': ['thermometer', 'amber'], '💬': ['send', 'sky'],
    '🍜': ['bowl', 'amber'], '🍲': ['pot', 'amber'], '🥣': ['bowl', 'amber'], '🍛': ['bowl', 'amber'], '🍚': ['bowl', 'amber'], '🍳': ['pot', 'amber'], '🍽️': ['cloche', 'amber'], '🍴': ['utensils', 'amber'], '🥖': ['bread', 'amber'], '🥚': ['egg', 'amber'], '🥓': ['mealBreakfast', 'amber'], '🐟': ['fish', 'sky'],
    '📷': ['camera', 'amber'], '📸': ['camera', 'amber'], '📊': ['chart', 'amber'], '🎯': ['target', 'amber'], '🎲': ['dice', 'amber'], '🎉': ['celebrate', 'amber'], '💮': ['spark', 'amber'],
    '👋': ['wave', 'amber'], '👥': ['users', 'amber'], '👨‍👩‍👧': ['users', 'amber'], '👩‍🍳': ['chefHat', 'amber'], '🧑‍🍳': ['chefHat', 'amber'], '👶': ['baby', 'amber'], '👧': ['baby', 'amber'], '👤': ['user', 'amber'], '👟': ['run', 'emerald'], '👁️': ['eye', 'slate'],
    '🛵': ['scooter', 'amber'], '🏪': ['store', 'amber'], '🏢': ['building', 'slate'], '🏡': ['home', 'amber'], '🏠': ['home', 'amber'], '🏦': ['bank', 'slate'], '🚪': ['door', 'slate'],
    '⏱️': ['clock', 'slate'], '⏱': ['clock', 'slate'], '⏰': ['clock', 'slate'], '🕒': ['clock', 'slate'], '🕖': ['clock', 'slate'], '⏳': ['hourglass', 'slate'], '📅': ['calendar', 'amber'],
    '🔔': ['bell', 'amber'], '🔊': ['speaker', 'amber'], '▶': ['arrowRight', 'amber'], '⏸': ['pause', 'slate'], '🔄': ['refresh', 'slate'], '↩': ['undo', 'slate'],
    '🛡️': ['shieldCheck', 'emerald'], '🔒': ['lock', 'slate'], '🔐': ['lock', 'slate'], '🔑': ['key', 'amber'], '🔗': ['link', 'sky'], '🔍': ['search', 'slate'], '🔖': ['bookmark', 'amber'], '🏷️': ['tag', 'amber'], '🎟️': ['ticket', 'amber'],
    '📞': ['phone', 'emerald'], '📱': ['mobile', 'slate'], '📲': ['mobile', 'slate'], '💻': ['monitor', 'slate'], '📡': ['antenna', 'sky'], '📤': ['share', 'sky'], '💾': ['save', 'slate'], '🗑': ['trash', 'rose'], '🗑️': ['trash', 'rose'], '✏️': ['pencil', 'slate'], '✍️': ['pencil', 'slate'], '✎': ['pencil', 'slate'],
    '📋': ['clipboard', 'slate'], '📖': ['book', 'amber'], '🗳️': ['clipboard', 'slate'], '📣': ['megaphone', 'amber'], '🧪': ['flask', 'sky'], '🩺': ['stethoscope', 'rose'],
    '💰': ['wallet', 'amber'], '🎨': ['palette', 'amber'], '💸': ['coins', 'amber'], '🛒': ['cart', 'amber'], '⚙️': ['gear', 'slate'], '🦐': ['fish', 'rose'], '🦀': ['fish', 'rose']
  },
  glyph(emoji, cls = 'tov-glyph') {
    const g = this.GLYPHS[emoji] || this.GLYPHS[emoji.replace(/\uFE0F/g, '')];
    if (!g) return '';
    return `<span class="${cls}" data-tone="${g[1]}" data-glyph="${g[0]}" aria-hidden="true">${this.icon(g[0], 'w-full h-full')}</span>`;
  },
  // Phần tử nào được thay: nút, liên kết, tiêu đề, nhãn đậm, chip bo tròn — không phải đoạn văn hội thoại.
  _glyphHost(el) {
    if (!el || el.closest('.tov-glyph, [data-no-glyph], .whitespace-pre-wrap, textarea, input, select, option, script, style')) return false;
    if (el.isContentEditable) return false;
    if (/^(BUTTON|A|B|STRONG|H[1-6]|LABEL|SUMMARY|LEGEND|TH)$/.test(el.tagName)) return true;
    const c = el.className && typeof el.className === 'string' ? el.className : '';
    if (/(?:^|\s)(?:rounded-full|font-(?:bold|extrabold|black|semibold)|tov-badge|tov-pill)(?:\s|$)/.test(c)) return true;
    return !!el.closest('button, [role="tab"], [role="button"], nav a, .tov-badge');
  },
  glyphSweep(root) {
    if (!root || !root.querySelectorAll || typeof document === 'undefined' || !document.createTreeWalker) return 0;
    if (!this._glyphRe) {
      const keys = Object.keys(this.GLYPHS).sort((a, b) => b.length - a.length).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, (ch) => '\\' + ch));
      this._glyphRe = new RegExp('^(\\s*)(' + keys.join('|') + ')\\uFE0F?[ \\u00A0]*');
      this._glyphTail = new RegExp('[ \\u00A0]*(' + keys.join('|') + ')\\uFE0F?(\\s*)' + '\x24'); // \x24 = ký tự đô-la: tránh mẫu thay thế của String.replace khi build ghép nguồn
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const hits = [];
    let n;
    while ((n = walker.nextNode())) {
      const v = n.nodeValue;
      if (!v || v.charCodeAt(0) < 0x2000 && !/^\s/.test(v) && v.search(/[\u2000-\uFFFF]/) < 0) continue;
      if (this._glyphRe.test(v) || this._glyphTail.test(v)) hits.push(n);
    }
    let done = 0;
    for (const t of hits) {
      const p = t.parentElement;
      if (!this._glyphHost(p)) continue;
      let v = t.nodeValue;
      let m = v.match(this._glyphRe);
      if (m) {
        const html = this.glyph(m[2]);
        if (html) {
          const rest = v.slice(m[0].length);
          const tpl = document.createElement('template');
          tpl.innerHTML = html;
          const span = tpl.content.firstChild;
          if (!rest.trim()) span.classList.add('tov-glyph--solo');
          p.insertBefore(span, t);
          t.nodeValue = (m[1] ? ' ' : '') + rest;
          v = t.nodeValue; done++;
        }
      }
      m = v.match(this._glyphTail);
      if (m && m.index > 0) {
        const html = this.glyph(m[1]);
        if (html) {
          const tpl = document.createElement('template');
          tpl.innerHTML = html;
          const span = tpl.content.firstChild;
          span.classList.add('tov-glyph--tail');
          t.nodeValue = v.slice(0, m.index) + (m[2] || '');
          p.insertBefore(span, t.nextSibling);
          done++;
        }
      }
    }
    return done;
  },

  categoryRow() {
    const cats = [
      { label: 'Bữa sáng', icon: 'mealBreakfast', tone: 'amber', scr: 'M2-S01' },
      { label: 'Bữa trưa', icon: 'mealLunch', tone: 'emerald', scr: 'M3-S01' },
      { label: 'Bữa tối', icon: 'mealDinner', tone: 'violet', scr: 'M3-S04' },
      { label: 'Ăn vặt', icon: 'mealSnack', tone: 'orange', scr: 'M2-S02' },
      { label: 'Tráng miệng', icon: 'mealDessert', tone: 'rose', scr: 'M2-S03' }
    ];
    return `
      <div class="grid grid-cols-5 gap-2 text-center">
        ${cats.map(c => `
          <button onclick="goScreen('${c.scr}')" class="flex flex-col items-center gap-1.5 group">
            <div class="w-12 h-12 tov-tile flex items-center justify-center group-hover:scale-105 transition" data-tone="${c.tone}">
              ${this.icon(c.icon, 'w-5 h-5')}
            </div>
            <span class="text-[11px] font-semibold text-[#334155]">${c.label}</span>
          </button>
        `).join('')}
      </div>
    `;
  },

  mascotSVG(type = 'mam', size = 'w-20 h-20') {
    const palettes = {
      mam: { body: '#FDE047', bodyDark: '#F59E0B', screen: '#0F172A', eye: '#38BDF8', apron: '#FFFFFF' },
      miu: { body: '#FB923C', bodyDark: '#EA580C', screen: '#1E293B', eye: '#FDE047', apron: '#BAE6FD' },
      la:  { body: '#4ADE80', bodyDark: '#16A34A', screen: '#064E3B', eye: '#A7F3D0', apron: '#ECFDF5' },
      bep: { body: '#FFFBEB', bodyDark: '#F59E0B', screen: '#292524', eye: '#FB923C', apron: '#F97316' }
    };
    const p = palettes[type] || palettes.mam;
    return `
      <svg viewBox="0 0 120 130" class="${size} drop-shadow-md select-none">
        <defs>
          <radialGradient id="g-${type}" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stop-color="${p.body}"/>
            <stop offset="100%" stop-color="${p.bodyDark}"/>
          </radialGradient>
        </defs>
        <path d="M18 28 L21 34 L27 37 L21 40 L18 46 L15 40 L9 37 L15 34 Z" fill="#FACC15"/>
        <path d="M104 20 L106 24 L110 26 L106 28 L104 32 L102 28 L98 26 L102 24 Z" fill="#38BDF8"/>
        <path d="M36 36 C26 22, 46 10, 60 16 C74 10, 94 22, 84 36 Z" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
        <rect x="38" y="33" width="44" height="10" rx="4" fill="#F8FAFC" stroke="#CBD5E1" stroke-width="1.5"/>
        <rect x="28" y="42" width="64" height="62" rx="28" fill="url(#g-${type})" stroke="#FFFFFF" stroke-width="2"/>
        <rect x="36" y="50" width="48" height="30" rx="14" fill="${p.screen}"/>
        <circle cx="49" cy="63" r="4" fill="${p.eye}"/>
        <circle cx="47.5" cy="61.5" r="1.3" fill="#FFFFFF"/>
        <circle cx="71" cy="63" r="4" fill="${p.eye}"/>
        <circle cx="69.5" cy="61.5" r="1.3" fill="#FFFFFF"/>
        <path d="M54 70 Q60 75 66 70" stroke="#FFFFFF" stroke-width="2.2" fill="none" stroke-linecap="round"/>
        <path d="M40 84 H80 L76 104 H44 Z" fill="${p.apron}"/>
        <circle cx="54" cy="92" r="2" fill="#38BDF8"/>
        <circle cx="66" cy="92" r="2" fill="#F43F5E"/>
        <g transform="rotate(18 96 76)">
          <rect x="93" y="62" width="5" height="34" rx="2.5" fill="#D97706"/>
          <ellipse cx="95.5" cy="56" rx="7" ry="9" fill="#F59E0B"/>
        </g>
        <ellipse cx="48" cy="108" rx="9" ry="5" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.5"/>
        <ellipse cx="72" cy="108" rx="9" ry="5" fill="#FFFFFF" stroke="#CBD5E1" stroke-width="1.5"/>
      </svg>
    `;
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
    return `<span class="px-2.5 py-0.5 rounded-full text-[10px] font-bold inline-flex items-center gap-1 ${styles[variant] || styles.yellow}">${label}</span>`;
  },

  // Custom Vector Bar Chart for Admin & Merchant Dashboards
  barChart(bars = [45, 68, 52, 84, 76, 95, 88], labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'], color = '#FBBF24', highlightIdx = 5) {
    return `
      <div class="pt-3 pb-1">
        <div class="grid grid-cols-7 gap-2 items-end h-32 px-2">
          ${bars.map((val, i) => `
            <div class="flex flex-col items-center gap-1.5 h-full justify-end group">
              <span class="text-[9px] font-extrabold ${i === highlightIdx ? 'text-[#0F172A] bg-[#FEF3C7] px-1.5 py-0.2 rounded' : 'text-[#64748B] opacity-0 group-hover:opacity-100'}">${val}%</span>
              <div class="w-full max-w-[28px] rounded-t-xl transition-all duration-300" style="height:${val}%; background:${i === highlightIdx ? '#18181B' : color}"></div>
              <span class="text-[10px] font-bold text-[#64748B]">${labels[i] || ''}</span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  },

  // Custom Vector Smooth Line Chart for ROAS / Impressions / Latency
  lineChart(title = 'Xu hướng 7 ngày', valueLabel = '+24.8%', stroke = '#22C55E') {
    return `
      <div class="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] space-y-2">
        <div class="flex justify-between items-center text-xs">
          <span class="font-extrabold text-[#0F172A]">${title}</span>
          <span class="px-2 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-extrabold">${valueLabel}</span>
        </div>
        <svg viewBox="0 0 320 90" class="w-full h-24 overflow-visible">
          <defs>
            <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="${stroke}" stop-opacity="0.28"/>
              <stop offset="100%" stop-color="${stroke}" stop-opacity="0.0"/>
            </linearGradient>
          </defs>
          <line x1="0" y1="20" x2="320" y2="20" stroke="#E2E8F0" stroke-dasharray="3 3"/>
          <line x1="0" y1="50" x2="320" y2="50" stroke="#E2E8F0" stroke-dasharray="3 3"/>
          <line x1="0" y1="80" x2="320" y2="80" stroke="#E2E8F0"/>
          <path d="M0,72 Q45,62 80,54 T160,38 T240,24 T320,12 L320,85 L0,85 Z" fill="url(#lineGrad)"/>
          <path d="M0,72 Q45,62 80,54 T160,38 T240,24 T320,12" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round"/>
          <circle cx="80" cy="54" r="4" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5"/>
          <circle cx="160" cy="38" r="4" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5"/>
          <circle cx="240" cy="24" r="4" fill="#FFFFFF" stroke="${stroke}" stroke-width="2.5"/>
          <circle cx="320" cy="12" r="5" fill="${stroke}" stroke="#FFFFFF" stroke-width="2"/>
        </svg>
      </div>
    `;
  },

  // Custom Vector Donut Chart for Category / Conversion Split
  donutChart(centerTop = 'Tổng', centerBig = '10.8k', items = [
    { label: 'Chỉ đường Maps', pct: '42%', color: '#FBBF24' },
    { label: 'GrabFood', pct: '23%', color: '#22C55E' },
    { label: 'ShopeeFood', pct: '18%', color: '#F97316' },
    { label: 'Xanh SM / Gọi', pct: '17%', color: '#3B82F6' }
  ]) {
    return `
      <div class="flex items-center gap-4 p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
        <div class="relative w-24 h-24 shrink-0">
          <svg viewBox="0 0 36 36" class="w-full h-full -rotate-90">
            <circle cx="18" cy="18" r="14" fill="none" stroke="#E2E8F0" stroke-width="4.5"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#FBBF24" stroke-width="4.5" stroke-dasharray="38 62" stroke-dashoffset="0"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#22C55E" stroke-width="4.5" stroke-dasharray="24 76" stroke-dashoffset="-38"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#F97316" stroke-width="4.5" stroke-dasharray="19 81" stroke-dashoffset="-62"/>
            <circle cx="18" cy="18" r="14" fill="none" stroke="#3B82F6" stroke-width="4.5" stroke-dasharray="19 81" stroke-dashoffset="-81"/>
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

  // Mobile Top Header Bar in AI Chef Benchmark Style
  mobileHeader(title, subtitle, backScreen = 'M3-S01', rightBadge = '') {
    return `
      <div class="flex items-center justify-between pb-1">
        <button onclick="goScreen('${backScreen}')" aria-label="Quay lại" class="w-9 h-9 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#0F172A] shadow-sm hover:bg-[#F1F5F9]">
          ${this.icon('arrowLeft', 'w-4 h-4')}
        </button>
        <div class="text-center">
          <div class="font-extrabold text-sm text-[#0F172A] flex items-center justify-center gap-1">
            <span class="text-[#F59E0B]">${this.icon('sparkles', 'w-3.5 h-3.5')}</span>
            <span>${title}</span>
          </div>
          <div class="text-[10px] text-[#64748B]">${subtitle}</div>
        </div>
        <div>
          ${rightBadge || `<button onclick="goScreen('M3-S04')" aria-label="Hỏi Măm" class="w-9 h-9 rounded-full bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shadow-sm">${this.icon('chefHat', 'w-4 h-4')}</button>`}
        </div>
      </div>
    `;
  },

  // Mascot Speech Banner (AI Chef Screen 3 Style)
  mascotTip(mascotType, title, message, bubbleBg = 'bg-[#EFF6FF] border-[#DBEAFE]') {
    return `
      <div class="flex items-center gap-2">
        <div class="shrink-0 -ml-1">${this.mascotSVG(mascotType, 'w-16 h-20')}</div>
        <div class="flex-1 ${bubbleBg} border rounded-2xl rounded-bl-sm p-3 text-[11px] text-[#0F172A] leading-relaxed shadow-sm">
          <div class="font-extrabold text-xs mb-0.5">${title}</div>
          <div class="text-[#334155]">${message}</div>
        </div>
      </div>
    `;
  },

  // ===========================================================================
  // MERCHANT PORTAL MANAGEMENT SHELL (M6 & M7 — REZTRO + AI CHEF POLISH)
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
      <div class="bg-[#F8FAFC] text-[#0F172A] rounded-3xl border border-[#E2E8F0] shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px] text-xs">
        <!-- Left Sidebar -->
        <aside class="lg:col-span-3 bg-[#18181B] text-white p-4 flex flex-col justify-between">
          <div class="space-y-4">
            <!-- Brand Header -->
            <div class="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <div class="w-9 h-9 rounded-xl bg-[#FBBF24] text-[#0F172A] flex items-center justify-center font-extrabold shadow">
                ${this.icon('chefHat', 'w-5 h-5')}
              </div>
              <div>
                <div class="font-extrabold text-sm leading-none">Cổng Quán</div>
                <div class="text-[10px] text-[#4ADE80] font-semibold mt-1">● Phở Phát Tài (Đã xác minh)</div>
              </div>
            </div>

            <!-- Navigation Menu -->
            <nav class="space-y-1">
              ${navItems.map(item => {
                const isAct = item.id === activeId;
                return `
                  <button onclick="goScreen('${item.id}')" class="w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition ${isAct ? 'bg-[#FBBF24] text-[#0F172A] font-extrabold shadow' : 'text-gray-300 hover:bg-white/10 font-medium'}">
                    <span class="flex items-center gap-2 truncate">
                      ${this.icon(item.icon, 'w-4 h-4 shrink-0')}
                      <span class="truncate">${item.label}</span>
                    </span>
                    ${item.badge ? `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold ${isAct ? 'bg-[#18181B] text-[#FBBF24]' : 'bg-[#22C55E] text-white'}">${item.badge}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </nav>
          </div>

          <!-- Mascot Măm Helper Box in Sidebar -->
          <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-2.5 mt-4">
            <div class="shrink-0">${this.mascotSVG('bep', 'w-12 h-14')}</div>
            <div class="text-[10px] text-gray-300 leading-snug">
              <b class="text-[#FBBF24] block">Bếp AI Hỗ trợ Quán</b>
              Dán chữ trên bảng giá để AI tách món & giá, món chưa chắc sẽ chờ duyệt.
            </div>
          </div>
        </aside>

        <!-- Main Workspace (9 cols) -->
        <div class="lg:col-span-9 p-5 space-y-5 bg-[#F8FAFC]">
          <!-- Top Bar -->
          <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[10px] font-bold">✨ ${activeId}</span>
                <h3 class="text-base font-extrabold text-[#0F172A]">${pageTitle}</h3>
              </div>
              <p class="text-[11px] text-[#64748B] mt-0.5">${pageSubtitle}</p>
            </div>
            <div class="flex items-center gap-2">
              <label class="px-3 py-1.5 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center gap-1.5 text-[11px] text-[#64748B]">
                ${this.icon('search', 'w-3.5 h-3.5')}
                <input type="search" data-merchant-search aria-label="Tìm trong trang" placeholder="Tìm món, chi nhánh, chiến dịch..." oninput="window.MERCHANT_SEARCH&&window.MERCHANT_SEARCH(this)" class="bg-transparent outline-none min-w-0 w-40 text-[11px] text-[#0F172A] placeholder:text-[#64748B]"/>
              </label>
              <button onclick="goScreen('M6-S06')" class="px-3.5 py-2 rounded-full bg-[#FBBF24] hover:bg-[#F59E0B] text-[#0F172A] font-extrabold text-[11px] flex items-center gap-1 shadow-sm">
                ${this.icon('scan', 'w-3.5 h-3.5')}
                <span>Quét Menu OCR</span>
              </button>
            </div>
          </div>

          <!-- KPI Row -->
          ${kpis && kpis.length ? `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              ${kpis.map(k => `
                <div class="bg-white p-3.5 rounded-2xl border border-[#E2E8F0] shadow-sm flex items-center gap-3">
                  <div class="w-10 h-10 rounded-2xl ${k.bg || 'bg-[#FEF3C7] text-[#F59E0B]'} flex items-center justify-center shrink-0">
                    ${this.icon(k.icon || 'sparkles', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <div class="text-[10px] text-[#64748B] truncate">${k.label}</div>
                    <div class="text-base font-extrabold text-[#0F172A] flex items-baseline gap-1.5">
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
  // ADMIN CMS & ANALYTICS MANAGEMENT SHELL (M9, M10, M17 — TUNIE + AI CHEF POLISH)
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
      <div class="bg-[#F8FAFC] text-[#0F172A] rounded-3xl border border-[#E2E8F0] shadow-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 min-h-[620px] text-xs">
        <!-- Left Sidebar -->
        <aside class="lg:col-span-3 bg-[#0F172A] text-white p-4 flex flex-col justify-between">
          <div class="space-y-4">
            <div class="flex items-center gap-2.5 pb-3 border-b border-white/10">
              <div class="w-9 h-9 rounded-xl bg-[#22C55E] text-white flex items-center justify-center font-extrabold shadow">
                ${this.icon('shield', 'w-5 h-5')}
              </div>
              <div>
                <div class="font-extrabold text-sm leading-none">Admin CMS & Ops</div>
                <div class="text-[10px] text-[#FBBF24] font-semibold mt-1">● Taste of Vietnam Core</div>
              </div>
            </div>

            <nav class="space-y-1 max-h-[420px] overflow-y-auto no-scrollbar">
              ${navItems.map(item => {
                const isAct = item.id === activeId;
                return `
                  <button onclick="goScreen('${item.id}')" class="w-full px-3 py-2 rounded-xl flex items-center justify-between text-left transition ${isAct ? 'bg-[#FBBF24] text-[#0F172A] font-extrabold shadow' : 'text-slate-300 hover:bg-white/10 font-medium'}">
                    <span class="flex items-center gap-2 truncate">
                      ${this.icon(item.icon, 'w-4 h-4 shrink-0')}
                      <span class="truncate">${item.label}</span>
                    </span>
                    ${item.badge ? `<span class="px-1.5 py-0.2 rounded-full text-[9px] font-extrabold ${isAct ? 'bg-[#0F172A] text-[#FBBF24]' : 'bg-[#EF4444] text-white'}">${item.badge}</span>` : ''}
                  </button>
                `;
              }).join('')}
            </nav>
          </div>

          <div class="p-3 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-2.5 mt-4">
            <div class="shrink-0">${this.mascotSVG('la', 'w-12 h-14')}</div>
            <div class="text-[10px] text-slate-300 leading-snug">
              <b class="text-[#4ADE80] block">Lá Safety Guard</b>
              0.00% vi phạm dị ứng cứng trên toàn bộ 48.200 phiên gợi ý!
            </div>
          </div>
        </aside>

        <!-- Main Admin Workspace (9 cols) -->
        <div class="lg:col-span-9 p-5 space-y-5 bg-[#F8FAFC]">
          <!-- Top Header -->
          <div class="bg-white p-4 rounded-2xl border border-[#E2E8F0] shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="px-2.5 py-0.5 rounded-full bg-[#FEF3C7] text-[#B45309] text-[10px] font-bold">🛡️ ${activeId}</span>
                <h3 class="text-base font-extrabold text-[#0F172A]">${pageTitle}</h3>
              </div>
              <p class="text-[11px] text-[#64748B] mt-0.5">${pageSubtitle}</p>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-3 py-1.5 rounded-full bg-[#DCFCE7] text-[#15803D] text-[11px] font-extrabold">● LiteLLM p95: 1.12s</span>
              <button onclick="goScreen('M9-S05')" class="px-3.5 py-2 rounded-full bg-[#18181B] text-white font-extrabold text-[11px] flex items-center gap-1">
                ${this.icon('sparkles', 'w-3.5 h-3.5 text-[#FBBF24]')}
                <span>Hàng đợi Duyệt AI</span>
              </button>
            </div>
          </div>

          <!-- KPI Row -->
          ${kpis && kpis.length ? `
            <div class="grid grid-cols-2 md:grid-cols-4 gap-3.5">
              ${kpis.map(k => `
                <div class="bg-white p-3.5 rounded-2xl border border-[#E2E8F0] shadow-sm flex items-center gap-3">
                  <div class="w-10 h-10 rounded-2xl ${k.bg || 'bg-[#DCFCE7] text-[#16A34A]'} flex items-center justify-center shrink-0">
                    ${this.icon(k.icon || 'chart', 'w-5 h-5')}
                  </div>
                  <div class="min-w-0">
                    <div class="text-[10px] text-[#64748B] truncate">${k.label}</div>
                    <div class="text-base font-extrabold text-[#0F172A] flex items-baseline gap-1.5">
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
