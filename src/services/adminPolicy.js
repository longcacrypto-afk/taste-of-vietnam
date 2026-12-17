// Exact existing M9 role IDs. No wildcard: even super_admin cannot call an unregistered route.
export const ROLES = [
  { id: 'consumer', name: 'Consumer', permissions: [] },
  { id: 'merchant_owner', name: 'Merchant Owner', permissions: [] },
  { id: 'merchant_staff', name: 'Merchant Staff', permissions: [] },
  { id: 'content_moderator', name: 'Content Moderator', permissions: ['dashboard', 'dishes', 'ocr', 'reports'] },
  { id: 'ops_admin', name: 'Ops Admin', permissions: ['dashboard', 'places', 'reports', 'ads', 'audit'] },
  { id: 'super_admin', name: 'Super Admin', permissions: ['dashboard', 'dishes', 'ocr', 'places', 'reports', 'ads', 'audit', 'rbac'] }
];
export const ADMIN_ROUTES = [
  ['GET', /^\/api\/v1\/admin\/(ocr-review|menu-revisions)$/, 'ocr'],
  ['GET', /^\/api\/v1\/admin\/reports\/[^/]+$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/dishes(?:\/[^/]+(?:\/versions)?)?$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/recipes\/[^/]+(?:\/versions)?$/, 'dishes'],
  ['PUT', /^\/api\/v1\/admin\/recipes\/[^/]+$/, 'dishes'],
  ['PATCH', /^\/api\/v1\/admin\/recipes\/[^/]+$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/(dishes|recipes)\/[^/]+\/(verify|publish|archive|restore)$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/places(?:\/[^/]+(?:\/(menu|hours|availability|versions))?)?$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places\/import$/, 'places'],
  ['PATCH', /^\/api\/v1\/admin\/places\/[^/]+(?:\/(menu|hours|availability))?$/, 'places'],
  ['PUT', /^\/api\/v1\/admin\/places\/[^/]+(?:\/(menu|hours|availability))?$/, 'places'],
  ['DELETE', /^\/api\/v1\/admin\/places\/[^/]+$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places\/[^/]+\/archive$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/dashboard$/, 'dashboard'],
  ['POST', /^\/api\/v1\/admin\/dishes$/, 'dishes'],
  ['PUT', /^\/api\/v1\/admin\/dishes\/[^/]+$/, 'dishes'],
  ['PATCH', /^\/api\/v1\/admin\/dishes\/[^/]+$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/dishes\/[^/]+$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/ocr-review$/, 'ocr'],
  ['POST', /^\/api\/v1\/admin\/places\/[^/]+\/(approve|unpause)$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/reports$/, 'reports'],
  ['PATCH', /^\/api\/v1\/admin\/reports\/[^/]+$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/ads$/, 'ads'],
  ['POST', /^\/api\/v1\/admin\/ads\/[^/]+\/moderate$/, 'ads'],
  ['GET', /^\/api\/v1\/admin\/audit-logs$/, 'audit'],
  ['GET', /^\/api\/v1\/admin\/rbac\/roles$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/rbac\/users$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/rbac\/users$/, 'rbac'],
  // Khu Quản trị console (src/api/adminConsole.js, docs/plan/ADMIN_AUDIT.md)
  ['GET', /^\/api\/v1\/admin\/stats$/, 'dashboard'],
  ['GET', /^\/api\/v1\/admin\/users$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/users$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/users\/[^/]+\/(role|lock|unlock|reset-password)$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/media$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/media\/upload$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/media\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/system\/health$/, 'dashboard'],
  ['GET', /^\/api\/v1\/admin\/system\/backup$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/catalog\/import-starter$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/collections$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/collections$/, 'dishes'],
  ['PATCH', /^\/api\/v1\/admin\/collections\/[^/]+$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/collections\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/catalog\/dishes$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/allergen-audit$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/dishes\/[^/]+\/allergens$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/dishes\/[^/]+\/(visibility|allergens)$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/catalog\/places$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places\/[^/]+\/visibility$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places\/[^/]+\/pause$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/claims$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/claims\/[^/]+\/(approve|reject)$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/demo-data$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/demo-data\/purge$/, 'rbac'],
  // AI Data Copilot & Bulk Dish Import (src/services/adminAiCopilot.js)
  ['POST', /^\/api\/v1\/admin\/dishes\/import$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/ai-proposals$/, 'dashboard'],
  ['POST', /^\/api\/v1\/admin\/ai-proposals$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/ai-proposals\/generate$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/ai-proposals\/enrich-dish$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/ai-proposals\/batch-approve$/, 'dishes'],
  ['PATCH', /^\/api\/v1\/admin\/ai-proposals\/[^/]+$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/ai-proposals\/[^/]+\/(approve|reject)$/, 'dishes'],
  // Extended Platform CMS & Moderation (M8/M12/M13/M14/M15/M20)
  ['GET', /^\/api\/v1\/admin\/community\/recipes$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/community\/recipes\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/reviews$/, 'reports'],
  ['DELETE', /^\/api\/v1\/admin\/reviews\/[^/]+$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/dish-ratings$/, 'reports'],
  ['DELETE', /^\/api\/v1\/admin\/dish-ratings\/[^/]+$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/bookings$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/bookings\/configs$/, 'places'],
  ['PUT', /^\/api\/v1\/admin\/bookings\/configs\/[^/]+$/, 'places'],
  ['DELETE', /^\/api\/v1\/admin\/bookings\/configs\/[^/]+$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/bookings\/[^/]+\/cancel$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/merchants\/memberships$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/merchants\/memberships$/, 'rbac'],
  ['DELETE', /^\/api\/v1\/admin\/merchants\/memberships\/[^/]+$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/merchant-photos$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/merchant-photos\/[^/]+\/(approve|reject)$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/merchant-profile-changes$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/merchant-profile-changes\/[^/]+\/(approve|reject)$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/ads\/payments$/, 'ads'],
  ['GET', /^\/api\/v1\/admin\/ads\/fraud-logs$/, 'ads'],
  ['GET', /^\/api\/v1\/admin\/vouchers$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/vouchers$/, 'places'],
  ['PATCH', /^\/api\/v1\/admin\/vouchers\/[^/]+$/, 'places'],
  ['DELETE', /^\/api\/v1\/admin\/vouchers\/[^/]+$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/stories$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/stories$/, 'dishes'],
  ['PATCH', /^\/api\/v1\/admin\/stories\/[^/]+$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/stories\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/trails$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/trails$/, 'places'],
  ['PATCH', /^\/api\/v1\/admin\/trails\/[^/]+$/, 'places'],
  ['DELETE', /^\/api\/v1\/admin\/trails\/[^/]+$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/notifications\/broadcast$/, 'rbac'],
  // Enterprise Admin Ops Console (Đợt 12: Action Inbox, Global Search, Bulk Ops, User 360°, Măm Ops, Order Redirects, Reference CMS, Settings)
  ['GET', /^\/api\/v1\/admin\/action-inbox$/, 'dashboard'],
  ['GET', /^\/api\/v1\/admin\/search$/, 'dashboard'],
  ['POST', /^\/api\/v1\/admin\/dishes\/bulk$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/dishes\/[^/]+\/clone$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/places\/bulk$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/places\/[^/]+\/restore$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/users\/[^/]+\/detail$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/users\/[^/]+\/revoke-sessions$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/deletions$/, 'rbac'],
  ['POST', /^\/api\/v1\/admin\/deletions\/[^/]+\/cancel$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/merchant-menu-items$/, 'places'],
  ['POST', /^\/api\/v1\/admin\/merchant-menu-items\/[^/]+\/(approve|reject)$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/merchant-promotions$/, 'places'],
  ['DELETE', /^\/api\/v1\/admin\/merchant-promotions\/[^/]+$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/mam\/overview$/, 'dashboard'],
  ['POST', /^\/api\/v1\/admin\/mam\/users\/[^/]+\/reset-quota$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/order-redirects$/, 'places'],
  ['GET', /^\/api\/v1\/admin\/barcodes$/, 'dishes'],
  ['POST', /^\/api\/v1\/admin\/barcodes$/, 'dishes'],
  ['DELETE', /^\/api\/v1\/admin\/barcodes\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/fx-rates$/, 'dishes'],
  ['PUT', /^\/api\/v1\/admin\/fx-rates$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/nutrition-gi$/, 'dishes'],
  ['PUT', /^\/api\/v1\/admin\/nutrition-gi\/[^/]+$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/catalog\/completeness$/, 'dishes'],
  ['GET', /^\/api\/v1\/admin\/polls$/, 'reports'],
  ['POST', /^\/api\/v1\/admin\/polls\/[^/]+\/close$/, 'reports'],
  ['DELETE', /^\/api\/v1\/admin\/polls\/[^/]+$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/community\/tips$/, 'reports'],
  ['GET', /^\/api\/v1\/admin\/notifications\/broadcasts$/, 'rbac'],
  ['GET', /^\/api\/v1\/admin\/settings$/, 'rbac'],
  ['PUT', /^\/api\/v1\/admin\/settings$/, 'rbac']
];
export function adminAllowed(method, path, role) {
  const rule = ADMIN_ROUTES.find(([m, re]) => m === method && re.test(path));
  return Boolean(rule && ROLES.find(r => r.id === role)?.permissions.includes(rule[2]));
}
export class PolicyError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// Only trusted root identity columns, never editable profile.phone/profile.email.
export function bootstrapAllowed(user) {
  if (!user || user.guest || user.role === 'guest') return false;
  const phones=(process.env.ADMIN_PHONES || '').split(',').map(p=>{
    p=p.replace(/[\s.\-()]/g,'');
    if(p.startsWith('0')) return '+84'+p.slice(1);
    if(p.startsWith('84')) return '+'+p;
    return p;
  });
  const emails=(process.env.ADMIN_EMAILS || '').split(',').map(e=>e.trim().toLowerCase()).filter(Boolean);
  return Boolean((user.phone && phones.includes(user.phone)) ||
    (user.identity_verified && user.email && emails.includes(user.email.toLowerCase())));
}
