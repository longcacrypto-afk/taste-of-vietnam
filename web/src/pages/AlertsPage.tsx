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
  read?: boolean;
  is_read?: boolean;
  read_at?: string | null;
  created_at?: string;
  dish_id?: string;
}

export function AlertsPage({ onNavigate }: AlertsPageProps) {
  const [notifs, setNotifs] = useState<NotifItem[]>([]);
  const [lunch, setLunch] = useState('10:30');
  const [dinner, setDinner] = useState('17:00');
  const [prefs, setPrefs] = useState({
    meal_suggestions: true,
    lunch_enabled: true,
    dinner_enabled: true,
    weather_aware: true,
    lunar_vegan_reminder: false,
  });
  const [notice, setNotice] = useState<string | null>(null);

  const loadAlerts = async () => {
    try {
      const [nRes, sRes] = await Promise.all([
        apiGet<{ items?: NotifItem[]; notifications?: NotifItem[] }>('/notifications').catch(
          (): { items?: NotifItem[]; notifications?: NotifItem[] } => ({ items: [] })
        ),
        apiGet<{
          lunch?: string;
          dinner?: string;
          meal_suggestions?: boolean;
          lunch_enabled?: boolean;
          dinner_enabled?: boolean;
          weather_aware?: boolean;
          lunar_vegan_reminder?: boolean;
          meal_reminders?: { lunch?: string; dinner?: string };
        }>('/me/notification-settings').catch(() => ({})),
      ]);
      const list = nRes.items || nRes.notifications || [];
      setNotifs(list);
      const s = sRes as Record<string, unknown>;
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
    setNotifs((prev) => prev.map((n) => ({ ...n, read: true, is_read: true, read_at: new Date().toISOString() })));
    try {
      await apiPost('/notifications/read-all', {});
    } catch {
      // ignore
    }
  };

  const markOneRead = async (id: string) => {
    setNotifs((prev) => prev.map((n) => (n.id === id ? { ...n, read: true, is_read: true, read_at: new Date().toISOString() } : n)));
    try {
      await apiPost(`/notifications/${encodeURIComponent(id)}/read`, {});
    } catch {
      // ignore
    }
  };

  const togglePref = async (k: keyof typeof prefs) => {
    const next = { ...prefs, [k]: !prefs[k] };
    setPrefs(next);
    try {
      await apiPut('/me/notification-settings', { ...next, lunch, dinner });
      setNotice('Đã lưu tùy chỉnh thông báo (Push Sandbox).');
    } catch (err) {
      setNotice((err as Error).message || 'Không lưu được tùy chỉnh lúc này.');
    }
  };

  const sendTestAlert = async () => {
    try {
      await apiPost('/notifications/test', { slot: 'lunch' });
      setNotice('Đã gửi 1 thông báo gợi ý thử nghiệm vào danh sách (Sandbox).');
      await loadAlerts();
    } catch (err) {
      setNotice((err as Error).message || 'Không thể gửi thông báo thử nghiệm lúc này.');
    }
  };

  const unreadCount = notifs.filter((n) => !(n.read || n.is_read || n.read_at)).length;

  const saveSchedule = async () => {
    try {
      await apiPut('/me/meal-schedule', { lunch, dinner, max_per_day: 2 });
      setNotice(`Đã lưu lịch nhắc bữa ăn: Trưa ${lunch} · Tối ${dinner} (Thông báo đẩy chế độ Sandbox).`);
    } catch {
      setNotice('Đã lưu lịch nhắc tạm thời trên thiết bị (Sandbox).');
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-5 pt-5 pb-10 lg:px-[64px] lg:pt-[32px] lg:pb-[64px]">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[var(--tov-border-hairline)]">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--tov-brand-primary)]">
            THÔNG BÁO & LỊCH NHẮC BỮA ĂN · SANDBOX
          </div>
          <h1 className="font-editorial font-semibold text-[30px] leading-[36px] lg:text-[38px] lg:leading-[44px] text-[var(--tov-text-primary)] mt-1 flex items-center gap-3">
            <span>Trung tâm Thông báo</span>
            {unreadCount > 0 && (
              <span className="px-2.5 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[13px] font-bold">
                {unreadCount} chưa đọc
              </span>
            )}
          </h1>
          <p className="text-[14px] text-[var(--tov-text-muted)] mt-1">
            Chỉ gửi tối đa 2 nhắc bữa hữu ích mỗi ngày — tôn trọng thời gian của bạn, không gửi spam.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={sendTestAlert}
            className="px-4 py-2.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-semibold cursor-pointer"
          >
            + Gửi nhắc thử (Sandbox)
          </button>
          <button
            type="button"
            onClick={markAllRead}
            className="px-4 py-2.5 rounded-full border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-surface)] text-[13px] font-semibold text-[var(--tov-text-primary)] hover:border-[var(--tov-brand-primary)] cursor-pointer"
          >
            Đánh dấu tất cả đã đọc
          </button>
        </div>
      </div>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-6 lg:gap-[32px] items-start">
        {/* Left Notification Feed */}
        <section className="space-y-3">
          {notifs.length === 0 ? (
            <div className="p-8 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center space-y-2">
              <div className="font-editorial text-[20px] text-[var(--tov-text-primary)]">
                Chưa có thông báo nào
              </div>
              <p className="text-[13px] text-[var(--tov-text-muted)]">
                Bạn sẽ nhận tối đa 2 gợi ý bữa ăn mỗi ngày đúng giờ đã cài đặt, hoặc bấm "+ Gửi nhắc thử (Sandbox)" ở trên để kiểm tra.
              </p>
            </div>
          ) : (
            notifs.map((n) => {
            const unread = !(n.read || n.is_read || n.read_at);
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
                  <div>
                    <div className="flex items-center gap-2">
                      {unread && <span className="w-2 h-2 rounded-full bg-[var(--tov-brand-primary)]" />}
                      <h3 className="font-semibold text-[15px] text-[var(--tov-text-primary)]">
                        {n.title || 'Thông báo từ Măm AI'}
                      </h3>
                    </div>
                    <p className="text-[13.5px] text-[var(--tov-text-secondary)] mt-1.5 leading-relaxed">
                      {n.body || n.message}
                    </p>
                  </div>
                  {n.dish_id && (
                    <button
                      type="button"
                      onClick={() => onNavigate('dish', { dishId: n.dish_id })}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold shrink-0 cursor-pointer"
                    >
                      Xem món
                    </button>
                  )}
                </div>
              </div>
            );
          })
          )}
        </section>

        {/* Right Meal Reminder Schedule & Notification Preferences */}
        <aside className="space-y-5">
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
              LỊCH NHẮC HẰNG NGÀY
            </div>
            <h2 className="font-editorial font-semibold text-[22px] text-[var(--tov-text-primary)] mt-0.5">
              Giờ nhắc bữa trưa & tối
            </h2>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <label className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] block">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Bữa trưa</span>
                <input
                  type="time"
                  value={lunch}
                  onChange={(e) => setLunch(e.target.value)}
                  className="mt-1 w-full bg-transparent text-[18px] font-semibold text-[var(--tov-text-primary)] focus:outline-none"
                />
              </label>
              <label className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] block">
                <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Bữa tối</span>
                <input
                  type="time"
                  value={dinner}
                  onChange={(e) => setDinner(e.target.value)}
                  className="mt-1 w-full bg-transparent text-[18px] font-semibold text-[var(--tov-text-primary)] focus:outline-none"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={saveSchedule}
              className="mt-4 w-full py-3 rounded-full bg-[var(--tov-brand-primary)] text-[#FFFFFF] text-[13.5px] font-semibold cursor-pointer"
            >
              Lưu lịch nhắc bữa ăn
            </button>
            {notice && <p className="mt-2.5 text-[12px] font-medium text-[var(--tov-herb)]">{notice}</p>}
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
