import React, { useEffect, useState } from 'react';
import { apiGet, apiPost, formatVnd, REGION_LABEL } from '../lib/api';
import { dishImageUrl, handleFoodImgError } from '../lib/imageMap';
import { useAppUi } from '../lib/i18n';
import { exportOrShareStoryCard } from '../lib/storyCard';
import { playSound } from '../lib/soundFx';
import type { RouteId } from './Shell';

interface Question {
  id: string;
  prompt: string;
  a: { key: 'A'; label: string; sub: string; icon: string };
  b: { key: 'B'; label: string; sub: string; icon: string };
}

export function TasteMatchPanel({
  initialMatchCode,
  onNavigate,
}: {
  initialMatchCode?: string | null;
  onNavigate: (r: RouteId, extra?: { dishId?: string }) => void;
}) {
  const { toast } = useAppUi();
  const [questions, setQuestions] = useState<Question[]>([]);
  const [challenger, setChallenger] = useState<{ code: string; display_name: string; persona: any; compares_count?: number } | null>(null);
  const [displayName, setDisplayName] = useState('');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Array<'A' | 'B'>>([]);
  const [busy, setBusy] = useState(false);

  // Result states
  const [createdResult, setCreatedResult] = useState<any>(null);
  const [compareResult, setCompareResult] = useState<any>(null);

  useEffect(() => {
    apiGet<{ questions?: Question[] }>('/viral/taste-match/questions')
      .then((r) => setQuestions(r.questions || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    const code = (initialMatchCode || '').trim().toUpperCase();
    if (!code) return;
    apiGet<any>(`/viral/taste-match/${encodeURIComponent(code)}`)
      .then((r) => {
        if (r?.code) setChallenger(r);
      })
      .catch(() => {});
  }, [initialMatchCode]);

  const resetAll = (clearChallenger = false) => {
    setStep(0);
    setAnswers([]);
    setCreatedResult(null);
    setCompareResult(null);
    if (clearChallenger) setChallenger(null);
  };

  const pickAnswer = async (choice: 'A' | 'B') => {
    playSound('tap');
    const next = [...answers, choice];
    setAnswers(next);
    if (next.length < questions.length) {
      setStep(next.length);
      return;
    }
    setBusy(true);
    try {
      if (challenger?.code) {
        const res = await apiPost<any>(`/viral/taste-match/${encodeURIComponent(challenger.code)}/compare`, {
          answers: next,
          display_name: displayName.trim() || undefined,
        });
        setCompareResult(res);
        playSound('reveal');
      } else {
        const res = await apiPost<any>('/viral/taste-match', {
          answers: next,
          display_name: displayName.trim() || undefined,
        });
        setCreatedResult(res);
        playSound('reveal');
      }
    } catch (e) {
      toast((e as Error).message || 'Không thể tính kết quả Hợp gu lúc này', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const copyChallengeLink = async (path: string, msg: string) => {
    const full = `${window.location.origin}${path}`;
    try {
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(full);
    } catch {}
    toast(msg, 'herb');
  };

  const shareStory = async () => {
    try {
      if (compareResult) {
        const mode = await exportOrShareStoryCard({
          eyebrow: 'ĐO ĐỘ HỢP KHẨU VỊ · TASTE MATCH',
          badgeText: `${compareResult.challenger.display_name}  ×  ${compareResult.friend.display_name}`,
          emoji: '💘',
          bigNumber: `${compareResult.comparison.score_pct}%`,
          headline: compareResult.comparison.verdict,
          subline: `${compareResult.comparison.matches}/5 lựa chọn trùng gu`,
          bullets: (compareResult.shared_dishes || []).map((d: any) => d.name),
          ctaLine: 'Đo % hợp gu ăn uống cùng người thương!',
          filename: `taste-match-${compareResult.code}.png`,
        });
        toast(mode === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 khoe % Hợp gu!', 'herb');
      } else if (createdResult) {
        const p = createdResult.persona;
        const mode = await exportOrShareStoryCard({
          eyebrow: 'CÁ TÍNH ẨM THỰC VIỆT CỦA TÔI',
          badgeText: p.badge || 'Taste of Vietnam',
          emoji: p.icon || '🍜',
          headline: p.title,
          quote: p.tagline,
          bullets: (createdResult.recommended_dishes || []).map((d: any) => d.name),
          ctaLine: 'Đo % hợp gu với tôi trên Taste of VN!',
          filename: `taste-persona-${createdResult.code}.png`,
        });
        toast(mode === 'shared' ? 'Đã mở chia sẻ ảnh Story!' : 'Đã tải ảnh Story 9:16 Cá tính ẩm thực!', 'herb');
      }
    } catch (e) {
      toast((e as Error).message || 'Không xuất được ảnh Story', 'danger');
    }
  };

  // RESULT VIEW 1: Compared with Challenger
  if (compareResult) {
    const cmp = compareResult.comparison;
    return (
      <div className="p-6 sm:p-8 rounded-[28px] bg-gradient-to-b from-[#231814] via-[#1B1310] to-[#130E0C] text-white space-y-5 border border-[#E8452C]/35">
        <div className="text-center space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#F59E0B]">
            💘 KẾT QUẢ ĐO ĐỘ HỢP KHẨU VỊ
          </div>
          <div className="font-editorial font-bold text-[56px] sm:text-[68px] leading-none text-[#FDBA74] tabular-nums">
            {cmp.score_pct}%
          </div>
          <div className="font-editorial font-semibold text-[21px] sm:text-[24px] leading-snug">
            {cmp.verdict}
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-1 text-[12.5px] text-white/80">
            <span className="px-3 py-1 rounded-full bg-white/10">{compareResult.challenger.persona?.icon} {compareResult.challenger.display_name}: {compareResult.challenger.persona?.title}</span>
            <span className="px-3 py-1 rounded-full bg-white/10">{compareResult.friend.persona?.icon} {compareResult.friend.display_name}: {compareResult.friend.persona?.title}</span>
          </div>
        </div>

        <div className="space-y-2.5">
          <div className="text-[12px] font-bold uppercase tracking-[0.1em] text-[#F59E0B]">
            3 MÓN CHUNG HOÀN HẢO CHO CẢ 2 (ĐÃ LỌC DỊ ỨNG CHUNG)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {(compareResult.shared_dishes || []).map((d: any) => (
              <button
                key={d.id}
                type="button"
                onClick={() => onNavigate('dish', { dishId: d.id })}
                className="p-3 rounded-[18px] bg-white/8 hover:bg-white/14 border border-white/12 text-left transition-all cursor-pointer flex sm:flex-col items-center sm:items-stretch gap-3"
              >
                <img
                  src={dishImageUrl(d.img_key, d.id, d.name)}
                  alt={d.name}
                  onError={handleFoodImgError}
                  className="w-16 h-16 sm:w-full sm:h-28 rounded-[12px] object-cover shrink-0 bg-white/10"
                />
                <div className="min-w-0">
                  <div className="font-semibold text-[14px] text-white line-clamp-2">{d.name}</div>
                  <div className="text-[11.5px] text-white/65 mt-0.5">
                    {REGION_LABEL[d.region || ''] || 'Món Việt'}{d.ref_price ? ` · ${formatVnd(d.ref_price)}` : ''}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={shareStory}
            className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] hover:bg-[var(--tov-brand-primary-hover)] text-white text-[13.5px] font-bold cursor-pointer shadow"
          >
            📸 Xuất ảnh Story 9:16 khoe % Hợp gu
          </button>
          <button
            type="button"
            onClick={() => resetAll(true)}
            className="px-5 py-2.5 rounded-full bg-white/12 hover:bg-white/20 text-white text-[13px] font-semibold cursor-pointer"
          >
            Tạo thẻ thách đấu của riêng tôi →
          </button>
        </div>
      </div>
    );
  }

  // RESULT VIEW 2: Created own Persona & Shareable Link
  if (createdResult) {
    const p = createdResult.persona;
    return (
      <div className="p-6 sm:p-8 rounded-[28px] bg-gradient-to-b from-[#231814] via-[#1B1310] to-[#130E0C] text-white space-y-5 border border-[#F59E0B]/35">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F59E0B]/20 text-[#FDE68A] text-[11px] font-bold uppercase tracking-[0.12em]">
            <span>✨ CÁ TÍNH ẨM THỰC CỦA {createdResult.display_name.toUpperCase()}</span>
          </div>
          <div className="text-[52px] leading-none pt-1">{p.icon}</div>
          <div className="font-editorial font-bold text-[28px] sm:text-[34px] leading-tight">{p.title}</div>
          <p className="text-[14px] text-white/80 max-w-[460px] mx-auto">“{p.tagline}”</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(createdResult.recommended_dishes || []).map((d: any) => (
            <button
              key={d.id}
              type="button"
              onClick={() => onNavigate('dish', { dishId: d.id })}
              className="p-3 rounded-[18px] bg-white/8 hover:bg-white/14 border border-white/12 text-left transition-all cursor-pointer flex sm:flex-col items-center sm:items-stretch gap-3"
            >
              <img
                src={dishImageUrl(d.img_key, d.id, d.name)}
                alt={d.name}
                onError={handleFoodImgError}
                className="w-16 h-16 sm:w-full sm:h-28 rounded-[12px] object-cover shrink-0 bg-white/10"
              />
              <div className="min-w-0">
                <div className="font-semibold text-[14px] text-white line-clamp-2">{d.name}</div>
                <div className="text-[11.5px] text-white/65 mt-0.5">{REGION_LABEL[d.region || ''] || 'Món Việt'}</div>
              </div>
            </button>
          ))}
        </div>

        <div className="p-4 rounded-[20px] bg-white/8 border border-white/14 space-y-3 text-center">
          <div className="text-[13px] font-semibold text-[#FDE68A]">
            Gửi link này vào Zalo / Messenger cho người yêu hoặc bạn thân để đo % hợp gu ăn uống!
          </div>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => copyChallengeLink(createdResult.share_path, 'Đã chép link Thách đấu Hợp gu — dán thẳng vào Zalo/Messenger nhé!')}
              className="px-5 py-2.5 rounded-full bg-[#FAF5EE] text-[#18120F] text-[13.5px] font-bold cursor-pointer hover:bg-white"
            >
              🔗 Chép link thách đấu ({createdResult.code})
            </button>
            <button
              type="button"
              onClick={shareStory}
              className="px-5 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-bold cursor-pointer"
            >
              📸 Tải ảnh Story 9:16
            </button>
            <button
              type="button"
              onClick={() => resetAll(false)}
              className="px-4 py-2.5 rounded-full bg-white/12 text-white text-[13px] font-semibold cursor-pointer"
            >
              ↺ Làm lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  // QUESTIONNAIRE VIEW (5 rapid taps)
  const currentQ = questions[step];
  return (
    <div className="p-5 sm:p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.13em] text-[var(--tov-brand-primary)]">
            {challenger ? `💘 LỜI THÁCH ĐẤU TỪ ${challenger.display_name.toUpperCase()}` : '💘 BÓI GU ĂN & ĐO % HỢP KHẨU VỊ'}
          </div>
          <h2 className="font-editorial font-semibold text-[22px] sm:text-[26px] text-[var(--tov-text-primary)] mt-0.5">
            {challenger
              ? `Xem bạn hợp gu ăn uống với ${challenger.display_name} bao nhiêu %!`
              : 'Chọn nhanh 5 câu để mở thẻ Cá tính Ẩm thực'}
          </h2>
          {challenger?.persona && (
            <p className="text-[13px] text-[var(--tov-text-muted)] mt-1">
              Gu của {challenger.display_name}: <strong>{challenger.persona.icon} {challenger.persona.title}</strong> · Chọn 5 câu bên dưới để so độ hợp gu ngay (không cần đăng nhập).
            </p>
          )}
        </div>
        <span className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-bold tabular-nums">
          Câu {Math.min(step + 1, questions.length || 5)} / {questions.length || 5}
        </span>
      </div>

      {step === 0 && (
        <input
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="Tên hiển thị của bạn trên thẻ (tùy chọn)..."
          className="w-full h-10 px-3.5 rounded-[12px] border border-[var(--tov-border-hairline)] bg-[var(--tov-bg-elevated)] text-[13.5px]"
        />
      )}

      {currentQ ? (
        <div className="space-y-3">
          <div className="font-editorial font-semibold text-[18px] sm:text-[20px] text-center py-1">
            {currentQ.prompt}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[currentQ.a, currentQ.b].map((opt) => (
              <button
                key={opt.key}
                type="button"
                disabled={busy}
                onClick={() => pickAnswer(opt.key)}
                className="p-5 rounded-[20px] bg-[var(--tov-bg-canvas)] hover:border-[var(--tov-brand-primary)] border-2 border-[var(--tov-border-hairline)] text-left transition-all hover:-translate-y-0.5 active:scale-[0.98] cursor-pointer space-y-2"
              >
                <div className="text-[32px] leading-none">{opt.icon}</div>
                <div className="font-editorial font-semibold text-[18px] text-[var(--tov-text-primary)]">{opt.label}</div>
                <div className="text-[13px] text-[var(--tov-text-muted)] leading-relaxed">{opt.sub}</div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="py-8 text-center text-[13.5px] text-[var(--tov-text-muted)]">Đang tải bộ câu hỏi...</div>
      )}
    </div>
  );
}
