import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, apiPut } from '../lib/api';
import { VnIcon } from '../lib/icons';
import { RouteId } from '../components/Shell';

interface AlertsPageProps {
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}

interface NotifItem {
  id: string;
  title?: string;
  body?: string;
  message?: string;
  type?: string;
  slot?: string;
  deeplink?: string;
  status?: string;
  read?: boolean;
  is_read?: boolean;
  read_at?: string | null;
  created_at?: string;
  delivered_at?: string;
  scheduled_for?: string;
  weather_label?: string;
  is_demo?: boolean;
  dish_id?: string;
  dishes?: Array<{ dish_id?: string; id?: string; name?: string }>;
  booking?: { id?: string; place_name?: string; date?: string; time?: string };
}

export function AlertsPage({ onNavigate }: AlertsPageProps) {
  const [inbox, setInbox] = useState<NotifItem[]>([]);
  const [upcoming, setUpcoming] = useState<NotifItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [sentToday, setSentToday] = useState(0);
  const [maxPerDay, setMaxPerDay] = useState<0 | 1 | 2>(2);
  const [lunarToday, setLunarToday] = useState<{
    date_label?: string;
    is_vegetarian_day?: boolean;
    next_vegetarian_day?: { date?: string; label?: string; days_until?: number } | null;
  } | null>(null);
  const [lunch, setLunch] = useState('10:30');
  const [dinner, setDinner] = useState('17:00');
  const [prefs, setPrefs] = useState({
    meal_suggestions: true,
    lunch_enabled: true,
    dinner_enabled: true,
    weather_aware: true,
    lunar_vegan_reminder: false,
  });
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [mobileTab, setMobileTab] = useState<'inbox' | 'schedule'>('inbox');

  const loadAlerts = async () => {
    try {
      const [nRes, sRes] = await Promise.all([
        apiGet<{
          inbox?: NotifItem[];
          upcoming?: NotifItem[];
          items?: NotifItem[];
          notifications?: NotifItem[];
          unread_count?: number;
          sent_today?: number;
          max_per_day?: number;
          lunar_today?: {
            date_label?: string;
            is_vegetarian_day?: boolean;
            next_vegetarian_day?: { date?: string; label?: string; days_until?: number } | null;
          } | null;
        }>('/notifications').catch(() => ({
          inbox: [] as NotifItem[],
          upcoming: [] as NotifItem[],
          items: [] as NotifItem[],
          notifications: [] as NotifItem[],
          unread_count: 0,
          sent_today: undefined as number | undefined,
          max_per_day: undefined as number | undefined,
          lunar_today: null as { date_label?: string; is_vegetarian_day?: boolean; next_vegetarian_day?: { date?: string; label?: string; days_until?: number } | null } | null,
        })),
        apiGet<{
          lunch?: string;
          dinner?: string;
          max_per_day?: number;
          meal_suggestions?: boolean;
          lunch_enabled?: boolean;
          dinner_enabled?: boolean;
          weather_aware?: boolean;
          lunar_vegan_reminder?: boolean;
          meal_reminders?: { lunch?: string; dinner?: string; max_per_day?: number };
        }>('/me/notification-settings').catch(() => ({})),
      ]);
      const allItems = nRes.items || nRes.notifications || [];
      const inboxList = Array.isArray(nRes.inbox) ? nRes.inbox : allItems.filter((n) => n.status !== 'scheduled');
      const upcomingList = Array.isArray(nRes.upcoming) ? nRes.upcoming : allItems.filter((n) => n.status === 'scheduled');
      setInbox(inboxList);
      setUpcoming(upcomingList);
      if (typeof nRes.sent_today === 'number') setSentToday(nRes.sent_today);
      if (nRes.lunar_today) setLunarToday(nRes.lunar_today);
      setUnreadCount(
        typeof nRes.unread_count === 'number'
          ? nRes.unread_count
          : inboxList.filter((n) => !(n.read || n.is_read || n.read_at)).length
      );
      const s = sRes as Record<string, unknown>;
      const rawMax = typeof s.max_per_day === 'number'
        ? s.max_per_day
        : typeof (s.meal_reminders as { max_per_day?: number } | undefined)?.max_per_day === 'number'
          ? (s.meal_reminders as { max_per_day: number }).max_per_day
          : typeof nRes.max_per_day === 'number'
            ? nRes.max_per_day
            : null;
      if (rawMax === 0 || rawMax === 1 || rawMax === 2) setMaxPerDay(rawMax);
      if (typeof s.lunch === 'string') setLunch(s.lunch);
      else if (typeof (s.meal_reminders as { lunch?: string } | undefined)?.lunch === 'string') setLunch((s.meal_reminders as { lunch: string }).lunch);
      if (typeof s.dinner === 'string') setDinner(s.dinner);
      else if (typeof (s.meal_reminders as { dinner?: string } | undefined)?.dinner === 'string') setDinner((s.meal_reminders as { dinner: string }).dinner);
      setPrefs((prev) => ({
        meal_suggestions: typeof s.meal_suggestions === 'boolean' ? s.meal_suggestions : prev.meal_suggestions,
        lunch_enabled: typeof s.lunch_enabled === 'boolean' ? s.lunch_enabled : prev.lunch_enabled,
        dinner_enabled: typeof s.dinner_enabled === 'boolean' ? s.dinner_enabled : prev.dinner_enabled,
        weather_aware: typeof s.weather_aware === 'boolean' ? s.weather_aware : prev.weather_aware,
        lunar_vegan_reminder: typeof s.lunar_vegan_reminder === 'boolean' ? s.lunar_vegan_reminder : prev.lunar_vegan_reminder,
      }));
    } catch {
      // keep defaults
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const markAllRead = async () => {
    try {
      await apiPost('/notifications/read-all', {});
      setInbox((prev) => prev.map((n) => ({ ...n, read: true, is_read: true, read_at: new Date().toISOString() })));
      setUnreadCount(0);
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message || 'Không đánh dấu đã đọc được lúc này.' });
    }
  };

  const markOneRead = async (id: string) => {
    try {
      await apiPost(`/notifications/${encodeURIComponent(id)}/read`, {});
      setInbox((prev) => prev.map((n) => (n.id === id ? { ...n, read: true, is_read: true, read_at: new Date().toISOString() } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message || 'Không cập nhật được trạng thái thông báo.' });
    }
  };

  const togglePref = async (k: keyof typeof prefs) => {
    const prev = prefs;
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    try {
      await apiPut('/me/notification-settings', next);
      setNotice({ ok: true, text: 'Đã lưu tùy chỉnh thông báo của bạn.' });
    } catch (err) {
      setPrefs(prev);
      setNotice({ ok: false, text: (err as Error).message || 'Không lưu được tùy chỉnh lúc này.' });
    }
  };

  const sendTestAlert = async () => {
    try {
      await apiPost('/notifications/test', { slot: 'lunch' });
      setNotice({ ok: true, text: 'Đã gửi 1 thông báo gợi ý thử nghiệm vào hộp thư bên dưới.' });
      await loadAlerts();
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message || 'Không thể gửi thông báo thử nghiệm lúc này.' });
    }
  };

  const saveSchedule = async () => {
    try {
      await apiPut('/me/meal-schedule', { lunch, dinner, max_per_day: maxPerDay });
      setNotice({
        ok: true,
        text: maxPerDay === 0
          ? 'Đã tạm tắt nhắc bữa hằng ngày (0 lần/ngày).'
          : `Đã lưu lịch nhắc bữa ăn: Trưa ${lunch} · Tối ${dinner} (tối đa ${maxPerDay} lần/ngày).`,
      });
      await loadAlerts();
    } catch (err) {
      setNotice({ ok: false, text: (err as Error).message || 'Giờ nhắc không hợp lệ — kiểm tra lại giờ trưa phải trước giờ tối.' });
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 pt-3 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3 lg:gap-4 pb-4 lg:pb-6 border-b border-[var(--tov-border-hairline)]">
        <div className="hidden lg:block">
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            THÔNG BÁO & LỊCH NHẮC BỮA ĂN
          </div>
          <h1 className="font-editorial font-semibold text-[38px] leading-[44px] text-[var(--tov-text-primary)] mt-1 flex items-center gap-3">
            <span>Trung tâm Thông báo</span>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[13px] font-bold">
                {unreadCount} chưa đọc
              </span>
            )}
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Chỉ gửi tối đa 2 nhắc bữa hữu ích mỗi ngày — thông báo đẩy trình duyệt đang chạy chế độ mô phỏng Sandbox.
          </p>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px]">
            <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] font-semibold tabular-nums">
              Đã gửi hôm nay: {sentToday}/{maxPerDay} nhắc
            </span>
            {lunarToday && (
              <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold">
                🌙 {lunarToday.is_vegetarian_day
                  ? `Hôm nay là ngày ăn chay (${lunarToday.date_label || 'Mùng 1 / Rằm'})`
                  : lunarToday.next_vegetarian_day?.label
                    ? `Ngày chay tiếp theo: ${lunarToday.next_vegetarian_day.label}${typeof lunarToday.next_vegetarian_day.days_until === 'number' ? ` (còn ${lunarToday.next_vegetarian_day.days_until} ngày)` : ''}`
                    : lunarToday.date_label || 'Âm lịch Việt Nam'}
              </span>
            )}
          </div>
        </div>

        {/* Mobile Compact Status Pills */}
        <div className="lg:hidden flex flex-wrap items-center gap-1.5 text-[11.5px]">
          <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)] font-semibold tabular-nums">
            Hôm nay: {sentToday}/{maxPerDay} nhắc
          </span>
          {unreadCount > 0 && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] font-bold">
              {unreadCount} chưa đọc
            </span>
          )}
          {lunarToday && (
            <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold truncate max-w-full">
              🌙 {lunarToday.is_vegetarian_day
                ? `Hôm nay ăn chay`
                : lunarToday.next_vegetarian_day?.label
                  ? `Ngày chay: ${lunarToday.next_vegetarian_day.label}`
                  : lunarToday.date_label || 'Âm lịch'}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={sendTestAlert}
            className="px-3.5 sm:px-4 py-2.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] sm:text-[13px] font-semibold cursor-pointer text-center"
          >
            + Gửi nhắc thử
          </button>
          <button
            type="button"
            onClick={markAllRead}
            className="px-3.5 sm:px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[12.5px] sm:text-[13px] font-semibold text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] cursor-pointer text-center"
          >
            Đánh dấu đã đọc
          </button>
        </div>

        {/* Native Mobile 2-Tab Switch: Hộp thư vs Lịch nhắc */}
        <div className="lg:hidden grid grid-cols-2 p-1 rounded-full bg-[var(--tov-bg-elevated)] border border-[var(--tov-border-hairline)] w-full">
          <button
            type="button"
            onClick={() => setMobileTab('inbox')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'inbox' ? 'bg-[var(--tov-espresso)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            📬 Hộp thư ({inbox.length})
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('schedule')}
            className={`py-2 rounded-full text-[12.5px] font-semibold cursor-pointer transition-colors ${
              mobileTab === 'schedule' ? 'bg-[var(--tov-brand-primary)] text-white shadow-xs' : 'text-[var(--tov-text-secondary)]'
            }`}
          >
            ⏰ Lịch nhắc
          </button>
        </div>
      </div>

      <div className="mt-4 lg:mt-6 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-6 lg:gap-[32px] items-start">
        {/* Left Notification Feed: Inbox + Upcoming Scheduled Reminders */}
        <section className={`${mobileTab === 'inbox' ? 'block' : 'hidden lg:block'} space-y-4`}>
          {inbox.length === 0 ? (
            <div className="p-8 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-2">
              <div className="font-editorial text-[20px] text-[var(--tov-text-primary)]">
                Chưa có thông báo mới
              </div>
              <p className="text-[13px] text-[var(--tov-text-muted)]">
                Bạn sẽ nhận tối đa 2 gợi ý bữa ăn mỗi ngày đúng giờ đã cài đặt, hoặc bấm &ldquo;+ Gửi nhắc thử (Sandbox)&rdquo; ở trên để kiểm tra.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {inbox.map((n) => {
                const unread = !(n.read || n.is_read || n.read_at);
                const dishChips = Array.isArray(n.dishes) && n.dishes.length > 0
                  ? n.dishes
                  : n.dish_id
                    ? [{ dish_id: n.dish_id, name: 'Xem món' }]
                    : [];
                return (
                  <div
                    key={n.id}
                    onClick={() => unread && markOneRead(n.id)}
                    className={`p-5 rounded-[22px] border transition-colors ${
                      unread
                        ? 'bg-[var(--tov-bg-surface)] border-[var(--tov-brand-primary)]/40 cursor-pointer'
                        : 'bg-[var(--tov-bg-surface)]/70 border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {unread && <span className="w-2 h-2 rounded-full bg-[var(--tov-brand-primary)]" />}
                          <h3 className="font-semibold text-[15px] text-[var(--tov-text-primary)]">
                            {n.title || 'Thông báo từ Măm AI'}
                          </h3>
                          {n.weather_label && (
                            <span className="px-2 py-0.5 rounded-full bg-[#E0F2FE] text-[#0369A1] dark:bg-[#0284C7]/20 dark:text-[#7DD3FC] text-[10px] font-semibold">
                              ⛅ {n.weather_label}
                            </span>
                          )}
                          {n.is_demo && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px] font-semibold text-[var(--tov-text-muted)]">
                              Dữ liệu demo
                            </span>
                          )}
                          {(n.delivered_at || n.created_at) && (
                            <span className="ml-auto text-[11px] text-[var(--tov-text-muted)] tabular-nums">
                              {new Date(n.delivered_at || n.created_at || '').toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })}
                            </span>
                          )}
                        </div>
                        <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">
                          {n.body || n.message}
                        </p>
                        {dishChips.length > 0 && (
                          <div className="mt-2.5 flex flex-wrap gap-1.5">
                            {dishChips.map((d, di) => {
                              const did = d.dish_id || d.id;
                              if (!did) return null;
                              return (
                                <button
                                  key={did + di}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigate('dish', { dishId: did });
                                  }}
                                  className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                                >
                                  {d.name || 'Xem món'} →
                                </button>
                              );
                            })}
                          </div>
                        )}
                        {n.booking && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate('booking');
                            }}
                            className="mt-2.5 px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                          >
                            Xem đặt bàn {n.booking.place_name ? `· ${n.booking.place_name}` : ''} →
                          </button>
                        )}
                        {(n.slot === 'fridge' || n.deeplink === 'fridge') && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate('fridge');
                            }}
                            className="mt-2.5 px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                          >
                            🧊 Mở Tủ lạnh AI giải cứu ngay →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {upcoming.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--tov-text-muted)] px-1">
                Lịch nhắc sắp tới (Chế độ Sandbox)
              </div>
              {upcoming.map((u) => (
                <div
                  key={u.id}
                  className="p-4 rounded-[18px] bg-[var(--tov-bg-subtle)] border border-[var(--tov-border-hairline)] flex items-start justify-between gap-3"
                >
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--tov-text-primary)]">{u.title || 'Nhắc bữa sắp tới'}</div>
                    <p className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">{u.body || u.message}</p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11px] font-semibold text-[var(--tov-text-secondary)] shrink-0">
                    Đã lên lịch
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Right Meal Reminder Schedule & Notification Preferences */}
        <aside className={`${mobileTab === 'schedule' ? 'block' : 'hidden lg:block'} space-y-5`}>
          <div className="p-4 sm:p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
              LỊCH NHẮC HẰNG NGÀY
            </div>
            <h2 className="font-editorial font-semibold text-[21px] sm:text-[22px] text-[var(--tov-text-primary)] mt-0.5">
              Giờ nhắc bữa trưa & tối
            </h2>

            <div className="mt-4 grid grid-cols-1 min-[420px]:grid-cols-2 gap-3">
              <label className="p-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] block min-w-0">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Bữa trưa</span>
                <input
                  type="time"
                  value={lunch}
                  onChange={(e) => setLunch(e.target.value)}
                  className="mt-1 w-full min-w-0 bg-transparent text-[16px] sm:text-[18px] font-semibold text-[var(--tov-text-primary)] focus:outline-none"
                />
              </label>
              <label className="p-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] block min-w-0">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Bữa tối</span>
                <input
                  type="time"
                  value={dinner}
                  onChange={(e) => setDinner(e.target.value)}
                  className="mt-1 w-full min-w-0 bg-transparent text-[16px] sm:text-[18px] font-semibold text-[var(--tov-text-primary)] focus:outline-none"
                />
              </label>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Giới hạn số lần nhắc mỗi ngày</div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  [0, 'Tắt (0)'],
                  [1, '1 lần/ngày'],
                  [2, '2 lần/ngày'],
                ] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setMaxPerDay(val)}
                    className={`py-2 rounded-full text-[12px] font-semibold border cursor-pointer ${
                      maxPerDay === val
                        ? 'bg-[var(--tov-espresso)] text-white border-transparent'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={saveSchedule}
              className="mt-4 w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Lưu lịch nhắc bữa ăn
            </button>
            {notice && (
              <p className={`mt-2.5 text-[12px] font-medium ${notice.ok ? 'text-[var(--tov-herb)]' : 'text-[var(--tov-danger)]'}`}>
                {notice.text}
              </p>
            )}
          </div>

          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-text-muted)]">
              TÙY CHỈNH THÔNG BÁO
            </div>
            <div className="mt-3 divide-y divide-[var(--tov-border-hairline)]">
              {(
                [
                  ['meal_suggestions', 'Nhắc gợi ý bữa ăn (tối đa 2 lần/ngày)'],
                  ['lunch_enabled', 'Nhắc bữa trưa theo khung giờ đã chọn'],
                  ['dinner_enabled', 'Nhắc bữa tối theo khung giờ đã chọn'],
                  ['weather_aware', 'Tự điều chỉnh gợi ý theo thời tiết Biên Hòa'],
                  ['lunar_vegan_reminder', 'Nhắc ăn chay ngày mùng 1 & Rằm âm lịch'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => togglePref(k)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <span className="text-[13.5px] text-[var(--tov-text-primary)]">{lbl}</span>
                  <span
                    className={`w-11 h-6 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
                      prefs[k] ? 'bg-[var(--tov-herb)] justify-end' : 'bg-[var(--tov-border-hairline)] justify-start'
                    }`}
                  >
                    <span className="w-5 h-5 rounded-full bg-white shadow" />
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-3 text-[11.5px] text-[var(--tov-text-muted)] flex items-center gap-1.5">
              <VnIcon name="bell" className="w-3.5 h-3.5" />
              <span>Push Notification hoạt động ở chế độ mô phỏng Sandbox.</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
