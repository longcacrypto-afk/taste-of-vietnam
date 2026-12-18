import React, { useCallback, useEffect, useState } from 'react';
import { ALLERGY_LABEL, apiDelete, apiGet, apiPatch, apiPost, apiPut, formatVnd, setAuthToken } from '../../lib/api';
import { dishImageUrl } from '../../lib/imageMap';
import { compressImageToDataUrl } from '../../lib/imageUpload';
import { useAppUi } from '../../lib/i18n';
import { AuthConfig, AuthPanel } from '../AuthModal';
import { AdminExtendedPanels } from './AdminExtendedPanels';
import { AdminRecipeEditorModal } from './AdminRecipeEditorModal';
import { AdminCommandSearchModal } from './admin/AdminCommandSearchModal';
import { AdminUserDetailDrawer } from './admin/AdminUserDetailDrawer';
import { AdminOpsConsole } from './admin/AdminOpsConsole';
import { AdminGrowthTicketsPanel } from './admin/AdminGrowthTicketsPanel';
import { AdminToolsPanel } from './admin/AdminToolsPanel';
import { AdminLlmProvidersPanel } from './admin/AdminLlmProvidersPanel';
import { AdminAiAgentWorkbench } from './admin/AdminAiAgentWorkbench';
import { AdminContributionsPanel } from './admin/AdminContributionsPanel';
import { AdminMinigamesPanel } from './admin/AdminMinigamesPanel';
import { AdminGamificationPanel } from './admin/AdminGamificationPanel';
import { AdminAiBrainPanel } from './admin/AdminAiBrainPanel';

type AdminView =
  | 'overview'
  | 'ai_copilot'
  | 'ai_brain'
  | 'mam_ops'
  | 'simulator'
  | 'llm_providers'
  | 'dishes'
  | 'scaler'
  | 'collections'
  | 'reference'
  | 'allergen_rules'
  | 'places'
  | 'ocr'
  | 'vouchers'
  | 'areas'
  | 'redirects'
  | 'community'
  | 'contributions'
  | 'minigames'
  | 'gamification'
  | 'heritage'
  | 'reports'
  | 'tickets'
  | 'ads'
  | 'growth'
  | 'rbac'
  | 'system'
  | 'audit';

interface AdminHubDef {
  id: string;
  icon: string;
  label: string;
  shortLabel: string;
  tabs: Array<{ id: AdminView; label: string; perm: string }>;
}

const ADMIN_HUBS: AdminHubDef[] = [
  {
    id: 'home',
    icon: '📊',
    label: 'Tổng quan',
    shortLabel: 'Tổng quan',
    tabs: [{ id: 'overview', label: 'Bảng điều hành', perm: 'dashboard' }],
  },
  {
    id: 'catalog',
    icon: '🍜',
    label: 'Kho Món ăn',
    shortLabel: 'Món ăn',
    tabs: [
      { id: 'dishes', label: 'Danh mục món', perm: 'dishes' },
      { id: 'scaler', label: 'Duyệt an toàn', perm: 'dishes' },
      { id: 'collections', label: 'Bộ sưu tập', perm: 'dishes' },
      { id: 'reference', label: 'Dữ liệu chuẩn', perm: 'dishes' },
      { id: 'allergen_rules', label: 'Từ điển Lá Guard', perm: 'dishes' },
    ],
  },
  {
    id: 'places_hub',
    icon: '🏪',
    label: 'Quán & Đặt bàn',
    shortLabel: 'Quán ăn',
    tabs: [
      { id: 'places', label: 'Quán ăn & Duyệt', perm: 'places' },
      { id: 'ocr', label: 'AI Menu OCR', perm: 'ocr' },
      { id: 'vouchers', label: 'Đặt bàn & Voucher', perm: 'places' },
      { id: 'areas', label: 'Khu vực phủ sóng', perm: 'places' },
    ],
  },
  {
    id: 'community_game_hub',
    icon: '🎮',
    label: 'Cộng đồng & Game',
    shortLabel: 'Game & Đóng góp',
    tabs: [
      { id: 'contributions', label: 'Trung tâm Đóng góp', perm: 'reports' },
      { id: 'minigames', label: 'Mini-game Studio', perm: 'dashboard' },
      { id: 'gamification', label: 'Gamification & Nhiệm vụ', perm: 'dashboard' },
      { id: 'community', label: 'Công thức & Đánh giá', perm: 'reports' },
    ],
  },
  {
    id: 'ai_content',
    icon: '✨',
    label: 'AI & Nội dung',
    shortLabel: 'AI & Nội dung',
    tabs: [
      { id: 'ai_brain', label: 'AI Brain & Bộ nhớ', perm: 'dashboard' },
      { id: 'ai_copilot', label: 'Agent AI Đề xuất', perm: 'dashboard' },
      { id: 'mam_ops', label: 'Vận hành Măm AI', perm: 'dashboard' },
      { id: 'llm_providers', label: 'Nhà cung cấp & Model AI', perm: 'audit' },
      { id: 'simulator', label: 'Giả lập Gợi ý', perm: 'dashboard' },
      { id: 'heritage', label: 'Di sản & Thông báo', perm: 'dishes' },
    ],
  },
  {
    id: 'growth_hub',
    icon: '📢',
    label: 'Quảng cáo & Tăng trưởng',
    shortLabel: 'Quảng cáo',
    tabs: [
      { id: 'ads', label: 'Quảng cáo Quán', perm: 'ads' },
      { id: 'redirects', label: 'Chuyển đổi Đối tác', perm: 'places' },
      { id: 'growth', label: 'A/B Test & FMCG', perm: 'dashboard' },
    ],
  },
  {
    id: 'trust_hub',
    icon: '🛡',
    label: 'Kiểm duyệt & Hỗ trợ',
    shortLabel: 'Hỗ trợ',
    tabs: [
      { id: 'reports', label: 'Báo cáo Quán', perm: 'reports' },
      { id: 'tickets', label: 'Phiếu Hỗ trợ', perm: 'reports' },
    ],
  },
  {
    id: 'system_hub',
    icon: '⚙️',
    label: 'Hệ thống & Quyền',
    shortLabel: 'Hệ thống',
    tabs: [
      { id: 'rbac', label: 'Tài khoản & RBAC', perm: 'rbac' },
      { id: 'system', label: 'Cài đặt & Hạ tầng', perm: 'audit' },
      { id: 'audit', label: 'Nhật ký Kiểm toán', perm: 'audit' },
    ],
  },
];

const ROLE_PERMS: Record<string, Set<string>> = {
  content_moderator: new Set(['dashboard', 'dishes', 'ocr', 'reports']),
  ops_admin: new Set(['dashboard', 'places', 'reports', 'ads', 'audit']),
  super_admin: new Set(['dashboard', 'dishes', 'ocr', 'places', 'reports', 'ads', 'audit', 'rbac']),
  admin: new Set(['dashboard', 'dishes', 'ocr', 'places', 'reports', 'ads', 'audit', 'rbac']),
};

const ALLERGENS = Object.keys(ALLERGY_LABEL);
const ADMIN_ROLES = new Set(['super_admin', 'admin', 'ops_admin', 'content_moderator']);

const DEFAULT_HOURS = {
  weekly: {
    '0': [['06:30', '21:00']],
    '1': [['06:30', '21:00']],
    '2': [['06:30', '21:00']],
    '3': [['06:30', '21:00']],
    '4': [['06:30', '21:00']],
    '5': [['06:30', '21:00']],
    '6': [['06:30', '21:00']],
  },
};

const SAMPLE_CSV = `name,address,lat,lng,phone,opening_hours,menu,source_author,source_url,source_license,evidence,is_example
"Quán Bún Bò Cô Sáu","88 Nguyễn Ái Quốc, P. Tân Tiến, Biên Hòa",10.9612,106.8471,0909888777,"{""weekly"":{""0"":[[""06:00"",""21:00""]],""1"":[[""06:00"",""21:00""]],""2"":[[""06:00"",""21:00""]],""3"":[[""06:00"",""21:00""]],""4"":[[""06:00"",""21:00""]],""5"":[[""06:00"",""21:00""]],""6"":[[""06:00"",""21:00""]]}}","[{""dish_id"":""DISH-103"",""name"":""Bún Bò Huế Đặc Biệt"",""price"":50000,""available"":true}]","Admin CMS","","Khảo sát thực địa Biên Hòa","Đã kiểm tra địa chỉ và giá thực tế",false`;

const SAMPLE_DISH_CSV = `name,region,ref_price,calories,prep_minutes,description,ingredients,steps
"Bánh Canh Cua Hoàng Gia","Miền Nam",55000,490,30,"Bánh canh bột lọc sánh mịn cùng thịt cua đồng, chả cua và trứng cút.","Bánh canh bột lọc;Thịt cua đồng;Trứng cút;Nước mắm","Nấu nước dùng xương heo và cua;Thả sợi bánh canh và nêm vừa ăn"
"Cháo Gà Đậu Xanh Hành Tím","Toàn quốc",35000,320,25,"Cháo gạo tẻ nấu đậu xanh bùi ngọt, thịt gà ta xé phay thanh nhẹ.","Gạo tẻ;Đậu xanh cà vỏ;Thịt gà ta;Hành tím phi","Ninh cháo với đậu xanh 20 phút;Xé thịt gà lên mặt cháo và rắc hành phi"`;

interface AdminDish {
  id: string;
  name: string;
  region?: string;
  ref_price?: number;
  calories?: number;
  description?: string;
  is_demo?: boolean;
  hidden?: boolean;
  admin_hidden?: boolean;
  safety_status?: string;
  cms_status?: string | null;
  allergen_tags?: string[];
  cms?: { status?: string; version?: number; verified_at?: string | null };
}

interface AdminPlace {
  id: string;
  name: string;
  address?: string;
  phone?: string;
  status?: string;
  paused?: boolean;
  report_count?: number;
  menu_count?: number;
  is_verified?: boolean;
  is_open_override?: boolean;
  hidden?: boolean;
  admin_hidden?: boolean;
  cms?: { status?: string; version?: number };
}

export function AdminWorkspace({ dishCount, placeCount }: { dishCount: number; placeCount: number }) {
  const { toast, confirm } = useAppUi();
  const [view, setView] = useState<AdminView>('overview');

  // Real auth session check
  const [authMe, setAuthMe] = useState<{ id?: string; role?: string; phone?: string; email?: string; guest?: boolean } | null>(null);
  const [authConfig, setAuthConfig] = useState<AuthConfig | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [loginPhone, setLoginPhone] = useState('0900000001');
  const [loginCode, setLoginCode] = useState('');
  const [otpHint, setOtpHint] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);

  const isAdmin = Boolean(authMe?.role && ADMIN_ROLES.has(authMe.role));

  // Real Admin API data states
  const [stats, setStats] = useState<any>(null);
  const [dishes, setDishes] = useState<AdminDish[]>([]);
  const [dishTotal, setDishTotal] = useState(0);
  const [dishPage, setDishPage] = useState(1);
  const [dishPageSize, setDishPageSize] = useState(25);
  const [dishSearch, setDishSearch] = useState('');
  const [dishRegionFilter, setDishRegionFilter] = useState('');
  const [dishVisFilter, setDishVisFilter] = useState('');
  const [dishDemoFilter, setDishDemoFilter] = useState('');
  const [dishAllergenFilter, setDishAllergenFilter] = useState('');
  const [dishCatFilter, setDishCatFilter] = useState('');
  const [dishCmsFilter, setDishCmsFilter] = useState('');
  const [selectedDishIds, setSelectedDishIds] = useState<string[]>([]);
  const [showCreateDishForm, setShowCreateDishForm] = useState(false);
  const [showDishCsvForm, setShowDishCsvForm] = useState(false);
  const [places, setPlaces] = useState<AdminPlace[]>([]);
  const [placeTotal, setPlaceTotal] = useState(0);
  const [placePage, setPlacePage] = useState(1);
  const [placeSearch, setPlaceSearch] = useState('');
  const [placeStatusFilter, setPlaceStatusFilter] = useState('');
  const [selectedPlaceIds, setSelectedPlaceIds] = useState<string[]>([]);
  const [showCreatePlaceForm, setShowCreatePlaceForm] = useState(false);
  const [showPlaceCsvForm, setShowPlaceCsvForm] = useState(false);
  // Enterprise Đợt 12 states
  const [cmdSearchOpen, setCmdSearchOpen] = useState(false);
  const [inspectUserId, setInspectUserId] = useState<string | null>(null);
  const [actionInbox, setActionInbox] = useState<{ total_pending: number; counts: Record<string, number>; items: any[] } | null>(null);
  const [merchantMenuQueue, setMerchantMenuQueue] = useState<any[]>([]);
  const [merchantPromos, setMerchantPromos] = useState<any[]>([]);
  const [pendingDeletions, setPendingDeletions] = useState<any[]>([]);
  const [sysSettings, setSysSettings] = useState<any>(null);
  const [auditActorFilter, setAuditActorFilter] = useState('');
  const [auditTargetFilter, setAuditTargetFilter] = useState('');
  const [editColId, setEditColId] = useState<string | null>(null);
  const [editColTitle, setEditColTitle] = useState('');
  const [editColDesc, setEditColDesc] = useState('');
  const [editColDishIds, setEditColDishIds] = useState('');
  const [colPickerSearch, setColPickerSearch] = useState('');
  const [claims, setClaims] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [ads, setAds] = useState<any[]>([]);
  const [adsStatusFilter, setAdsStatusFilter] = useState('all');
  const [adsModReason, setAdsModReason] = useState('');
  const [adsSubTab, setAdsSubTab] = useState<'campaigns' | 'payments' | 'wallets' | 'fraud'>('campaigns');
  const [adsWallets, setAdsWallets] = useState<{ total: number; total_balance_vnd: number; items: any[] }>({ total: 0, total_balance_vnd: 0, items: [] });
  const [showCreateAdForm, setShowCreateAdForm] = useState(false);
  const [newAdPlaceId, setNewAdPlaceId] = useState('');
  const [newAdDishId, setNewAdDishId] = useState('');
  const [newAdTitle, setNewAdTitle] = useState('');
  const [newAdBudget, setNewAdBudget] = useState('500000');
  const [newAdRadius, setNewAdRadius] = useState('3000');
  const [ocrStatusFilter, setOcrStatusFilter] = useState<'pending_review' | 'approved' | 'rejected' | 'all'>('pending_review');
  const [ocrTestPlaceId, setOcrTestPlaceId] = useState('');
  const [ocrTestRaw, setOcrTestRaw] = useState('Phở bò tái nạm 48k\nBún bò Huế đặc biệt 55k');
  const [ocrTestResult, setOcrTestResult] = useState<any>(null);
  const [revPlaceId, setRevPlaceId] = useState('');
  const [menuRevisions, setMenuRevisions] = useState<any[]>([]);
  // Extended Place Edit fields
  const [editPlaceLat, setEditPlaceLat] = useState('');
  const [editPlaceLng, setEditPlaceLng] = useState('');
  const [editPlaceAc, setEditPlaceAc] = useState(false);
  const [editPlaceKids, setEditPlaceKids] = useState(false);
  const [editPlaceGrab, setEditPlaceGrab] = useState('');
  const [editPlaceShopee, setEditPlaceShopee] = useState('');
  const [editPlaceXanh, setEditPlaceXanh] = useState('');
  const [editPlaceBe, setEditPlaceBe] = useState('');
  const [adsPayments, setAdsPayments] = useState<{ total: number; paid_total_vnd: number; paid_real_vnd?: number; paid_sandbox_vnd?: number; items: any[] }>({ total: 0, paid_total_vnd: 0, paid_real_vnd: 0, paid_sandbox_vnd: 0, items: [] });
  const [adsFraudLogs, setAdsFraudLogs] = useState<{ total: number; items: any[] }>({ total: 0, items: [] });
  const [merchantMemberships, setMerchantMemberships] = useState<any[]>([]);
  const [merchantPhotos, setMerchantPhotos] = useState<any[]>([]);
  const [merchantProfileChanges, setMerchantProfileChanges] = useState<any[]>([]);
  // Grant M6 membership form state
  const [grantUserId, setGrantUserId] = useState('');
  const [grantPlaceId, setGrantPlaceId] = useState('');
  const [grantRole, setGrantRole] = useState<'owner' | 'manager' | 'staff'>('owner');
  const [grantPhone, setGrantPhone] = useState('');
  const [grantName, setGrantName] = useState('');
  // Custom lock reason for RBAC users
  const [lockReasonInput, setLockReasonInput] = useState('');
  const [recipeEditorDish, setRecipeEditorDish] = useState<{ id: string; name: string } | null>(null);
  const [versionsPlaceId, setVersionsPlaceId] = useState<string | null>(null);
  const [placeVersions, setPlaceVersions] = useState<Array<{ version: number; created_at?: string; snapshot?: { name?: string; address?: string } }>>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [llmTestResult, setLlmTestResult] = useState<any>(null);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('');
  const [includeGuests, setIncludeGuests] = useState(false);
  const [rbacRoles, setRbacRoles] = useState<Array<{ id: string; name: string; permissions: string[] }>>([]);
  const [allergenAudit, setAllergenAudit] = useState<{ checked: number; missing_count: number; missing: Array<{ id: string; name: string; missing: string[] }>; ran_at: string } | null>(null);
  const [expandedAuditIdx, setExpandedAuditIdx] = useState<number | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [demoInfo, setDemoInfo] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  // New Dish Form state
  const [dName, setDName] = useState('');
  const [dRegion, setDRegion] = useState('Miền Nam');
  const [dPrice, setDPrice] = useState('45000');
  const [dCal, setDCal] = useState('480');
  const [dPrep, setDPrep] = useState('25');
  const [dDesc, setDDesc] = useState('');
  const [dIng, setDIng] = useState('Thịt heo: 200 g\nBún tươi: 250 g\nRau sống: 100 g');
  const [dSteps, setDSteps] = useState('Sơ chế nguyên liệu và ướp gia vị | 10\nNấu chín và trình bày ra tô | 15');
  const [dAllergens, setDAllergens] = useState<string[]>([]);
  const [dImgKey, setDImgKey] = useState('');
  const [dSourceAuthor, setDSourceAuthor] = useState('Admin Taste of Vietnam');
  const [dAutoPublish, setDAutoPublish] = useState(true);

  // Add extra allergen inline
  const [extraAllergenByDish, setExtraAllergenByDish] = useState<Record<string, string>>({});

  // New Place Form state
  const [pName, setPName] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pPhone, setPPhone] = useState('0909123456');
  const [pLat, setPLat] = useState('10.9574');
  const [pLng, setPLng] = useState('106.8426');
  const [pImgKey, setPImgKey] = useState('');
  const [pMenuDishId, setPMenuDishId] = useState('DISH-101');
  const [pMenuPrice, setPMenuPrice] = useState('50000');
  const [pAutoApprove, setPAutoApprove] = useState(true);

  // Create RBAC user form state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPhone, setNewUserPhone] = useState('');
  const [newUserRole, setNewUserRole] = useState<'user' | 'owner' | 'content_moderator' | 'ops_admin' | 'admin'>('owner');
  const [newUserPw, setNewUserPw] = useState('');

  // CSV import state
  const [csvText, setCsvText] = useState(SAMPLE_CSV);
  const [csvResult, setCsvResult] = useState<any>(null);

  // 2-step demo purge
  const [demoPhrase, setDemoPhrase] = useState('');

  // Inline dish editor (PATCH /admin/dishes/:id) + Version history + Allergen Lock + 409 Conflict
  const [editDishId, setEditDishId] = useState<string | null>(null);
  const [editDishVersion, setEditDishVersion] = useState<number | undefined>(undefined);
  const [editName, setEditName] = useState('');
  const [editPrice, setEditPrice] = useState('');
  const [editCal, setEditCal] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editImgKey, setEditImgKey] = useState('');
  const [editConflict, setEditConflict] = useState<string | null>(null);
  const [allergenViewByDish, setAllergenViewByDish] = useState<Record<string, { locked: string[]; because: Record<string, string[]>; allergen_tags: string[] }>>({});
  const [versionsDishId, setVersionsDishId] = useState<string | null>(null);
  const [dishVersions, setDishVersions] = useState<Array<{ version: number; created_at?: string; snapshot?: { name?: string; ref_price?: number } }>>([]);

  // Inline place editor (PATCH /admin/places/:id)
  const [editPlaceId, setEditPlaceId] = useState<string | null>(null);
  const [editPlaceVersion, setEditPlaceVersion] = useState<number | undefined>(undefined);
  const [editPlaceName, setEditPlaceName] = useState('');
  const [editPlaceAddress, setEditPlaceAddress] = useState('');
  const [editPlacePhone, setEditPlacePhone] = useState('');

  // Report filter + custom reason
  const [reportFilter, setReportFilter] = useState<string>('all');
  const [reportReason, setReportReason] = useState('');
  const [ocrEdits, setOcrEdits] = useState<Record<string, { dish_id?: string; price?: string }>>({});

  // Audit pagination + System Cache
  const [auditLimit, setAuditLimit] = useState(25);
  const [auditTotal, setAuditTotal] = useState(0);
  const [auditActionFilter, setAuditActionFilter] = useState('');
  const [cacheStats, setCacheStats] = useState<any>(null);
  const [sysHealth, setSysHealth] = useState<any>(null);
  const [mediaGallery, setMediaGallery] = useState<Array<{ id: string; url: string; filename: string; size_bytes: number; uploaded_at?: string }>>([]);
  const [resetPwNotice, setResetPwNotice] = useState<{ userName: string; tempPassword: string } | null>(null);

  // AI Data Copilot & Approval Queue state
  const [aiEntityType, setAiEntityType] = useState<'dish' | 'place'>('dish');
  const [aiPrompt, setAiPrompt] = useState('Đề xuất 3 món đặc sản miền Nam ít cay dưới 55k');
  const [aiRawText, setAiRawText] = useState('');
  const [aiCount, setAiCount] = useState(3);
  const [aiStatusFilter, setAiStatusFilter] = useState<'pending_review' | 'approved' | 'rejected' | 'all'>('pending_review');
  const [aiProposals, setAiProposals] = useState<any[]>([]);
  const [aiCounts, setAiCounts] = useState<{ pending_review: number; approved: number; rejected: number; total: number }>({
    pending_review: 0,
    approved: 0,
    rejected: 0,
    total: 0,
  });
  const [aiLlmConfigured, setAiLlmConfigured] = useState(false);
  const [aiEditId, setAiEditId] = useState<string | null>(null);
  const [aiEditName, setAiEditName] = useState('');
  const [aiEditPrice, setAiEditPrice] = useState('');
  const [aiEditCal, setAiEditCal] = useState('');
  const [aiEditDesc, setAiEditDesc] = useState('');
  const [aiEditAddress, setAiEditAddress] = useState('');
  const [aiEditPhone, setAiEditPhone] = useState('');
  const [aiRejectReasons, setAiRejectReasons] = useState<Record<string, string>>({});
  const [showAgentApiSpec, setShowAgentApiSpec] = useState(false);

  // Bulk Dish CSV Import state
  const [dishCsvText, setDishCsvText] = useState(SAMPLE_DISH_CSV);
  const [dishCsvResult, setDishCsvResult] = useState<any>(null);
  const [dishCsvAutoPublish, setDishCsvAutoPublish] = useState(true);

  // Batch Approve & AI Recipe Enrichment state
  const [selectedProposalIds, setSelectedProposalIds] = useState<string[]>([]);
  const [lastEnrichedDishName, setLastEnrichedDishName] = useState<string | null>(null);

  // Admin Place Menu & 7-Day Hours Inline Editor state
  const [menuHoursPlaceId, setMenuHoursPlaceId] = useState<string | null>(null);
  const [menuHoursVersion, setMenuHoursVersion] = useState<number | undefined>(undefined);
  const [editMenuItems, setEditMenuItems] = useState<Array<{ dish_id: string; name: string; price: number; available: boolean }>>([]);
  const [newMenuDishId, setNewMenuDishId] = useState('DISH-101');
  const [newMenuPrice, setNewMenuPrice] = useState('45000');
  const [editWeeklyHours, setEditWeeklyHours] = useState<Record<string, [string, string]>>({
    '1': ['06:30', '21:00'],
    '2': ['06:30', '21:00'],
    '3': ['06:30', '21:00'],
    '4': ['06:30', '21:00'],
    '5': ['06:30', '21:00'],
    '6': ['06:30', '21:00'],
    '0': ['06:30', '21:00'],
  });
  const [bulkOpenTime, setBulkOpenTime] = useState('06:30');
  const [bulkCloseTime, setBulkCloseTime] = useState('21:30');

  const [ocrQueue, setOcrQueue] = useState<Array<{
    id: string;
    place_id?: string;
    place_name?: string;
    extracted_name?: string;
    extracted_price?: number;
    matched_dish_id?: string;
    confidence?: number;
    version?: number;
    items?: unknown[];
    status?: string;
    created_at?: string;
  }>>([]);

  // Editorial Collections (W) CRUD, Pagination & Report Detail Drawer
  const [collections, setCollections] = useState<Array<{ id: string; title: string; slug?: string; description?: string; dish_ids?: string[]; published?: boolean; is_demo?: boolean }>>([]);
  const [colTitle, setColTitle] = useState('');
  const [colDesc, setColDesc] = useState('');
  const [colDishIdsText, setColDishIdsText] = useState('');
  const [dishVisible, setDishVisible] = useState(25);
  const [placeVisible, setPlaceVisible] = useState(20);
  const [userVisible, setUserVisible] = useState(20);
  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);
  const [reportDetails, setReportDetails] = useState<Record<string, any>>({});

  const loadMe = useCallback(async () => {
    setAuthLoading(true);
    try {
      const [me, cfg] = await Promise.all([
        apiGet<{ id?: string; role?: string; phone?: string; email?: string; guest?: boolean }>('/auth/me').catch(() => null),
        apiGet<AuthConfig>('/auth/config').catch(() => null),
      ]);
      setAuthMe(me);
      if (cfg) setAuthConfig(cfg);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const dishQs = new URLSearchParams({ limit: String(dishPageSize), offset: String((dishPage - 1) * dishPageSize) });
      if (dishSearch.trim()) dishQs.set('q', dishSearch.trim());
      if (dishRegionFilter) dishQs.set('region', dishRegionFilter);
      if (dishVisFilter) dishQs.set('visibility', dishVisFilter);
      if (dishDemoFilter) dishQs.set('demo', dishDemoFilter);
      if (dishAllergenFilter) dishQs.set('allergen', dishAllergenFilter);
      if (dishCatFilter) dishQs.set('category', dishCatFilter);
      if (dishCmsFilter) dishQs.set('cms_status', dishCmsFilter);

      const placeQs = new URLSearchParams({ limit: '25', offset: String((placePage - 1) * 25) });
      if (placeSearch.trim()) placeQs.set('q', placeSearch.trim());
      if (placeStatusFilter) placeQs.set('status', placeStatusFilter);

      const userQs = new URLSearchParams({ limit: '100' });
      if (includeGuests) userQs.set('guests', 'include');
      if (userSearch.trim()) userQs.set('q', userSearch.trim());
      if (userRoleFilter) userQs.set('role', userRoleFilter);
      if (userStatusFilter) userQs.set('status', userStatusFilter);

      const auditQs = `limit=${auditLimit}${auditActionFilter ? `&action=${encodeURIComponent(auditActionFilter)}` : ''}${auditActorFilter.trim() ? `&actor_id=${encodeURIComponent(auditActorFilter.trim())}` : ''}${auditTargetFilter.trim() ? `&target=${encodeURIComponent(auditTargetFilter.trim())}` : ''}`;
      const reportQs = `limit=50${reportFilter !== 'all' ? `&status=${encodeURIComponent(reportFilter)}` : ''}`;
      const [st, dl, pl, cl, rp, ad, us, au, dm, oc, ca, aip, sh, mg, cols, rl, memRes, payRes, frRes, phRes, pcRes, inboxRes, mmRes, mpRes, delRes, setRes, walRes] = await Promise.all([
        apiGet<any>('/admin/stats').catch(() => null),
        apiGet<{ items?: AdminDish[]; total?: number }>(`/admin/catalog/dishes?${dishQs.toString()}`).catch(() => ({ items: [] as AdminDish[], total: 0 })),
        apiGet<{ items?: AdminPlace[]; total?: number }>(`/admin/catalog/places?${placeQs.toString()}`).catch(() => ({ items: [] as AdminPlace[], total: 0 })),
        apiGet<{ items?: any[]; claims?: any[] }>('/admin/claims?status=all&limit=40').catch((): { items?: any[]; claims?: any[] } => ({ items: [] })),
        apiGet<{ items?: any[]; reports?: any[] }>(`/admin/reports?${reportQs}`).catch((): { items?: any[]; reports?: any[] } => ({ items: [] })),
        apiGet<{ items?: any[]; campaigns?: any[] }>('/admin/ads?limit=60').catch((): { items?: any[]; campaigns?: any[] } => ({ items: [] })),
        apiGet<{ users?: any[] }>(`/admin/users?${userQs.toString()}`).catch((): { users?: any[] } => ({ users: [] })),
        apiGet<{ logs?: any[]; items?: any[]; total?: number }>(`/admin/audit-logs?${auditQs}`).catch((): { logs?: any[]; items?: any[]; total?: number } => ({ logs: [], total: 0 })),
        apiGet<any>('/admin/demo-data').catch(() => null),
        apiGet<{ items?: any[]; queue?: any[] }>(`/admin/ocr-review${ocrStatusFilter !== 'all' ? `?status=${encodeURIComponent(ocrStatusFilter)}` : ''}`).catch((): { items?: any[]; queue?: any[] } => ({ items: [] })),
        apiGet<any>('/system/cache').catch(() => null),
        apiGet<any>(`/admin/ai-proposals?status=${encodeURIComponent(aiStatusFilter)}`).catch(() => null),
        apiGet<any>('/admin/system/health').catch(() => null),
        apiGet<{ items?: any[] }>('/admin/media').catch(() => ({ items: [] })),
        apiGet<{ items?: any[] }>('/admin/collections').catch(() => ({ items: [] })),
        apiGet<{ roles?: Array<{ id: string; name: string; permissions: string[] }> }>('/admin/rbac/roles').catch(() => ({ roles: [] })),
        apiGet<{ items?: any[] }>('/admin/merchants/memberships').catch(() => ({ items: [] as any[] })),
        apiGet<{ total?: number; paid_total_vnd?: number; paid_real_vnd?: number; paid_sandbox_vnd?: number; items?: any[] }>('/admin/ads/payments').catch(() => ({ total: 0, paid_total_vnd: 0, paid_real_vnd: 0, paid_sandbox_vnd: 0, items: [] as any[] })),
        apiGet<{ total?: number; items?: any[] }>('/admin/ads/fraud-logs').catch(() => ({ total: 0, items: [] as any[] })),
        apiGet<{ items?: any[] }>('/admin/merchant-photos?status=all').catch(() => ({ items: [] as any[] })),
        apiGet<{ items?: any[] }>('/admin/merchant-profile-changes').catch(() => ({ items: [] as any[] })),
        apiGet<any>('/admin/action-inbox').catch(() => null),
        apiGet<{ items?: any[] }>('/admin/merchant-menu-items?status=pending_review').catch(() => ({ items: [] as any[] })),
        apiGet<{ items?: any[] }>('/admin/merchant-promotions').catch(() => ({ items: [] as any[] })),
        apiGet<{ items?: any[] }>('/admin/deletions').catch(() => ({ items: [] as any[] })),
        apiGet<{ settings?: any }>('/admin/settings').catch(() => null),
        apiGet<{ total?: number; total_balance_vnd?: number; items?: any[] }>('/admin/ads/wallets').catch(() => ({ total: 0, total_balance_vnd: 0, items: [] as any[] })),
      ]);
      if (st) setStats(st);
      setDishes(dl.items || []);
      setDishTotal(dl.total ?? (dl.items || []).length);
      setPlaces(pl.items || []);
      setPlaceTotal(pl.total ?? (pl.items || []).length);
      setAdsWallets({ total: walRes?.total || 0, total_balance_vnd: walRes?.total_balance_vnd || 0, items: walRes?.items || [] });
      setClaims(cl.claims || cl.items || []);
      setReports(rp.reports || rp.items || []);
      setAds(ad.campaigns || ad.items || []);
      setUsers(us.users || []);
      setAuditLogs(au.logs || au.items || []);
      setAuditTotal(au.total || (au.logs || au.items || []).length);
      setDemoInfo(dm);
      setOcrQueue(oc.items || oc.queue || []);
      if (ca) setCacheStats(ca);
      if (sh) setSysHealth(sh);
      setMediaGallery(mg?.items || []);
      setCollections(cols?.items || []);
      if (rl?.roles?.length) setRbacRoles(rl.roles);
      setMerchantMemberships(memRes?.items || []);
      setMerchantPhotos(phRes?.items || []);
      setMerchantProfileChanges(pcRes?.items || []);
      if (inboxRes) setActionInbox(inboxRes);
      setMerchantMenuQueue(mmRes?.items || []);
      setMerchantPromos(mpRes?.items || []);
      setPendingDeletions(delRes?.items || []);
      if (setRes?.settings) setSysSettings(setRes.settings);
      setAdsPayments({
        total: payRes?.total || 0,
        paid_total_vnd: payRes?.paid_total_vnd || 0,
        paid_real_vnd: payRes?.paid_real_vnd || 0,
        paid_sandbox_vnd: payRes?.paid_sandbox_vnd || 0,
        items: payRes?.items || [],
      });
      setAdsFraudLogs({ total: frRes?.total || 0, items: frRes?.items || [] });
      if (aip) {
        setAiProposals(aip.items || []);
        if (aip.counts) setAiCounts(aip.counts);
        setAiLlmConfigured(Boolean(aip.llm_configured));
      }
    } catch {
      // handled per-request
    }
  }, [
    isAdmin,
    dishSearch,
    dishRegionFilter,
    dishVisFilter,
    dishDemoFilter,
    dishAllergenFilter,
    dishCatFilter,
    dishCmsFilter,
    dishPage,
    dishPageSize,
    placeSearch,
    placeStatusFilter,
    placePage,
    ocrStatusFilter,
    userSearch,
    userRoleFilter,
    userStatusFilter,
    includeGuests,
    reportFilter,
    auditLimit,
    auditActionFilter,
    auditActorFilter,
    auditTargetFilter,
    aiStatusFilter,
  ]);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  useEffect(() => {
    if (!isAdmin) return;
    const t = window.setTimeout(() => {
      loadAdminData();
    }, 220);
    return () => window.clearTimeout(t);
  }, [isAdmin, loadAdminData]);

  const handleGenerateAiProposals = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/ai-proposals/generate', {
        entity_type: aiEntityType,
        prompt: aiPrompt.trim(),
        raw_text: aiRawText.trim(),
        count: aiCount,
      });
      toast(res.note || `Đã tạo ${res.generated || 0} đề xuất AI chờ Admin duyệt!`, 'herb');
      setAiStatusFilter('pending_review');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Agent AI chưa tạo được đề xuất', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const startEditProposal = (pr: any) => {
    setAiEditId(pr.id);
    setAiEditName(pr.payload?.name || '');
    setAiEditPrice(String(pr.payload?.ref_price || 45000));
    setAiEditCal(String(pr.payload?.calories || 450));
    setAiEditDesc(pr.payload?.description || '');
    setAiEditAddress(pr.payload?.address || '');
    setAiEditPhone(pr.payload?.phone || '');
  };

  const saveEditProposal = async (pr: any) => {
    setBusy(true);
    try {
      const payload =
        pr.entity_type === 'dish' || pr.entity_type === 'dish_update'
          ? {
              name: aiEditName.trim(),
              ref_price: Math.max(0, Math.round(Number(aiEditPrice) || 45000)),
              calories: Math.max(50, Math.round(Number(aiEditCal) || 450)),
              description: aiEditDesc.trim(),
            }
          : {
              name: aiEditName.trim(),
              address: aiEditAddress.trim(),
              phone: aiEditPhone.trim(),
            };
      await apiPatch(`/admin/ai-proposals/${encodeURIComponent(pr.id)}`, { payload });
      toast('Đã cập nhật bản nháp đề xuất AI (tự kiểm lại Lá Guard)', 'herb');
      setAiEditId(null);
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể lưu chỉnh sửa', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchApproveProposals = async (publishNow: boolean) => {
    if (!selectedProposalIds.length) return;
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/ai-proposals/batch-approve', {
        ids: selectedProposalIds,
        publish_now: publishNow,
        reason: publishNow
          ? `Admin duyệt & xuất bản hàng loạt ${selectedProposalIds.length} đề xuất AI`
          : `Admin duyệt thành nháp hàng loạt ${selectedProposalIds.length} đề xuất AI`,
      });
      toast(
        `Đã duyệt ${res.approved_count || 0}/${selectedProposalIds.length} đề xuất AI${res.skipped_count ? ` (bỏ qua ${res.skipped_count})` : ''}!`,
        'herb'
      );
      setSelectedProposalIds([]);
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Lỗi duyệt hàng loạt đề xuất AI', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleEnrichDish = async (d: AdminDish) => {
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/ai-proposals/enrich-dish', {
        dish_id: d.id,
        focus: 'Bổ sung mô tả hấp dẫn, chuẩn hóa định lượng nguyên liệu 2 người và 3 bước nấu ngắn gọn dễ làm',
      });
      setLastEnrichedDishName(d.name);
      setAiStatusFilter('pending_review');
      toast(res.note || `Agent AI đã soạn bản làm giàu công thức cho "${d.name}" — chờ Admin duyệt!`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể chạy AI bổ sung công thức', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const csvEscape = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const downloadCsvFile = (filename: string, content: string) => {
    const blob = new Blob(['\uFEFF' + content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleUploadCsvFile = async (file: File | undefined, target: 'dish' | 'place') => {
    if (!file) return;
    try {
      const text = await file.text();
      if (target === 'dish') {
        setDishCsvText(text);
        setDishCsvResult(null);
      } else {
        setCsvText(text);
        setCsvResult(null);
      }
      toast(`Đã nạp file "${file.name}" — bấm Chạy thử Dry-Run để kiểm tra dữ liệu`, 'herb');
    } catch {
      toast('Không đọc được file CSV', 'danger');
    }
  };

  const handleExportDishesCsv = () => {
    const header = 'id,name,region,ref_price,calories,allergen_tags,cms_status,is_demo';
    const rows = dishes.map((d) =>
      [
        d.id,
        d.name,
        d.region || '',
        d.ref_price ?? '',
        d.calories ?? '',
        (d.allergen_tags || []).join(';'),
        d.cms_status || d.cms?.status || 'published',
        Boolean(d.is_demo),
      ]
        .map(csvEscape)
        .join(',')
    );
    downloadCsvFile('taste-of-vietnam-dishes.csv', [header, ...rows].join('\n'));
    toast(`Đã xuất ${dishes.length} món ra file CSV (UTF-8)`, 'herb');
  };

  const handleExportPlacesCsv = () => {
    const header = 'id,name,address,phone,is_verified,paused,menu_count';
    const rows = places.map((p) =>
      [p.id, p.name, p.address || '', p.phone || '', Boolean(p.is_verified), Boolean(p.paused), p.menu_count ?? 0]
        .map(csvEscape)
        .join(',')
    );
    downloadCsvFile('taste-of-vietnam-places.csv', [header, ...rows].join('\n'));
    toast(`Đã xuất ${places.length} quán ăn ra file CSV (UTF-8)`, 'herb');
  };

  const openPlaceMenuHours = async (p: AdminPlace) => {
    if (menuHoursPlaceId === p.id) {
      setMenuHoursPlaceId(null);
      return;
    }
    setMenuHoursPlaceId(p.id);
    const full = await apiGet<any>(`/admin/places/${encodeURIComponent(p.id)}`).catch(() => null);
    if (!full) return;
    setMenuHoursVersion(full.cms?.version);
    setEditMenuItems(
      Array.isArray(full.menu)
        ? full.menu.map((m: any) => ({
            dish_id: m.dish_id || 'DISH-101',
            name: m.name || 'Món ăn',
            price: Number(m.price) || 45000,
            available: m.available !== false,
          }))
        : []
    );
    const weekly = full.opening_hours?.weekly || DEFAULT_HOURS.weekly;
    const nextHours: Record<string, [string, string]> = {};
    for (const dayKey of ['1', '2', '3', '4', '5', '6', '0']) {
      const slot = Array.isArray(weekly[dayKey]) && Array.isArray(weekly[dayKey][0]) ? weekly[dayKey][0] : ['06:30', '21:00'];
      nextHours[dayKey] = [String(slot[0] || '06:30'), String(slot[1] || '21:00')];
    }
    setEditWeeklyHours(nextHours);
    setBulkOpenTime(nextHours['1'][0]);
    setBulkCloseTime(nextHours['1'][1]);
  };

  const handleSavePlaceMenu = async (placeId: string) => {
    setBusy(true);
    try {
      const saved = await apiPatch<any>(`/admin/places/${encodeURIComponent(placeId)}/menu`, {
        version: menuHoursVersion,
        menu: editMenuItems,
        reason: 'Cập nhật thực đơn & giá món quán từ Admin CMS',
      });
      if (saved?.cms?.version !== undefined) setMenuHoursVersion(saved.cms.version);
      toast(`Đã lưu thực đơn (${editMenuItems.length} món) & ghi Audit Log`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể lưu thực đơn quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePlaceHours = async (placeId: string) => {
    setBusy(true);
    try {
      const weekly: Record<string, Array<[string, string]>> = {};
      for (const k of ['0', '1', '2', '3', '4', '5', '6']) {
        const pair = editWeeklyHours[k] || ['06:30', '21:00'];
        weekly[k] = [[pair[0], pair[1]]];
      }
      const saved = await apiPatch<any>(`/admin/places/${encodeURIComponent(placeId)}/hours`, {
        version: menuHoursVersion,
        opening_hours: { weekly },
        reason: 'Cập nhật giờ mở cửa 7 ngày từ Admin CMS',
      });
      if (saved?.cms?.version !== undefined) setMenuHoursVersion(saved.cms.version);
      toast('Đã lưu giờ mở cửa 7 ngày & ghi Audit Log', 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể lưu giờ mở cửa', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleDecideProposal = async (id: string, decision: 'approve' | 'reject', publishNow = true) => {
    setBusy(true);
    try {
      if (decision === 'approve') {
        const res = await apiPost<any>(`/admin/ai-proposals/${encodeURIComponent(id)}/approve`, {
          publish_now: publishNow,
          evidence: 'Admin đã kiểm tra công thức, dị ứng Lá Guard & xác nhận duyệt',
          reason: publishNow ? 'Duyệt & xuất bản đề xuất AI vào kho dữ liệu thật' : 'Duyệt đề xuất AI thành bản nháp',
        });
        toast(
          publishNow
            ? `Đã duyệt & xuất bản công khai "${res.created?.name || id}" (${res.created?.id || ''})!`
            : `Đã duyệt thành bản nháp "${res.created?.name || id}" (chờ bước 2)`,
          'herb'
        );
      } else {
        await apiPost(`/admin/ai-proposals/${encodeURIComponent(id)}/reject`, {
          reason: (aiRejectReasons[id] || 'Chưa đạt tiêu chuẩn nội dung hoặc trùng món').trim(),
        });
        toast('Đã từ chối đề xuất AI & lưu Audit Log', 'espresso');
      }
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Lỗi xử lý đề xuất AI', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleImportDishCsv = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/dishes/import', {
        csv: dishCsvText,
        dry_run: dryRun,
        auto_publish: dishCsvAutoPublish,
        reason: dryRun ? 'Chạy thử CSV món ăn' : 'Nhập hàng loạt món ăn từ CSV Admin CMS',
      });
      setDishCsvResult(res);
      toast(
        dryRun
          ? `Dry-Run hợp lệ: sẵn sàng thêm ${res.would_create || 0} món (trùng: ${res.duplicates?.length || 0})`
          : `Đã nhập thành công ${res.created || 0} món mới vào DB!`,
        'herb'
      );
      if (!dryRun) await loadAdminData();
    } catch (err) {
      setDishCsvResult({ error: (err as Error).message });
      toast((err as Error).message || 'CSV món ăn có lỗi', 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Admin OTP Login Handlers
  const handleRequestAdminOtp = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ dev_code?: string; channel?: string; sandbox?: boolean }>('/auth/otp/request', {
        phone: loginPhone.replace(/\s+/g, ''),
      });
      setOtpSent(true);
      if (r.dev_code) {
        setLoginCode(r.dev_code);
        setOtpHint(`Mã OTP Sandbox (${r.channel || 'sandbox'}): ${r.dev_code}`);
      } else {
        setOtpHint('Đã gửi mã OTP qua SMS.');
      }
      toast('Đã tạo mã OTP đăng nhập Admin', 'herb');
    } catch (e) {
      setOtpHint((e as Error).message || 'Không gửi được OTP');
      toast((e as Error).message || 'Lỗi gửi OTP', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAdminOtp = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ access_token?: string; role?: string }>('/auth/otp/verify', {
        phone: loginPhone.replace(/\s+/g, ''),
        code: loginCode.trim(),
      });
      if (r.access_token) setAuthToken(r.access_token);
      await loadMe();
      toast(`Đăng nhập thành công với vai trò: ${r.role || 'user'}`, 'herb');
    } catch (e) {
      toast((e as Error).message || 'Xác thực OTP thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const uploadPhotoFile = async (file: File | undefined, onUploaded: (url: string) => void) => {
    if (!file) return;
    setBusy(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDim: 1400,
        quality: 0.85,
        maxBytes: 1_500_000,
      });
      const res = await apiPost<{ url: string; id: string }>('/admin/media/upload', {
        data_url: dataUrl,
        filename: file.name,
        reason: `Tải ảnh ${file.name} lên CSDL từ Admin CMS`,
      });
      if (res.url) {
        onUploaded(res.url);
        toast(`Đã tải ảnh lên CSDL (${res.id})!`, 'herb');
      }
    } catch (err) {
      toast((err as Error).message || 'Không tải được ảnh lên máy chủ', 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Create real dish (+ optional verify & publish in 1 click)
  const handleCreateDish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dName.trim()) {
      toast('Vui lòng nhập tên món ăn', 'danger');
      return;
    }
    setBusy(true);
    try {
      const ingredients = dIng
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [rawName, rest] = line.split(':');
          const parts = (rest || '100 g').trim().split(/\s+/);
          const amount = Number(parts[0]) || 100;
          const unit = parts.slice(1).join(' ') || 'g';
          return { name: rawName.trim(), amount, unit };
        });
      const steps = dSteps
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const [title, minStr] = line.split('|');
          return { title: title.trim(), text: title.trim(), duration_min: Number(minStr?.trim()) || 5 };
        });

      const created = await apiPost<AdminDish>('/admin/dishes', {
        name: dName.trim(),
        region: dRegion,
        ref_price: Math.max(0, Math.round(Number(dPrice) || 45000)),
        calories: Math.max(0, Math.round(Number(dCal) || 480)),
        prep_minutes: Math.max(1, Math.round(Number(dPrep) || 25)),
        spice_level: 1,
        meal_slots: ['lunch', 'dinner'],
        description: dDesc.trim() || `${dName.trim()} chuẩn vị ${dRegion}.`,
        allergen_tags: dAllergens,
        ...(dImgKey.trim()
          ? {
              img_key: dImgKey.trim(),
              image_source: {
                author: dSourceAuthor.trim() || 'Admin CMS',
                url: dImgKey.trim().startsWith('http') ? dImgKey.trim() : '',
                license: 'Ảnh tải lên nội bộ Taste of Vietnam',
              },
            }
          : {}),
        ingredients: ingredients.length ? ingredients : [{ name: 'Nguyên liệu chính', amount: 200, unit: 'g' }],
        steps: steps.length ? steps : [{ title: 'Chế biến món ăn', text: 'Nấu chín và thưởng thức nóng', duration_min: 15 }],
        source: { author: dSourceAuthor.trim() || 'Admin CMS', url: '', license: 'Nội bộ Taste of Vietnam' },
        reason: 'Nhập món mới từ Admin CMS',
      });

      if (dAutoPublish && created.id) {
        const verified = await apiPost<AdminDish>(`/admin/dishes/${encodeURIComponent(created.id)}/verify`, {
          version: created.cms?.version,
          allergen_verified: true,
          diet_verified: true,
          evidence: 'Đã rà soát nguyên liệu & thẻ dị ứng khi nhập liệu tại Admin CMS',
          reason: 'Xác minh an toàn món mới',
        });
        await apiPost<AdminDish>(`/admin/dishes/${encodeURIComponent(created.id)}/publish`, {
          version: verified.cms?.version,
          reason: 'Xuất bản công khai từ Admin CMS',
        });
        toast(`Đã tạo & xuất bản công khai món "${created.name}" (${created.id})!`, 'herb');
      } else {
        toast(`Đã lưu bản nháp món "${created.name}" (${created.id})`, 'herb');
      }
      setDName('');
      setDDesc('');
      setDImgKey('');
      setDAllergens([]);
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể lưu món mới', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyDish = async (d: AdminDish) => {
    setBusy(true);
    try {
      await apiPost(`/admin/dishes/${encodeURIComponent(d.id)}/verify`, {
        version: d.cms?.version,
        allergen_verified: true,
        diet_verified: true,
        evidence: 'Xác minh dị ứng & chế độ ăn tại Admin CMS',
        reason: 'Xác minh an toàn công thức',
      });
      toast(`Đã xác minh an toàn món ${d.name}`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Xác minh thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishDish = async (d: AdminDish) => {
    setBusy(true);
    try {
      await apiPost(`/admin/dishes/${encodeURIComponent(d.id)}/publish`, {
        version: d.cms?.version,
        reason: 'Xuất bản công khai từ Admin CMS',
      });
      toast(`Đã xuất bản công khai món ${d.name}`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Xuất bản thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleDishVisibility = async (d: AdminDish) => {
    const isHidden = Boolean(d.hidden ?? d.admin_hidden);
    setBusy(true);
    try {
      await apiPost(`/admin/dishes/${encodeURIComponent(d.id)}/visibility`, {
        hidden: !isHidden,
        reason: !isHidden ? 'Ẩn món từ Admin CMS' : 'Hiện lại món từ Admin CMS',
      });
      toast(!isHidden ? `Đã ẩn món ${d.name}` : `Đã hiện lại món ${d.name}`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Lỗi cập nhật hiển thị', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleAddAllergen = async (d: AdminDish) => {
    const tag = extraAllergenByDish[d.id];
    if (!tag) return;
    setBusy(true);
    try {
      const next = Array.from(new Set([...(d.allergen_tags || []), tag]));
      await apiPost(`/admin/dishes/${encodeURIComponent(d.id)}/allergens`, {
        allergen_tags: next,
        reason: `Bổ sung thẻ dị ứng ${tag} từ Admin CMS`,
      });
      toast(`Đã bổ sung thẻ dị ứng ${ALLERGY_LABEL[tag] || tag} cho ${d.name}`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể cập nhật thẻ dị ứng', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const startEditDish = async (d: AdminDish) => {
    setEditDishId(d.id);
    setEditConflict(null);
    setEditName(d.name || '');
    setEditPrice(String(d.ref_price || 45000));
    setEditCal(String(d.calories || 450));
    setEditDesc(d.description || '');
    setEditImgKey((d as AdminDish & { img_key?: string }).img_key || '');
    const [full, alg] = await Promise.all([
      apiGet<AdminDish & { img_key?: string }>(`/admin/dishes/${encodeURIComponent(d.id)}`).catch(() => null),
      apiGet<{ dish?: { locked: string[]; because: Record<string, string[]>; allergen_tags: string[] } }>(`/admin/dishes/${encodeURIComponent(d.id)}/allergens`).catch(() => null),
    ]);
    if (full) {
      setEditDishVersion(full.cms?.version);
      if (full.description) setEditDesc(full.description);
      if (full.img_key) setEditImgKey(full.img_key);
    }
    if (alg?.dish) {
      setAllergenViewByDish((m) => ({ ...m, [d.id]: alg.dish! }));
    }
  };

  const saveEditDish = async (id: string) => {
    setBusy(true);
    setEditConflict(null);
    try {
      await apiPatch(`/admin/dishes/${encodeURIComponent(id)}`, {
        version: editDishVersion,
        name: editName.trim(),
        ref_price: Math.max(0, Math.round(Number(editPrice) || 45000)),
        calories: Math.max(0, Math.round(Number(editCal) || 450)),
        description: editDesc.trim() || undefined,
        ...(editImgKey.trim()
          ? {
              img_key: editImgKey.trim(),
              image_source: {
                author: 'Admin CMS',
                url: editImgKey.trim().startsWith('http') ? editImgKey.trim() : '',
                license: 'Ảnh tải lên nội bộ Taste of Vietnam',
              },
            }
          : {}),
        reason: 'Cập nhật thông tin món từ Admin CMS',
      });
      toast(`Đã cập nhật món "${editName.trim()}" & ghi Audit Log`, 'herb');
      setEditDishId(null);
      await loadAdminData();
    } catch (err) {
      const m = (err as Error).message || 'Không thể cập nhật món ăn';
      if (m.includes('409') || /phiên bản|xung đột|version/i.test(m)) {
        setEditConflict(`Xung đột phiên bản (409): ${m}. Nội dung bạn nhập vẫn được giữ nguyên — hãy tải phiên bản mới nhất rồi lưu lại.`);
      } else {
        toast(m, 'danger');
      }
    } finally {
      setBusy(false);
    }
  };

  const openDishVersions = async (id: string) => {
    if (versionsDishId === id) {
      setVersionsDishId(null);
      return;
    }
    setVersionsDishId(id);
    const res = await apiGet<{ items?: Array<{ version: number; created_at?: string; snapshot?: { name?: string; ref_price?: number } }> }>(
      `/admin/dishes/${encodeURIComponent(id)}/versions`
    ).catch(() => ({ items: [] }));
    setDishVersions(res.items || []);
  };

  const openPlaceVersions = async (id: string) => {
    if (versionsPlaceId === id) {
      setVersionsPlaceId(null);
      return;
    }
    setVersionsPlaceId(id);
    const res = await apiGet<{ items?: Array<{ version: number; created_at?: string; snapshot?: { name?: string; address?: string } }> }>(
      `/admin/places/${encodeURIComponent(id)}/versions`
    ).catch(() => ({ items: [] }));
    setPlaceVersions(res.items || []);
  };

  const handleRestoreDishVersion = async (dishId: string, restoreVersion: number) => {
    setBusy(true);
    try {
      const full = await apiGet<AdminDish>(`/admin/dishes/${encodeURIComponent(dishId)}`);
      await apiPost(`/admin/dishes/${encodeURIComponent(dishId)}/restore`, {
        version: full.cms?.version,
        restore_version: restoreVersion,
        reason: `Khôi phục phiên bản v${restoreVersion} từ Admin CMS`,
      });
      toast(`Đã khôi phục phiên bản v${restoreVersion} thành bản nháp (cần xác minh lại trước khi xuất bản)`, 'herb');
      await loadAdminData();
      const res = await apiGet<{ items?: any[] }>(`/admin/dishes/${encodeURIComponent(dishId)}/versions`).catch(() => ({ items: [] }));
      setDishVersions(res.items || []);
    } catch (err) {
      toast((err as Error).message || 'Không thể khôi phục phiên bản', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const startEditPlace = async (p: AdminPlace) => {
    setEditPlaceId(p.id);
    setEditPlaceName(p.name || '');
    setEditPlaceAddress(p.address || '');
    setEditPlacePhone(p.phone || '');
    const full = await apiGet<any>(`/admin/places/${encodeURIComponent(p.id)}`).catch(() => null);
    if (full) {
      setEditPlaceVersion(full.cms?.version);
      setEditPlacePhone(full.phone || '');
      setEditPlaceLat(full.lat != null ? String(full.lat) : '');
      setEditPlaceLng(full.lng != null ? String(full.lng) : '');
      setEditPlaceAc(Boolean(full.has_ac));
      setEditPlaceKids(Boolean(full.has_kids_seat));
      setEditPlaceGrab(full.links?.grabfood || '');
      setEditPlaceShopee(full.links?.shopeefood || '');
      setEditPlaceXanh(full.links?.xanhsm || '');
      setEditPlaceBe(full.links?.befood || '');
    }
  };

  const saveEditPlace = async (id: string) => {
    setBusy(true);
    try {
      const links: Record<string, string> = {};
      links.grabfood = editPlaceGrab.trim();
      links.shopeefood = editPlaceShopee.trim();
      links.xanhsm = editPlaceXanh.trim();
      links.befood = editPlaceBe.trim();
      await apiPatch(`/admin/places/${encodeURIComponent(id)}`, {
        version: editPlaceVersion,
        name: editPlaceName.trim(),
        address: editPlaceAddress.trim(),
        phone: editPlacePhone.trim(),
        ...(editPlaceLat.trim() && Number.isFinite(Number(editPlaceLat)) ? { lat: Number(editPlaceLat) } : {}),
        ...(editPlaceLng.trim() && Number.isFinite(Number(editPlaceLng)) ? { lng: Number(editPlaceLng) } : {}),
        has_ac: editPlaceAc,
        has_kids_seat: editPlaceKids,
        links,
        reason: 'Cập nhật thông tin, tiện ích & liên kết quán từ Admin CMS',
      });
      toast(`Đã cập nhật đầy đủ hồ sơ quán "${editPlaceName.trim()}"`, 'herb');
      setEditPlaceId(null);
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể cập nhật quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleApprovePlace = async (p: AdminPlace) => {
    setBusy(true);
    try {
      const full = await apiGet<AdminPlace>(`/admin/places/${encodeURIComponent(p.id)}`).catch(() => p);
      await apiPost(`/admin/places/${encodeURIComponent(p.id)}/approve`, {
        version: full.cms?.version,
        evidence: 'Xác minh địa chỉ & thực đơn từ Admin CMS',
        reason: 'Duyệt xác minh quán từ Admin CMS',
      });
      toast(`Đã duyệt xác minh quán "${p.name}"`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể duyệt quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Create real place (+ optional approve)
  const handleCreatePlace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pName.trim() || !pAddress.trim()) {
      toast('Vui lòng nhập tên quán và địa chỉ', 'danger');
      return;
    }
    setBusy(true);
    try {
      const chosenDish = dishes.find((x) => x.id === pMenuDishId);
      const created = await apiPost<AdminPlace>('/admin/places', {
        name: pName.trim(),
        address: pAddress.trim(),
        phone: pPhone.trim(),
        lat: Number(pLat) || 10.9574,
        lng: Number(pLng) || 106.8426,
        ...(pImgKey.trim()
          ? {
              img_key: pImgKey.trim(),
              image_source: { author: 'Admin Taste of Vietnam', url: '', license: 'Nội bộ Taste of Vietnam' },
            }
          : {}),
        opening_hours: DEFAULT_HOURS,
        menu: [
          {
            dish_id: pMenuDishId,
            name: chosenDish?.name || 'Món đặc trưng',
            price: Math.max(0, Math.round(Number(pMenuPrice) || 50000)),
            available: true,
          },
        ],
        source: { author: 'Admin CMS', url: '', license: 'Khảo sát thực địa' },
        evidence: 'Xác minh địa chỉ & thực đơn khi nhập từ Admin CMS',
        reason: 'Thêm quán mới từ Admin CMS',
      });
      if (pAutoApprove && created.id) {
        await apiPost(`/admin/places/${encodeURIComponent(created.id)}/approve`, {
          version: created.cms?.version,
          evidence: 'Duyệt xác minh quán mới tại Biên Hòa',
          reason: 'Duyệt xác minh quán từ Admin CMS',
        });
        toast(`Đã tạo & duyệt xác minh quán "${created.name}" (${created.id})!`, 'herb');
      } else {
        toast(`Đã thêm quán "${created.name}" vào hàng đợi xác minh`, 'herb');
      }
      setPName('');
      setPAddress('');
      setPImgKey('');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể thêm quán', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleImportCsv = async (dryRun: boolean) => {
    setBusy(true);
    try {
      const res = await apiPost<any>('/admin/places/import', {
        csv: csvText,
        dry_run: dryRun,
        reason: dryRun ? 'Chạy thử CSV quán' : 'Nhập CSV quán từ Admin CMS',
      });
      setCsvResult(res);
      toast(
        dryRun
          ? `Dry-Run hợp lệ: sẵn sàng tạo ${res.would_create || 0} quán (trùng: ${res.duplicates?.length || 0})`
          : `Đã nhập thành công ${res.created || 0} quán vào hệ thống!`,
        'herb',
      );
      if (!dryRun) await loadAdminData();
    } catch (err) {
      setCsvResult({ error: (err as Error).message });
      toast((err as Error).message || 'CSV có lỗi kiểm tra', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleClaimDecision = async (id: string, decision: 'approve' | 'reject') => {
    setBusy(true);
    try {
      await apiPost(`/admin/claims/${encodeURIComponent(id)}/${decision}`, {
        reason: decision === 'approve' ? 'Đủ bằng chứng chủ quán hợp lệ' : 'Chưa đủ giấy tờ xác minh',
      });
      toast(decision === 'approve' ? 'Đã duyệt hồ sơ chủ quán' : 'Đã từ chối hồ sơ', 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Thao tác thất bại', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleReportResolve = async (id: string, status: 'resolved' | 'rejected') => {
    setBusy(true);
    try {
      await apiPatch(`/admin/reports/${encodeURIComponent(id)}`, {
        status,
        reason: reportReason.trim() || (status === 'resolved' ? 'Đã kiểm tra & xử lý báo cáo' : 'Không đủ cơ sở xử lý'),
      });
      toast('Đã cập nhật trạng thái báo cáo', 'herb');
      setReportReason('');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Lỗi xử lý báo cáo', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAdminLogin = async () => {
    setBusy(true);
    try {
      const r = await apiPost<{ dev_code?: string }>('/auth/otp/request', { phone: '0900000001' });
      if (!r.dev_code) {
        setLoginPhone('0900000001');
        setOtpSent(true);
        setOtpHint('Nhập mã OTP gửi tới 0900000001');
        return;
      }
      const v = await apiPost<{ access_token?: string; role?: string }>('/auth/otp/verify', {
        phone: '0900000001',
        code: r.dev_code,
      });
      if (v.access_token) setAuthToken(v.access_token);
      await loadMe();
      toast(`Đã đăng nhập nhanh Admin (${v.role || 'super_admin'})`, 'herb');
    } catch (err) {
      toast((err as Error).message || 'Không thể đăng nhập nhanh Admin', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (userId: string, role: string) => {
    setBusy(true);
    try {
      await apiPost(`/admin/users/${encodeURIComponent(userId)}/role`, {
        role,
        reason: `Cập nhật vai trò sang ${role} từ Admin CMS`,
      });
      toast(`Đã cập nhật vai trò người dùng sang ${role}`, 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể đổi vai trò', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLock = async (userId: string, locked: boolean) => {
    setBusy(true);
    try {
      await apiPost(`/admin/users/${encodeURIComponent(userId)}/${locked ? 'unlock' : 'lock'}`, {
        reason: lockReasonInput.trim() || (locked ? 'Mở khóa tài khoản từ Admin CMS' : 'Khóa tài khoản vi phạm từ Admin CMS'),
      });
      setLockReasonInput('');
      toast(locked ? 'Đã mở khóa tài khoản' : 'Đã khóa tài khoản (chặn 403 ngay lập tức)', 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Không thể cập nhật trạng thái khóa', 'danger');
    } finally {
      setBusy(false);
    }
  };

  const handlePurgeDemo = async () => {
    if (!demoInfo?.confirm_token) {
      toast('Thiếu mã xác nhận bước 1 — tải lại dữ liệu demo', 'danger');
      return;
    }
    setBusy(true);
    try {
      await apiPost('/admin/demo-data/purge', {
        confirm_token: demoInfo.confirm_token,
        confirm_text: demoPhrase.trim(),
        reason: 'Dọn toàn bộ dữ liệu demo từ Admin CMS',
      });
      setDemoPhrase('');
      toast('Đã dọn sạch toàn bộ dữ liệu demo thật trên máy chủ!', 'herb');
      await loadAdminData();
    } catch (err) {
      toast((err as Error).message || 'Chưa khớp cụm từ xác nhận "XÓA DỮ LIỆU DEMO"', 'danger');
    } finally {
      setBusy(false);
    }
  };

  // Gate when not yet logged in as Admin
  if (authLoading) {
    return (
      <div className="p-8 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-center text-[14px] text-[var(--tov-text-muted)]">
        Đang kiểm tra phiên đăng nhập Quản trị viên...
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-[580px] mx-auto p-7 rounded-[26px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-5">
        <AuthPanel
          defaultTab={authConfig && !authConfig.has_super_admin ? 'register' : 'login'}
          defaultAccountType="admin"
          title={
            authConfig && !authConfig.has_super_admin
              ? 'Khởi tạo tài khoản Super Admin đầu tiên'
              : 'Đăng nhập Admin CMS (Tài khoản Quản trị)'
          }
          subtitle={
            authConfig && !authConfig.has_super_admin
              ? 'Hệ thống chưa có Quản trị viên cấp cao. Hãy tạo tài khoản Admin thật bằng Email & Mật khẩu để quản lý kho món, quán ăn, Agent AI và phân quyền.'
              : `Phiên hiện tại là ${authMe?.role && authMe.role !== 'guest' ? authMe.role : 'khách chưa đăng nhập'}. Vui lòng đăng nhập bằng Email hoặc Số điện thoại Quản trị viên đã được cấp quyền.`
          }
          onSuccess={() => loadMe()}
        />

        {authConfig?.otp_sandbox && (
          <div className="space-y-3 pt-4 border-t border-[var(--tov-border-hairline)]">
            <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">
              CHẾ ĐỘ SANDBOX OTP ĐANG BẬT (OTP_SANDBOX=true)
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={handleQuickAdminLogin}
              className="w-full py-2.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[13px] font-semibold cursor-pointer disabled:opacity-50"
            >
              ⚡ Đăng nhập nhanh Super Admin Sandbox (0900000001)
            </button>
            <div className="flex gap-2">
              <input
                value={loginPhone}
                onChange={(e) => setLoginPhone(e.target.value)}
                placeholder="0900000001"
                className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleRequestAdminOtp}
                className="shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                Lấy mã OTP
              </button>
            </div>
            {otpHint && (
              <div className="px-4 py-2 rounded-[12px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] font-medium">
                {otpHint}
              </div>
            )}
            {otpSent && (
              <div className="flex gap-2">
                <input
                  value={loginCode}
                  onChange={(e) => setLoginCode(e.target.value)}
                  placeholder="Nhập mã 6 số..."
                  className="flex-1 min-w-0 px-3.5 sm:px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px] tracking-[0.2em] font-semibold"
                />
                <button
                  type="button"
                  disabled={busy || loginCode.trim().length < 6}
                  onClick={handleVerifyAdminOtp}
                  className="shrink-0 whitespace-nowrap px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  Xác thực
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const draftDishes = dishes.filter((d) => (d.cms_status || d.cms?.status) === 'draft' || d.safety_status === 'pending');
  const myPerms = ROLE_PERMS[authMe?.role || ''] || ROLE_PERMS.super_admin;
  const badgeFor = (id: AdminView): number => {
    if (id === 'ai_copilot') return stats?.ai_proposals?.pending_review ?? aiCounts.pending_review ?? 0;
    if (id === 'scaler') return draftDishes.length;
    if (id === 'places') {
      return (
        (stats?.places?.pending_verification ?? 0) +
        (stats?.claims?.pending_review ?? 0) +
        merchantProfileChanges.length +
        merchantPhotos.filter((x) => x.status === 'pending_review').length +
        merchantMenuQueue.length
      );
    }
    if (id === 'ocr') return stats?.ocr?.pending_review ?? ocrQueue.length ?? 0;
    if (id === 'reports') return stats?.reports?.pending ?? 0;
    if (id === 'ads') return stats?.ads?.pending_review ?? 0;
    if (id === 'rbac') return pendingDeletions.length;
    return 0;
  };

  const visibleHubs = ADMIN_HUBS.map((hub) => ({
    ...hub,
    tabs: hub.tabs.filter((t) => myPerms.has(t.perm)),
  })).filter((hub) => hub.tabs.length > 0);
  const activeHub = visibleHubs.find((hub) => hub.tabs.some((t) => t.id === view)) || visibleHubs[0];
  const activeTabDef = activeHub?.tabs.find((t) => t.id === view) || activeHub?.tabs[0];
  const hubBadge = (hub: AdminHubDef) => hub.tabs.reduce((sum, t) => sum + badgeFor(t.id), 0);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-4 lg:gap-6 items-start">
      {/* Mobile Clean 7-Hub Horizontal Pill Strip (< lg) */}
      <div className="lg:hidden space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {visibleHubs.map((hub) => {
            const isActive = hub.id === activeHub?.id;
            const count = hubBadge(hub);
            return (
              <button
                key={hub.id}
                type="button"
                onClick={() => setView(hub.tabs[0].id)}
                className={`px-3 py-1.5 rounded-full text-[12.5px] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 border transition-colors ${
                  isActive
                    ? 'bg-[var(--tov-espresso)] text-white border-[var(--tov-espresso)] font-semibold'
                    : 'bg-[var(--tov-bg-surface)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)] font-medium'
                }`}
              >
                <span>{hub.icon}</span>
                <span>{hub.shortLabel}</span>
                {count > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold">
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Ultra-Clean 7-Hub Sticky Sidebar */}
      <aside className="hidden lg:flex lg:sticky lg:top-4 p-2.5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex-col gap-1">
        <div className="flex items-center justify-between px-3 py-2 mb-1 border-b border-[var(--tov-border-hairline)]">
          <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-[var(--tov-text-muted)]">
            PHÂN HỆ QUẢN TRỊ
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10px] font-bold">
            {visibleHubs.length} mục
          </span>
        </div>
        {visibleHubs.map((hub) => {
          const isActive = hub.id === activeHub?.id;
          const count = hubBadge(hub);
          return (
            <button
              key={hub.id}
              type="button"
              onClick={() => setView(hub.tabs[0].id)}
              className={`px-3 py-2.5 rounded-[12px] text-[13px] text-left cursor-pointer flex items-center justify-between gap-2 transition-all ${
                isActive
                  ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold shadow-2xs'
                  : 'text-[var(--tov-text-secondary)] hover:bg-[var(--tov-bg-canvas)] hover:text-[var(--tov-text-primary)] font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <span className="text-[15px] leading-none shrink-0">{hub.icon}</span>
                <span className="leading-snug">{hub.label}</span>
              </span>
              {count > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[10px] font-bold shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
        <div className="mt-2 pt-2.5 px-3 border-t border-[var(--tov-border-hairline)] flex items-center justify-between text-[11px] text-[var(--tov-text-muted)]">
          <span>Quyền: <strong className="text-[var(--tov-text-primary)]">{authMe?.role}</strong></span>
          <button
            type="button"
            onClick={() => setCmdSearchOpen(true)}
            className="px-2 py-0.5 rounded bg-[var(--tov-bg-elevated)] text-[10px] font-bold hover:text-[var(--tov-text-primary)] cursor-pointer"
          >
            Tìm nhanh
          </button>
        </div>
      </aside>

      <div className="space-y-4 min-w-0">
        {/* Clean Context Breadcrumb + Command Bar + Sub-Tab Strip */}
        <div className="p-3.5 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-1.5 text-[12.5px] min-w-0">
              <span className="text-[var(--tov-text-muted)] font-medium hidden sm:inline">Quản trị</span>
              <span className="text-[var(--tov-text-muted)] hidden sm:inline">›</span>
              <span className="font-semibold text-[var(--tov-text-primary)]">{activeHub?.icon} {activeHub?.label}</span>
              {activeHub && activeHub.tabs.length > 1 && activeTabDef && (
                <>
                  <span className="text-[var(--tov-text-muted)]">›</span>
                  <span className="text-[var(--tov-brand-primary)] font-semibold truncate">{activeTabDef.label}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto sm:flex-initial justify-end min-w-0">
              <button
                type="button"
                onClick={() => setCmdSearchOpen(true)}
                className="flex-1 min-w-0 sm:flex-initial sm:w-[270px] px-3 sm:px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/50 text-left text-[12px] text-[var(--tov-text-muted)] flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="truncate">🔍 Tìm Món, Quán, User, Đặt bàn...</span>
                <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-[var(--tov-bg-elevated)] text-[10px] font-bold shrink-0">Tìm</span>
              </button>
              {(actionInbox?.total_pending ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => setView('overview')}
                  className="px-2.5 sm:px-3 py-1.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-bold cursor-pointer shrink-0 whitespace-nowrap"
                >
                  📥 {actionInbox?.total_pending}
                </button>
              )}
              <button
                type="button"
                onClick={loadAdminData}
                title="Làm mới dữ liệu"
                className="px-2.5 sm:px-3 py-1.5 rounded-full border border-[var(--tov-border-hairline)] hover:bg-[var(--tov-bg-canvas)] text-[11.5px] font-semibold cursor-pointer shrink-0"
              >
                ↻
              </button>
            </div>
          </div>

          {activeHub && activeHub.tabs.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-2 border-t border-[var(--tov-border-hairline)]">
              {activeHub.tabs.map((tab) => {
                const isSubActive = view === tab.id;
                const count = badgeFor(tab.id);
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setView(tab.id)}
                    className={`px-3.5 py-1.5 rounded-full text-[12.5px] whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5 transition-all ${
                      isSubActive
                        ? 'bg-[var(--tov-espresso)] text-white font-semibold'
                        : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] hover:text-[var(--tov-text-primary)] font-medium border border-[var(--tov-border-hairline)]'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {count > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                          isSubActive ? 'bg-[var(--tov-brand-primary)] text-white' : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {view === 'overview' && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              {(
                [
                  ['Kho món ăn', `${stats?.dishes?.total ?? dishCount}`, `${stats?.dishes?.with_recipe ?? 0} có công thức · ${stats?.dishes?.demo ?? 0} demo`, 'dishes'],
                  ['Quán xác minh', `${stats?.places?.verified ?? 0}/${stats?.places?.total ?? placeCount}`, `${stats?.places?.pending_verification ?? 0} chờ duyệt · ${stats?.places?.paused ?? 0} tạm dừng`, 'places'],
                  ['Người dùng thật', `${stats?.users?.total ?? 0}`, `+${stats?.users?.new_7d ?? 0} (7 ngày) · ${stats?.users?.locked ?? 0} bị khóa`, 'rbac'],
                  ['Hàng đợi cần duyệt', `${actionInbox?.total_pending ?? ((stats?.claims?.pending_review ?? 0) + (stats?.reports?.pending ?? 0) + (stats?.ai_proposals?.pending_review ?? aiCounts.pending_review) + (stats?.ocr?.pending_review ?? 0) + (stats?.ads?.pending_review ?? 0))}`, `${stats?.ai_proposals?.pending_review ?? aiCounts.pending_review} AI · ${stats?.reports?.pending ?? 0} báo cáo · ${merchantMenuQueue.length + merchantProfileChanges.length} quán`, 'ai_copilot'],
                  ['Măm AI & Vision', `${stats?.mam_chat?.conversations ?? 0} hội thoại`, `${stats?.mam_chat?.user_messages ?? 0} tin nhắn · ${stats?.ai_images?.today ?? 0} ảnh hôm nay`, 'mam_ops'],
                  ['Đặt bàn & Chuyển quán', `${stats?.bookings?.total ?? 0} đặt bàn`, `${stats?.order_redirects?.total ?? 0} lượt bấm Grab/Maps/Gọi`, 'redirects'],
                  ['Đóng góp & Game', `${stats?.community?.contributions_pending ?? 0} chờ duyệt`, `${stats?.gamification?.minigame_plays ?? 0} lượt game · ${stats?.gamification?.active_quests ?? 4} nhiệm vụ`, 'contributions'],
                  ['Voucher & Di sản', `${stats?.vouchers?.active ?? 0} voucher`, `${stats?.heritage?.stories ?? 0} bài di sản · ${stats?.heritage?.trails ?? 0} Food Trail`, 'heritage'],
                ] as Array<[string, string, string, AdminView]>
              ).map(([k, v, sub, target]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setView(target)}
                  className="p-3.5 sm:p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)]/60 text-left transition-all cursor-pointer group min-w-0"
                >
                  <div className="text-[10px] sm:text-[10.5px] font-semibold uppercase tracking-[0.09em] text-[var(--tov-text-muted)] group-hover:text-[var(--tov-brand-primary)]">{k}</div>
                  <div className="font-editorial font-semibold text-[21px] sm:text-[26px] leading-tight mt-1 tabular-nums">{v}</div>
                  <div className="text-[11px] sm:text-[11.5px] text-[var(--tov-herb)] mt-1 leading-snug line-clamp-2">{sub}</div>
                </button>
              ))}
            </div>

            {/* 7-Day Real Activity Trend Chart + Unified Action Inbox */}
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
              {/* 7-Day Time-Series */}
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                      BIỂU ĐỒ HOẠT ĐỘNG 7 NGÀY THẬT (DB)
                    </div>
                    <h3 className="font-editorial font-semibold text-[19px]">Nhịp độ Vận hành Hệ thống</h3>
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">User · Đặt bàn · Măm AI · Audit</span>
                </div>
                {Array.isArray(stats?.timeseries_7d) && stats.timeseries_7d.length > 0 ? (() => {
                  const series: any[] = stats.timeseries_7d;
                  const maxVal = Math.max(1, ...series.map((d) => (d.new_users || 0) + (d.bookings || 0) + (d.redirects || 0) + (d.mam_messages || 0) + (d.audit_actions || 0)));
                  return (
                    <div className="grid grid-cols-7 gap-2 items-end h-[132px] pt-3">
                      {series.map((d) => {
                        const total = (d.new_users || 0) + (d.bookings || 0) + (d.redirects || 0) + (d.mam_messages || 0) + (d.audit_actions || 0);
                        const pct = Math.max(8, Math.round((total / maxVal) * 100));
                        return (
                          <div
                            key={d.day}
                            className="flex flex-col items-center gap-1 h-full justify-end"
                            title={`${d.day}: ${d.new_users} user mới, ${d.bookings} đặt bàn, ${d.redirects} chuyển quán, ${d.mam_messages} tin Măm, ${d.audit_actions} audit`}
                          >
                            <span className="text-[10.5px] font-bold tabular-nums text-[var(--tov-text-secondary)]">{total}</span>
                            <div className="w-full max-w-[34px] rounded-t-[8px] bg-[var(--tov-brand-primary)]/85 transition-all" style={{ height: `${pct}%` }} />
                            <span className="text-[10px] text-[var(--tov-text-muted)]">{d.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })() : (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Đang tổng hợp dữ liệu 7 ngày gần nhất...</p>
                )}
              </div>

              {/* Unified 8-Queue Action Inbox */}
              <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                      HỘP THƯ CẦN DUYỆT HỢP NHẤT (8 HÀNG ĐỢI)
                    </div>
                    <h3 className="font-editorial font-semibold text-[19px]">
                      {actionInbox?.total_pending ?? 0} mục đang chờ xử lý
                    </h3>
                  </div>
                </div>
                {!actionInbox || actionInbox.items.length === 0 ? (
                  <div className="p-4 rounded-[14px] bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[13px] font-medium">
                    ✓ Tất cả 8 hàng đợi kiểm duyệt đều đã sạch — không còn tồn đọng!
                  </div>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)] max-h-[210px] overflow-y-auto pr-1 text-[12.5px]">
                    {actionInbox.items.slice(0, 12).map((it) => (
                      <div key={`${it.queue}-${it.id}`} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold flex items-center gap-1.5">
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10px] font-bold shrink-0">
                              {it.queue_label}
                            </span>
                            <span className="truncate">{it.title}</span>
                          </div>
                          <div className="text-[11px] text-[var(--tov-text-muted)] truncate">{it.subtitle}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setView(it.target_view as AdminView)}
                          className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11px] font-semibold shrink-0 cursor-pointer"
                        >
                          Xử lý →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="p-5 rounded-[22px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-[15px]">Trung tâm Điều hành Taste of Vietnam · PostgreSQL + PostGIS</div>
                <div className="text-[13px] text-[var(--tov-text-muted)]">
                  Phiên quản trị <strong>{authMe?.email || authMe?.phone || authMe?.id}</strong> ({authMe?.role}). Mọi thao tác đều ghi Audit Log đồng giao dịch.
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiGet<any>('/admin/allergen-audit');
                      setAllergenAudit(res);
                      toast(
                        res.missing_count === 0
                          ? `Lá Guard 100% an toàn (${res.checked} món đã kiểm tra, 0 thiếu nhãn)!`
                          : `Phát hiện ${res.missing_count} món cần bổ sung nhãn dị ứng!`,
                        res.missing_count === 0 ? 'herb' : 'danger'
                      );
                    } catch (err) {
                      toast((err as Error).message || 'Không chạy được kiểm tra dị ứng', 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12.5px] font-semibold cursor-pointer"
                >
                  🛡 Kiểm tra Lá Guard toàn kho
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const rep = await apiGet<any>('/admin/reports/executive-summary');
                      const blob = new Blob([JSON.stringify(rep, null, 2)], { type: 'application/json;charset=utf-8' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `taste-of-vietnam-executive-report-${new Date().toISOString().slice(0, 10)}.json`;
                      document.body.appendChild(a);
                      a.click();
                      a.remove();
                      URL.revokeObjectURL(url);
                      toast(`Đã xuất Báo cáo Điều hành (${rep.catalog?.recipe_coverage_pct ?? 0}% phủ công thức)`, 'herb');
                    } catch (err) {
                      toast((err as Error).message || 'Không xuất được báo cáo', 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12.5px] font-semibold cursor-pointer"
                >
                  📊 Xuất Báo cáo Điều hành
                </button>
                <button type="button" onClick={() => setView('ai_copilot')} className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer">
                  ✨ Agent AI ({aiCounts.pending_review})
                </button>
                <button type="button" onClick={() => setView('dishes')} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer">
                  + Nhập món / CSV
                </button>
                <button type="button" onClick={() => setView('places')} className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer">
                  + Nhập quán / CSV
                </button>
              </div>
            </div>

            {allergenAudit && (
              <div className={`p-4 rounded-[18px] border text-[13px] space-y-2 ${allergenAudit.missing_count === 0 ? 'bg-[var(--tov-herb-soft)] border-[var(--tov-herb)]/30 text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] border-[var(--tov-danger)]/30 text-[var(--tov-danger)]'}`}>
                <div className="flex items-center justify-between gap-2 font-semibold">
                  <span>
                    {allergenAudit.missing_count === 0
                      ? `✓ Đã rà soát ${allergenAudit.checked} món ăn — 0 món thiếu nhãn dị ứng Lá Guard!`
                      : `⚠️ Đã rà soát ${allergenAudit.checked} món — phát hiện ${allergenAudit.missing_count} món thiếu nhãn dị ứng:`}
                  </span>
                  <button type="button" onClick={() => setAllergenAudit(null)} className="text-[11.5px] underline cursor-pointer">Đóng</button>
                </div>
                {allergenAudit.missing.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 text-[11.5px]">
                    {allergenAudit.missing.map((m) => (
                      <span key={m.id} className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-surface)] text-[var(--tov-text-primary)]">
                        {m.name}: thiếu {m.missing.map((t) => ALLERGY_LABEL[t] || t).join(', ')}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {(view === 'community' || view === 'vouchers' || view === 'heritage') && (
          <AdminExtendedPanels
            mode={view}
            dishes={dishes.map((d) => ({ id: d.id, name: d.name }))}
            places={places.map((p) => ({ id: p.id, name: p.name }))}
            onMutated={loadAdminData}
          />
        )}

        {(view === 'mam_ops' || view === 'redirects' || view === 'reference') && (
          <AdminOpsConsole
            mode={view}
            onOpenRecipeEditor={(d) => setRecipeEditorDish(d)}
            onMutated={loadAdminData}
          />
        )}

        {(view === 'growth' || view === 'tickets') && (
          <AdminGrowthTicketsPanel
            mode={view}
            dishes={dishes.map((d) => ({ id: d.id, name: d.name }))}
            onMutated={loadAdminData}
          />
        )}

        {(view === 'areas' || view === 'allergen_rules' || view === 'simulator') && (
          <AdminToolsPanel mode={view} onMutated={loadAdminData} />
        )}

        {view === 'llm_providers' && (
          <AdminLlmProvidersPanel onMutated={loadAdminData} />
        )}

        {view === 'contributions' && (
          <AdminContributionsPanel onMutated={loadAdminData} />
        )}

        {view === 'minigames' && (
          <AdminMinigamesPanel onMutated={loadAdminData} />
        )}

        {view === 'gamification' && (
          <AdminGamificationPanel onMutated={loadAdminData} />
        )}

        {view === 'ai_brain' && (
          <AdminAiBrainPanel onMutated={loadAdminData} />
        )}

        {view === 'ai_copilot' && (
          <div className="space-y-5">
            {/* Panel 0: Multi-Source AI Ingestion & Venue Verification Agent Workbench */}
            <AdminAiAgentWorkbench onProposalsChanged={() => { setAiStatusFilter('pending_review'); loadAdminData(); }} />

            {/* Panel 1: AI Data Copilot Generator */}
            <form onSubmit={handleGenerateAiProposals} className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                    AGENT AI BỔ SUNG DỮ LIỆU · {aiLlmConfigured ? 'LLM LIVE' : 'TRÍCH XUẤT & KHO TRI THỨC CỤC BỘ'} · BẮT BUỘC ADMIN DUYỆT
                  </div>
                  <h2 className="font-editorial font-semibold text-[24px] mt-0.5">
                    Giao Agent AI soạn bản nháp Món ăn / Quán ăn
                  </h2>
                  <p className="text-[13px] text-[var(--tov-text-muted)] mt-0.5">
                    Mọi bản nháp Agent AI tạo ra đều tự động chạy kiểm tra <strong>Lá Guard dị ứng</strong>, phát hiện trùng tên và chỉ nằm ở <strong>Hàng đợi duyệt</strong> cho tới khi Admin xác nhận.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAgentApiSpec((v) => !v)}
                  className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                >
                  {showAgentApiSpec ? 'Ẩn API Agent ngoài' : 'API cho Agent ngoài'}
                </button>
              </div>

              {showAgentApiSpec && (
                <div className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] space-y-2">
                  <div className="font-semibold text-[var(--tov-text-primary)]">
                    Kết nối Agent AI bên ngoài đẩy bản nháp chờ Admin duyệt:
                  </div>
                  <pre className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] overflow-x-auto text-[11.5px]">{`POST /api/v1/admin/ai-proposals
Authorization: Bearer <ADMIN_OR_CONTENT_MODERATOR_TOKEN>
{
  "source_agent": "Hark Data Agent",
  "entity_type": "dish",
  "payload": {
    "name": "Bún Cá Nha Trang",
    "region": "Miền Trung",
    "ref_price": 45000,
    "calories": 440,
    "ingredients": [{"name": "Chả cá thu", "amount": 150, "unit": "g"}, {"name": "Bún tươi", "amount": 250, "unit": "g"}],
    "steps": [{"title": "Nấu nước dùng xương cá", "text": "Ninh đầu cá thu với cà chua và thơm", "duration_min": 20}]
  }
}`}</pre>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex p-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      setAiEntityType('dish');
                      setAiPrompt('Đề xuất 3 món đặc sản miền Nam ít cay dưới 55k');
                    }}
                    className={`px-3.5 py-1.5 rounded-full font-semibold cursor-pointer ${aiEntityType === 'dish' ? 'bg-[var(--tov-espresso)] text-white' : ''}`}
                  >
                    🍜 Đề xuất Món ăn
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAiEntityType('place');
                      setAiPrompt('Trích xuất hồ sơ quán ăn Biên Hòa từ ghi chú khảo sát');
                      if (!aiRawText.trim()) {
                        setAiRawText('Quán Hủ Tiếu Chú Bảy | 42 Đồng Khởi, P. Tân Hiệp, Biên Hòa | 0908111222 | Hủ tiếu Mỹ Tho - 45k\nQuán Cơm Gà Xối Mỡ Cô Loan | 19 Phạm Văn Thuận, P. Tân Tiến, Biên Hòa | 0912333444 | Cơm gà xối mỡ - 48k');
                      }
                    }}
                    className={`px-3.5 py-1.5 rounded-full font-semibold cursor-pointer ${aiEntityType === 'place' ? 'bg-[var(--tov-espresso)] text-white' : ''}`}
                  >
                    🏪 Trích xuất Quán ăn (không bịa địa chỉ)
                  </button>
                </div>

                <select
                  value={aiCount}
                  onChange={(e) => setAiCount(Number(e.target.value))}
                  className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold"
                >
                  {[1, 2, 3, 5].map((n) => (
                    <option key={n} value={n}>Tạo tối đa {n} đề xuất</option>
                  ))}
                </select>
              </div>

              {aiEntityType === 'dish' && (
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Đề xuất 3 món đặc sản miền Nam ít cay dưới 55k',
                    'Đề xuất 3 món sáng nhanh miền Bắc & miền Trung',
                    'Đề xuất 2 món chay thanh đạm dễ nấu tại nhà',
                  ].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setAiPrompt(chip)}
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] hover:border-[var(--tov-brand-primary)] text-[11.5px] font-medium cursor-pointer"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              )}

              <input
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Nhập yêu cầu cho Agent AI (vd: Đề xuất 3 món ăn sáng miền Trung không cay...)"
                className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]"
              />

              <div>
                <label className="block text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1">
                  {aiEntityType === 'place'
                    ? 'Ghi chú khảo sát quán ăn (BẮT BUỘC — mỗi dòng: Tên quán | Địa chỉ | SĐT | Món - Giá):'
                    : 'Văn bản nguồn / Thực đơn thô để AI trích xuất (tùy chọn — mỗi dòng: Tên món | Miền | Giá | nguyên liệu: ...):'}
                </label>
                <textarea
                  rows={3}
                  value={aiRawText}
                  onChange={(e) => setAiRawText(e.target.value)}
                  placeholder={
                    aiEntityType === 'place'
                      ? 'Quán Hủ Tiếu Chú Bảy | 42 Đồng Khởi, P. Tân Hiệp, Biên Hòa | 0908111222 | Hủ tiếu Mỹ Tho - 45k'
                      : 'Để trống nếu muốn AI tự đề xuất theo yêu cầu ở trên, hoặc dán ghi chú/bảng giá món...'
                  }
                  className="w-full p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Agent AI đang xử lý...' : '✨ Chạy Agent AI tạo bản nháp chờ duyệt'}
              </button>
            </form>

            {/* Panel 2: Admin Approval Queue */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-editorial font-semibold text-[22px]">
                  Hàng đợi Admin Duyệt Đề xuất AI ({aiProposals.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['pending_review', `Chờ duyệt (${aiCounts.pending_review})`],
                    ['approved', `Đã duyệt (${aiCounts.approved})`],
                    ['rejected', `Từ chối (${aiCounts.rejected})`],
                    ['all', `Tất cả (${aiCounts.total})`],
                  ] as const).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        setAiStatusFilter(st);
                        setSelectedProposalIds([]);
                      }}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                        aiStatusFilter === st
                          ? 'bg-[var(--tov-espresso)] text-white'
                          : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const pendingIds = aiProposals.filter((x) => x.status === 'pending_review').map((x) => x.id);
                if (pendingIds.length === 0) return null;
                const allSelected = pendingIds.length > 0 && pendingIds.every((id) => selectedProposalIds.includes(id));
                return (
                  <div className="p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2.5">
                    <label className="flex items-center gap-2 text-[12.5px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allSelected}
                        onChange={(e) => setSelectedProposalIds(e.target.checked ? pendingIds : [])}
                      />
                      <span>
                        {allSelected ? `Đang chọn tất cả (${pendingIds.length})` : `Chọn tất cả chờ duyệt (${pendingIds.length})`}
                      </span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={busy || selectedProposalIds.length === 0}
                        onClick={() => handleBatchApproveProposals(true)}
                        className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        ✓ Duyệt & Xuất bản hàng loạt ({selectedProposalIds.length})
                      </button>
                      <button
                        type="button"
                        disabled={busy || selectedProposalIds.length === 0}
                        onClick={() => handleBatchApproveProposals(false)}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-40"
                      >
                        Duyệt thành Nháp ({selectedProposalIds.length})
                      </button>
                    </div>
                  </div>
                );
              })()}

              {aiProposals.length === 0 ? (
                <div className="p-5 rounded-[16px] bg-[var(--tov-bg-canvas)] text-[13.5px] text-[var(--tov-text-muted)]">
                  Chưa có đề xuất AI nào trong bộ lọc này. Hãy bấm <strong>✨ Chạy Agent AI tạo bản nháp chờ duyệt</strong> ở phía trên!
                </div>
              ) : (
                <div className="space-y-3.5">
                  {aiProposals.map((pr) => {
                    const p = pr.payload || pr.draft || {};
                    const isDishUpdate = pr.entity_type === 'dish_update';
                    const isPlaceUpdate = pr.entity_type === 'place_update';
                    const isDish = pr.entity_type === 'dish' || isDishUpdate;
                    const isPending = pr.status === 'pending_review';
                    const isSelected = selectedProposalIds.includes(pr.id);
                    const beforeSnap = pr.before_snapshot;
                    const confScore = typeof pr.confidence_score === 'number' ? pr.confidence_score : null;
                    const checks: Array<{ key: string; label: string; status: 'pass' | 'warn' | 'fail' }> = Array.isArray(pr.verification_checks) ? pr.verification_checks : [];
                    const citations: Array<{ title?: string; url?: string; type?: string }> = Array.isArray(pr.source_citations) ? pr.source_citations : [];
                    return (
                      <div key={pr.id} className={`p-4 rounded-[18px] bg-[var(--tov-bg-canvas)] border space-y-3 ${isSelected ? 'border-[var(--tov-herb)] ring-1 ring-[var(--tov-herb)]/30' : 'border-[var(--tov-border-hairline)]'}`}>
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {isPending && (
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  aria-label={`Chọn đề xuất ${p.name}`}
                                  onChange={(e) =>
                                    setSelectedProposalIds((prev) =>
                                      e.target.checked ? [...new Set([...prev, pr.id])] : prev.filter((x) => x !== pr.id)
                                    )
                                  }
                                  className="cursor-pointer"
                                />
                              )}
                              <span
                                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                                  isDishUpdate || isPlaceUpdate
                                    ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'
                                    : 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                }`}
                              >
                                {isDishUpdate
                                  ? `CẬP NHẬT MÓN (${pr.target_dish_id})`
                                  : isPlaceUpdate
                                    ? `CẬP NHẬT QUÁN (${pr.target_place_id})`
                                    : isDish
                                      ? 'MÓN ĂN'
                                      : 'QUÁN ĂN'}
                              </span>
                              <span className="font-semibold text-[15px]">{p.name}</span>
                              {confScore !== null && (
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10.5px] font-bold tabular-nums ${
                                    confScore >= 80
                                      ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                      : confScore >= 55
                                        ? 'bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)]'
                                        : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                                  }`}
                                >
                                  Tin cậy {confScore}/100
                                </span>
                              )}
                              <span className="text-[11px] text-[var(--tov-text-muted)]">({pr.id})</span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] text-[var(--tov-text-muted)]">
                                {pr.source_agent} · {pr.generator_mode || pr.source}
                              </span>
                              {pr.status === 'approved' && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-bold">
                                  ✓ Đã duyệt → {pr.created_entity_id}
                                </span>
                              )}
                              {pr.status === 'rejected' && (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-bold">
                                  ✕ Từ chối: {pr.reject_reason}
                                </span>
                              )}
                            </div>
                            {pr.duplicate_warning && (
                              <div className="inline-block px-2.5 py-1 rounded-[10px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[11.5px] font-semibold">
                                ⚠️ {typeof pr.duplicate_warning === 'string'
                                  ? pr.duplicate_warning
                                  : `Cảnh báo trùng (${Math.round((pr.duplicate_warning.similarity || 1) * 100)}%): giống "${pr.duplicate_warning.name}" (${pr.duplicate_warning.id})`}
                              </div>
                            )}
                          </div>
                          {isPending && (
                            <button
                              type="button"
                              onClick={() => (aiEditId === pr.id ? setAiEditId(null) : startEditProposal(pr))}
                              className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                            >
                              {aiEditId === pr.id ? 'Đóng sửa' : 'Chỉnh sửa trước khi duyệt'}
                            </button>
                          )}
                        </div>

                        {isDishUpdate && beforeSnap && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12px]">
                            <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                                TRƯỚC (Bản hiện tại trên DB)
                              </div>
                              <div className="text-[var(--tov-text-secondary)]">
                                {beforeSnap.description || 'Chưa có mô tả chi tiết.'}
                              </div>
                              <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                                {beforeSnap.ingredients_count ?? 0} nguyên liệu · {beforeSnap.steps_count ?? 0} bước nấu · Dị ứng gốc:{' '}
                                {(beforeSnap.allergen_tags || []).map((t: string) => ALLERGY_LABEL[t] || t).join(', ') || 'Không'}
                              </div>
                            </div>
                            <div className="p-3 rounded-[12px] bg-[var(--tov-herb-soft)]/50 border border-[var(--tov-herb)]/35 space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                                SAU (Agent AI làm giàu · Giữ 100% dị ứng gốc)
                              </div>
                              <div className="text-[var(--tov-text-primary)]">{p.description}</div>
                              <div className="text-[11.5px] text-[var(--tov-herb)] font-medium">
                                {(p.ingredients || []).length} nguyên liệu · {(p.steps || []).length} bước nấu · Dị ứng Lá Guard:{' '}
                                {(p.allergen_tags || []).map((t: string) => ALLERGY_LABEL[t] || t).join(', ') || 'Không'}
                              </div>
                            </div>
                          </div>
                        )}

                        {isPlaceUpdate && beforeSnap && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12px]">
                            <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                                TRƯỚC (Quán hiện tại trên DB)
                              </div>
                              <div>{beforeSnap.address} {beforeSnap.phone ? `· ${beforeSnap.phone}` : ''}</div>
                              <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                                GPS: {beforeSnap.lat}, {beforeSnap.lng} · {beforeSnap.menu_count ?? 0} món · {beforeSnap.is_paused ? 'Đang tạm ẩn' : 'Đang mở'}
                              </div>
                            </div>
                            <div className="p-3 rounded-[12px] bg-[var(--tov-herb-soft)]/50 border border-[var(--tov-herb)]/35 space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                                SAU (Đề xuất xác thực / cập nhật)
                              </div>
                              <div>{p.address} {p.phone ? `· ${p.phone}` : ''}</div>
                              <div className="text-[11.5px] text-[var(--tov-herb)] font-medium">
                                GPS: {p.lat ?? '—'}, {p.lng ?? '—'} · {(p.menu || []).length} món · {p.is_paused ? 'Đề xuất tạm ẩn' : 'Tái xác thực hoạt động'}
                              </div>
                            </div>
                          </div>
                        )}

                        {isDish ? (
                          <div className="space-y-2 text-[12.5px]">
                            <div className="text-[var(--tov-text-secondary)]">
                              <strong>{p.region}</strong> · {formatVnd(p.ref_price)} · {p.calories} kcal · {p.prep_minutes} phút · {p.description}
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">🛡 Lá Guard:</span>
                              {(p.allergen_tags || []).length === 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11px] font-semibold">
                                  Không phát hiện 9 dị nguyên phổ biến
                                </span>
                              ) : (
                                (p.allergen_tags || []).map((tag: string) => (
                                  <span key={tag} className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold">
                                    {(p.inferred_allergens || []).includes(tag) ? '🔒 ' : ''}{ALLERGY_LABEL[tag] || tag}
                                  </span>
                                ))
                              )}
                            </div>
                            <div className="text-[12px] text-[var(--tov-text-muted)]">
                              <strong>Nguyên liệu:</strong> {(p.ingredients || []).map((i: any) => `${i.name} (${i.amount} ${i.unit})`).join(' · ')}
                            </div>
                            <div className="text-[12px] text-[var(--tov-text-muted)]">
                              <strong>Các bước:</strong> {(p.steps || []).map((s: any, idx: number) => `${idx + 1}. ${s.title}`).join(' → ')}
                            </div>
                          </div>
                        ) : (
                          <div className="text-[12.5px] text-[var(--tov-text-secondary)] space-y-1">
                            <div>
                              <strong>Địa chỉ:</strong> {p.address} {p.phone ? `· SĐT: ${p.phone}` : ''}
                              {p.lat != null && p.lng != null ? ` · GPS: ${Number(p.lat).toFixed(4)}, ${Number(p.lng).toFixed(4)}` : ' · ⚠️ Thiếu GPS'}
                            </div>
                            <div>
                              <strong>Thực đơn khớp:</strong> {(p.menu || []).map((m: any) => `${m.name} (${formatVnd(m.price)})`).join(', ') || 'Chưa khớp món danh mục'}
                            </div>
                            {Array.isArray(p.suggested_dishes) && p.suggested_dishes.length > 0 && (
                              <div className="text-[11.5px] text-[var(--tov-brand-primary)]">
                                <strong>Món mới chưa có trong catalog:</strong> {p.suggested_dishes.join(', ')}
                              </div>
                            )}
                            {p.hours_raw && <div className="text-[11.5px] text-[var(--tov-text-muted)]"><strong>Giờ mở cửa nguồn:</strong> {p.hours_raw}</div>}
                            {p.evidence && <div className="text-[11.5px] text-[var(--tov-text-muted)]"><strong>Ghi chú:</strong> {p.evidence}</div>}
                          </div>
                        )}

                        {(checks.length > 0 || citations.length > 0) && (
                          <div className="pt-2 border-t border-[var(--tov-border-hairline)]/60 space-y-1.5 text-[11.5px]">
                            {checks.length > 0 && (
                              <div className="flex flex-wrap gap-1.5">
                                {checks.map((ck) => (
                                  <span
                                    key={ck.key}
                                    className={`px-2 py-0.5 rounded-full font-medium ${
                                      ck.status === 'pass'
                                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                        : ck.status === 'fail'
                                          ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                                          : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'
                                    }`}
                                  >
                                    {ck.status === 'pass' ? '✓' : ck.status === 'fail' ? '✕' : '⚠'} {ck.label}
                                  </span>
                                ))}
                              </div>
                            )}
                            {citations.length > 0 && (
                              <div className="flex flex-wrap items-center gap-2 text-[var(--tov-text-muted)]">
                                <span className="font-semibold">Nguồn trích dẫn:</span>
                                {citations.map((c, ci) =>
                                  c.url && /^https?:\/\//i.test(c.url) ? (
                                    <a
                                      key={ci}
                                      href={c.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="underline text-[var(--tov-brand-primary)] hover:opacity-80"
                                    >
                                      {c.title || c.url} ↗
                                    </a>
                                  ) : (
                                    <span key={ci}>{c.title || c.type}</span>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {aiEditId === pr.id && isPending && (
                          <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-surface)] border border-[var(--tov-brand-primary)]/35 space-y-2">
                            {isPlaceUpdate && beforeSnap && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[12px]">
                            <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-text-muted)]">
                                TRƯỚC (Quán hiện tại trên DB)
                              </div>
                              <div>{beforeSnap.address} {beforeSnap.phone ? `· ${beforeSnap.phone}` : ''}</div>
                              <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                                GPS: {beforeSnap.lat}, {beforeSnap.lng} · {beforeSnap.menu_count ?? 0} món · {beforeSnap.is_paused ? 'Đang tạm ẩn' : 'Đang mở'}
                              </div>
                            </div>
                            <div className="p-3 rounded-[12px] bg-[var(--tov-herb-soft)]/50 border border-[var(--tov-herb)]/35 space-y-1">
                              <div className="text-[10.5px] font-bold uppercase tracking-[0.08em] text-[var(--tov-herb)]">
                                SAU (Đề xuất xác thực / cập nhật)
                              </div>
                              <div>{p.address} {p.phone ? `· ${p.phone}` : ''}</div>
                              <div className="text-[11.5px] text-[var(--tov-herb)] font-medium">
                                GPS: {p.lat ?? '—'}, {p.lng ?? '—'} · {(p.menu || []).length} món · {p.is_paused ? 'Đề xuất tạm ẩn' : 'Tái xác thực hoạt động'}
                              </div>
                            </div>
                          </div>
                        )}

                        {isDish ? (
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input value={aiEditName} onChange={(e) => setAiEditName(e.target.value)} placeholder="Tên món" className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <input type="number" value={aiEditPrice} onChange={(e) => setAiEditPrice(e.target.value)} placeholder="Giá (đ)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <input type="number" value={aiEditCal} onChange={(e) => setAiEditCal(e.target.value)} placeholder="Kcal" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <input value={aiEditDesc} onChange={(e) => setAiEditDesc(e.target.value)} placeholder="Mô tả món" className="sm:col-span-3 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <button type="button" disabled={busy} onClick={() => saveEditProposal(pr)} className="px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer">
                                  Lưu chỉnh sửa
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                <input value={aiEditName} onChange={(e) => setAiEditName(e.target.value)} placeholder="Tên quán" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <input value={aiEditAddress} onChange={(e) => setAiEditAddress(e.target.value)} placeholder="Địa chỉ" className="sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                <div className="flex gap-1.5">
                                  <input value={aiEditPhone} onChange={(e) => setAiEditPhone(e.target.value)} placeholder="SĐT" className="w-full px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                                  <button type="button" disabled={busy} onClick={() => saveEditProposal(pr)} className="px-3 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer">
                                    Lưu
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        )}

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDecideProposal(pr.id, 'approve', true)}
                              className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              ✓ Duyệt & Xuất bản ngay
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDecideProposal(pr.id, 'approve', false)}
                              className="px-3.5 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Duyệt thành Nháp
                            </button>
                            <input
                              value={aiRejectReasons[pr.id] || ''}
                              onChange={(e) => setAiRejectReasons((m) => ({ ...m, [pr.id]: e.target.value }))}
                              placeholder="Lý do từ chối (nếu từ chối)..."
                              className="flex-1 min-w-[160px] px-3 py-1.5 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDecideProposal(pr.id, 'reject')}
                              className="px-3.5 py-2 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              ✕ Từ chối
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'dishes' && (
          <div className="space-y-5">
            {/* Quick Action Bar for Create & CSV Drawers */}
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="text-[13px] font-semibold">
                Kho Món ăn & Công thức ({dishes.length} hiển thị)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreateDishForm((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${showCreateDishForm ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-brand-primary)] text-white'}`}
                >
                  {showCreateDishForm ? '✕ Đóng form Thêm món' : '+ Nhập món ăn mới'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDishCsvForm((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${showDishCsvForm ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'}`}
                >
                  {showDishCsvForm ? '✕ Đóng Nhập CSV' : '📥 Nhập / Xuất CSV Món'}
                </button>
              </div>
            </div>

            {showCreateDishForm && (
            <form onSubmit={handleCreateDish} className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">+ Nhập món ăn mới vào hệ thống</h2>
                <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">Lưu trực tiếp vào CSDL</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input required value={dName} onChange={(e) => setDName(e.target.value)} placeholder="Tên món ăn (vd: Bún Đậu Mắm Tôm)" className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                <select value={dRegion} onChange={(e) => setDRegion(e.target.value)} className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]">
                  <option value="Miền Nam">Miền Nam</option>
                  <option value="Miền Bắc">Miền Bắc</option>
                  <option value="Miền Trung">Miền Trung</option>
                  <option value="Toàn quốc">Toàn quốc</option>
                </select>
                <input value={dSourceAuthor} onChange={(e) => setDSourceAuthor(e.target.value)} placeholder="Nguồn / Tác giả công thức" className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Giá tham khảo (đ)</label>
                  <input type="number" value={dPrice} onChange={(e) => setDPrice(e.target.value)} className="w-full px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Năng lượng (kcal)</label>
                  <input type="number" value={dCal} onChange={(e) => setDCal(e.target.value)} className="w-full px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Thời gian nấu (phút)</label>
                  <input type="number" value={dPrep} onChange={(e) => setDPrep(e.target.value)} className="w-full px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                </div>
              </div>
              <input value={dDesc} onChange={(e) => setDDesc(e.target.value)} placeholder="Mô tả ngắn hấp dẫn về hương vị món ăn..." className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                {dImgKey ? (
                  <img src={dishImageUrl(dImgKey)} alt="Xem trước ảnh món" className="w-14 h-14 rounded-[12px] object-cover border border-[var(--tov-border-hairline)] shrink-0" />
                ) : (
                  <div className="w-14 h-14 rounded-[12px] bg-[var(--tov-bg-elevated)] flex items-center justify-center text-[11px] text-[var(--tov-text-muted)] shrink-0">Ảnh</div>
                )}
                <div className="flex-1 min-w-[200px] space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer">
                      📷 Tải ảnh món (JPG/PNG/WebP ≤ 2MB)
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          uploadPhotoFile(e.target.files?.[0], (url) => setDImgKey(url));
                          e.target.value = '';
                        }}
                      />
                    </label>
                    {dImgKey && (
                      <button type="button" onClick={() => setDImgKey('')} className="text-[11.5px] font-semibold text-[var(--tov-danger)] cursor-pointer">
                        Gỡ ảnh
                      </button>
                    )}
                  </div>
                  <input
                    value={dImgKey}
                    onChange={(e) => setDImgKey(e.target.value)}
                    placeholder="Hoặc dán URL ảnh https://... (lưu bền vững trong CSDL)"
                    className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Nguyên liệu (mỗi dòng: Tên: số lượng đơn vị)</label>
                  <textarea rows={3} value={dIng} onChange={(e) => setDIng(e.target.value)} className="w-full px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Bước nấu (mỗi dòng: Nội dung bước | số phút)</label>
                  <textarea rows={3} value={dSteps} onChange={(e) => setDSteps(e.target.value)} className="w-full px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                </div>
              </div>
              <div>
                <div className="text-[11.5px] font-semibold text-[var(--tov-text-muted)] mb-1.5">Thẻ dị ứng (Lá Guard lọc cứng 100%)</div>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const active = dAllergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => setDAllergens((p) => (p.includes(a) ? p.filter((x) => x !== a) : [...p, a]))}
                        className={`px-3 py-1 rounded-full text-[12px] border cursor-pointer ${
                          active
                            ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] border-[var(--tov-danger)] font-semibold'
                            : 'bg-[var(--tov-bg-canvas)] text-[var(--tov-text-secondary)] border-[var(--tov-border-hairline)]'
                        }`}
                      >
                        {ALLERGY_LABEL[a]}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-[13px] cursor-pointer">
                  <input type="checkbox" checked={dAutoPublish} onChange={(e) => setDAutoPublish(e.target.checked)} />
                  <span>Xác minh an toàn & xuất bản công khai ngay lên Trang chủ / Khám phá</span>
                </label>
                <button type="submit" disabled={busy} className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50">
                  {busy ? 'Đang lưu...' : 'Lưu món mới vào DB'}
                </button>
              </div>
            </form>
            )}

            {/* Bulk Dish CSV Import (Dry-Run + Lá Guard Auto-Inference + File Upload/Export) */}
            {showDishCsvForm && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                  NHẬP HÀNG LOẠT MÓN ĂN TỪ CSV (DRY-RUN + TỰ SUY LUẬN LÁ GUARD)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer hover:border-[var(--tov-brand-primary)]">
                    📁 Chọn file .CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadCsvFile(e.target.files?.[0], 'dish');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => downloadCsvFile('mau-nhap-mon-an.csv', SAMPLE_DISH_CSV)}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ File mẫu CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportDishesCsv}
                    className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV kho món ({dishes.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('ai_copilot')}
                    className="text-[12px] font-semibold text-[var(--tov-herb)] hover:underline cursor-pointer ml-1"
                  >
                    Agent AI soạn giúp →
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={dishCsvText}
                onChange={(e) => setDishCsvText(e.target.value)}
                className="w-full p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[11.5px]"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-[12.5px] cursor-pointer">
                  <input type="checkbox" checked={dishCsvAutoPublish} onChange={(e) => setDishCsvAutoPublish(e.target.checked)} />
                  <span>Xác minh & xuất bản công khai ngay sau khi nhập CSV</span>
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleImportDishCsv(true)}
                    className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
                  >
                    1. Chạy thử CSV món (Dry-Run)
                  </button>
                  <button
                    type="button"
                    disabled={busy || !dishCsvResult || dishCsvResult.error || (dishCsvResult.would_create ?? 0) === 0}
                    onClick={() => handleImportDishCsv(false)}
                    className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    2. Xác nhận nhập ({dishCsvResult?.would_create || 0} món)
                  </button>
                </div>
              </div>
              {dishCsvResult && (
                <pre className="p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] text-[11.5px] overflow-x-auto">
                  {JSON.stringify(dishCsvResult, null, 2)}
                </pre>
              )}
            </div>
            )}

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-editorial font-semibold text-[22px]">Danh mục món thật ({dishes.length} hiển thị)</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await apiPost<{ imported?: number }>('/admin/catalog/import-starter', {
                          limit: 30,
                          reason: 'Nạp bộ 30 món Việt chuẩn vào CSDL thật từ Admin CMS',
                        });
                        toast(`Đã nạp ${res.imported || 0} món Việt chuẩn vào CSDL thật (đủ công thức & Lá Guard)!`, 'herb');
                        await loadAdminData();
                      } catch (err) {
                        toast((err as Error).message || 'Không thể nạp bộ món chuẩn', 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-3.5 py-2 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    + Nạp nhanh 30 món Việt chuẩn
                  </button>
                  <input
                    value={dishSearch}
                    onChange={(e) => setDishSearch(e.target.value)}
                    placeholder="Tìm tên món hoặc mã DISH-..."
                    className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] w-full sm:w-[240px]"
                  />
                </div>
              </div>
              {/* Advanced Catalog Filter Bar (wired directly to GET /admin/catalog/dishes) */}
              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <select value={dishRegionFilter} onChange={(e) => setDishRegionFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Mọi miền</option>
                  <option value="bac">Miền Bắc</option>
                  <option value="trung">Miền Trung</option>
                  <option value="nam">Miền Nam</option>
                </select>
                <select value={dishVisFilter} onChange={(e) => setDishVisFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Mọi hiển thị</option>
                  <option value="visible">Đang hiển thị</option>
                  <option value="hidden">Đang ẩn</option>
                </select>
                <select value={dishDemoFilter} onChange={(e) => setDishDemoFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Thật & Demo</option>
                  <option value="real">Chỉ dữ liệu thật</option>
                  <option value="demo">Chỉ dữ liệu demo</option>
                </select>
                <select value={dishCatFilter} onChange={(e) => setDishCatFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Món ăn & Đồ uống</option>
                  <option value="dish">Chỉ món ăn</option>
                  <option value="drink">Chỉ đồ uống</option>
                </select>
                <select value={dishAllergenFilter} onChange={(e) => setDishAllergenFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Lọc dị nguyên</option>
                  {ALLERGENS.map((a) => (
                    <option key={a} value={a}>{ALLERGY_LABEL[a]}</option>
                  ))}
                </select>
                <select value={dishCmsFilter} onChange={(e) => setDishCmsFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                  <option value="">Mọi trạng thái CMS</option>
                  <option value="published">Đã xuất bản</option>
                  <option value="draft">Bản nháp</option>
                  <option value="archived">Đã lưu trữ</option>
                </select>
                {(dishRegionFilter || dishVisFilter || dishDemoFilter || dishCatFilter || dishAllergenFilter || dishCmsFilter) && (
                  <button
                    type="button"
                    onClick={() => {
                      setDishRegionFilter('');
                      setDishVisFilter('');
                      setDishDemoFilter('');
                      setDishCatFilter('');
                      setDishAllergenFilter('');
                      setDishCmsFilter('');
                    }}
                    className="px-3 py-1.5 rounded-full text-[var(--tov-brand-primary)] font-semibold cursor-pointer"
                  >
                    Xóa lọc
                  </button>
                )}
              </div>
              {/* Multi-select Bulk Actions Bar for Dishes */}
              {selectedDishIds.length > 0 && (
                <div className="p-3 rounded-[16px] bg-[var(--tov-espresso)] text-white flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold">Đã chọn {selectedDishIds.length} món ăn</span>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['publish', '✓ Xuất bản'],
                      ['show', 'Hiện'],
                      ['hide', 'Ẩn'],
                      ['archive', 'Lưu trữ'],
                    ] as const).map(([act, lbl]) => (
                      <button
                        key={act}
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await apiPost<{ updated_count?: number }>('/admin/dishes/bulk', {
                              action: act,
                              ids: selectedDishIds,
                              reason: `Thao tác hàng loạt (${act}) trên ${selectedDishIds.length} món`,
                            });
                            toast(`Đã ${lbl} ${res.updated_count ?? 0} món ăn!`, 'herb');
                            setSelectedDishIds([]);
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                    <button type="button" onClick={() => setSelectedDishIds([])} className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] cursor-pointer">
                      Bỏ chọn
                    </button>
                  </div>
                </div>
              )}
              {lastEnrichedDishName && (
                <div className="p-3.5 rounded-[16px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/30 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[var(--tov-herb)] font-medium">
                    ✨ Agent AI đã tạo bản đề xuất làm giàu công thức cho <strong>{lastEnrichedDishName}</strong> (chờ Admin kiểm tra Diff & duyệt).
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setLastEnrichedDishName(null);
                      setAiStatusFilter('pending_review');
                      setView('ai_copilot');
                    }}
                    className="px-3.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                  >
                    Xem & Duyệt ngay →
                  </button>
                </div>
              )}
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {dishes.map((d) => {
                  const isHidden = Boolean(d.hidden ?? d.admin_hidden);
                  const cmsStatus = d.cms_status || d.cms?.status;
                  const algInfo = allergenViewByDish[d.id];
                  return (
                  <div key={d.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div className="min-w-0 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedDishIds.includes(d.id)}
                        onChange={(e) =>
                          setSelectedDishIds((prev) =>
                            e.target.checked ? [...new Set([...prev, d.id])] : prev.filter((x) => x !== d.id)
                          )
                        }
                        className="mt-1 cursor-pointer shrink-0"
                        aria-label={`Chọn ${d.name}`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>{d.name}</span>
                          <span className="text-[11px] text-[var(--tov-text-muted)] font-normal">{d.id}</span>
                          {d.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">Dữ liệu demo</span>}
                          {isHidden && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-semibold">Đang ẩn</span>}
                          {cmsStatus === 'draft' && <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[10.5px] font-semibold">Nháp</span>}
                          {cmsStatus === 'archived' && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10.5px] font-semibold">Đã lưu trữ</span>}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)] mt-0.5">
                          {d.region || 'Việt Nam'} · {formatVnd(d.ref_price)} · {d.calories || 0} kcal · Dị ứng: {(d.allergen_tags || []).map((a) => ALLERGY_LABEL[a] || a).join(', ') || 'Không'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await apiPost<{ dish?: { name?: string } }>(`/admin/dishes/${encodeURIComponent(d.id)}/clone`, {
                              reason: `Nhân bản món "${d.name}"`,
                            });
                            toast(`Đã nhân bản thành bản nháp "${res.dish?.name || d.name}"!`, 'herb');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        📋 Nhân bản
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleEnrichDish(d)}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        ✨ AI Bổ sung
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => (editDishId === d.id ? setEditDishId(null) : startEditDish(d))}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[var(--tov-text-primary)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {editDishId === d.id ? 'Đóng' : 'Sửa'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRecipeEditorDish({ id: d.id, name: d.name })}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        📝 Công thức
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openDishVersions(d.id)}
                        className="px-2.5 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {versionsDishId === d.id ? 'Ẩn lịch sử' : 'Lịch sử'}
                      </button>
                      <select
                        value={extraAllergenByDish[d.id] || ''}
                        onChange={(e) => setExtraAllergenByDish((m) => ({ ...m, [d.id]: e.target.value }))}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px]"
                      >
                        <option value="">+ Thêm dị ứng</option>
                        {ALLERGENS.map((a) => (
                          <option key={a} value={a}>{ALLERGY_LABEL[a]}</option>
                        ))}
                      </select>
                      {extraAllergenByDish[d.id] && (
                        <button type="button" disabled={busy} onClick={() => handleAddAllergen(d)} className="px-2.5 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer">
                          Gắn cờ
                        </button>
                      )}
                      {d.safety_status === 'pending' && (
                        <button type="button" disabled={busy} onClick={() => handleVerifyDish(d)} className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer">
                          Xác minh
                        </button>
                      )}
                      {cmsStatus === 'draft' && d.safety_status === 'approved' && (
                        <button type="button" disabled={busy} onClick={() => handlePublishDish(d)} className="px-3 py-1 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11.5px] font-semibold cursor-pointer">
                          Xuất bản
                        </button>
                      )}
                      <button type="button" disabled={busy} onClick={() => handleToggleDishVisibility(d)} className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer">
                        {isHidden ? 'Hiện lại' : 'Ẩn món'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/admin/dishes/${encodeURIComponent(d.id)}/archive`, {
                              version: d.cms?.version,
                              reason: 'Lưu trữ món ăn từ Admin CMS',
                            });
                            toast(`Đã lưu trữ món "${d.name}"`, 'espresso');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không thể lưu trữ món', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold text-[var(--tov-text-secondary)] cursor-pointer"
                      >
                        Lưu trữ
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await confirm({
                            title: `Xóa món "${d.name}" (${d.id})?`,
                            message: 'Món ăn sẽ bị xóa vĩnh viễn khỏi cơ sở dữ liệu và ghi vào Nhật ký kiểm toán.',
                            confirmLabel: 'Xóa vĩnh viễn',
                          });
                          if (!ok) return;
                          setBusy(true);
                          try {
                            await apiDelete(`/admin/dishes/${encodeURIComponent(d.id)}?reason=${encodeURIComponent('Xóa món từ Admin CMS')}`);
                            toast(`Đã xóa món "${d.name}"`, 'espresso');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không thể xóa món này', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Xóa
                      </button>
                    </div>
                    {editDishId === d.id && (
                      <div className="w-full mt-2 p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-2.5">
                        {editConflict && (
                          <div className="p-3 rounded-[12px] bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[12px] flex flex-wrap items-center justify-between gap-2">
                            <span>{editConflict}</span>
                            <button type="button" onClick={() => startEditDish(d)} className="px-3 py-1 rounded-full bg-[#92400E] text-white text-[11px] font-semibold cursor-pointer">
                              Tải phiên bản mới nhất
                            </button>
                          </div>
                        )}
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Tên món..." className="sm:col-span-2 px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                          <input type="number" value={editPrice} onChange={(e) => setEditPrice(e.target.value)} placeholder="Giá (VND)" className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                          <input type="number" value={editCal} onChange={(e) => setEditCal(e.target.value)} placeholder="Calo (kcal)" className="px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]" />
                        </div>
                        {algInfo && (
                          <div className="p-2.5 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] space-y-1">
                            <div className="font-semibold text-[var(--tov-herb)]">Lá Guard · Nhãn dị ứng khóa cứng theo tên/nguyên liệu:</div>
                            <div className="flex flex-wrap gap-1.5">
                              {algInfo.allergen_tags.length === 0 ? (
                                <span className="text-[var(--tov-text-muted)]">Không có nhãn dị ứng</span>
                              ) : (
                                algInfo.allergen_tags.map((tag) => {
                                  const locked = algInfo.locked.includes(tag);
                                  return (
                                    <span key={tag} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${locked ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'}`}>
                                      {locked ? '🔒 ' : ''}{ALLERGY_LABEL[tag] || tag}
                                      {locked && algInfo.because[tag]?.[0] ? ` (${algInfo.because[tag][0]})` : ''}
                                    </span>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-2">
                          {editImgKey && (
                            <img src={dishImageUrl(editImgKey)} alt="" className="w-10 h-10 rounded-[10px] object-cover border border-[var(--tov-border-hairline)] shrink-0" />
                          )}
                          <label className="px-3 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer shrink-0">
                            📷 Đổi ảnh
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => {
                                uploadPhotoFile(e.target.files?.[0], (url) => setEditImgKey(url));
                                e.target.value = '';
                              }}
                            />
                          </label>
                          <input value={editImgKey} onChange={(e) => setEditImgKey(e.target.value)} placeholder="URL ảnh / mã ảnh món..." className="flex-1 min-w-[160px] px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]" />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <input value={editDesc} onChange={(e) => setEditDesc(e.target.value)} placeholder="Mô tả món..." className="w-full sm:w-auto sm:flex-1 sm:min-w-[200px] px-3 py-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                          <button type="button" disabled={busy || !editName.trim()} onClick={() => saveEditDish(d.id)} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50">
                            Lưu thay đổi {editDishVersion ? `(v${editDishVersion})` : ''}
                          </button>
                        </div>
                      </div>
                    )}
                    {versionsDishId === d.id && (
                      <div className="w-full mt-2 p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2 text-[12px]">
                        <div className="font-semibold text-[var(--tov-text-primary)]">Lịch sử phiên bản món ({dishVersions.length})</div>
                        {dishVersions.length === 0 ? (
                          <div className="text-[var(--tov-text-muted)]">Chưa có bản lưu phiên bản nào (tạo/sửa món để ghi nhận phiên bản mới).</div>
                        ) : (
                          dishVersions.map((v) => (
                            <div key={v.version} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-t border-[var(--tov-border-hairline)]">
                              <div>
                                <strong>v{v.version}</strong> · {v.snapshot?.name || d.name} · {formatVnd(v.snapshot?.ref_price)}
                                {v.created_at && <span className="text-[var(--tov-text-muted)]"> · {new Date(v.created_at).toLocaleString('vi-VN')}</span>}
                              </div>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRestoreDishVersion(d.id, v.version)}
                                className="px-3 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Khôi phục v{v.version}
                              </button>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
              {dishTotal > 0 && (
                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[var(--tov-text-muted)]">
                    Trang <strong>{dishPage}</strong> / {Math.max(1, Math.ceil(dishTotal / dishPageSize))} · Tổng <strong>{dishTotal}</strong> món khớp bộ lọc
                  </span>
                  <div className="flex items-center gap-2">
                    <select
                      value={dishPageSize}
                      onChange={(e) => {
                        setDishPageSize(Number(e.target.value));
                        setDishPage(1);
                      }}
                      className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                    >
                      <option value={25}>25 / trang</option>
                      <option value={50}>50 / trang</option>
                      <option value={100}>100 / trang</option>
                    </select>
                    <button
                      type="button"
                      disabled={dishPage <= 1}
                      onClick={() => setDishPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      ← Trước
                    </button>
                    <button
                      type="button"
                      disabled={dishPage * dishPageSize >= dishTotal}
                      onClick={() => setDishPage((p) => p + 1)}
                      className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] font-semibold cursor-pointer disabled:opacity-40"
                    >
                      Sau →
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'collections' && (
          <div className="space-y-5">
            {/* Editorial Public Collections Manager (Module W CRUD) */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-editorial font-semibold text-[22px]">Bộ sưu tập biên tập công khai ({collections.length})</h3>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Hiển thị nổi bật trên trang Khám phá (/v2/explore) và tự động lọc cứng dị ứng Lá Guard theo từng người dùng.</p>
                </div>
                <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">Quản lý bộ sưu tập biên tập</span>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (colTitle.trim().length < 2) return;
                  setBusy(true);
                  try {
                    const dish_ids = colDishIdsText.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
                    await apiPost('/admin/collections', {
                      title: colTitle.trim(),
                      description: colDesc.trim(),
                      dish_ids,
                      published: true,
                      reason: 'Tạo bộ sưu tập biên tập từ Admin CMS',
                    });
                    setColTitle('');
                    setColDesc('');
                    setColDishIdsText('');
                    toast('Đã tạo bộ sưu tập biên tập công khai!', 'herb');
                    await loadAdminData();
                  } catch (err) {
                    toast((err as Error).message || 'Không tạo được bộ sưu tập', 'danger');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="grid grid-cols-1 md:grid-cols-4 gap-2.5"
              >
                <input
                  required
                  value={colTitle}
                  onChange={(e) => setColTitle(e.target.value)}
                  placeholder="Tên bộ sưu tập (vd: Món nước ngày mưa)..."
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  value={colDesc}
                  onChange={(e) => setColDesc(e.target.value)}
                  placeholder="Mô tả ngắn..."
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  value={colDishIdsText}
                  onChange={(e) => setColDishIdsText(e.target.value)}
                  placeholder="Mã món (vd: DISH-101, DISH-102)..."
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <button type="submit" disabled={busy || colTitle.trim().length < 2} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50">
                  + Tạo bộ sưu tập
                </button>
              </form>
              {/* Visual Dish Picker helper for Collections */}
              {dishes.length > 0 && (
                <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Bấm nhanh để thêm/gỡ món vào Bộ sưu tập:</span>
                    <input
                      value={colPickerSearch}
                      onChange={(e) => setColPickerSearch(e.target.value)}
                      placeholder="Lọc tên món..."
                      className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] w-full sm:w-[180px]"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-[86px] overflow-y-auto">
                    {dishes
                      .filter((d) => !colPickerSearch.trim() || d.name.toLowerCase().includes(colPickerSearch.trim().toLowerCase()))
                      .slice(0, 24)
                      .map((d) => {
                        const curIds = colDishIdsText.split(/[,\s]+/).filter(Boolean);
                        const selected = curIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => {
                              const next = selected ? curIds.filter((x) => x !== d.id) : [...curIds, d.id];
                              setColDishIdsText(next.join(', '));
                            }}
                            className={`px-2.5 py-0.5 rounded-full text-[11px] border cursor-pointer ${
                              selected ? 'bg-[var(--tov-herb)] text-white border-transparent font-semibold' : 'bg-[var(--tov-bg-surface)] border-[var(--tov-border-hairline)]'
                            }`}
                          >
                            {selected ? '✓ ' : '+ '}
                            {d.name}
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
              {collections.length > 0 && (
                <div className="divide-y divide-[var(--tov-border-hairline)]">
                  {collections.map((c) => {
                    const isEditingCol = editColId === c.id;
                    return (
                    <div key={c.id} className="py-2.5 space-y-2 text-[13px]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-semibold flex items-center gap-2 flex-wrap">
                            <span>{c.title}</span>
                            <span className="text-[11px] font-normal text-[var(--tov-text-muted)]">{(c.dish_ids || []).length} món</span>
                            {c.published === false && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">Đang ẩn</span>}
                            {c.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">Demo</span>}
                          </div>
                          {c.description && <div className="text-[12px] text-[var(--tov-text-muted)]">{c.description}</div>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (isEditingCol) {
                                setEditColId(null);
                              } else {
                                setEditColId(c.id);
                                setEditColTitle(c.title || '');
                                setEditColDesc(c.description || '');
                                setEditColDishIds((c.dish_ids || []).join(', '));
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            {isEditingCol ? 'Đóng' : 'Sửa'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPatch(`/admin/collections/${encodeURIComponent(c.id)}`, {
                                  published: c.published === false,
                                  reason: 'Đổi trạng thái xuất bản bộ sưu tập',
                                });
                                toast(c.published === false ? 'Đã xuất bản bộ sưu tập' : 'Đã ẩn bộ sưu tập', 'herb');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            {c.published === false ? 'Xuất bản' : 'Ẩn'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (!window.confirm(`Xóa bộ sưu tập "${c.title}"?`)) return;
                              setBusy(true);
                              try {
                                await apiDelete(`/admin/collections/${encodeURIComponent(c.id)}?reason=${encodeURIComponent('Xóa bộ sưu tập từ Admin CMS')}`);
                                toast(`Đã xóa bộ sưu tập "${c.title}"`, 'espresso');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Xóa
                          </button>
                        </div>
                      </div>
                      {isEditingCol && (
                        <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input value={editColTitle} onChange={(e) => setEditColTitle(e.target.value)} placeholder="Tên bộ sưu tập" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                          <input value={editColDesc} onChange={(e) => setEditColDesc(e.target.value)} placeholder="Mô tả" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                          <input value={editColDishIds} onChange={(e) => setEditColDishIds(e.target.value)} placeholder="DISH-101, DISH-102..." className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px]" />
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                const dish_ids = editColDishIds.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
                                await apiPatch(`/admin/collections/${encodeURIComponent(c.id)}`, {
                                  title: editColTitle.trim(),
                                  description: editColDesc.trim(),
                                  dish_ids,
                                  reason: `Cập nhật bộ sưu tập "${editColTitle.trim()}"`,
                                });
                                toast('Đã lưu cập nhật bộ sưu tập!', 'herb');
                                setEditColId(null);
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                          >
                            Lưu thay đổi
                          </button>
                        </div>
                      )}
                    </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'scaler' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <h2 className="font-editorial font-semibold text-[24px]">Hàng đợi Xác minh An toàn & Xuất bản Công thức ({draftDishes.length})</h2>
            <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
              Quy tắc bắt buộc từ backend: mọi món tạo mới hoặc vừa chỉnh sửa phải qua <strong>Bước 1 · Xác minh dị ứng & chế độ ăn</strong> trước khi mở khóa <strong>Bước 2 · Xuất bản công khai</strong>.
            </p>
            {draftDishes.length === 0 ? (
              <div className="p-5 rounded-[16px] bg-[var(--tov-bg-canvas)] text-[13.5px] text-[var(--tov-text-muted)]">
                Không có món nháp nào đang chờ duyệt. Tạo một món ở tab "Kho món & Nhập món mới" (bỏ chọn tự xuất bản) để kiểm tra quy trình 2 bước.
              </div>
            ) : (
              <div className="space-y-3">
                {draftDishes.map((d) => (
                  <div key={d.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold text-[14.5px]">{d.name} ({d.id})</div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Trạng thái CMS: {d.cms_status || d.cms?.status || 'published'} · An toàn: {d.safety_status || 'pending'}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" disabled={busy} onClick={() => setRecipeEditorDish({ id: d.id, name: d.name })} className="px-3.5 py-2 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12px] font-semibold cursor-pointer">
                        📝 Sửa công thức
                      </button>
                      <button type="button" disabled={busy || d.safety_status === 'approved'} onClick={() => handleVerifyDish(d)} className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold disabled:opacity-40 cursor-pointer">
                        {d.safety_status === 'approved' ? '✓ Đã xác minh' : 'Bước 1 · Xác minh dị ứng'}
                      </button>
                      <button type="button" disabled={busy || d.safety_status !== 'approved'} onClick={() => handlePublishDish(d)} className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold disabled:opacity-40 cursor-pointer">
                        Bước 2 · Xuất bản
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'places' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 p-4 rounded-[20px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
              <div className="text-[13px] font-semibold">
                Quản lý Quán ăn, Thực đơn & Đối tác ({places.length} quán)
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreatePlaceForm((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${showCreatePlaceForm ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-brand-primary)] text-white'}`}
                >
                  {showCreatePlaceForm ? '✕ Đóng form Thêm quán' : '+ Thêm quán ăn mới'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPlaceCsvForm((v) => !v)}
                  className={`px-4 py-2 rounded-full text-[12.5px] font-semibold cursor-pointer ${showPlaceCsvForm ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)]'}`}
                >
                  {showPlaceCsvForm ? '✕ Đóng Nhập CSV' : '📥 Nhập / Xuất CSV Quán'}
                </button>
              </div>
            </div>

            {showCreatePlaceForm && (
            <form onSubmit={handleCreatePlace} className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">+ Thêm quán ăn xác minh mới</h2>
                <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">Lưu trực tiếp vào CSDL</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input required value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Tên quán (vd: Phở Bò Gia Truyền 99)" className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
                <input required value={pAddress} onChange={(e) => setPAddress(e.target.value)} placeholder="Địa chỉ đầy đủ tại Biên Hòa / TP.HCM..." className="px-4 py-2.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13.5px]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
                <input value={pPhone} onChange={(e) => setPPhone(e.target.value)} placeholder="Số điện thoại" className="w-full min-w-0 px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <input value={pLat} onChange={(e) => setPLat(e.target.value)} placeholder="Vĩ độ (lat)" className="w-full min-w-0 px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <input value={pLng} onChange={(e) => setPLng(e.target.value)} placeholder="Kinh độ (lng)" className="w-full min-w-0 px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
                <select value={pMenuDishId} onChange={(e) => setPMenuDishId(e.target.value)} className="w-full min-w-0 px-3 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                  {(dishes.length ? dishes : [{ id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội' }]).map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
                <input type="number" value={pMenuPrice} onChange={(e) => setPMenuPrice(e.target.value)} placeholder="Giá món (đ)" className="w-full min-w-0 px-3.5 py-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]" />
              </div>
              <div className="flex flex-wrap items-center gap-3 p-3 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                {pImgKey ? (
                  <img src={dishImageUrl(pImgKey)} alt="Xem trước ảnh quán" className="w-12 h-12 rounded-[10px] object-cover border border-[var(--tov-border-hairline)] shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-[10px] bg-[var(--tov-bg-elevated)] flex items-center justify-center text-[11px] text-[var(--tov-text-muted)] shrink-0">Ảnh</div>
                )}
                <label className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer shrink-0">
                  📷 Tải ảnh quán
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      uploadPhotoFile(e.target.files?.[0], (url) => setPImgKey(url));
                      e.target.value = '';
                    }}
                  />
                </label>
                <input
                  value={pImgKey}
                  onChange={(e) => setPImgKey(e.target.value)}
                  placeholder="Hoặc dán URL ảnh quán https://..."
                  className="flex-1 min-w-[180px] px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-2 text-[13px] cursor-pointer">
                  <input type="checkbox" checked={pAutoApprove} onChange={(e) => setPAutoApprove(e.target.checked)} />
                  <span>Duyệt xác minh ngay để quán hiển thị trên bản đồ "Quán gần"</span>
                </label>
                <button type="submit" disabled={busy} className="px-6 py-2.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13.5px] font-semibold cursor-pointer disabled:opacity-50">
                  {busy ? 'Đang lưu...' : 'Lưu quán mới'}
                </button>
              </div>
            </form>
            )}

            {showPlaceCsvForm && (
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                  NHẬP HÀNG LOẠT QUÁN TỪ CSV (CHẠY THỬ DRY-RUN TRƯỚC KHI GHI DB)
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <label className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer hover:border-[var(--tov-brand-primary)]">
                    📁 Chọn file .CSV
                    <input
                      type="file"
                      accept=".csv,text/csv"
                      className="hidden"
                      onChange={(e) => {
                        handleUploadCsvFile(e.target.files?.[0], 'place');
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => downloadCsvFile('mau-nhap-quan-an.csv', SAMPLE_CSV)}
                    className="px-3 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ File mẫu CSV
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPlacesCsv}
                    className="px-3 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV quán ăn ({places.length})
                  </button>
                </div>
              </div>
              <textarea rows={4} value={csvText} onChange={(e) => setCsvText(e.target.value)} className="w-full p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] font-mono text-[11.5px]" />
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => handleImportCsv(true)} className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-[#FFFFFF] text-[12.5px] font-semibold cursor-pointer">
                  1. Chạy thử CSV (Dry-Run)
                </button>
                <button
                  type="button"
                  disabled={busy || !csvResult || csvResult.error || (csvResult.errors?.length ?? 0) > 0 || (csvResult.would_create ?? 0) === 0}
                  onClick={() => handleImportCsv(false)}
                  className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  2. Xác nhận ghi vào DB ({csvResult?.would_create || 0} quán)
                </button>
              </div>
              {csvResult && (
                <pre className="p-3 rounded-[12px] bg-[var(--tov-bg-canvas)] text-[11.5px] overflow-x-auto">
                  {JSON.stringify(csvResult, null, 2)}
                </pre>
              )}
            </div>
            )}

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-editorial font-semibold text-[22px]">Danh sách Quán & Hồ sơ Claim ({places.length} quán · {claims.length} claim)</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={placeStatusFilter}
                    onChange={(e) => setPlaceStatusFilter(e.target.value)}
                    className="px-3 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                  >
                    <option value="">Mọi trạng thái</option>
                    <option value="verified">Đã xác minh</option>
                    <option value="pending">Chờ duyệt</option>
                    <option value="paused">Tạm dừng</option>
                    <option value="hidden">Đang ẩn</option>
                    <option value="archived">Đã lưu trữ</option>
                  </select>
                  <input value={placeSearch} onChange={(e) => setPlaceSearch(e.target.value)} placeholder="Tìm tên quán..." className="px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px] w-full sm:w-[220px]" />
                </div>
              </div>
              {selectedPlaceIds.length > 0 && (
                <div className="p-3 rounded-[16px] bg-[var(--tov-espresso)] text-white flex flex-wrap items-center justify-between gap-2 text-[12px]">
                  <span className="font-semibold">Đã chọn {selectedPlaceIds.length} quán ăn</span>
                  <div className="flex flex-wrap gap-1.5">
                    {([
                      ['approve', '✓ Duyệt xác minh'],
                      ['unpause', 'Mở lại'],
                      ['pause', 'Tạm dừng'],
                      ['show', 'Hiện'],
                      ['hide', 'Ẩn'],
                    ] as const).map(([act, lbl]) => (
                      <button
                        key={act}
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await apiPost<{ updated_count?: number }>('/admin/places/bulk', {
                              action: act,
                              ids: selectedPlaceIds,
                              reason: `Thao tác hàng loạt (${act}) trên ${selectedPlaceIds.length} quán`,
                            });
                            toast(`Đã ${lbl} ${res.updated_count ?? 0} quán ăn!`, 'herb');
                            setSelectedPlaceIds([]);
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-white/15 hover:bg-white/25 text-white font-semibold cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                    <button type="button" onClick={() => setSelectedPlaceIds([])} className="px-2.5 py-1 rounded-full bg-white/10 text-[11px] cursor-pointer">
                      Bỏ chọn
                    </button>
                  </div>
                </div>
              )}
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {places.slice(0, placeVisible).map((p) => {
                  const isHidden = Boolean(p.hidden ?? p.admin_hidden);
                  const isArchived = p.cms?.status === 'archived';
                  return (
                  <div key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div className="min-w-0 flex items-start gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedPlaceIds.includes(p.id)}
                        onChange={(e) =>
                          setSelectedPlaceIds((prev) =>
                            e.target.checked ? [...new Set([...prev, p.id])] : prev.filter((x) => x !== p.id)
                          )
                        }
                        className="mt-1 cursor-pointer shrink-0"
                        aria-label={`Chọn ${p.name}`}
                      />
                      <div className="min-w-0">
                        <div className="font-semibold flex flex-wrap items-center gap-1.5">
                          <span>{p.name}</span>
                          <span className="text-[11px] font-normal text-[var(--tov-text-muted)]">({p.id})</span>
                          {isHidden && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10px] font-semibold">Đang ẩn</span>}
                          {p.paused && <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[10px] font-semibold">Tạm dừng</span>}
                          {isArchived && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)] text-[10px] font-semibold">Đã lưu trữ</span>}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          {p.address} · {p.menu_count ?? 0} món {p.report_count ? `· ${p.report_count} báo cáo` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isArchived && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/places/${encodeURIComponent(p.id)}/restore`, {
                                reason: `Khôi phục quán "${p.name}" từ kho lưu trữ`,
                              });
                              toast(`Đã khôi phục quán "${p.name}"!`, 'herb');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message, 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          ↺ Khôi phục
                        </button>
                      )}
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${p.is_verified ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200'}`}>
                        {p.is_verified ? 'Đã xác minh' : 'Chờ duyệt'}
                      </span>
                      {!p.is_verified && (
                        <button type="button" disabled={busy} onClick={() => handleApprovePlace(p)} className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer">
                          Duyệt xác minh
                        </button>
                      )}
                      {p.paused ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/places/${encodeURIComponent(p.id)}/unpause`, { reason: 'Xác minh quán hoạt động bình thường' });
                              toast(`Đã mở lại quán ${p.name}`, 'herb');
                              await loadAdminData();
                            } catch (e) {
                              toast((e as Error).message, 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer"
                        >
                          Mở lại
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!window.confirm(`Tạm dừng hiển thị quán "${p.name}" (${p.id})?`)) return;
                            setBusy(true);
                            try {
                              await apiPost(`/admin/places/${encodeURIComponent(p.id)}/pause`, { reason: 'Tạm dừng quán để rà soát chất lượng từ Admin CMS' });
                              toast(`Đã tạm dừng quán "${p.name}"`, 'espresso');
                              await loadAdminData();
                            } catch (e) {
                              toast((e as Error).message, 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200 text-[11.5px] font-semibold cursor-pointer"
                        >
                          Tạm dừng
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openPlaceMenuHours(p)}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {menuHoursPlaceId === p.id ? 'Đóng Thực đơn/Giờ' : 'Thực đơn & Giờ'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => (editPlaceId === p.id ? setEditPlaceId(null) : startEditPlace(p))}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {editPlaceId === p.id ? 'Đóng' : 'Sửa'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openPlaceVersions(p.id)}
                        className="px-2.5 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {versionsPlaceId === p.id ? 'Ẩn lịch sử' : 'Lịch sử'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/admin/places/${encodeURIComponent(p.id)}/visibility`, { hidden: !isHidden, reason: 'Cập nhật hiển thị quán từ Admin CMS' });
                            toast(isHidden ? 'Đã hiện lại quán' : 'Đã ẩn quán khỏi tìm kiếm', 'herb');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không cập nhật được hiển thị quán', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {isHidden ? 'Hiện quán' : 'Ẩn quán'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm(`Lưu trữ quán "${p.name}" (${p.id})?`)) return;
                          setBusy(true);
                          try {
                            await apiPost(`/admin/places/${encodeURIComponent(p.id)}/archive`, { reason: 'Lưu trữ quán ăn từ Admin CMS' });
                            toast(`Đã lưu trữ quán "${p.name}"`, 'espresso');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không thể lưu trữ quán', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2.5 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        Lưu trữ
                      </button>
                    </div>
                    {editPlaceId === p.id && (
                      <div className="w-full mt-2 p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 space-y-2.5 text-[12.5px]">
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input value={editPlaceName} onChange={(e) => setEditPlaceName(e.target.value)} placeholder="Tên quán" className="w-full min-w-0 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editPlaceAddress} onChange={(e) => setEditPlaceAddress(e.target.value)} placeholder="Địa chỉ" className="w-full min-w-0 sm:col-span-2 px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editPlacePhone} onChange={(e) => setEditPlacePhone(e.target.value)} placeholder="SĐT" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <input value={editPlaceLat} onChange={(e) => setEditPlaceLat(e.target.value)} placeholder="Vĩ độ (lat)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <input value={editPlaceLng} onChange={(e) => setEditPlaceLng(e.target.value)} placeholder="Kinh độ (lng)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] cursor-pointer min-w-0">
                            <input type="checkbox" checked={editPlaceAc} onChange={(e) => setEditPlaceAc(e.target.checked)} />
                            <span className="truncate">❄️ Máy lạnh</span>
                          </label>
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] cursor-pointer min-w-0">
                            <input type="checkbox" checked={editPlaceKids} onChange={(e) => setEditPlaceKids(e.target.checked)} />
                            <span className="truncate">🪑 Ghế bé</span>
                          </label>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                          <input value={editPlaceGrab} onChange={(e) => setEditPlaceGrab(e.target.value)} placeholder="Link GrabFood (https://...)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]" />
                          <input value={editPlaceShopee} onChange={(e) => setEditPlaceShopee(e.target.value)} placeholder="Link ShopeeFood (https://...)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]" />
                          <input value={editPlaceXanh} onChange={(e) => setEditPlaceXanh(e.target.value)} placeholder="Link Xanh SM (https://...)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]" />
                          <div className="flex gap-1.5">
                            <input value={editPlaceBe} onChange={(e) => setEditPlaceBe(e.target.value)} placeholder="Link BeFood (https://...)" className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]" />
                            <button type="button" disabled={busy} onClick={() => saveEditPlace(p.id)} className="px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold shrink-0 cursor-pointer">
                              Lưu
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    {versionsPlaceId === p.id && (
                      <div className="w-full mt-2 p-3.5 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2 text-[12px]">
                        <div className="font-semibold text-[var(--tov-text-primary)]">
                          Lịch sử phiên bản quán ({placeVersions.length})
                        </div>
                        {placeVersions.length === 0 ? (
                          <div className="text-[var(--tov-text-muted)]">Chưa có bản lưu phiên bản nào (chỉnh sửa thông tin/thực đơn/giờ mở cửa để tạo bản lưu).</div>
                        ) : (
                          placeVersions.map((v) => (
                            <div key={v.version} className="flex flex-wrap items-center justify-between gap-2 py-1.5 border-t border-[var(--tov-border-hairline)]">
                              <div>
                                <strong>v{v.version}</strong> · {v.snapshot?.name || p.name}
                                {v.snapshot?.address ? ` · ${v.snapshot.address}` : ''}
                                {v.created_at && <span className="text-[var(--tov-text-muted)]"> · {new Date(v.created_at).toLocaleString('vi-VN')}</span>}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                    {menuHoursPlaceId === p.id && (
                      <div className="w-full mt-2 p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-herb)]/35 space-y-4 text-[12.5px]">
                        {/* Section A: Menu Items */}
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--tov-herb)]">
                              🍽 Thực đơn quán ({editMenuItems.length} món)
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSavePlaceMenu(p.id)}
                              className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Lưu thực đơn
                            </button>
                          </div>
                          {editMenuItems.length === 0 ? (
                            <div className="text-[12px] text-[var(--tov-text-muted)]">Quán chưa có món nào. Thêm món ở thanh bên dưới.</div>
                          ) : (
                            <div className="space-y-1.5">
                              {editMenuItems.map((item, idx) => (
                                <div key={`${item.dish_id}-${idx}`} className="flex flex-wrap items-center gap-2 p-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                                  <span className="font-medium flex-1 min-w-[140px]">
                                    {item.name} <span className="text-[11px] text-[var(--tov-text-muted)]">({item.dish_id})</span>
                                  </span>
                                  <input
                                    type="number"
                                    value={item.price}
                                    onChange={(e) => {
                                      const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                      setEditMenuItems((list) => list.map((x, i) => (i === idx ? { ...x, price: val } : x)));
                                    }}
                                    className="w-[100px] px-2.5 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                                  />
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={async () => {
                                      const nextAvail = !item.available;
                                      setEditMenuItems((list) => list.map((x, i) => (i === idx ? { ...x, available: nextAvail } : x)));
                                      try {
                                        await apiPatch(`/admin/places/${encodeURIComponent(p.id)}/availability`, {
                                          dish_id: item.dish_id,
                                          available: nextAvail,
                                          reason: nextAvail ? 'Mở bán lại món trên thực đơn quán' : 'Đánh dấu tạm hết món',
                                        });
                                        toast(nextAvail ? `Đã bật Còn món "${item.name}" (giữ nguyên xác minh quán)` : `Đã đánh dấu Hết món "${item.name}"`, 'herb');
                                      } catch {
                                        // fallback: saved when user clicks Lưu thực đơn
                                      }
                                    }}
                                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold cursor-pointer ${
                                      item.available
                                        ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'
                                        : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'
                                    }`}
                                  >
                                    {item.available ? 'Còn món' : 'Hết món'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditMenuItems((list) => list.filter((_, i) => i !== idx))}
                                    className="px-2 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11px] text-[var(--tov-text-muted)] cursor-pointer"
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <select
                              value={newMenuDishId}
                              onChange={(e) => setNewMenuDishId(e.target.value)}
                              className="flex-1 min-w-[180px] px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                            >
                              {(dishes.length ? dishes : [{ id: 'DISH-101', name: 'Phở Bò Tái Nạm Hà Nội' }]).map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name} ({d.id})
                                </option>
                              ))}
                            </select>
                            <input
                              type="number"
                              value={newMenuPrice}
                              onChange={(e) => setNewMenuPrice(e.target.value)}
                              placeholder="Giá (đ)"
                              className="w-[110px] px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const found = dishes.find((x) => x.id === newMenuDishId);
                                setEditMenuItems((list) => [
                                  ...list,
                                  {
                                    dish_id: newMenuDishId,
                                    name: found?.name || 'Món ăn',
                                    price: Math.max(0, Math.round(Number(newMenuPrice) || 45000)),
                                    available: true,
                                  },
                                ]);
                              }}
                              className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              + Thêm món
                            </button>
                          </div>
                        </div>

                        {/* Section B: 7-Day Opening Hours */}
                        <div className="space-y-2 pt-3 border-t border-[var(--tov-border-hairline)]">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--tov-brand-primary)]">
                              🕒 Giờ mở cửa 7 ngày
                            </span>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleSavePlaceHours(p.id)}
                              className="px-4 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[11.5px] font-semibold cursor-pointer disabled:opacity-50"
                            >
                              Lưu giờ mở cửa
                            </button>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                            <span className="text-[11.5px] font-semibold text-[var(--tov-text-muted)]">Áp dụng nhanh cả tuần:</span>
                            <input
                              type="time"
                              value={bulkOpenTime}
                              onChange={(e) => setBulkOpenTime(e.target.value)}
                              className="px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                            />
                            <span>–</span>
                            <input
                              type="time"
                              value={bulkCloseTime}
                              onChange={(e) => setBulkCloseTime(e.target.value)}
                              className="px-2 py-1 rounded-[8px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const next: Record<string, [string, string]> = {};
                                for (const k of ['0', '1', '2', '3', '4', '5', '6']) next[k] = [bulkOpenTime, bulkCloseTime];
                                setEditWeeklyHours(next);
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                            >
                              Áp dụng T2–CN
                            </button>
                          </div>
                          <div className="grid grid-cols-1 min-[420px]:grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5">
                            {([
                              ['1', 'Thứ 2'],
                              ['2', 'Thứ 3'],
                              ['3', 'Thứ 4'],
                              ['4', 'Thứ 5'],
                              ['5', 'Thứ 6'],
                              ['6', 'Thứ 7'],
                              ['0', 'CN'],
                            ] as const).map(([dayKey, label]) => (
                              <div key={dayKey} className="p-2 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-1 min-w-0">
                                <div className="text-[11px] font-semibold text-[var(--tov-text-muted)]">{label}</div>
                                <input
                                  type="time"
                                  value={editWeeklyHours[dayKey]?.[0] || '06:30'}
                                  onChange={(e) =>
                                    setEditWeeklyHours((m) => ({
                                      ...m,
                                      [dayKey]: [e.target.value, m[dayKey]?.[1] || '21:00'],
                                    }))
                                  }
                                  className="w-full min-w-0 px-1.5 py-0.5 rounded-[6px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11px]"
                                />
                                <input
                                  type="time"
                                  value={editWeeklyHours[dayKey]?.[1] || '21:00'}
                                  onChange={(e) =>
                                    setEditWeeklyHours((m) => ({
                                      ...m,
                                      [dayKey]: [m[dayKey]?.[0] || '06:30', e.target.value],
                                    }))
                                  }
                                  className="w-full min-w-0 px-1.5 py-0.5 rounded-[6px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[11px]"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
              {placeTotal > 25 && (
                <div className="pt-3 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="text-[var(--tov-text-muted)]">
                    Trang <strong>{placePage}</strong> / {Math.max(1, Math.ceil(placeTotal / 25))} · Tổng <strong>{placeTotal}</strong> quán
                  </span>
                  <div className="flex gap-2">
                    <button type="button" disabled={placePage <= 1} onClick={() => setPlacePage((p) => Math.max(1, p - 1))} className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] font-semibold cursor-pointer disabled:opacity-40">
                      ← Trước
                    </button>
                    <button type="button" disabled={placePage * 25 >= placeTotal} onClick={() => setPlacePage((p) => p + 1)} className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] font-semibold cursor-pointer disabled:opacity-40">
                      Sau →
                    </button>
                  </div>
                </div>
              )}
              {claims.length > 0 && (
                <div className="pt-3 space-y-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-text-muted)]">HỒ SƠ NHẬN QUÁN CHỦ QUÁN (CLAIMS)</div>
                  {claims.map((c) => (
                    <div key={c.id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-start justify-between gap-2 text-[13px]">
                      <div className="min-w-0 space-y-1">
                        <div className="font-semibold flex flex-wrap items-center gap-2">
                          <span>{c.place_name || c.place_id}</span>
                          <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{c.status}</span>
                          {(c.checks?.place_phone_matches || c.evidence?.place_phone_matches) && (
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[10.5px] font-semibold">
                              ✓ SĐT khớp danh bạ quán
                            </span>
                          )}
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          Người gửi: {c.evidence?.contact_name || c.claimant?.name || c.owner_id}
                          {c.evidence?.role_label || c.evidence?.role_at_place ? ` (${c.evidence.role_label || c.evidence.role_at_place})` : ''}
                          {c.claimant?.phone_masked ? ` · ${c.claimant.phone_masked}` : ''}
                        </div>
                        <div className="text-[11.5px] text-[var(--tov-text-secondary)] flex flex-wrap gap-x-3 gap-y-0.5">
                          {c.evidence?.place_phone && <span>📞 SĐT quán: <strong>{c.evidence.place_phone}</strong></span>}
                          {c.evidence?.license_no && <span>📄 GPKD/ATTP: <strong>{c.evidence.license_no}</strong></span>}
                          {Array.isArray(c.evidence?.links) && c.evidence.links.map((lk: string, li: number) => (
                            <a key={li} href={lk} target="_blank" rel="noopener noreferrer" className="text-[var(--tov-brand-primary)] underline">
                              Bằng chứng #{li + 1} ↗
                            </a>
                          ))}
                        </div>
                        {c.note && <div className="text-[11.5px] text-[var(--tov-text-secondary)]">Ghi chú: {c.note}</div>}
                      </div>
                      {c.status === 'pending_review' && (
                        <div className="flex gap-2 shrink-0">
                          <button type="button" disabled={busy} onClick={() => handleClaimDecision(c.id, 'approve')} className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">Duyệt</button>
                          <button type="button" disabled={busy} onClick={() => handleClaimDecision(c.id, 'reject')} className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer">Từ chối</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* M6 Merchant Memberships Oversight */}
              <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    📷 DUYỆT ẢNH QUÁN CHỦ QUÁN TẢI LÊN ({merchantPhotos.filter((x) => x.status === 'pending_review').length} chờ duyệt / {merchantPhotos.length})
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">Kiểm duyệt ảnh quán</span>
                </div>
                {merchantPhotos.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có ảnh quán nào do chủ quán tải lên.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[12.5px]">
                    {merchantPhotos.slice(0, 12).map((ph) => (
                      <div key={ph.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex items-start gap-3">
                        {(ph.media_url || ph.data_url) && (
                          <img src={ph.media_url || ph.data_url} alt={ph.caption || ph.place_name} className="w-16 h-16 rounded-[10px] object-cover shrink-0 bg-[var(--tov-bg-elevated)]" />
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="font-semibold flex flex-wrap items-center gap-1.5">
                            <span className="truncate">{ph.place_name}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${ph.status === 'approved' ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : ph.status === 'rejected' ? 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]' : 'bg-[#FEF3C7] text-[#92400E]'}`}>
                              {ph.status === 'approved' ? 'Đã duyệt' : ph.status === 'rejected' ? 'Từ chối' : 'Chờ duyệt'}
                            </span>
                          </div>
                          {ph.caption && <div className="text-[11.5px] text-[var(--tov-text-muted)] truncate">{ph.caption}</div>}
                          {ph.status === 'pending_review' && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await apiPost(`/admin/merchant-photos/${encodeURIComponent(ph.id)}/approve`, { set_cover: true, reason: 'Duyệt & đặt làm ảnh đại diện quán' });
                                    toast(`Đã duyệt ảnh & cập nhật ảnh quán "${ph.place_name}"!`, 'herb');
                                    await loadAdminData();
                                  } catch (err) {
                                    toast((err as Error).message, 'danger');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Duyệt & làm ảnh quán
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={async () => {
                                  setBusy(true);
                                  try {
                                    await apiPost(`/admin/merchant-photos/${encodeURIComponent(ph.id)}/reject`, { reason: 'Ảnh quán chưa đạt chất lượng hoặc sai quy định' });
                                    toast('Đã từ chối ảnh quán & ghi Audit Log', 'espresso');
                                    await loadAdminData();
                                  } catch (err) {
                                    toast((err as Error).message, 'danger');
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* M6 Pending Merchant Menu Items & Merchant Promotions Oversight */}
              <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    🍽 MÓN MỚI CHỦ QUÁN ĐỀ XUẤT CHỜ DUYỆT ({merchantMenuQueue.length}) · 🎉 KHUYẾN MÃI QUÁN ({merchantPromos.length})
                  </div>
                </div>
                {merchantMenuQueue.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Không có món thực đơn mới nào từ Cổng Quán đang chờ duyệt.</p>
                ) : (
                  <div className="space-y-2 text-[12.5px]">
                    {merchantMenuQueue.map((mm) => (
                      <div key={mm.id} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/30 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">{mm.name} <span className="text-[var(--tov-brand-primary)]">{formatVnd(mm.price_vnd)}</span></div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)]">Quán: {mm.place_name} · Nhóm: {mm.category}</div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/merchant-menu-items/${encodeURIComponent(mm.id)}/approve`, { reason: `Duyệt món ${mm.name}` });
                                toast(`Đã duyệt món "${mm.name}" lên thực đơn quán!`, 'herb');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            ✓ Duyệt bán
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/merchant-menu-items/${encodeURIComponent(mm.id)}/reject`, { reason: 'Chưa đủ thông tin món ăn' });
                                toast(`Đã từ chối món "${mm.name}"`, 'espresso');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                {merchantPromos.length > 0 && (
                  <div className="pt-2 space-y-1.5 text-[12.5px]">
                    <div className="text-[11px] font-semibold text-[var(--tov-text-muted)]">Khuyến mãi & Món đặc biệt đang đăng ({merchantPromos.length})</div>
                    {merchantPromos.slice(0, 8).map((mp) => (
                      <div key={mp.id} className="p-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold">{mp.place_name}</span>: {mp.title}
                          {mp.valid_until ? <span className="text-[11px] text-[var(--tov-text-muted)]"> · Đến {mp.valid_until}</span> : ''}
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiDelete(`/admin/merchant-promotions/${encodeURIComponent(mp.id)}`, { reason: `Gỡ khuyến mãi ${mp.title}` });
                              toast('Đã gỡ khuyến mãi quán', 'espresso');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message, 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2.5 py-0.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11px] font-semibold cursor-pointer"
                        >
                          Gỡ KM
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* M6 -> M9 Pending Merchant Profile Changes Approval Queue */}
              <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    📝 YÊU CẦU ĐỔI THÔNG TIN QUÁN TỪ CHỦ QUÁN ({merchantProfileChanges.length} chờ duyệt)
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">Duyệt thay đổi hồ sơ quán</span>
                </div>
                {merchantProfileChanges.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Không có yêu cầu đổi tên, địa chỉ hoặc giờ mở cửa nào đang chờ duyệt.</p>
                ) : (
                  <div className="space-y-2.5 text-[12.5px]">
                    {merchantProfileChanges.map((ch) => (
                      <div key={ch.place_id} className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="font-semibold flex flex-wrap items-center gap-2">
                            <span>{ch.current_name}</span>
                            <span className="text-[11px] text-[var(--tov-text-muted)] font-normal">({ch.place_id})</span>
                          </div>
                          {ch.pending?.name && (
                            <div>
                              Tên mới: <strong className="text-[var(--tov-herb)]">{ch.pending.name}</strong>{' '}
                              <span className="text-[11.5px] text-[var(--tov-text-muted)] line-through">{ch.current_name}</span>
                            </div>
                          )}
                          {ch.pending?.address && (
                            <div>
                              Địa chỉ mới: <strong className="text-[var(--tov-herb)]">{ch.pending.address}</strong>{' '}
                              {ch.current_address && <span className="text-[11.5px] text-[var(--tov-text-muted)] line-through">{ch.current_address}</span>}
                            </div>
                          )}
                          {(ch.pending?.opening_hours?.weekly || ch.pending?.hours_text) && (
                            <div className="text-[12px] text-[var(--tov-brand-primary)] font-medium">
                              🕒 Yêu cầu cập nhật lịch giờ mở cửa 7 ngày mới
                            </div>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/merchant-profile-changes/${encodeURIComponent(ch.place_id)}/approve`, {
                                  reason: `Admin duyệt thay đổi hồ sơ quán ${ch.current_name}`,
                                });
                                toast(`Đã duyệt & áp dụng thay đổi cho "${ch.current_name}"!`, 'herb');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                          >
                            ✓ Duyệt & Áp dụng
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost(`/admin/merchant-profile-changes/${encodeURIComponent(ch.place_id)}/reject`, {
                                  reason: 'Thông tin thay đổi chưa xác thực',
                                });
                                toast(`Đã từ chối yêu cầu đổi thông tin quán "${ch.current_name}"`, 'espresso');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message, 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* M6 Merchant Memberships Oversight */}
              <div className="pt-4 border-t border-[var(--tov-border-hairline)] space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11.5px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                    👥 QUYỀN CHỦ QUÁN & NHÂN SỰ ĐANG GẮN QUÁN ({merchantMemberships.length})
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">Phân quyền quản lý quán</span>
                </div>
                {/* Grant M6 Membership Inline Form */}
                <div className="p-3.5 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2">
                  <div className="text-[11.5px] font-semibold text-[var(--tov-text-primary)]">+ Gán tài khoản làm Chủ quán / Quản lý / Nhân viên Quán</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <select
                      value={grantPlaceId}
                      onChange={(e) => setGrantPlaceId(e.target.value)}
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                    >
                      <option value="">Chọn quán ăn...</option>
                      {places.map((pl) => (
                        <option key={pl.id} value={pl.id}>{pl.name}</option>
                      ))}
                    </select>
                    <select
                      value={grantUserId}
                      onChange={(e) => setGrantUserId(e.target.value)}
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                    >
                      <option value="">Chọn tài khoản (hoặc nhập SĐT)...</option>
                      {users.filter((u) => !u.guest).map((u) => (
                        <option key={u.id} value={u.id}>{u.name || u.email || u.id} ({u.role})</option>
                      ))}
                    </select>
                    <input
                      value={grantPhone}
                      onChange={(e) => setGrantPhone(e.target.value)}
                      placeholder="SĐT (nếu chưa có TK)"
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                    />
                    <select
                      value={grantRole}
                      onChange={(e) => setGrantRole(e.target.value as 'owner' | 'manager' | 'staff')}
                      className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                    >
                      <option value="owner">Chủ quán (owner)</option>
                      <option value="manager">Quản lý (manager)</option>
                      <option value="staff">Nhân viên quầy (staff)</option>
                    </select>
                    <div className="flex gap-1.5">
                      <input
                        value={grantName}
                        onChange={(e) => setGrantName(e.target.value)}
                        placeholder="Tên hiển thị"
                        className="w-full min-w-0 px-2.5 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px]"
                      />
                      <button
                        type="button"
                        disabled={busy || !grantPlaceId || (!grantUserId && !grantPhone.trim())}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost('/admin/merchants/memberships', {
                              place_id: grantPlaceId,
                              user_id: grantUserId || undefined,
                              phone: grantPhone.trim() || undefined,
                              name: grantName.trim() || undefined,
                              role: grantRole,
                              reason: `Gán quyền ${grantRole} tại quán ${grantPlaceId} từ Admin CMS`,
                            });
                            toast('Đã gán quyền quản lý quán & ghi Audit Log!', 'herb');
                            setGrantUserId('');
                            setGrantPhone('');
                            setGrantName('');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không gán được quyền quán', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold shrink-0 cursor-pointer disabled:opacity-45"
                      >
                        Gán quyền
                      </button>
                    </div>
                  </div>
                </div>
                {merchantMemberships.length === 0 ? (
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">Chưa có liên kết chủ quán/nhân sự nào đang hoạt động.</p>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                    {merchantMemberships.map((m) => (
                      <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold flex flex-wrap items-center gap-2">
                            <span>{m.name}</span>
                            <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-semibold">{m.role}</span>
                            {m.phone_masked && <span className="text-[11.5px] font-normal text-[var(--tov-text-muted)]">{m.phone_masked}</span>}
                          </div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                            Quán quản lý: {(m.place_names || []).join(', ') || 'Chưa gán quán'}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            if (!window.confirm(`Thu hồi quyền quản lý quán của "${m.name}"?`)) return;
                            setBusy(true);
                            try {
                              await apiDelete(`/admin/merchants/memberships/${encodeURIComponent(m.id)}`, {
                                reason: `Thu hồi quyền quản lý quán của ${m.name}`,
                              });
                              toast(`Đã thu hồi quyền quản lý của ${m.name} & ghi Audit Log`, 'espresso');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không thu hồi được quyền', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[11.5px] font-semibold cursor-pointer"
                        >
                          Thu hồi quyền
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {view === 'ocr' && (
          <div className="space-y-5">
            {/* Direct OCR Sandbox Tester + Queue Pusher */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  KIỂM THỬ & TÁCH THỰC ĐƠN AI MENU OCR TRỰC TIẾP
                </div>
                <h2 className="font-editorial font-semibold text-[21px] mt-0.5">Quét thử Bảng giá Quán & Tự suy luận Lá Guard</h2>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                <select value={ocrTestPlaceId} onChange={(e) => setOcrTestPlaceId(e.target.value)} className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]">
                  <option value="">Chọn quán ăn áp dụng...</option>
                  {places.map((pl) => (
                    <option key={pl.id} value={pl.id}>{pl.name}</option>
                  ))}
                </select>
                <textarea
                  rows={2}
                  value={ocrTestRaw}
                  onChange={(e) => setOcrTestRaw(e.target.value)}
                  placeholder="Mỗi dòng 1 món + giá (vd: Phở bò tái nạm 48k)"
                  className="md:col-span-2 px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy || !ocrTestPlaceId}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiPost<any>('/admin/ocr-review/test', {
                        place_id: ocrTestPlaceId,
                        raw_text: ocrTestRaw,
                        push_to_queue: false,
                      });
                      setOcrTestResult(res);
                      toast(`OCR tách được ${res.extracted_count || 0} món từ bảng giá!`, 'herb');
                    } catch (err) {
                      toast((err as Error).message, 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45"
                >
                  🔍 Chạy thử OCR (Xem trước)
                </button>
                <button
                  type="button"
                  disabled={busy || !ocrTestPlaceId}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const res = await apiPost<any>('/admin/ocr-review/test', {
                        place_id: ocrTestPlaceId,
                        raw_text: ocrTestRaw,
                        push_to_queue: true,
                      });
                      setOcrTestResult(res);
                      toast(`Đã đẩy ${res.queued_count || 0} món vào hàng đợi duyệt OCR!`, 'herb');
                      await loadAdminData();
                    } catch (err) {
                      toast((err as Error).message, 'danger');
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-45"
                >
                  + Tách & Đẩy vào Hàng đợi duyệt
                </button>
              </div>
              {ocrTestResult?.items?.length > 0 && (
                <div className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5 text-[12px]">
                  {ocrTestResult.items.map((it: any, i: number) => (
                    <div key={i} className="flex flex-wrap items-center justify-between gap-2">
                      <span><strong>{it.extracted_name}</strong> · {formatVnd(it.extracted_price || 0)} · Khớp: {it.matched_dish_id || 'Chưa khớp'} ({Math.round((it.confidence || 0) * 100)}%)</span>
                      <span className="text-[var(--tov-herb)]">Dị ứng: {(it.allergen_tags || []).map((a: string) => ALLERGY_LABEL[a] || a).join(', ') || 'Không'}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">Hàng đợi Duyệt AI Menu OCR ({ocrQueue.length})</h2>
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ['pending_review', 'Chờ duyệt'],
                    ['approved', 'Đã duyệt'],
                    ['rejected', 'Từ chối'],
                    ['all', 'Tất cả'],
                  ] as const).map(([st, lbl]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setOcrStatusFilter(st)}
                      className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${ocrStatusFilter === st ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]'}`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <p className="text-[13.5px] text-[var(--tov-text-secondary)]">
                Các món thực đơn chủ quán tách từ OCR hiển thị tại đây để Admin đối chiếu mã món chuẩn & giá bán trước khi xuất bản.
              </p>
            {ocrQueue.length === 0 ? (
              <p className="text-[13px] text-[var(--tov-text-muted)]">Hiện chưa có bản quét OCR nào chờ kiểm duyệt.</p>
            ) : (
              <div className="space-y-2.5">
                {ocrQueue.map((item) => {
                  const draft = ocrEdits[item.id] || {};
                  const selectedDishId = draft.dish_id ?? item.matched_dish_id ?? dishes[0]?.id ?? '';
                  const selectedPrice = draft.price ?? (item.extracted_price != null ? String(item.extracted_price) : '');
                  return (
                    <div key={item.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2.5 text-[13px]">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-0.5">
                          <div className="font-semibold flex flex-wrap items-center gap-2">
                            <span>{item.extracted_name || item.place_name || item.id}</span>
                            {item.extracted_price ? (
                              <span className="text-[var(--tov-brand-primary)] font-bold tabular-nums">{formatVnd(item.extracted_price)}</span>
                            ) : null}
                            {typeof item.confidence === 'number' && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">
                                Độ tin cậy {Math.round(item.confidence * 100)}%
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-[var(--tov-text-muted)]">
                            Quán: {item.place_name || item.place_id || 'Chưa rõ'} · Mã khớp ban đầu: {item.matched_dish_id || 'Chưa khớp'} · Phiên bản v{item.version ?? 1}
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            disabled={busy || !selectedDishId || !Number(selectedPrice)}
                            onClick={async () => {
                              const parsedPrice = Number(selectedPrice);
                              if (!selectedDishId || !Number.isFinite(parsedPrice) || parsedPrice <= 0) {
                                toast('Chọn món chuẩn và nhập giá bán hợp lệ trước khi duyệt', 'danger');
                                return;
                              }
                              setBusy(true);
                              try {
                                await apiPost('/admin/ocr-review', {
                                  ocr_id: item.id,
                                  decision: 'approved',
                                  version: item.version ?? 1,
                                  dish_id: selectedDishId,
                                  price: parsedPrice,
                                  reason: 'Admin đối chiếu & duyệt món từ OCR',
                                });
                                toast(`Đã duyệt món "${item.extracted_name || item.id}" vào thực đơn quán`, 'herb');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message || 'Không duyệt được bản quét OCR', 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Duyệt
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              try {
                                await apiPost('/admin/ocr-review', {
                                  ocr_id: item.id,
                                  decision: 'rejected',
                                  version: item.version ?? 1,
                                  reason: 'Tên món hoặc giá tách OCR chưa khớp thực tế',
                                });
                                toast('Đã từ chối bản quét OCR', 'espresso');
                                await loadAdminData();
                              } catch (err) {
                                toast((err as Error).message || 'Không từ chối được bản quét OCR', 'danger');
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            Từ chối
                          </button>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px] gap-2 pt-2 border-t border-[var(--tov-border-hairline)]">
                        <label className="text-[11.5px] text-[var(--tov-text-muted)] space-y-1">
                          <span>Đối chiếu món chuẩn trong kho</span>
                          <select
                            value={selectedDishId}
                            onChange={(e) => setOcrEdits((prev) => ({ ...prev, [item.id]: { ...prev[item.id], dish_id: e.target.value } }))}
                            className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] text-[var(--tov-text-primary)]"
                          >
                            <option value="">-- Chọn món chuẩn --</option>
                            {dishes.map((d) => (
                              <option key={d.id} value={d.id}>{d.name} ({d.id})</option>
                            ))}
                          </select>
                        </label>
                        <label className="text-[11.5px] text-[var(--tov-text-muted)] space-y-1">
                          <span>Giá duyệt (VNĐ)</span>
                          <input
                            type="number"
                            min={1000}
                            step={1000}
                            value={selectedPrice}
                            onChange={(e) => setOcrEdits((prev) => ({ ...prev, [item.id]: { ...prev[item.id], price: e.target.value } }))}
                            placeholder="Nhập giá bán"
                            className="w-full px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12.5px] text-[var(--tov-text-primary)]"
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            </div>

            {/* Menu Revisions Audit History */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-editorial font-semibold text-[20px]">Lịch sử Phiên bản Thực đơn Quán (Menu Revisions)</h3>
                <select
                  value={revPlaceId}
                  onChange={async (e) => {
                    const pid = e.target.value;
                    setRevPlaceId(pid);
                    if (!pid) { setMenuRevisions([]); return; }
                    const res = await apiGet<{ items?: any[] }>(`/admin/menu-revisions?place_id=${encodeURIComponent(pid)}`).catch(() => ({ items: [] }));
                    setMenuRevisions(res.items || []);
                  }}
                  className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                >
                  <option value="">Chọn quán để xem lịch sử thực đơn...</option>
                  {places.map((pl) => (
                    <option key={pl.id} value={pl.id}>{pl.name}</option>
                  ))}
                </select>
              </div>
              {revPlaceId && menuRevisions.length === 0 ? (
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">Quán này chưa có bản ghi lịch sử duyệt OCR thực đơn nào.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                  {menuRevisions.map((rv, idx) => (
                    <div key={rv.id || idx} className="py-2 flex flex-wrap justify-between gap-2">
                      <span><strong>{rv.id}</strong> · {rv.dish_id || ''} · {rv.price ? formatVnd(rv.price) : ''} · {rv.decision || 'approved'}</span>
                      <span className="text-[var(--tov-text-muted)]">{rv.created_at ? new Date(rv.created_at).toLocaleString('vi-VN') : ''}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {view === 'reports' && (
          <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-editorial font-semibold text-[24px]">Kiểm duyệt Báo cáo Người dùng ({reports.length})</h2>
              <div className="flex flex-wrap gap-1.5">
                {([
                  ['all', 'Tất cả'],
                  ['pending_review', 'Chờ duyệt'],
                  ['auto_paused', 'Tự tạm dừng'],
                  ['resolved', 'Đã xử lý'],
                  ['rejected', 'Từ chối'],
                ] as const).map(([st, lbl]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReportFilter(st)}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                      reportFilter === st ? 'bg-[var(--tov-espresso)] text-white' : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>
            <input
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Ghi chú lý do xử lý chung (lưu vào Audit Log khi bấm Đã xử lý / Từ chối)..."
              className="w-full px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
            />
            {reports.length === 0 ? (
              <p className="text-[13.5px] text-[var(--tov-text-muted)]">Không có báo cáo nào thuộc bộ lọc này.</p>
            ) : (
              reports.map((r) => {
                const detail = reportDetails[r.id];
                const isExp = expandedReportId === r.id;
                return (
                <div key={r.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-2 text-[13px]">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-semibold">{r.place_name || r.place_id} · {r.reason}</div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        Trạng thái: <strong>{r.status}</strong>
                        {r.created_at ? ` · ${new Date(r.created_at).toLocaleString('vi-VN')}` : ''}
                        {(r.evidence || r.note) ? ` · ${r.evidence || r.note}` : ''}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (isExp) {
                            setExpandedReportId(null);
                            return;
                          }
                          setExpandedReportId(r.id);
                          if (!detail) {
                            const full = await apiGet<any>(`/admin/reports/${encodeURIComponent(r.id)}`).catch(() => null);
                            if (full) setReportDetails((prev) => ({ ...prev, [r.id]: full }));
                          }
                        }}
                        className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {isExp ? 'Ẩn chi tiết' : 'Chi tiết'}
                      </button>
                      {['pending_review', 'auto_paused'].includes(r.status) && (
                        <>
                          <button type="button" disabled={busy} onClick={() => handleReportResolve(r.id, 'resolved')} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer">Đã xử lý</button>
                          <button type="button" disabled={busy} onClick={() => handleReportResolve(r.id, 'rejected')} className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer">Từ chối</button>
                        </>
                      )}
                      {r.status === 'auto_paused' && r.place_id && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/places/${encodeURIComponent(r.place_id)}/unpause`, { reason: reportReason.trim() || 'Đã xác minh quán hoạt động trở lại' });
                              toast(`Đã mở lại quán ${r.place_id}`, 'herb');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không mở lại được quán', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Mở lại quán
                        </button>
                      )}
                    </div>
                  </div>
                  {isExp && (() => {
                    const rep = detail?.report || detail || r;
                    return (
                    <div className="p-3 rounded-[12px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[12px] text-[var(--tov-text-secondary)] space-y-1">
                      <div><strong>Mã báo cáo:</strong> {rep.id || r.id} · <strong>Mã quán:</strong> {rep.place_id || r.place_id}</div>
                      {(rep.user_id || rep.reporter_id) && <div><strong>Người báo cáo:</strong> {rep.user_id || rep.reporter_id}</div>}
                      {(rep.evidence || rep.note) && <div><strong>Nội dung báo cáo:</strong> {rep.evidence || rep.note}</div>}
                      {(rep.resolved_by || rep.reviewed_by) && <div><strong>Người xử lý:</strong> {rep.resolved_by || rep.reviewed_by} {(rep.resolved_at || rep.reviewed_at) ? `(${new Date(rep.resolved_at || rep.reviewed_at).toLocaleString('vi-VN')})` : ''}</div>}
                      {rep.resolution_reason && <div><strong>Lý do xử lý:</strong> {rep.resolution_reason}</div>}
                    </div>
                    );
                  })()}
                </div>
                );
              })
            )}
          </div>
        )}

        {view === 'ads' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['campaigns', `📢 Chiến dịch Quảng cáo (${ads.length})`],
                  ['payments', `💳 Thanh toán VietQR (${adsPayments.total})`],
                  ['wallets', `👛 Ví Quảng cáo Quán (${adsWallets.total})`],
                  ['fraud', `🛡 Chặn Click Gian lận (${adsFraudLogs.total})`],
                ] as const
              ).map(([tabId, lbl]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setAdsSubTab(tabId)}
                  className={`px-4 py-2 rounded-full text-[13px] font-semibold cursor-pointer ${
                    adsSubTab === tabId
                      ? 'bg-[var(--tov-espresso)] text-white'
                      : 'bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>

            {adsSubTab === 'campaigns' && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-editorial font-semibold text-[24px]">Kiểm duyệt Chiến dịch Quảng cáo ({ads.length})</h2>
                    <button
                      type="button"
                      onClick={() => setShowCreateAdForm((v) => !v)}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      {showCreateAdForm ? '✕ Đóng form' : '+ Tạo chiến dịch hỗ trợ Quán'}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'pending_review', 'active', 'paused', 'rejected'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setAdsStatusFilter(st)}
                        className={`px-3 py-1 rounded-full text-[11.5px] font-semibold cursor-pointer ${
                          adsStatusFilter === st
                            ? 'bg-[var(--tov-espresso)] text-white'
                            : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'
                        }`}
                      >
                        {st === 'all' ? 'Tất cả' : st === 'pending_review' ? 'Chờ duyệt' : st === 'active' ? 'Đang chạy' : st === 'paused' ? 'Tạm dừng' : 'Từ chối'}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-[13px] text-[var(--tov-text-secondary)]">Kiểm tra tự động nhãn "Tài trợ", trần 1/3 slot và lọc cứng Lá Guard trước khi kích hoạt.</p>
                {showCreateAdForm && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      setBusy(true);
                      try {
                        await apiPost('/admin/ads', {
                          place_id: newAdPlaceId,
                          dish_id: newAdDishId,
                          title: newAdTitle.trim() || undefined,
                          budget_vnd: Number(newAdBudget) || 500000,
                          radius_m: Number(newAdRadius) || 3000,
                          status: 'pending_review',
                        });
                        toast('Đã tạo chiến dịch quảng cáo hỗ trợ chủ quán (nhãn Tài trợ)!', 'herb');
                        setShowCreateAdForm(false);
                        setNewAdTitle('');
                        await loadAdminData();
                      } catch (err) {
                        toast((err as Error).message, 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-brand-primary)]/35 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-[12.5px]"
                  >
                    <select required value={newAdPlaceId} onChange={(e) => setNewAdPlaceId(e.target.value)} className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                      <option value="">Chọn quán xác minh *</option>
                      {places.filter((p) => p.is_verified && !p.paused).map((p) => (
                        <option key={p.id} value={p.id}>{p.name}</option>
                      ))}
                    </select>
                    <select required value={newAdDishId} onChange={(e) => setNewAdDishId(e.target.value)} className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]">
                      <option value="">Chọn món ăn (không đồ uống) *</option>
                      {dishes.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                    <input value={newAdTitle} onChange={(e) => setNewAdTitle(e.target.value)} placeholder="Tiêu đề chiến dịch" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    <input type="number" min={50000} value={newAdBudget} onChange={(e) => setNewAdBudget(e.target.value)} placeholder="Ngân sách (đ)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    <input type="number" min={1000} max={5000} value={newAdRadius} onChange={(e) => setNewAdRadius(e.target.value)} placeholder="Bán kính (m)" className="px-3 py-1.5 rounded-[10px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)]" />
                    <button type="submit" disabled={busy} className="px-4 py-1.5 rounded-full bg-[var(--tov-herb)] text-white font-semibold cursor-pointer">
                      Tạo chiến dịch
                    </button>
                  </form>
                )}
                <input
                  value={adsModReason}
                  onChange={(e) => setAdsModReason(e.target.value)}
                  placeholder="Ghi chú lý do kiểm duyệt Ads (tùy chọn, lưu vào Audit Log)..."
                  className="w-full px-4 py-2 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12.5px]"
                />
                {ads.filter((c) => adsStatusFilter === 'all' || c.status === adsStatusFilter).map((c) => (
                  <div key={c.id} className="p-4 rounded-[16px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-3 text-[13px]">
                    <div className="space-y-1">
                      <div className="font-semibold flex flex-wrap items-center gap-2">
                        <span>{c.name || c.title || c.id}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px]">{c.status}</span>
                        {c.plan && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[10.5px] font-semibold">{c.plan}</span>}
                      </div>
                      <div className="text-[12px] text-[var(--tov-text-muted)]">
                        {c.place_name ? `Quán: ${c.place_name} · ` : ''}
                        {c.dish_name ? `Món: ${c.dish_name} · ` : ''}
                        {c.radius_m ? `Bán kính: ${(c.radius_m / 1000).toFixed(1)}km · ` : ''}
                        Ngân sách: {formatVnd(c.budget_vnd || c.price_vnd || c.daily_budget || 0)}
                        {` · Hiển thị: ${c.impressions ?? 0} · Click: ${c.clicks ?? 0} (CTR ${c.ctr_pct ?? 0}%)`}
                      </div>
                      {Array.isArray(c.checks) && c.checks.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[10.5px] font-semibold">
                          {c.checks.map((ch: { key: string; ok: boolean; label?: string }) => (
                            <span
                              key={ch.key}
                              className={`px-2 py-0.5 rounded-full ${ch.ok ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-danger-soft)] text-[var(--tov-danger)]'}`}
                            >
                              {ch.ok ? '✓' : '✕'} {ch.label || ch.key}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {c.status !== 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/ads/${encodeURIComponent(c.id)}/moderate`, { decision: 'active', reason: adsModReason.trim() || 'Đạt chuẩn nhãn Tài trợ & Lá Guard' });
                              toast('Đã kích hoạt chiến dịch quảng cáo', 'herb');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không duyệt được chiến dịch', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb)] text-white text-[12px] font-semibold cursor-pointer"
                        >
                          Duyệt hiển thị
                        </button>
                      )}
                      {c.status === 'active' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/ads/${encodeURIComponent(c.id)}/moderate`, { decision: 'paused', reason: adsModReason.trim() || 'Tạm dừng rà soát chất lượng' });
                              toast('Đã tạm dừng chiến dịch', 'espresso');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không tạm dừng được chiến dịch', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-primary)] text-[12px] font-semibold cursor-pointer"
                        >
                          Tạm dừng
                        </button>
                      )}
                      {c.status === 'pending_review' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiPost(`/admin/ads/${encodeURIComponent(c.id)}/moderate`, { decision: 'rejected', reason: adsModReason.trim() || 'Chưa đạt quy định hiển thị' });
                              toast('Đã từ chối chiến dịch quảng cáo', 'espresso');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không từ chối được chiến dịch', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[12px] font-semibold cursor-pointer"
                        >
                          Từ chối
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {adsSubTab === 'payments' && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-editorial font-semibold text-[22px]">Hóa đơn & Thanh toán Quảng cáo VietQR ({adsPayments.total})</h2>
                    <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                      Doanh thu thật: <strong className="text-[var(--tov-herb)]">{formatVnd(adsPayments.paid_real_vnd ?? 0)}</strong>
                      {' · '}
                      Mô phỏng Sandbox: <strong className="text-[#B45309] dark:text-amber-300">{formatVnd(adsPayments.paid_sandbox_vnd ?? 0)}</strong>
                      {' · '}
                      Tổng đối soát: <strong>{formatVnd(adsPayments.paid_total_vnd)}</strong>.
                    </p>
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">Lịch sử nạp tiền & đối soát</span>
                </div>
                {adsPayments.items.length === 0 ? (
                  <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có hóa đơn thanh toán quảng cáo nào.</p>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                    {adsPayments.items.map((inv) => {
                      const paid = Boolean(inv.is_paid || ['PAID', 'CONFIRMED', 'DEMO_PAID', 'SANDBOX_PAID'].includes(String(inv.status || '').toUpperCase()));
                      return (
                      <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[var(--tov-brand-primary)]">{inv.id}</span>
                            <span>{inv.campaign_name}</span>
                            <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${paid ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-muted)]'}`}>
                              {inv.status}
                            </span>
                            {inv.sandbox && <span className="px-2 py-0.5 rounded-full bg-[#FEF3C7] text-[#92400E] text-[10px] font-semibold">Sandbox · Mô phỏng</span>}
                          </div>
                          <div className="text-[12px] text-[var(--tov-text-muted)]">
                            Kênh: {inv.channel || 'vietqr'}
                            {inv.created_at ? ` · Tạo: ${new Date(inv.created_at).toLocaleString('vi-VN')}` : ''}
                            {inv.confirmed_at ? ` · Đối soát: ${new Date(inv.confirmed_at).toLocaleString('vi-VN')}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="font-bold text-[15px] tabular-nums">{formatVnd(inv.amount_vnd)}</div>
                          {!paid && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                try {
                                  const res = await apiPost<{ note?: string }>(`/admin/ads/payments/${encodeURIComponent(inv.id)}/confirm`, {
                                    reason: `Đối soát thanh toán hóa đơn ${inv.id}`,
                                  });
                                  toast(res.note || `Đã đối soát hóa đơn ${inv.id}!`, 'herb');
                                  await loadAdminData();
                                } catch (err) {
                                  toast((err as Error).message, 'danger');
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                            >
                              ✓ Đối soát
                            </button>
                          )}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {adsSubTab === 'wallets' && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
                <div>
                  <h2 className="font-editorial font-semibold text-[22px]">Số dư Ví Quảng cáo Chủ quán ({adsWallets.total})</h2>
                  <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                    Tổng số dư hiện có trong các ví Quảng cáo: <strong className="text-[var(--tov-herb)]">{formatVnd(adsWallets.total_balance_vnd)}</strong>.
                  </p>
                </div>
                {adsWallets.items.length === 0 ? (
                  <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa có ví quảng cáo quán nào khởi tạo.</p>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                    {adsWallets.items.map((w) => (
                      <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold flex items-center gap-2">
                            <span>{w.place_name}</span>
                            {w.is_demo && <span className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10px]">Demo</span>}
                          </div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)]">Đã chi tiêu: {formatVnd(w.spent_total_vnd || 0)}</div>
                        </div>
                        <div className="font-bold text-[15px] text-[var(--tov-herb)] tabular-nums">{formatVnd(w.balance_vnd || 0)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {adsSubTab === 'fraud' && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-editorial font-semibold text-[22px]">Nhật ký Chống Gian lận Click Quảng cáo ({adsFraudLogs.total})</h2>
                    <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                      Tổng lượt chặn trùng lặp / click bất thường ghi nhận: <strong className="text-[var(--tov-danger)]">{adsFraudLogs.total}</strong>.
                    </p>
                  </div>
                  <span className="text-[11px] text-[var(--tov-text-muted)]">Nhật ký chặn gian lận</span>
                </div>
                {adsFraudLogs.items.length === 0 ? (
                  <p className="text-[13px] text-[var(--tov-text-muted)]">Chưa phát hiện lượt click quảng cáo bất thường nào.</p>
                ) : (
                  <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                    {adsFraudLogs.items.map((log, idx) => (
                      <div key={log.id || idx} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="font-semibold">
                            Chiến dịch: <span className="font-mono">{log.campaign_id || '—'}</span> · Lý do: <span className="text-[var(--tov-danger)]">{log.reason || 'Click trùng lặp'}</span>
                          </div>
                          <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                            {log.ip ? `IP/Hash: ${log.ip} · ` : ''}
                            {(log.timestamp || log.created_at) ? new Date(log.timestamp || log.created_at).toLocaleString('vi-VN') : ''}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {view === 'rbac' && (
          <div className="space-y-5">
            {/* Admin Provision New Real Account */}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (newUserName.trim().length < 2 || (!newUserEmail.trim() && !newUserPhone.trim())) {
                  toast('Cần nhập họ tên và ít nhất Email hoặc Số điện thoại', 'danger');
                  return;
                }
                setBusy(true);
                try {
                  const res = await apiPost<{ temporary_password?: string; user?: { name?: string; email?: string } }>('/admin/users', {
                    name: newUserName.trim(),
                    email: newUserEmail.trim() || undefined,
                    phone: newUserPhone.trim() || undefined,
                    role: newUserRole,
                    password: newUserPw.trim() || undefined,
                    reason: `Cấp tài khoản ${newUserRole} từ Admin RBAC`,
                  });
                  if (res.temporary_password) {
                    setResetPwNotice({ userName: newUserName.trim(), tempPassword: res.temporary_password });
                  }
                  setNewUserName('');
                  setNewUserEmail('');
                  setNewUserPhone('');
                  setNewUserPw('');
                  toast(`Đã cấp tài khoản mới (${newUserRole}) và lưu vào CSDL!`, 'herb');
                  await loadAdminData();
                } catch (err) {
                  toast((err as Error).message || 'Không thể cấp tài khoản mới', 'danger');
                } finally {
                  setBusy(false);
                }
              }}
              className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[22px]">+ Cấp tài khoản mới (Chủ quán / Biên tập viên / Admin)</h2>
                <span className="text-[11.5px] font-semibold text-[var(--tov-herb)]">Cấp tài khoản mới</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                <input
                  required
                  value={newUserName}
                  onChange={(e) => setNewUserName(e.target.value)}
                  placeholder="Họ và tên *"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  type="email"
                  value={newUserEmail}
                  onChange={(e) => setNewUserEmail(e.target.value)}
                  placeholder="Email đăng nhập"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <input
                  type="tel"
                  value={newUserPhone}
                  onChange={(e) => setNewUserPhone(e.target.value)}
                  placeholder="Số điện thoại VN"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <select
                  value={newUserRole}
                  onChange={(e) => setNewUserRole(e.target.value as any)}
                  className="px-3 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                >
                  <option value="owner">Chủ quán (Merchant)</option>
                  <option value="content_moderator">Kiểm duyệt nội dung</option>
                  <option value="ops_admin">Vận hành (Ops Admin)</option>
                  <option value="admin">Quản trị viên (Super Admin)</option>
                  <option value="user">Người dùng thực khách</option>
                </select>
                <input
                  type="text"
                  value={newUserPw}
                  onChange={(e) => setNewUserPw(e.target.value)}
                  placeholder="Mật khẩu (để trống tự sinh)"
                  className="px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[13px] font-semibold cursor-pointer disabled:opacity-50"
              >
                {busy ? 'Đang tạo...' : 'Tạo tài khoản & Ghi Audit Log'}
              </button>
            </form>

            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">Quản lý Tài khoản & Phân quyền RBAC ({users.length})</h2>
                <div className="flex flex-wrap items-center gap-2 text-[12px]">
                  <input
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Tìm tên, email, SĐT..."
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] w-full sm:w-[190px]"
                  />
                  <input
                    value={lockReasonInput}
                    onChange={(e) => setLockReasonInput(e.target.value)}
                    placeholder="Lý do khóa/mở khóa (Audit)..."
                    className="px-3.5 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] w-full sm:w-[200px]"
                  />
                  <select value={userRoleFilter} onChange={(e) => setUserRoleFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <option value="">Mọi vai trò</option>
                    <option value="user">Khách hàng</option>
                    <option value="owner">Chủ quán / NV</option>
                    <option value="admin">Đội ngũ Admin</option>
                  </select>
                  <select value={userStatusFilter} onChange={(e) => setUserStatusFilter(e.target.value)} className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                    <option value="">Mọi trạng thái</option>
                    <option value="active">Đang hoạt động</option>
                    <option value="locked">Đang bị khóa</option>
                  </select>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[var(--tov-text-secondary)]">
                    <input type="checkbox" checked={includeGuests} onChange={(e) => setIncludeGuests(e.target.checked)} />
                    <span>Gồm khách</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const header = 'id,name,email,phone_masked,role,locked,created_at';
                      const rows = users.map((u) =>
                        [u.id, u.name || '', u.email || '', u.phone_masked || '', u.role || '', u.locked ? 'yes' : 'no', u.created_at || '']
                          .map(csvEscape)
                          .join(',')
                      );
                      downloadCsvFile('taste-of-vietnam-users.csv', [header, ...rows].join('\n'));
                      toast(`Đã xuất ${users.length} tài khoản (CSV)`, 'herb');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV
                  </button>
                </div>
              </div>
              {rbacRoles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-[11px]">
                  {rbacRoles.map((r) => (
                    <div key={r.id} className="p-2.5 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                      <div className="font-bold text-[var(--tov-text-primary)] truncate">{r.name}</div>
                      <div className="text-[10px] text-[var(--tov-text-muted)] mt-0.5 truncate" title={r.permissions.join(', ')}>
                        {r.permissions.length ? r.permissions.join(', ') : 'Người dùng cuối'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {resetPwNotice && (
                <div className="p-4 rounded-[16px] bg-[var(--tov-herb-soft)] border border-[var(--tov-herb)]/35 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div>
                    <strong className="text-[var(--tov-herb)]">Đã đặt lại mật khẩu cho {resetPwNotice.userName}</strong> (toàn bộ phiên cũ đã bị đăng xuất). Mật khẩu tạm thời (chỉ hiện 1 lần):{' '}
                    <code className="px-2 py-0.5 rounded bg-[var(--tov-bg-surface)] font-bold select-all">{resetPwNotice.tempPassword}</code>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(resetPwNotice.tempPassword).catch(() => {});
                        toast('Đã chép mật khẩu tạm thời', 'herb');
                      }}
                      className="px-3 py-1 rounded-full bg-[var(--tov-herb)] text-white text-[11.5px] font-semibold cursor-pointer"
                    >
                      Chép mật khẩu
                    </button>
                    <button
                      type="button"
                      onClick={() => setResetPwNotice(null)}
                      className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>
                </div>
              )}
              {selectedUserIds.length > 0 && (
                <div className="p-3 rounded-[14px] bg-[var(--tov-brand-soft)] border border-[var(--tov-brand-primary)]/25 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                  <span className="font-semibold text-[var(--tov-brand-primary)]">
                    Đã chọn {selectedUserIds.length} tài khoản
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['lock', 'Khóa hàng loạt'],
                        ['unlock', 'Mở khóa'],
                        ['revoke_sessions', 'Đăng xuất mọi thiết bị'],
                      ] as const
                    ).map(([act, lbl]) => (
                      <button
                        key={act}
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await apiPost<{ updated_count: number; skipped?: any[] }>('/admin/users/bulk', {
                              action: act,
                              ids: selectedUserIds,
                              reason: lockReasonInput.trim() || `Thao tác hàng loạt (${lbl}) từ Admin CMS`,
                            });
                            toast(
                              `Đã xử lý ${res.updated_count} tài khoản${res.skipped?.length ? ` (bỏ qua ${res.skipped.length})` : ''}`,
                              'herb'
                            );
                            setSelectedUserIds([]);
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message || 'Không thực hiện được', 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[11.5px] font-semibold cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSelectedUserIds([])}
                      className="px-2.5 py-1 rounded-full text-[11.5px] text-[var(--tov-text-muted)] cursor-pointer"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
              )}
              <div className="divide-y divide-[var(--tov-border-hairline)]">
                {users.slice(0, userVisible).map((u) => (
                  <div key={u.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                    <div className="flex items-start gap-2.5">
                      {!u.guest && (
                        <input
                          type="checkbox"
                          checked={selectedUserIds.includes(u.id)}
                          onChange={(e) =>
                            setSelectedUserIds((prev) =>
                              e.target.checked ? [...prev, u.id] : prev.filter((x) => x !== u.id)
                            )
                          }
                          className="mt-1 cursor-pointer"
                        />
                      )}
                      <div>
                        <div className="font-semibold flex flex-wrap items-center gap-1.5">
                          <span>{u.name || u.id}</span>
                          <span className="text-[11.5px] font-normal text-[var(--tov-text-muted)]">{u.email || u.phone_masked || (u.guest ? 'Khách' : '')}</span>
                        </div>
                        <div className="text-[12px] text-[var(--tov-text-muted)]">
                          Vai trò: <strong>{u.role}</strong> · {u.locked ? 'Đã khóa' : 'Đang hoạt động'}
                          {u.created_at ? ` · Tạo: ${new Date(u.created_at).toLocaleDateString('vi-VN')}` : ''}
                        </div>
                        {u.locked && u.locked_reason && (
                          <div className="text-[11.5px] text-[var(--tov-danger)] mt-0.5">Lý do khóa: {u.locked_reason}</div>
                        )}
                      </div>
                    </div>
                    {!u.guest && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInspectUserId(u.id)}
                          className="px-3 py-1 rounded-full bg-[var(--tov-brand-soft)] text-[var(--tov-brand-primary)] text-[12px] font-semibold cursor-pointer"
                        >
                          🔍 Hồ sơ 360°
                        </button>
                        <select
                          value={
                            ['consumer', 'merchant_owner', 'merchant_staff', 'content_moderator', 'ops_admin', 'super_admin'].includes(u.role)
                              ? u.role
                              : u.role === 'merchant'
                                ? 'merchant_owner'
                                : u.role === 'admin'
                                  ? 'super_admin'
                                  : 'consumer'
                          }
                          disabled={busy}
                          onChange={(e) => handleRoleChange(u.id, e.target.value)}
                          className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                        >
                          <option value="consumer">Người dùng (consumer)</option>
                          <option value="merchant_owner">Chủ quán (merchant_owner)</option>
                          <option value="merchant_staff">Nhân viên quán (merchant_staff)</option>
                          <option value="content_moderator">Kiểm duyệt (content_moderator)</option>
                          <option value="ops_admin">Vận hành (ops_admin)</option>
                          <option value="super_admin">Quản trị cao nhất (super_admin)</option>
                        </select>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              const res = await apiPost<{ temporary_password?: string }>(`/admin/users/${encodeURIComponent(u.id)}/reset-password`, {
                                reason: 'Quản trị viên cấp lại mật khẩu tạm thời theo yêu cầu người dùng',
                              });
                              if (res.temporary_password) {
                                setResetPwNotice({ userName: u.name || u.email || u.id, tempPassword: res.temporary_password });
                              }
                              toast(`Đã đặt lại mật khẩu cho ${u.name || u.id}`, 'herb');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không thể đặt lại mật khẩu', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-3 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[12px] font-semibold cursor-pointer"
                        >
                          Cấp lại MK
                        </button>
                        <button type="button" disabled={busy} onClick={() => handleToggleLock(u.id, Boolean(u.locked))} className="px-3 py-1 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer">
                          {u.locked ? 'Mở khóa' : 'Khóa'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {users.length > userVisible && (
                <button
                  type="button"
                  onClick={() => setUserVisible((v) => v + 20)}
                  className="w-full py-2.5 rounded-full bg-[var(--tov-bg-elevated)] hover:bg-[var(--tov-border-hairline)] text-[12.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                >
                  Xem thêm tài khoản ({userVisible}/{users.length})
                </button>
              )}
            </div>

            {/* M1 14-Day Account Deletion Queue (PDPD Compliance) */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    BẢO VỆ DỮ LIỆU CÁ NHÂN (PDPD · LUẬT 91/2025)
                  </div>
                  <h3 className="font-editorial font-semibold text-[20px]">Hàng đợi Xóa tài khoản 14 ngày ({pendingDeletions.length})</h3>
                </div>
              </div>
              {pendingDeletions.length === 0 ? (
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">Hiện không có tài khoản nào đang chờ xóa theo chu kỳ 14 ngày.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[13px]">
                  {pendingDeletions.map((dl) => (
                    <div key={dl.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold">{dl.user_name} {dl.phone_masked ? `· ${dl.phone_masked}` : ''}</div>
                        <div className="text-[11.5px] text-[var(--tov-text-muted)]">
                          Yêu cầu lúc: {dl.requested_at ? new Date(dl.requested_at).toLocaleString('vi-VN') : '—'}
                          {dl.delete_after ? ` · Xóa sau: ${new Date(dl.delete_after).toLocaleDateString('vi-VN')}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await apiPost(`/admin/deletions/${encodeURIComponent(dl.user_id)}/cancel`, {
                              reason: 'Hủy yêu cầu xóa tài khoản theo xác nhận hỗ trợ',
                            });
                            toast(`Đã hủy lịch xóa tài khoản ${dl.user_name}`, 'herb');
                            await loadAdminData();
                          } catch (err) {
                            toast((err as Error).message, 'danger');
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                      >
                        Hủy lịch xóa
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 rounded-[24px] bg-[var(--tov-danger-soft)] border border-[var(--tov-danger)]/20 space-y-3">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.1em] text-[var(--tov-danger)]">
                XÓA DỮ LIỆU DEMO THẬT (XÁC NHẬN 2 BƯỚC · CÒN {demoInfo?.total ?? 0} BẢN GHI DEMO)
              </div>
              <p className="text-[12.5px] text-[var(--tov-text-secondary)]">
                Món demo: {demoInfo?.counts?.dishes ?? 0} · Thực đơn quán demo: {demoInfo?.counts?.place_dishes ?? 0} · Bản ghi demo: {demoInfo?.counts?.module_records ?? 0}.
              </p>
              <div className="flex flex-wrap gap-2">
                <input
                  value={demoPhrase}
                  onChange={(e) => setDemoPhrase(e.target.value)}
                  placeholder='Gõ chính xác: XÓA DỮ LIỆU DEMO'
                  className="w-full sm:w-auto sm:flex-1 sm:min-w-[240px] px-4 py-2 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[13px]"
                />
                <button type="button" disabled={busy || !demoInfo?.confirm_token} onClick={handlePurgeDemo} className="px-5 py-2 rounded-full bg-[var(--tov-danger)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-40">
                  Xóa toàn bộ dữ liệu demo
                </button>
              </div>
            </div>
          </div>
        )}

        {view === 'system' && (
          <div className="space-y-5">
            {/* Real Infrastructure & PostgreSQL Diagnostics + JSON Backup + LLM Ping */}
            {sysHealth && (
              <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                      HẠ TẦNG & CƠ SỞ DỮ LIỆU THẬT · {sysHealth.database?.postgres_connected ? `${sysHealth.database?.pg_version || 'PostgreSQL'} + PostGIS` : sysHealth.database?.storage}
                    </div>
                    <h3 className="font-editorial font-semibold text-[22px] mt-0.5">
                      {sysHealth.database?.postgres_connected
                        ? `Kết nối PostgreSQL bền vững (${sysHealth.database?.migrations_applied ?? 27} migrations)`
                        : 'Đang lưu cục bộ trên đĩa (Local Persistent DB)'}
                    </h3>
                    <div className="text-[12.5px] text-[var(--tov-text-muted)] mt-0.5">
                      Node {sysHealth.node_version} · Môi trường: {sysHealth.environment} · Uptime: {Math.floor((sysHealth.uptime_seconds || 0) / 60)} phút
                      {sysHealth.runtime ? ` · RAM: ${sysHealth.runtime.memory_rss_mb}MB RSS (${sysHealth.runtime.heap_used_mb}MB Heap)` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const bak = await apiGet<any>('/admin/system/backup');
                        const blob = new Blob([JSON.stringify(bak, null, 2)], { type: 'application/json;charset=utf-8' });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = `taste-of-vietnam-backup-${new Date().toISOString().slice(0, 10)}.json`;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                        toast(`Đã xuất bản sao lưu JSON (${bak.counts?.dishes || 0} món, ${bak.counts?.places || 0} quán)`, 'herb');
                      } catch (err) {
                        toast((err as Error).message || 'Không thể tải bản sao lưu', 'danger');
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="px-4 py-2 rounded-full bg-[var(--tov-herb)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                  >
                    ⬇ Tải bản sao lưu JSON
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-[12px]">
                  {[
                    ['Tài khoản thật', sysHealth.counts?.users_real ?? 0],
                    ['Kho món ăn', sysHealth.counts?.dishes ?? 0],
                    ['Quán ăn', sysHealth.counts?.places ?? 0],
                    ['Ảnh đã tải', sysHealth.counts?.media_uploads ?? 0],
                    ['Đề xuất AI', sysHealth.counts?.ai_proposals ?? 0],
                    ['Audit Logs', sysHealth.counts?.audit_logs ?? 0],
                  ].map(([k, v]) => (
                    <div key={String(k)} className="p-3 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]">
                      <div className="text-[11px] text-[var(--tov-text-muted)]">{k}</div>
                      <div className="font-editorial font-semibold text-[20px]">{v}</div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px] font-semibold">
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">✓ Mật khẩu scrypt</span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]">✓ Chống brute-force 429</span>
                  <span className={`px-2.5 py-1 rounded-full ${sysHealth.security?.otp_sandbox ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200' : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'}`}>
                    OTP Sandbox: {sysHealth.security?.otp_sandbox ? 'Đang bật' : 'Đã tắt (Thật)'}
                  </span>
                  <span className={`px-2.5 py-1 rounded-full ${sysHealth.security?.payments_sandbox ? 'bg-[#FEF3C7] text-[#92400E] dark:bg-amber-950/70 dark:text-amber-200' : 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]'}`}>
                    Thanh toán Sandbox: {sysHealth.security?.payments_sandbox ? 'Đang bật' : 'Live PayOS'}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]">
                    PayOS: {sysHealth.security?.payos_configured ? 'Đã cấu hình' : 'Chưa gắn key'}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]">
                    Resend Email: {sysHealth.security?.email_reset_configured ? 'Đã cấu hình' : 'Chưa gắn key'}
                  </span>
                  <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]">
                    LLM AI: {sysHealth.security?.llm_configured ? sysHealth.security?.llm_model : 'Chế độ cục bộ'}
                  </span>
                  {sysHealth.security?.mam_image_daily_limit != null && (
                    <span className="px-2.5 py-1 rounded-full bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]">
                      Măm Vision: {sysHealth.security.mam_image_daily_limit} ảnh/ngày
                    </span>
                  )}
                  <span className={`px-2.5 py-1 rounded-full ${sysHealth.security?.require_safety_approval ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-elevated)] text-[var(--tov-text-secondary)]'}`}>
                    Duyệt an toàn món: {sysHealth.security?.require_safety_approval ? 'Bắt buộc' : 'Linh hoạt'}
                  </span>
                </div>

                {/* Live LLM Ping & Circuit Breaker Control */}
                <div className="pt-3 border-t border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[12px] text-[var(--tov-text-secondary)]">
                    Kiểm tra kết nối trực tiếp tới nhà cung cấp LLM hoặc mở khóa Circuit Breaker khi vừa nạp quota mới.
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setView('llm_providers')}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12px] font-semibold cursor-pointer"
                    >
                      🤖 Cấu hình Provider & Model AI
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await apiPost<any>('/admin/system/test-llm', {});
                          setLlmTestResult(res);
                          toast(res.ok ? `LLM kết nối OK (${res.latency_ms}ms)` : res.message || `LLM chưa sẵn sàng (${res.error_code})`, res.ok ? 'herb' : 'espresso');
                        } catch (err) {
                          toast((err as Error).message || 'Không kiểm thử được LLM', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      🔌 Kiểm thử LLM
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          await apiPost('/admin/system/llm-reset', { reason: 'Admin mở khóa Circuit Breaker LLM' });
                          toast('Đã mở khóa Circuit Breaker & đặt lại bộ đếm LLM!', 'herb');
                          await loadAdminData();
                        } catch (err) {
                          toast((err as Error).message || 'Không reset được LLM', 'danger');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer"
                    >
                      ↻ Mở khóa Breaker
                    </button>
                  </div>
                </div>
                {llmTestResult && (
                  <div className={`p-3 rounded-[14px] text-[12px] ${llmTestResult.ok ? 'bg-[var(--tov-herb-soft)] text-[var(--tov-herb)]' : 'bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[var(--tov-text-secondary)]'}`}>
                    <strong>{llmTestResult.ok ? `✓ ${llmTestResult.provider} · ${llmTestResult.model} (${llmTestResult.latency_ms}ms)` : `ℹ ${llmTestResult.error_code}`}</strong>
                    {llmTestResult.reply_preview ? ` — Phản hồi: "${llmTestResult.reply_preview}"` : llmTestResult.message ? ` — ${llmTestResult.message}` : ''}
                  </div>
                )}
              </div>
            )}

            {/* Uploaded Media Library (PostgreSQL-backed) */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                    THƯ VIỆN ẢNH BỀN VỮNG TRONG CSDL ({mediaGallery.length} TỆP)
                  </div>
                  <div className="text-[12.5px] text-[var(--tov-text-muted)]">
                    Mọi ảnh tải lên từ Admin CMS đều được lưu trực tiếp trong PostgreSQL để không bị mất khi khởi động lại server.
                  </div>
                </div>
                <label className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12px] font-semibold cursor-pointer">
                  + Tải ảnh mới
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      uploadPhotoFile(e.target.files?.[0], () => { loadAdminData(); });
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {mediaGallery.length === 0 ? (
                <div className="text-[13px] text-[var(--tov-text-muted)]">Chưa có ảnh tải lên nào. Bấm "+ Tải ảnh mới" hoặc tải trực tiếp khi thêm món/quán.</div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {mediaGallery.map((m) => (
                    <div key={m.id} className="p-2 rounded-[14px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] space-y-1.5">
                      <img src={m.url} alt={m.filename} className="w-full h-24 rounded-[10px] object-cover" />
                      <div className="text-[11px] font-medium truncate" title={m.filename}>{m.filename}</div>
                      <div className="text-[10px] text-[var(--tov-text-muted)]">{Math.max(1, Math.round((m.size_bytes || 0) / 1024))} KB</div>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(m.url).catch(() => {});
                            toast(`Đã chép URL ${m.url}`, 'herb');
                          }}
                          className="flex-1 py-1 rounded-full bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] text-[10.5px] font-semibold cursor-pointer"
                        >
                          Chép URL
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            try {
                              await apiDelete(`/admin/media/${encodeURIComponent(m.id)}`);
                              toast('Đã xóa ảnh khỏi thư viện CSDL', 'herb');
                              await loadAdminData();
                            } catch (err) {
                              toast((err as Error).message || 'Không thể xóa ảnh', 'danger');
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2 py-1 rounded-full bg-[var(--tov-danger-soft)] text-[var(--tov-danger)] text-[10.5px] font-semibold cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Persistent Operational System Settings (SYS/setting) */}
            {sysSettings && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await apiPut('/admin/settings', {
                      ...sysSettings,
                      reason: 'Cập nhật cấu hình vận hành hệ thống từ Admin CMS',
                    });
                    toast('Đã lưu cài đặt vận hành hệ thống vào CSDL bền vững!', 'herb');
                    await loadAdminData();
                  } catch (err) {
                    toast((err as Error).message, 'danger');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.11em] text-[var(--tov-brand-primary)]">
                      CẤU HÌNH VẬN HÀNH HỆ THỐNG
                    </div>
                    <h3 className="font-editorial font-semibold text-[21px] mt-0.5">Cài đặt Toàn hệ thống</h3>
                  </div>
                  <button type="submit" disabled={busy} className="px-5 py-2 rounded-full bg-[var(--tov-brand-primary)] text-white text-[12.5px] font-semibold cursor-pointer disabled:opacity-50">
                    Lưu cấu hình
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[12.5px]">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Banner thông báo toàn ứng dụng (để trống = ẩn)</label>
                    <input
                      value={sysSettings.app_banner_text || ''}
                      onChange={(e) => setSysSettings((s: any) => ({ ...s, app_banner_text: e.target.value }))}
                      placeholder="Vd: Chào mừng tuần lễ Ẩm thực Biên Hòa — giảm 20k đặt bàn!"
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Khu vực ra mắt mặc định</label>
                    <input
                      value={sysSettings.default_city || ''}
                      onChange={(e) => setSysSettings((s: any) => ({ ...s, default_city: e.target.value }))}
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Hạn mức ảnh Măm Vision / ngày</label>
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={sysSettings.mam_image_daily_limit ?? 20}
                      onChange={(e) => setSysSettings((s: any) => ({ ...s, mam_image_daily_limit: Number(e.target.value) || 20 }))}
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[var(--tov-text-muted)] mb-1">Ngưỡng báo cáo tự tạm dừng quán</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={sysSettings.auto_pause_report_threshold ?? 3}
                      onChange={(e) => setSysSettings((s: any) => ({ ...s, auto_pause_report_threshold: Number(e.target.value) || 3 }))}
                      className="w-full px-3.5 py-2 rounded-[12px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)]"
                    />
                  </div>
                  <div className="sm:col-span-3 flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer text-[13px]">
                      <input
                        type="checkbox"
                        checked={Boolean(sysSettings.require_safety_approval)}
                        onChange={(e) => setSysSettings((s: any) => ({ ...s, require_safety_approval: e.target.checked }))}
                      />
                      <span>Bắt buộc xác minh an toàn Lá Guard trước khi món mới xuất hiện công khai</span>
                    </label>
                  </div>
                </div>
              </form>
            )}

            {/* System Cache Health Card */}
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.11em] text-[var(--tov-herb)]">
                  BỘ ĐỆM GỢI Ý HỆ THỐNG
                </div>
                <h3 className="font-editorial font-semibold text-[20px] mt-0.5">
                  {cacheStats ? `${cacheStats.size ?? cacheStats.entries ?? 0} mục đang lưu · Hit: ${cacheStats.hits ?? 0} · Miss: ${cacheStats.misses ?? 0}` : 'Sẵn sàng kiểm tra bộ đệm'}
                </h3>
                <p className="text-[12.5px] text-[var(--tov-text-muted)]">
                  Xóa bộ đệm ngay sau khi cập nhật lớn về thực đơn, giờ mở cửa hoặc món ăn để phản ánh tức thì.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await apiDelete('/system/cache');
                    toast('Đã xóa sạch bộ đệm gợi ý hệ thống!', 'herb');
                    await loadAdminData();
                  } catch (e) {
                    toast((e as Error).message, 'danger');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-full bg-[var(--tov-espresso)] text-white text-[12.5px] font-semibold cursor-pointer"
              >
                Xóa bộ đệm Cache
              </button>
            </div>
          </div>
        )}

        {view === 'audit' && (
          <div className="space-y-5">
            <div className="p-6 rounded-[24px] bg-[var(--tov-bg-surface)] border border-[var(--tov-border-hairline)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-editorial font-semibold text-[24px]">Nhật ký Audit thật ({auditLogs.length}/{auditTotal})</h2>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    value={auditActorFilter}
                    onChange={(e) => setAuditActorFilter(e.target.value)}
                    placeholder="Lọc mã actor..."
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] w-full sm:w-[130px]"
                  />
                  <input
                    value={auditTargetFilter}
                    onChange={(e) => setAuditTargetFilter(e.target.value)}
                    placeholder="Lọc đối tượng..."
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px] w-full sm:w-[140px]"
                  />
                  <select
                    value={auditActionFilter}
                    onChange={(e) => setAuditActionFilter(e.target.value)}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] text-[12px]"
                  >
                    <option value="">Tất cả hành động</option>
                    <option value="APPROVE_AI_PROPOSAL">APPROVE_AI_PROPOSAL</option>
                    <option value="BATCH_APPROVE_AI_PROPOSALS">BATCH_APPROVE_AI_PROPOSALS</option>
                    <option value="REJECT_AI_PROPOSAL">REJECT_AI_PROPOSAL</option>
                    <option value="IMPORT_DISHES">IMPORT_DISHES</option>
                    <option value="CREATE_DISH">CREATE_DISH</option>
                    <option value="UPDATE_DISH">UPDATE_DISH</option>
                    <option value="VERIFY_DISH">VERIFY_DISH</option>
                    <option value="PUBLISH_DISH">PUBLISH_DISH</option>
                    <option value="HIDE_DISH">HIDE_DISH</option>
                    <option value="SHOW_DISH">SHOW_DISH</option>
                    <option value="ARCHIVE_DISH">ARCHIVE_DISH</option>
                    <option value="DELETE_DISH">DELETE_DISH</option>
                    <option value="UPDATE_DISH_ALLERGENS">UPDATE_DISH_ALLERGENS</option>
                    <option value="RESTORE_DISH">RESTORE_DISH</option>
                    <option value="CREATE_COLLECTION">CREATE_COLLECTION</option>
                    <option value="UPDATE_COLLECTION">UPDATE_COLLECTION</option>
                    <option value="DELETE_COLLECTION">DELETE_COLLECTION</option>
                    <option value="CREATE_PLACE">CREATE_PLACE</option>
                    <option value="MENU_PLACE">MENU_PLACE</option>
                    <option value="HOURS_PLACE">HOURS_PLACE</option>
                    <option value="APPROVE_PLACE">APPROVE_PLACE</option>
                    <option value="PAUSE_PLACE">PAUSE_PLACE</option>
                    <option value="ARCHIVE_PLACE">ARCHIVE_PLACE</option>
                    <option value="APPROVE_CLAIM">APPROVE_CLAIM</option>
                    <option value="REJECT_CLAIM">REJECT_CLAIM</option>
                    <option value="APPROVE_MERCHANT_PROFILE">APPROVE_MERCHANT_PROFILE</option>
                    <option value="REJECT_MERCHANT_PROFILE">REJECT_MERCHANT_PROFILE</option>
                    <option value="APPROVE_MERCHANT_PHOTO">APPROVE_MERCHANT_PHOTO</option>
                    <option value="GRANT_MERCHANT_MEMBERSHIP">GRANT_MERCHANT_MEMBERSHIP</option>
                    <option value="REVOKE_MERCHANT_MEMBERSHIP">REVOKE_MERCHANT_MEMBERSHIP</option>
                    <option value="DELETE_DISH_RATING">DELETE_DISH_RATING</option>
                    <option value="UPDATE_TRAIL">UPDATE_TRAIL</option>
                    <option value="REVIEW_REPORT">REVIEW_REPORT</option>
                    <option value="MODERATE_AD">MODERATE_AD</option>
                    <option value="ASSIGN_ROLE">ASSIGN_ROLE</option>
                    <option value="CREATE_USER">CREATE_USER</option>
                    <option value="LOCK_USER">LOCK_USER</option>
                    <option value="UNLOCK_USER">UNLOCK_USER</option>
                    <option value="RESET_USER_PASSWORD">RESET_USER_PASSWORD</option>
                    <option value="UPLOAD_MEDIA">UPLOAD_MEDIA</option>
                    <option value="DELETE_MEDIA">DELETE_MEDIA</option>
                    <option value="IMPORT_STARTER_CATALOG">IMPORT_STARTER_CATALOG</option>
                    <option value="PURGE_DEMO_DATA">PURGE_DEMO_DATA</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const header = 'timestamp,action,role,actor_id,target,reason';
                      const rows = auditLogs.map((l) =>
                        [l.timestamp || '', l.action || '', l.role || '', l.actor_id || l.actor || '', l.target || '', l.reason || '']
                          .map(csvEscape)
                          .join(',')
                      );
                      downloadCsvFile('taste-of-vietnam-audit-logs.csv', [header, ...rows].join('\n'));
                      toast(`Đã xuất ${auditLogs.length} dòng Nhật ký Audit (CSV)`, 'herb');
                    }}
                    className="px-3 py-1.5 rounded-full bg-[var(--tov-herb-soft)] text-[var(--tov-herb)] text-[12px] font-semibold cursor-pointer"
                  >
                    ⬇ Xuất CSV
                  </button>
                  <button type="button" onClick={loadAdminData} className="px-3.5 py-1.5 rounded-full border border-[var(--tov-border-hairline)] text-[12px] font-semibold cursor-pointer">
                    Làm mới
                  </button>
                </div>
              </div>
              {auditLogs.length === 0 ? (
                <p className="text-[13.5px] text-[var(--tov-text-muted)]">Chưa có thao tác ghi nhận. Thử thêm 1 món mới hoặc ẩn/hiện món để xem dòng Audit xuất hiện ngay lập tức.</p>
              ) : (
                <div className="divide-y divide-[var(--tov-border-hairline)] text-[12.5px]">
                  {auditLogs.map((log, idx) => {
                    const hasDiff = log.before != null || log.after != null;
                    const isOpen = expandedAuditIdx === idx;
                    return (
                      <div key={log.requestId || idx} className="py-2.5 space-y-2">
                        <div className="flex flex-wrap justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[var(--tov-brand-primary)]">[{log.action}]</span>{' '}
                            <span className="font-medium">{log.target}</span>{' '}
                            <span className="text-[var(--tov-text-muted)]">— {log.reason}</span>
                          </div>
                          <div className="flex items-center gap-2 text-[var(--tov-text-muted)]">
                            <span>{log.role} · {log.timestamp ? new Date(log.timestamp).toLocaleString('vi-VN') : ''}</span>
                            {hasDiff && (
                              <button
                                type="button"
                                onClick={() => setExpandedAuditIdx(isOpen ? null : idx)}
                                className="px-2 py-0.5 rounded-full bg-[var(--tov-bg-elevated)] text-[10.5px] font-semibold text-[var(--tov-text-primary)] cursor-pointer"
                              >
                                {isOpen ? 'Ẩn Diff' : 'Xem Diff'}
                              </button>
                            )}
                          </div>
                        </div>
                        {isOpen && hasDiff && (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                            <pre className="p-2.5 rounded-[10px] bg-[var(--tov-bg-canvas)] border border-[var(--tov-border-hairline)] overflow-x-auto">
                              BEFORE: {JSON.stringify(log.before ?? null, null, 2)}
                            </pre>
                            <pre className="p-2.5 rounded-[10px] bg-[var(--tov-herb-soft)]/50 border border-[var(--tov-herb)]/25 overflow-x-auto">
                              AFTER: {JSON.stringify(log.after ?? null, null, 2)}
                            </pre>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {auditTotal > auditLogs.length && (
                <button
                  type="button"
                  onClick={() => setAuditLimit((n) => n + 25)}
                  className="px-4 py-2 rounded-full border border-[var(--tov-border-hairline)] text-[12.5px] font-semibold cursor-pointer"
                >
                  Xem thêm nhật ký ({auditTotal - auditLogs.length} còn lại)
                </button>
              )}
            </div>
          </div>
        )}
      </div>
      {recipeEditorDish && (
        <AdminRecipeEditorModal
          dishId={recipeEditorDish.id}
          dishName={recipeEditorDish.name}
          onClose={() => setRecipeEditorDish(null)}
          onSaved={() => {
            loadAdminData();
          }}
        />
      )}
      <AdminCommandSearchModal
        open={cmdSearchOpen}
        onClose={() => setCmdSearchOpen(false)}
        onSelect={(item) => {
          setView(item.target_view as AdminView);
          if (item.type === 'dish') setDishSearch(item.title);
          if (item.type === 'place') setPlaceSearch(item.title);
          if (item.type === 'user') setInspectUserId(item.id);
        }}
      />
      <AdminUserDetailDrawer
        userId={inspectUserId}
        onClose={() => setInspectUserId(null)}
        onMutated={loadAdminData}
      />
    </div>
  );
}
