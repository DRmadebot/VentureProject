export type Role = 'accountant' | 'owner';

export interface Me {
  userId: number;
  role: Role;
  email: string;
  firmName?: string | null;
  businessId?: number | null;
  businessName?: string | null;
}

export interface ClientRecord {
  id: number;
  businessName: string;
  businessType: string | null;
  industry: string | null;
  location: string | null;
  registrationId: string | null;
  contactPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  hasAccountant: boolean;
  loginStatus: 'not_invited' | 'invited' | 'active';
  createdAt: string;
}

export type ItemStatus = 'active' | 'expiring_soon' | 'expired';

// What the client picker/uploader sends to create or replace a certificate.
// null explicitly means "remove the existing certificate".
export interface CertificatePayload {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}

export interface ComplianceItem {
  id: number;
  clientId?: number;
  name: string;
  issueDate: string | null;
  expiryDate: string;
  notes: string | null;
  status: ItemStatus;
  daysUntilExpiry: number;
  daysLabel: string;
  hasCertificate: boolean;
  certificateOriginalName: string | null;
  certificateMimeType: string | null;
  certificateSize: number | null;
  extractedDocumentType: string | null;
  extractedCertificateNumber: string | null;
  extractedIssuingAuthority: string | null;
  category: string | null;
  aiInsight: { headline: string; body: string; level: 'ok' | 'warn' | 'risk' };
}

export interface ComplianceItemInput {
  name: string;
  issueDate?: string | null;
  expiryDate: string;
  notes?: string | null;
  certificate?: CertificatePayload | null; // omit key = leave as-is
  extractedDocumentType?: string | null;
  extractedCertificateNumber?: string | null;
  extractedIssuingAuthority?: string | null;
  category?: string | null;
}

export interface AiExtraction {
  documentType: string | null;
  certificateNumber: string | null;
  businessName: string | null;
  issuingAuthority: string | null;
  issueDate: string | null;
  expiryDate: string | null;
  complianceCategory: string | null;
  confidence: number;
  summary: string;
  demoMode: boolean;
  provider: string;
  account: AccountSummary;
}

export interface AccountSummary {
  tier: 'free' | 'pro';
  label: string;
  limits: { maxClients: number | null; maxAiAnalyses: number | null; csvExport: boolean };
  aiAnalysesUsed: number;
  aiAnalysesRemaining: number | null;
}

export interface HealthSummary {
  score: number;
  totalItems: number;
  active: number;
  expiringSoon: number;
  expired: number;
  businessCount?: number;
  businessesNeedingAttention?: number;
  reviewCount?: number | null;
  highestPriority: string | null;
  summary: string;
  demoMode: boolean;
}

export interface DashboardSummary {
  totalClients: number;
  totalItems: number;
  active: number;
  expiringSoon: number;
  expired: number;
  reviewSuggestionsCount: number;
  urgentItems: Array<{
    id: number;
    clientId: number;
    clientName: string;
    name: string;
    expiryDate: string;
    status: ItemStatus;
    daysUntilExpiry: number;
  }>;
  portfolioHealth: HealthSummary;
}

export interface PortalOverview {
  businessName: string;
  registrationId: string | null;
  contactPerson: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  items: ComplianceItem[];
}

// --- Compliance Intelligence / "Areas to Review" ---
// See server/services/suggestions.js for the product boundary this
// implements: every status here is a possibility to check, never a
// determination. matchedItemId links a suggestion to a real compliance
// item when one exists; source is always 'system_suggestion' — nothing
// here is ever saved as an item on its own, [Add Compliance] opens the
// same item form every other item goes through.
export type SuggestionStatus = 'review_recommended' | 'documented' | 'expiring_soon' | 'expired_document';

export interface Suggestion {
  id: string;
  name: string;
  category: string;
  reason: string;
  status: SuggestionStatus;
  statusLabel: string;
  matchedItemId: number | null;
  matchedItemName: string | null;
  daysUntilExpiry: number | null;
  source: 'system_suggestion';
}

export interface SuggestionsResponse {
  suggestions: Suggestion[];
  needingReviewCount: number;
  disclaimer: string;
}

// --- In-app notifications ---
export type NotificationType = 'expiring_30' | 'expiring_15' | 'expiring_7' | 'expired_today' | 'overdue';

export interface Notification {
  id: number;
  type: NotificationType;
  clientId: number;
  businessName: string;
  itemName: string;
  message: string;
  isRead: boolean;
  createdAt: string;
  status: ItemStatus;
}

export interface NotificationsResponse {
  notifications: Notification[];
  unreadCount: number;
}

// --- Activity log ---
export interface ActivityEntry {
  id: number;
  eventType: string;
  description: string;
  createdAt: string;
}

class ApiError extends Error {}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, {
    method,
    credentials: 'include',
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const isJson = res.headers.get('content-type')?.includes('application/json');
  const data = isJson ? await res.json() : null;
  if (!res.ok) {
    throw new ApiError((data && data.error) || `Request failed (${res.status})`);
  }
  return data as T;
}

// Reads a File into the {fileName, mimeType, dataBase64} shape the server
// expects. No multipart upload library is available in this environment, so
// certificates travel as base64 inside the normal JSON item payload.
export function fileToCertificatePayload(file: File): Promise<CertificatePayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected file'));
    reader.onload = () => {
      const result = reader.result as string; // "data:<mime>;base64,<data>"
      const commaIdx = result.indexOf(',');
      resolve({
        fileName: file.name,
        mimeType: file.type,
        dataBase64: result.slice(commaIdx + 1),
      });
    };
    reader.readAsDataURL(file);
  });
}

export const ACCEPTED_CERTIFICATE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf'];
export const MAX_CERTIFICATE_BYTES = 5 * 1024 * 1024;

export function certificateUrl(scope: 'client' | 'business', itemId: number, clientId?: number, download = false) {
  const base =
    scope === 'client' ? `/api/clients/${clientId}/items/${itemId}/certificate` : `/api/business/items/${itemId}/certificate`;
  return download ? `${base}?download=1` : base;
}

export const api = {
  signupAccountant: (email: string, password: string, firmName: string) =>
    request<Me>('POST', '/api/auth/signup-accountant', { email, password, firmName }),
  signupOwner: (email: string, password: string) => request<Me>('POST', '/api/auth/signup-owner', { email, password }),
  login: (email: string, password: string) => request<Me>('POST', '/api/auth/login', { email, password }),
  logout: () => request<{ ok: true }>('POST', '/api/auth/logout'),
  me: () => request<Me>('GET', '/api/auth/me'),
  activate: (token: string, email: string, password: string) =>
    request<Me>('POST', '/api/auth/activate', { token, email, password }),

  // --- Accountant: client (business) management ---
  listClients: () => request<ClientRecord[]>('GET', '/api/clients'),
  createClient: (input: Partial<ClientRecord>) => request<ClientRecord>('POST', '/api/clients', input),
  getClient: (id: number) => request<ClientRecord>('GET', `/api/clients/${id}`),
  updateClient: (id: number, input: Partial<ClientRecord>) =>
    request<ClientRecord>('PUT', `/api/clients/${id}`, input),
  deleteClient: (id: number) => request<{ ok: true }>('DELETE', `/api/clients/${id}`),
  inviteClient: (id: number) => request<{ inviteUrl: string; expiresAt: string }>('POST', `/api/clients/${id}/invite`),

  listItems: (clientId: number) => request<ComplianceItem[]>('GET', `/api/clients/${clientId}/items`),
  createItem: (clientId: number, input: ComplianceItemInput) =>
    request<ComplianceItem>('POST', `/api/clients/${clientId}/items`, input),
  updateItem: (clientId: number, itemId: number, input: Partial<ComplianceItemInput>) =>
    request<ComplianceItem>('PUT', `/api/clients/${clientId}/items/${itemId}`, input),
  deleteItem: (clientId: number, itemId: number) =>
    request<{ ok: true }>('DELETE', `/api/clients/${clientId}/items/${itemId}`),

  dashboardSummary: () => request<DashboardSummary>('GET', '/api/dashboard/summary'),

  // --- Owner: self-service business + compliance items ---
  getMyBusiness: () => request<ClientRecord>('GET', '/api/business'),
  createMyBusiness: (input: Partial<ClientRecord>) => request<ClientRecord>('POST', '/api/business', input),
  updateMyBusiness: (input: Partial<ClientRecord>) => request<ClientRecord>('PUT', '/api/business', input),

  listMyItems: () => request<ComplianceItem[]>('GET', '/api/business/items'),
  createMyItem: (input: ComplianceItemInput) => request<ComplianceItem>('POST', '/api/business/items', input),
  updateMyItem: (itemId: number, input: Partial<ComplianceItemInput>) =>
    request<ComplianceItem>('PUT', `/api/business/items/${itemId}`, input),
  deleteMyItem: (itemId: number) => request<{ ok: true }>('DELETE', `/api/business/items/${itemId}`),

  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: true }>('POST', '/api/portal/change-password', { currentPassword, newPassword }),

  // --- AI (analysis is transient — nothing is saved until the item is saved) ---
  analyzeCertificate: (payload: CertificatePayload, businessNameHint?: string) =>
    request<AiExtraction>('POST', '/api/ai/analyze-certificate', { ...payload, businessNameHint }),

  // --- Account / subscription tier ---
  getAccount: () => request<AccountSummary>('GET', '/api/account'),
  setPlan: (tier: 'free' | 'pro') => request<AccountSummary>('POST', '/api/account/plan', { tier }),

  // --- Health summaries (Feature 6) ---
  myBusinessHealth: () => request<HealthSummary>('GET', '/api/business/health'),
  // dashboardSummary() above already includes portfolioHealth for the accountant.

  // --- Compliance Intelligence / Areas to Review ---
  myBusinessSuggestions: () => request<SuggestionsResponse>('GET', '/api/business/suggestions'),
  clientSuggestions: (clientId: number) => request<SuggestionsResponse>('GET', `/api/clients/${clientId}/suggestions`),

  // --- Notifications ---
  listNotifications: () => request<NotificationsResponse>('GET', '/api/notifications'),
  markNotificationRead: (id: number) => request<{ ok: true }>('POST', `/api/notifications/${id}/read`),

  // --- Activity log ---
  myBusinessActivity: () => request<ActivityEntry[]>('GET', '/api/business/activity'),
  clientActivity: (clientId: number) => request<ActivityEntry[]>('GET', `/api/clients/${clientId}/activity`),

  // --- CSV export ---
};

export const exportCsvUrl = {
  accountant: '/api/dashboard/export.csv',
  owner: '/api/business/export.csv',
};

export { ApiError };
