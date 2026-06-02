import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting PulseChat AI Conversation Summaries Integration Tests...\n');

  let testUser = null;
  let testUserToken = null;
  let unauthorizedUserToken = null;
  let conversation = null;
  let activeJobId = null;

  try {
    // 1. Setup secure registrations and handshakes
    console.log('👤 Setting up test accounts...');
    
    // Clear old test users
    await prisma.user.deleteMany({
      where: {
        email: { in: ['summary_tester_a@pulsechat.com', 'summary_tester_b@pulsechat.com'] }
      }
    });

    const securePassword = 'Password123!';

    // Register user A
    await axios.post(`${API_URL}/auth/register`, {
      email: 'summary_tester_a@pulsechat.com',
      username: 'summary_tester_a',
      password: securePassword
    });

    // Register user B (unauthorized)
    await axios.post(`${API_URL}/auth/register`, {
      email: 'summary_tester_b@pulsechat.com',
      username: 'summary_tester_b',
      password: securePassword
    });

    // Login A
    const loginARes = await axios.post(`${API_URL}/auth/login`, {
      email: 'summary_tester_a@pulsechat.com',
      password: securePassword
    });
    testUserToken = loginARes.data.accessToken;
    testUser = loginARes.data;

    // Login B
    const loginBRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'summary_tester_b@pulsechat.com',
      password: securePassword
    });
    unauthorizedUserToken = loginBRes.data.accessToken;

    console.log('✅ Users registered and authenticated.');

    // 2. Structuring chat history
    console.log('💬 Setting up isolated conversation with seed logs...');
    conversation = await prisma.conversation.create({
      data: {
        isGroup: true,
        name: 'Summaries Dev Group',
        participants: {
          create: [
            { userId: testUser.id }
          ]
        }
      }
    });

    // Seed messages
    await prisma.message.createMany({
      data: [
        { conversationId: conversation.id, senderId: testUser.id, content: 'Team, we need to decide on the database queue model.' },
        { conversationId: conversation.id, senderId: testUser.id, content: 'Decided: Use SQLite to avoid local Redis dependencies.' },
        { conversationId: conversation.id, senderId: testUser.id, content: 'Action item: UI dev needs to implement SummaryModal (@ui_dev) by tomorrow.' },
        { conversationId: conversation.id, senderId: testUser.id, content: 'What about daily Weekly digests boundaries?' }
      ]
    });

    console.log(`✅ Seeded chat conversation ${conversation.id} successfully.`);

    // 3. Test 1: Conversation-level Access Check
    console.log('\n🛡️ Test 1: Verifying Conversation-level Access Check for summaries...');
    try {
      await axios.post(`${API_URL}/ai/summary`, {
        conversationId: conversation.id,
        range: 'LAST_50'
      }, {
        headers: { 'Authorization': `Bearer ${unauthorizedUserToken}` }
      });
      console.error('❌ Test 1 failed: Unauthorized user B was allowed to request summaries!');
      process.exit(1);
    } catch (e) {
      if (e.response && e.response.status === 403) {
        console.log('✅ Test 1 Passed: Unauthorized query blocked with HTTP 403 Forbidden.');
      } else {
        console.error('❌ Test 1 failed with unexpected response:', e.message);
        process.exit(1);
      }
    }

    // 4. Test 2: Request Summary (Job Enqueuing - Cache Miss)
    console.log('\n🚀 Test 2: Enqueuing a new background summary job...');
    const requestRes = await axios.post(`${API_URL}/ai/summary`, {
      conversationId: conversation.id,
      range: 'LAST_50'
    }, {
      headers: { 'Authorization': `Bearer ${testUserToken}` }
    });

    if (requestRes.status === 202 && requestRes.data.inProgress) {
      activeJobId = requestRes.data.job.id;
      console.log(`✅ Test 2 Passed: Job enqueued successfully. Job ID: ${activeJobId}. Status: ${requestRes.data.job.status}.`);
    } else {
      console.error('❌ Test 2 failed: Response is not HTTP 202 or job details missing:', requestRes.data);
      process.exit(1);
    }

    // 5. Test 3: Background Worker polling & completion verification
    console.log('\n🤖 Test 3: Polling persistent SQLite job queue until complete...');
    let isComplete = false;
    let attempts = 0;
    let completedSummary = null;

    while (!isComplete && attempts < 30) {
      attempts++;
      console.log(`Polling worker status (attempt ${attempts}/30)...`);
      const statusRes = await axios.get(`${API_URL}/ai/summary/job/${activeJobId}`, {
        headers: { 'Authorization': `Bearer ${testUserToken}` }
      });

      if (statusRes.data.status === 'COMPLETED') {
        isComplete = true;
        completedSummary = statusRes.data.result;
        console.log('✅ Summary worker successfully completed the job!');
      } else if (statusRes.data.status === 'FAILED') {
        console.error('❌ Summary worker failed the job:', statusRes.data.error);
        process.exit(1);
      } else {
        // PENDING or PROCESSING, wait 1s
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    if (isComplete && completedSummary) {
      console.log('✅ Test 3 Passed: Summary successfully parsed into discrete columns!');
      console.log(`📌 Executive Summary: "${completedSummary.summaryText.replace('\n', ' ')}"`);
      console.log(`📌 Decisions: "${completedSummary.decisions.trim()}"`);
      console.log(`📌 Action Items: "${completedSummary.actionItems.trim()}"`);
    } else {
      console.error('❌ Test 3 failed: Job poll timed out or results incomplete.');
      process.exit(1);
    }

    // 6. Test 4: Cache Caching validation (Instant Cache Hit)
    console.log('\n💾 Test 4: Requesting same scope again to test Cache Caching...');
    const cacheHitRes = await axios.post(`${API_URL}/ai/summary`, {
      conversationId: conversation.id,
      range: 'LAST_50'
    }, {
      headers: { 'Authorization': `Bearer ${testUserToken}` }
    });

    if (cacheHitRes.status === 200 && cacheHitRes.data.cached) {
      console.log(`✅ Test 4 Passed: Instant Cache Hit! Returned cached summary ID: ${cacheHitRes.data.summary.id}.`);
    } else {
      console.error('❌ Test 4 failed: Did not return cached summary instantly:', cacheHitRes.data);
      process.exit(1);
    }

    // 7. Test 5: Cache Invalidation validation
    console.log('\n⚡ Test 5: Simulating a new message to test Cache Invalidation...');
    
    // Post a new message
    await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: testUser.id,
        content: 'New critical decision: Weekly digests bound in UTC offset.'
      }
    });

    console.log('Posted new message in conversation. Querying summary again...');
    const cacheInvalidRes = await axios.post(`${API_URL}/ai/summary`, {
      conversationId: conversation.id,
      range: 'LAST_50'
    }, {
      headers: { 'Authorization': `Bearer ${testUserToken}` }
    });

    if (cacheInvalidRes.status === 202 && cacheInvalidRes.data.inProgress) {
      console.log(`✅ Test 5 Passed: Cache correctly invalidated! Enqueued new job: ${cacheInvalidRes.data.job.id}.`);
    } else {
      console.error('❌ Test 5 failed: Stale cache was served or did not enqueue new job:', cacheInvalidRes.data);
      process.exit(1);
    }

    console.log('\n🎉 ALL PulseChat AI Summaries integration tests passed successfully! 100% OK.');

  } catch (error) {
    console.error('\n❌ Summaries Integration testing failed with error:', error.message);
    if (error.response) {
      console.error('API response error detail:', error.response.data);
    }
    process.exit(1);
  } finally {
    if (conversation) {
      try {
        console.log('\n🧹 Cleaning up test database records...');
        await prisma.conversation.delete({
          where: { id: conversation.id }
        });
        await prisma.user.deleteMany({
          where: {
            email: { in: ['summary_tester_a@pulsechat.com', 'summary_tester_b@pulsechat.com'] }
          }
        });
        console.log('✅ Database clean.');
      } catch (e) {
        console.error('Cleanup warning:', e.message);
      }
    }
    await prisma.$disconnect();
  }
}

runTests();
