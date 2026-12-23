export type UserRole = 'customer' | 'staff' | 'admin';
export type PlayerTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';
export type AccountStatus = 'active' | 'suspended';

export type NavTab =
  | 'dashboard'
  | 'support-chat'
  | 'notifications'
  | 'refer-earn'
  | 'leaderboard'
  | 'player-tiers'
  | 'profile'
  | 'staff-payments'
  | 'admin';

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  username?: string;
  phone?: string | null;
  role: UserRole;
  tier: PlayerTier;
  points: number;
  referralCode: string;
  status: AccountStatus;
  oauthProvider: string | null;
  createdAt: string;
}

export interface GameItem {
  id: string;
  slug: string;
  name: string;
  category: string;
  statusTag: 'Hot' | 'New' | 'Live' | '';
  description: string;
  playUrl: string;
  downloadUrl: string;
  imagePath: string;
  activePlayers: number;
  isEnabled: boolean;
  sortOrder: number;
}

export interface ServiceCategory {
  id: string;
  name: string;
  description: string;
  slaMinutes: number;
  isActive: boolean;
  sortOrder: number;
}

export interface Promotion {
  id: string;
  title: string;
  summary: string;
  bonusLabel: string;
  isActive: boolean;
  expiresAt: string;
}

export interface GameLinkPayload {
  gameId: string;
  gameName: string;
  downloadUrl: string;
  playUrl: string;
}

export interface ChatAttachmentMeta {
  id: string;
  name: string;
  type: string;
  size: number;
  /** Client-only preview URL for optimistic (not yet delivered) messages. */
  localUrl?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderRole: UserRole | 'bot';
  senderName: string;
  body: string;
  gameLinkPayload: GameLinkPayload | null;
  attachment?: ChatAttachmentMeta | null;
  /** Set while the message is pinned; shared between player and staff. */
  pinnedAt?: string | null;
  pinnedByName?: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  userId: string;
  customerName?: string;
  customerEmail?: string;
  customerTier?: PlayerTier;
  categoryId: string;
  categoryName?: string;
  gameId: string | null;
  subject: string;
  status: 'open' | 'pending' | 'resolved';
  /** Custom label set by admin/staff (e.g. "VIP", "Payment issue"). */
  label?: string | null;
  /** Admin/staff only: all custom labels on this chat. */
  labels?: string[];
  /** Admin/staff only: the referral code the player entered at sign-up (shown even if it matched no one). */
  referredByCode?: string | null;
  referredByName?: string | null;
  /** Admin/staff only: chat was moved to the spam box. */
  isSpam?: boolean;
  /** Admin/staff only: the player's phone number, account state and website-notification state. */
  customerPhone?: string | null;
  customerStatus?: 'active' | 'suspended' | string;
  customerRole?: string;
  notifStatus?: 'on' | 'off' | 'blocked' | null;
  /** True once the player has installed / opened the Social Spin app (PWA). */
  appInstalled?: boolean;
  assignedStaffId: string | null;
  createdAt: string;
  updatedAt: string;
  lastMessage?: string;
  lastMessageAt?: string;
  /** Role of whoever sent the most recent message ('customer' | 'admin' | 'staff' | 'bot'). */
  lastSenderRole?: string | null;
  unreadCount?: number;
}

export interface NotificationItem {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: 'chat' | 'promo' | 'tier' | 'system';
  isRead: boolean;
  linkTab: NavTab | null;
  createdAt: string;
}

export interface PaymentMethodInfo {
  id: string;
  methodType: 'bank_transfer' | 'cryptocurrency' | 'wire';
  label: string;
  instructions: string;
  accountOrAddress: string;
  networkOrRouting: string;
  isActive: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface EnquiryItem {
  id: string;
  userId: string;
  customerName?: string;
  category: string;
  subject: string;
  details: string;
  status: 'new' | 'in_review' | 'resolved';
  staffNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface ComplianceState {
  legalAuthorized: boolean;
  jurisdictionNotice: string;
  complianceBanner: string;
  updatedAt: string;
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  tier: PlayerTier;
  points: number;
  isCurrentUser: boolean;
}
