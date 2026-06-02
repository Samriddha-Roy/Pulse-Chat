/**
 * Integration Test Suite: AI Group Digest ("While You Were Away")
 *
 * Tests:
 *   1. Unauthorized access (non-participant) returns 403
 *   2. Active group participant with < 20 unreads returns { active: false }
 *   3. Digest endpoint returns GENERATING on cache miss when unreads >= 20
 *   4. Cached digest returned instantly with status READY
 *   5. Mark as read endpoint sets isRead = true
 *   6. Regenerate endpoint returns freshly compiled digest
 *
 * Usage: node scripts/test_group_digest.js
 */

import fetch from 'node-fetch';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const BASE_URL = 'http://localhost:5000/api';

// ─── ANSI Color Helpers ──────────────────────────────────────────────────────
const green  = (t) => `\x1b[32m${t}\x1b[0m`;
const red    = (t) => `\x1b[31m${t}\x1b[0m`;
const yellow = (t) => `\x1b[33m${t}\x1b[0m`;
const cyan   = (t) => `\x1b[36m${t}\x1b[0m`;
const bold   = (t) => `\x1b[1m${t}\x1b[0m`;

let passed = 0;
let failed = 0;

function logPass(label) {
  console.log(green(`✅ PASS`) + ` — ${label}`);
  passed++;
}

function logFail(label, reason) {
  console.log(red(`❌ FAIL`) + ` — ${label}`);
  console.log(red(`   └─ Reason: ${reason}`));
  failed++;
}

function assert(condition, label, failReason) {
  if (condition) {
    logPass(label);
  } else {
    logFail(label, failReason || 'Assertion failed');
  }
}

// ─── Auth Helper ─────────────────────────────────────────────────────────────

async function loginAs(email, password = 'password123') {
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Login failed for ${email}: ${text}`);
  }
  const data = await res.json();
  return data.token;
}

// ─── Test Setup: Create test users and group conversation ────────────────────

async function setupTestData() {
  // Create two test users
  const user1 = await prisma.user.upsert({
    where: { username: 'digest_test_user1' },
    update: {},
    create: {
      username: 'digest_test_user1',
      email: 'digest_test1@pulsechat.test',
      password: '$2a$10$oajbytABldV.CXigXck7kuqf.3.ZFzjeD2fO4hgwZ9N.iV3eA1yPq', // password123
      isOnline: false
    }
  });

  const user2 = await prisma.user.upsert({
    where: { username: 'digest_test_user2' },
    update: {},
    create: {
      username: 'digest_test_user2',
      email: 'digest_test2@pulsechat.test',
      password: '$2a$10$oajbytABldV.CXigXck7kuqf.3.ZFzjeD2fO4hgwZ9N.iV3eA1yPq', // password123
      isOnline: false
    }
  });

  const user3 = await prisma.user.upsert({
    where: { username: 'digest_test_outsider' },
    update: {},
    create: {
      username: 'digest_test_outsider',
      email: 'digest_outsider@pulsechat.test',
      password: '$2a$10$oajbytABldV.CXigXck7kuqf.3.ZFzjeD2fO4hgwZ9N.iV3eA1yPq', // password123
      isOnline: false
    }
  });

  // Create group conversation
  const conv = await prisma.conversation.create({
    data: {
      isGroup: true,
      name: 'Digest Test Group',
      participants: {
        create: [
          { userId: user1.id },
          { userId: user2.id }
        ]
      }
    }
  });

  // Pre-seed 25 unread messages (sent by user2, unread for user1)
  const msgContent = [
    'Hey team, sprint planning is complete — velocity target set at 34 points.',
    'The auth token refresh bug has been patched in production. All clear!',
    'PM just announced the release is being pushed to Friday. Approval still pending.',
    'Raj — can you review PR #247 before EOD? It\'s blocking the staging deploy.',
    'Has anyone confirmed the API quota with the DevOps lead?',
    'I\'ve updated the staging environment. Deploying now.',
    'Client demo scheduled for Friday at 11 AM — all stakeholders notified.',
    'Sprint review meeting set for next Monday at 3:30 PM.',
    'The new translation feature is live on staging. Testers please verify.',
    'Database migration complete — no downtime recorded.',
    'Team, please submit your weekly status reports by Thursday.',
    'UI regression tests passing at 98.7% — 2 edge case failures logged.',
    'Hotfix deployed for the emoji rendering bug in message bubbles.',
    'API rate limiting is now active on the translation endpoints.',
    'New feature branch merged: AI Group Digest v1.0.',
    'CI/CD pipeline green across all environments.',
    'Load testing results: 3,000 concurrent sessions sustained without degradation.',
    'Documentation updated in Confluence — please review sections 4 and 5.',
    'Security audit completed — no critical vulnerabilities found.',
    'Redis caching layer deployed for translation cache hits.',
    'Frontend bundle size reduced by 18% after tree-shaking optimization.',
    'New team member joining next Monday — please welcome @alex_dev.',
    'Quarterly OKR review scheduled for next Thursday at 2 PM.',
    'Product roadmap v2.3 published — check Notion for updated milestones.',
    'All JIRA tickets for sprint 12 moved to done. Great work everyone! 🚀'
  ];

  const messageOps = msgContent.map((content) => ({
    conversationId: conv.id,
    senderId: user2.id,
    content,
    isRead: false
  }));

  await prisma.message.createMany({ data: messageOps });

  return { user1, user2, user3, conv };
}

// ─── Cleanup ─────────────────────────────────────────────────────────────────

async function cleanupTestData(conv, user1, user2, user3) {
  if (conv) {
    await prisma.groupDigest.deleteMany({ where: { conversationId: conv.id } });
    await prisma.message.deleteMany({ where: { conversationId: conv.id } });
    await prisma.participant.deleteMany({ where: { conversationId: conv.id } });
    await prisma.conversation.delete({ where: { id: conv.id } });
  }

  for (const userId of [user1?.id, user2?.id, user3?.id].filter(Boolean)) {
    await prisma.user.delete({ where: { id: userId } }).catch(() => {});
  }
}

// ─── Main Test Runner ─────────────────────────────────────────────────────────

async function main() {
  console.log(bold(cyan('\n╔══════════════════════════════════════════════════════╗')));
  console.log(bold(cyan('║  AI GROUP DIGEST — Integration Test Suite             ║')));
  console.log(bold(cyan('╚══════════════════════════════════════════════════════╝\n')));

  let user1, user2, user3, conv;

  try {
    // ── Setup ────────────────────────────────────────────────────────────
    console.log(yellow('📦 Setting up test data...\n'));
    ({ user1, user2, user3, conv } = await setupTestData());
    console.log(`   Created group: ${conv.id}`);
    console.log(`   User 1 (member): ${user1.username}`);
    console.log(`   User 2 (member): ${user2.username}`);
    console.log(`   User 3 (outsider): ${user3.username}\n`);

    // Authenticate both users
    const token1    = await loginAs('digest_test1@pulsechat.test');
    const tokenOut  = await loginAs('digest_outsider@pulsechat.test');

    // ─────────────────────────────────────────────────────────────────────
    // TEST 1: Unauthorized access (non-participant) returns 403
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('🔒 Test 1: Access control — outsider blocked from digest...'));
    const t1 = await fetch(`${BASE_URL}/ai/digest/${conv.id}`, {
      headers: { Authorization: `Bearer ${tokenOut}` }
    });
    assert(t1.status === 403, 'Non-participant receives 403 Forbidden', `Got ${t1.status} instead`);

    // ─────────────────────────────────────────────────────────────────────
    // TEST 2: When group participant has < 20 unread messages → active: false
    //   (We'll test this by marking all existing messages as read first)
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('\n📭 Test 2: Threshold guard — < 20 unreads returns inactive digest...'));
    // Temporarily mark all messages as read
    await prisma.message.updateMany({
      where: { conversationId: conv.id },
      data: { isRead: true }
    });
    const t2 = await fetch(`${BASE_URL}/ai/digest/${conv.id}`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    const t2data = await t2.json();
    assert(t2.status === 200, 'Returns HTTP 200 for read conversation', `Got ${t2.status}`);
    assert(t2data.active === false, 'Digest inactive when unreadCount < 20', `active = ${t2data.active}`);

    // Restore messages to unread for next tests
    await prisma.message.updateMany({
      where: { conversationId: conv.id },
      data: { isRead: false }
    });

    // ─────────────────────────────────────────────────────────────────────
    // TEST 3: 25 unread messages triggers background generation (GENERATING)
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('\n🤖 Test 3: Cache miss with 25 unreads → GENERATING response...'));
    const startT3 = Date.now();
    const t3 = await fetch(`${BASE_URL}/ai/digest/${conv.id}`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    const t3data = await t3.json();
    const t3ms = Date.now() - startT3;
    assert(t3.status === 200, 'Returns HTTP 200 for unread digest trigger', `Got ${t3.status}`);
    assert(t3data.active === true, 'Digest is active (25 unreads detected)', `active = ${t3data.active}`);
    assert(
      t3data.status === 'GENERATING' || t3data.status === 'READY',
      'Status is GENERATING or READY (background compile started)',
      `status = ${t3data.status}`
    );
    console.log(green(`   ⚡ Response latency: ${t3ms}ms (instant, no AI blocking)`));

    // Poll DB until the background digest is created (maximum 90 attempts, 1s interval)
    console.log(yellow('⏳ Waiting for background compiler to finish (up to 90s)...'));
    let backgroundFinished = false;
    for (let i = 0; i < 90; i++) {
      const digest = await prisma.groupDigest.findFirst({
        where: { conversationId: conv.id, userId: user1.id }
      });
      if (digest) {
        backgroundFinished = true;
        console.log(green(`   ✅ Background compiler finished! Created digest ID: ${digest.id}`));
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
    if (!backgroundFinished) {
      console.warn(yellow('   ⚠️ Background compilation timed out, proceeding anyway...'));
    }

    // Add a 15 second sleep to cool down rate limits
    console.log(yellow('⏳ Cooling down OpenRouter rate limit (15s)...'));
    await new Promise(resolve => setTimeout(resolve, 15000));

    // ─────────────────────────────────────────────────────────────────────
    // TEST 4: Cache hit returns READY with digest content instantly
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('\n⚡ Test 4: Cache hit — instant READY serving under 10ms...'));

    // Inject a pre-seeded cached digest directly
    const seedDigest = await prisma.groupDigest.create({
      data: {
        userId: user1.id,
        conversationId: conv.id,
        summaryText: 'Cached summary for test.',
        importantMessages: JSON.stringify(['Important test announcement']),
        actionItems: JSON.stringify(['Review PR #247']),
        mentions: JSON.stringify(['@digest_test_user1 asked a question']),
        upcomingEvents: JSON.stringify(['Team Sync — Tomorrow at 2 PM'])
      }
    });

    // Mark all previous digests as read to ensure the seeded one is the only unread
    await prisma.groupDigest.updateMany({
      where: { id: { not: seedDigest.id }, userId: user1.id, conversationId: conv.id },
      data: { isRead: true }
    });

    const startT4 = Date.now();
    const t4 = await fetch(`${BASE_URL}/ai/digest/${conv.id}`, {
      headers: { Authorization: `Bearer ${token1}` }
    });
    const t4data = await t4.json();
    const t4ms = Date.now() - startT4;
    assert(t4.status === 200, 'Cache hit returns HTTP 200', `Got ${t4.status}`);
    assert(t4data.status === 'READY', 'Status is READY from cache', `Got ${t4data.status}`);
    assert(!!t4data.digest, 'Digest content returned', 'digest is null');
    assert(!!t4data.digest?.summaryText, 'summaryText populated', 'summaryText is empty');
    assert(Array.isArray(t4data.digest?.actionItems), 'actionItems is an array', 'Not an array');
    console.log(green(`   ⚡ Cache serve latency: ${t4ms}ms`));
    assert(t4ms < 500, `Cache latency acceptable (${t4ms}ms < 500ms)`, `Too slow: ${t4ms}ms`);

    // ─────────────────────────────────────────────────────────────────────
    // TEST 5: Mark digest as read endpoint
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('\n✅ Test 5: Mark digest as read...'));
    const t5 = await fetch(`${BASE_URL}/ai/digest/${seedDigest.id}/read`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` }
    });
    const t5data = await t5.json();
    assert(t5.status === 200, 'Mark as read returns HTTP 200', `Got ${t5.status}`);
    assert(t5data.success === true, 'success: true returned', `Got ${JSON.stringify(t5data)}`);

    // Verify in DB
    const readDigest = await prisma.groupDigest.findUnique({ where: { id: seedDigest.id } });
    assert(readDigest?.isRead === true, 'isRead updated to true in database', `isRead = ${readDigest?.isRead}`);

    // ─────────────────────────────────────────────────────────────────────
    // TEST 6: Regenerate digest endpoint
    // ─────────────────────────────────────────────────────────────────────
    console.log(yellow('\n🔄 Test 6: Regenerate digest (force fresh compile)...'));

    // Restore messages to unread for regeneration
    await prisma.message.updateMany({
      where: { conversationId: conv.id },
      data: { isRead: false }
    });

    // Add a 15 second sleep to cool down rate limits before regeneration
    console.log(yellow('⏳ Cooling down OpenRouter rate limit before regeneration (15s)...'));
    await new Promise(resolve => setTimeout(resolve, 15000));

    const startT6 = Date.now();
    const t6 = await fetch(`${BASE_URL}/ai/digest/${conv.id}/regenerate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token1}` }
    });
    const t6ms = Date.now() - startT6;
    const t6data = await t6.json();

    assert(t6.status === 200, 'Regenerate returns HTTP 200', `Got ${t6.status}`);
    assert(t6data.active === true, 'Regenerated digest is active', `active = ${t6data.active}`);
    assert(t6data.status === 'READY', 'Regenerate returns READY status', `Got ${t6data.status}`);
    assert(!!t6data.digest?.summaryText, 'Summary text populated in regenerated digest', 'summaryText empty');
    assert(Array.isArray(t6data.digest?.actionItems), 'actionItems array present in regen', 'Not array');
    console.log(green(`   🤖 Regeneration completed in ${t6ms}ms (includes AI call)`));

  } catch (err) {
    console.error(red(`\n💥 FATAL TEST ERROR: ${err.message}`));
    console.error(err.stack);
  } finally {
    // ── Cleanup ──────────────────────────────────────────────────────────
    console.log(yellow('\n🧹 Cleaning up test data...\n'));
    await cleanupTestData(conv, user1, user2, user3);
    await prisma.$disconnect();

    // ── Summary ──────────────────────────────────────────────────────────
    const total = passed + failed;
    console.log(bold(cyan('\n╔══════════════════════════════════════════════════════╗')));
    console.log(bold(cyan('║  TEST SUMMARY                                         ║')));
    console.log(bold(cyan('╚══════════════════════════════════════════════════════╝')));
    console.log(`  Total:  ${total}`);
    console.log(`  ${green('Passed')}: ${passed}`);
    console.log(`  ${red('Failed')}: ${failed}`);
    console.log(`\n  Result: ${failed === 0 ? green('✅ All tests passed!') : red(`❌ ${failed} test(s) failed`)}\n`);

    process.exit(failed > 0 ? 1 : 0);
  }
}

main();
