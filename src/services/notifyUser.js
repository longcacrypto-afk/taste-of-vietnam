// =============================================================================
// IN-APP USER NOTIFICATION HELPER (M8)
// Pushes real event notifications (proposal approved/rejected, merchant review
// reply, recipe comments/cooksnaps) into M8/notification records.
// =============================================================================

import { moduleStore } from '../modules/moduleStore.js';

const PUSH_SANDBOX = {
  sandbox: true,
  delivered: false,
  channel: 'web_push',
  note: 'Chưa cấu hình dịch vụ Web Push — thông báo hiển thị trong ứng dụng.'
};

export async function pushUserNotification(repo, userId, { slot = 'community', title, body, link = null, meta = {} } = {}) {
  if (!repo || !userId || !title) return null;
  try {
    const ms = moduleStore(repo);
    const now = new Date().toISOString();
    return await ms.insert({
      module: 'M8',
      kind: 'notification',
      ownerId: userId,
      isDemo: false,
      data: {
        slot,
        title: String(title).slice(0, 140),
        body: String(body || '').slice(0, 400),
        link: link ? String(link).slice(0, 200) : null,
        meta,
        read: false,
        sent_at: now,
        push: PUSH_SANDBOX
      }
    });
  } catch {
    return null;
  }
}
