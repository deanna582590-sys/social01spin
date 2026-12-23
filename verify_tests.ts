import 'dotenv/config';
import { db } from './src/server/db.ts';
import { hashPassword, verifyPassword, createSessionToken, verifySessionToken } from './src/server/auth.ts';

// Test runner script for automated verification of all 12 core tests
const BASE_URL = 'http://127.0.0.1:3000';

async function runTests() {
  console.log('====================================================');
  console.log('SOCIAL SPIN — ADMIN & PLAYER SUPPORT TEST SUITE');
  console.log('====================================================\n');

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, detail?: string) {
    if (condition) {
      console.log(`✅ [PASS] ${testName}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${testName}${detail ? `: ${detail}` : ''}`);
      failed++;
    }
  }

  // --- Start server in background if not already running ---
  // Verify Database connection
  const dbUsers = db.prepare('SELECT count(*) as count FROM users').get() as { count: number };
  console.log(`Database connected. Current user count: ${dbUsers.count}`);

  // Test 1: Unauthenticated request to /api/auth/me returns 401
  try {
    const res = await fetch(`${BASE_URL}/api/auth/me`);
    assert(res.status === 401, 'Test 1: Unauthenticated visitor to protected endpoint returns 401');
  } catch (e) {
    assert(false, 'Test 1: Unauthenticated visitor returns 401', String(e));
  }

  // Test 2: Direct access to /api/staff/* or /api/admin/* without session returns 401
  try {
    const resStaff = await fetch(`${BASE_URL}/api/staff/payment-methods`);
    const resAdmin = await fetch(`${BASE_URL}/api/admin/users`);
    assert(
      resStaff.status === 401 && resAdmin.status === 401,
      'Test 2: Direct access to /api/staff/* and /api/admin/* without session returns 401'
    );
  } catch (e) {
    assert(false, 'Test 2: Direct access without session returns 401', String(e));
  }

  // Test 4 Setup: Create or login Admin
  let adminToken = '';
  let adminUser: any = null;
  const adminEmail = 'admin@socialspin.test';
  const adminPass = 'AdminSecret2026!';

  try {
    const statusRes = await fetch(`${BASE_URL}/api/auth/bootstrap-status`);
    const statusJson = await statusRes.json();
    
    if (!statusJson.hasAdmin) {
      // Claim admin
      const claimRes = await fetch(`${BASE_URL}/api/auth/claim-admin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Chief Admin',
          email: adminEmail,
          password: adminPass,
        }),
      });
      const claimJson = await claimRes.json();
      adminToken = claimJson.token;
      adminUser = claimJson.user;
    } else {
      // Login admin
      const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: adminEmail,
          password: adminPass,
        }),
      });
      const loginJson = await loginRes.json();
      if (loginRes.ok) {
        adminToken = loginJson.token;
        adminUser = loginJson.user;
      } else {
        // Fallback: use existing admin from database and login through HTTP
        const dbAdmin = db.prepare("SELECT * FROM users WHERE role = 'admin' LIMIT 1").get() as any;
        if (dbAdmin) {
          db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(adminPass), dbAdmin.id);
          const fbLogin = await fetch(`${BASE_URL}/api/auth/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: dbAdmin.email,
              password: adminPass,
            }),
          });
          const fbJson = await fbLogin.json();
          adminToken = fbJson.token;
          adminUser = fbJson.user;
        }
      }
    }

    assert(
      Boolean(adminToken) && adminUser?.role === 'admin',
      'Test 4: Admin authentication sets session and confirms role === "admin"'
    );
  } catch (e) {
    assert(false, 'Test 4: Admin authentication', String(e));
  }

  // Test 5: Player registration & login
  let playerToken = '';
  let playerUser: any = null;
  const playerEmail = `player_${Date.now()}@example.com`;
  const playerPass = 'SecretPlayer123!';

  try {
    const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Player Neo',
        email: playerEmail,
        password: playerPass,
        phone: '+1 555 010 0199', // mandatory
      }),
    });
    const regJson = await regRes.json();
    playerToken = regJson.token;
    playerUser = regJson.user;

    assert(
      regRes.status === 201 && Boolean(playerToken) && playerUser.role === 'customer',
      'Test 5: Player registers and receives customer session token'
    );
  } catch (e) {
    assert(false, 'Test 5: Player registration', String(e));
  }

  // Test 3: Customer attempting to access admin endpoints returns 403 Forbidden
  try {
    const custAdminRes = await fetch(`${BASE_URL}/api/admin/users`, {
      headers: {
        Authorization: `Bearer ${playerToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    assert(
      custAdminRes.status === 403,
      'Test 3: Customer account accessing admin endpoint /api/admin/users is rejected with 403'
    );
  } catch (e) {
    assert(false, 'Test 3: Customer rejected with 403', String(e));
  }

  // Test 6 & 7: Player sends a real message via POST /api/conversations
  let conversationId = '';
  const initialPlayerMessage = 'Hello admin, can you provide my launcher credentials for Dragon Fury?';
  try {
    const convRes = await fetch(`${BASE_URL}/api/conversations`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${playerToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        categoryId: 'cat_onboarding',
        subject: 'Game Access: Dragon Fury',
        initialMessage: initialPlayerMessage,
      }),
    });
    const convJson = await convRes.json();
    conversationId = convJson.conversationId;

    assert(
      convRes.status === 201 && Boolean(conversationId),
      'Test 6: Player writes and sends a real support message via POST /api/conversations'
    );

    // Verify in database directly
    const dbConv = db.prepare('SELECT * FROM conversations WHERE id = ?').get(conversationId) as any;
    const dbMsgs = db.prepare('SELECT * FROM messages WHERE conversation_id = ?').all(conversationId) as any[];

    const hasBot = dbMsgs.some((m) => m.sender_role === 'bot');

    assert(
      dbConv && dbMsgs.length === 1 && dbMsgs[0].body === initialPlayerMessage && !hasBot,
      'Test 7: Message is saved in backend database with zero fake bot responses'
    );
  } catch (e) {
    assert(false, 'Test 6/7: Conversation and DB storage', String(e));
  }

  // Test 8: Conversation appears in Admin Inbox with player details and unread indicator
  try {
    const adminInboxRes = await fetch(`${BASE_URL}/api/conversations`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const adminInboxJson = await adminInboxRes.json();
    const found = adminInboxJson.conversations.find((c: any) => c.id === conversationId);

    assert(
      Boolean(found) &&
        found.customerName === 'Player Neo' &&
        found.customerEmail === playerEmail &&
        found.status === 'open' &&
        found.unreadCount > 0,
      'Test 8: Conversation appears in Admin Inbox with player email, name, status, and unread count'
    );
  } catch (e) {
    assert(false, 'Test 8: Admin Inbox retrieval', String(e));
  }

  // Test 9: Administrator opens conversation and replies
  const adminReplyText = 'Welcome Player Neo! Here are your official verified access details and client download.';
  try {
    const replyRes = await fetch(`${BASE_URL}/api/conversations/${conversationId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({
        body: adminReplyText,
        gamePayload: {
          gameId: 'game_dragon_fury',
          gameName: 'Dragon Fury',
          downloadUrl: 'https://dl.your-domain.com/dragon-fury',
          playUrl: 'https://play.your-domain.com/dragon-fury',
        },
      }),
    });

    assert(
      replyRes.status === 201,
      'Test 9: Administrator opens conversation and sends reply with verified game launcher payload'
    );
  } catch (e) {
    assert(false, 'Test 9: Admin reply dispatch', String(e));
  }

  // Test 10: Player receives administrator reply in dashboard chat
  try {
    const playerChatRes = await fetch(`${BASE_URL}/api/conversations/${conversationId}/messages`, {
      headers: {
        Authorization: `Bearer ${playerToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const playerChatJson = await playerChatRes.json();
    const adminMsg = playerChatJson.messages.find((m: any) => m.body === adminReplyText);

    assert(
      Boolean(adminMsg) &&
        adminMsg.senderRole === 'admin' &&
        adminMsg.gameLinkPayload?.gameName === 'Dragon Fury',
      'Test 10: Player receives administrator reply and verified game link in Support Chat'
    );
  } catch (e) {
    assert(false, 'Test 10: Player chat reply receipt', String(e));
  }

  // Test 11: Refreshing page preserves sessions on both player and admin sides
  try {
    const adminMeRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const adminMeJson = await adminMeRes.json();

    const playerMeRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: {
        Authorization: `Bearer ${playerToken}`,
        'X-Requested-With': 'XMLHttpRequest',
      },
    });
    const playerMeJson = await playerMeRes.json();

    assert(
      adminMeJson.user?.role === 'admin' && playerMeJson.user?.role === 'customer',
      'Test 11: Valid session preserved across page refreshes for both admin and player'
    );
  } catch (e) {
    assert(false, 'Test 11: Session preservation', String(e));
  }

  // Test 12: Administrator marks conversation as Resolved and Reopen
  try {
    const resolveRes = await fetch(`${BASE_URL}/api/staff/conversations/${conversationId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ status: 'resolved' }),
    });

    const dbConvResolved = db.prepare('SELECT status FROM conversations WHERE id = ?').get(conversationId) as any;

    const reopenRes = await fetch(`${BASE_URL}/api/staff/conversations/${conversationId}`, {
      method: 'PATCH',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      },
      body: JSON.stringify({ status: 'open' }),
    });

    const dbConvReopened = db.prepare('SELECT status FROM conversations WHERE id = ?').get(conversationId) as any;

    assert(
      resolveRes.status === 200 &&
        dbConvResolved?.status === 'resolved' &&
        reopenRes.status === 200 &&
        dbConvReopened?.status === 'open',
      'Test 12: Administrator marks conversation as Resolved and Reopened with full DB persistence'
    );
  } catch (e) {
    assert(false, 'Test 12: Status changes', String(e));
  }

  console.log('\n====================================================');
  console.log(`TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('====================================================');

  if (failed > 0) {
    process.exit(1);
  }
}

void runTests();
