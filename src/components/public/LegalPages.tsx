import React from 'react';

const TERMS_ITEMS: Array<[string, string]> = [
  [
    "Who can use Social Spin",
    "Social Spin is for adults aged 18 and over only. By creating an account you confirm that you are at least 18 and that the details you give are true."
  ],
  [
    "Real money games & cashouts",
    "Social Spin offers real-money games. Players can deposit, play our curated games, and win real money that can be cashed out. All legitimate winnings and account balances can be cashed out through our supported payout methods."
  ],
  [
    "Cashouts & withdrawals",
    "Cashout requests are processed quickly through our cashier and 24/7 concierge support. Players must provide accurate payment and account details to ensure safe and prompt payouts. Verification may be requested to protect account security and prevent unauthorized transactions."
  ],
  [
    "Your account",
    "You are responsible for keeping your password safe and for everything done with your account. Tell our support team straight away if you think someone else has used it. One person may hold one account."
  ],
  [
    "Fair use",
    "Do not abuse, harass or mislead other players or our support team, use cheats or automated tools, or try to break into or disrupt the service. We may suspend or remove accounts that do."
  ],
  [
    "Support chat",
    "Our support agents reply in the in-app chat. Chat history is kept so we can help you and review problems. Please do not share your password in the chat."
  ],
  [
    "Notifications",
    "If you allow notifications on your device we may send you offers and replies from support. You can turn them off in your browser or phone settings at any time."
  ],
  [
    "Changes",
    "We may update these terms from time to time. Continuing to use Social Spin after a change means you accept the updated terms."
  ]
];

const PRIVACYPAGE_ITEMS: Array<[string, string]> = [
  [
    "What we collect",
    "When you create an account we collect your name, email address, phone number and password (stored securely hashed). If you sign in with Google we receive your name and email from Google and ask you for your phone number. You may also add a profile photo or pick an avatar."
  ],
  [
    "What you do on Social Spin",
    "We keep records of your activity so the service works: messages and images you send in support chat, your game activity and coin balance, notifications sent to you, and referrals you make or use."
  ],
  [
    "How we use it",
    "We use your information to run your account, answer support requests, send notifications you have allowed, prevent abuse and fraud, and improve the service. We do not sell your personal information."
  ],
  [
    "Cookies and device storage",
    "We use cookies and similar storage to keep you signed in, protect forms, remember preferences such as message sound, and track referral links."
  ],
  [
    "Notifications",
    "If you allow push notifications we store a subscription token for your device so we can send them. You can turn them off in your browser or phone settings at any time."
  ],
  [
    "Sharing",
    "Your information is visible to our admins and support agents. Other players only see your display name and avatar, for example on the leaderboard. We share data with service providers that host or deliver the service (such as hosting, email and Google sign-in), or where the law requires it."
  ],
  [
    "Keeping your data",
    "We keep your information while your account is active and for as long as needed for support, security and legal reasons."
  ],
  [
    "Security",
    "We take reasonable steps to protect your information, but no online service is completely secure. Keep your password private and do not share it in chat."
  ],
  [
    "Your choices",
    "You can update your name, photo and password from your profile. To ask for a copy of your data or to have your account deleted, contact our support team through the in-app chat."
  ],
  [
    "Age",
    "Social Spin is for adults aged 18 and over only. We do not knowingly collect information from anyone under 18."
  ],
  [
    "Changes",
    "We may update this policy from time to time. Continuing to use Social Spin after a change means you accept the updated policy."
  ]
];

const LegalShell: React.FC<{ eyebrow: string; title: string; items: Array<[string, string]> }> = ({ eyebrow, title, items }) => (
  <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 space-y-6 animate-fade-in text-slate-300 text-sm leading-relaxed">
    <div className="space-y-1">
      <span className="text-xs font-bold text-[#ff5d73] uppercase tracking-wider">{eyebrow}</span>
      <h1 className="text-3xl font-extrabold text-white tracking-tight">{title}</h1>
    </div>
    <div className="p-6 sm:p-8 rounded-2xl bg-[#08201e] border border-[#0e3330] space-y-6">
      {items.map(([heading, text], i) => (
        <section key={heading + i} className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#ff5d73]">
            {i + 1}. {heading}
          </h2>
          <p>{text}</p>
        </section>
      ))}
    </div>
  </div>
);

export const TermsPage: React.FC<{ onNavigate: (route: string) => void }> = () => (
  <LegalShell eyebrow="Community Rules" title="Terms & Conditions" items={TERMS_ITEMS} />
);

export const PrivacyPage: React.FC<{ onNavigate: (route: string) => void }> = () => (
  <LegalShell eyebrow="Data Protection" title="Privacy Policy" items={PRIVACYPAGE_ITEMS} />
);
