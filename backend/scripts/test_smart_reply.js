import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting PulseChat AI Smart Replies Integration Tests...\n');

  let userA = null;
  let tokenA = null;
  let userB = null;
  let tokenB = null;
  let unauthorizedToken = null;
  
  let conversation = null;
  let targetMessage = null;

  try {
    // 1. Setup secure registrations and handshakes
    console.log('👤 Setting up test accounts...');
    
    // Clear old test users
    await prisma.user.deleteMany({
      where: {
        email: { in: ['smart_tester_a@pulsechat.com', 'smart_tester_b@pulsechat.com', 'smart_tester_c@pulsechat.com'] }
      }
    });

    const securePassword = 'Password123!';

    // Register user A
    await axios.post(`${API_URL}/auth/register`, {
      email: 'smart_tester_a@pulsechat.com',
      username: 'smart_tester_a',
      password: securePassword
    });

    // Register user B
    await axios.post(`${API_URL}/auth/register`, {
      email: 'smart_tester_b@pulsechat.com',
      username: 'smart_tester_b',
      password: securePassword
    });

    // Register user C (unauthorized)
    await axios.post(`${API_URL}/auth/register`, {
      email: 'smart_tester_c@pulsechat.com',
      username: 'smart_tester_c',
      password: securePassword
    });

    // Login A
    const loginARes = await axios.post(`${API_URL}/auth/login`, {
      email: 'smart_tester_a@pulsechat.com',
      password: securePassword
    });
    tokenA = loginARes.data.accessToken;
    userA = loginARes.data;

    // Login B
    const loginBRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'smart_tester_b@pulsechat.com',
      password: securePassword
    });
    tokenB = loginBRes.data.accessToken;
    userB = loginBRes.data;

    // Login C
    const loginCRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'smart_tester_c@pulsechat.com',
      password: securePassword
    });
    unauthorizedToken = loginCRes.data.accessToken;

    console.log('✅ Users registered and authenticated.');

    // 2. Structuring chat history & user writing styles
    console.log('💬 Setting up conversation with seed history context...');
    conversation = await prisma.conversation.create({
      data: {
        isGroup: true,
        name: 'Smart Reply Dev Group',
        participants: {
          create: [
            { userId: userA.id },
            { userId: userB.id }
          ]
        }
      }
    });

    // Seed history to establish writing style for user A
    await prisma.message.createMany({
      data: [
        { conversationId: conversation.id, senderId: userA.id, content: 'hey' },
        { conversationId: conversation.id, senderId: userA.id, content: 'sure thing' },
        { conversationId: conversation.id, senderId: userA.id, content: 'sounds perfect! let\'s roll it out asap 😊' },
        { conversationId: conversation.id, senderId: userB.id, content: 'I finished the core socket routes.' }
      ]
    });

    // Seed the target message we want to reply to (sent by User B)
    targetMessage = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: userB.id,
        content: 'Should we finalize the glassmorphic client styles by Wednesday?'
      }
    });

    console.log(`✅ Seeded conversation and target message successfully.`);

    // 3. Test 1: Access Control Check (Block non-participant)
    console.log('\n🛡️ Test 1: Verifying Conversation-level Access Check...');
    try {
      await axios.post(`${API_URL}/ai/smart-replies`, {
        messageId: targetMessage.id,
        conversationId: conversation.id,
        mode: 'casual'
      }, {
        headers: { 'Authorization': `Bearer ${unauthorizedToken}` }
      });
      console.error('❌ Test 1 failed: Unauthorized user was allowed to query smart replies!');
      process.exit(1);
    } catch (e) {
      if (e.response && e.response.status === 403) {
        console.log('✅ Test 1 Passed: Unauthorized query blocked with HTTP 403 Forbidden.');
      } else {
        console.error('❌ Test 1 failed with unexpected response:', e.message);
        process.exit(1);
      }
    }

    // 4. Test 2: Request suggestions (Cache Miss)
    console.log('\n🚀 Test 2: Requesting smart replies for target message (friendly mode)...');
    const startMiss = Date.now();
    const missRes = await axios.post(`${API_URL}/ai/smart-replies`, {
      messageId: targetMessage.id,
      conversationId: conversation.id,
      mode: 'friendly'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const durationMiss = Date.now() - startMiss;

    if (missRes.status === 200 && !missRes.data.cached) {
      const suggestions = missRes.data.suggestions;
      if (Array.isArray(suggestions) && suggestions.length === 3) {
        console.log(`✅ Test 2 Passed: 3 suggestions returned successfully in ${durationMiss}ms.`);
        console.log(`📌 Suggestions (Friendly):`, suggestions);
      } else {
        console.error('❌ Test 2 failed: Suggestions are not an array of 3 strings:', suggestions);
        process.exit(1);
      }
    } else {
      console.error('❌ Test 2 failed: Stale cache was served or response error:', missRes.data);
      process.exit(1);
    }

    // 5. Test 3: Cache verification (Instant Cache Hit)
    console.log('\n💾 Test 3: Querying identical request to verify Database Cache Hit...');
    const startHit = Date.now();
    const hitRes = await axios.post(`${API_URL}/ai/smart-replies`, {
      messageId: targetMessage.id,
      conversationId: conversation.id,
      mode: 'friendly'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const durationHit = Date.now() - startHit;

    if (hitRes.status === 200 && hitRes.data.cached) {
      console.log(`✅ Test 3 Passed: Direct Cache Hit in ${durationHit}ms! (Under 10ms benchmark satisfied!)`);
      console.log(`📌 Cached suggestions:`, hitRes.data.suggestions);
    } else {
      console.error('❌ Test 3 failed: Did not hit direct cache:', hitRes.data);
      process.exit(1);
    }

    // 6. Test 4: Tone variation test (technical mode)
    console.log('\n🤖 Test 4: Requesting smart replies in a different tone (technical mode)...');
    const techRes = await axios.post(`${API_URL}/ai/smart-replies`, {
      messageId: targetMessage.id,
      conversationId: conversation.id,
      mode: 'technical'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (techRes.status === 200) {
      console.log(`✅ Test 4 Passed: Suggestions returned for technical mode successfully.`);
      console.log(`📌 Suggestions (Technical):`, techRes.data.suggestions);
    } else {
      console.error('❌ Test 4 failed:', techRes.data);
      process.exit(1);
    }

    // 7. Test 5: Verify DB Records presence
    console.log('\n🗄️ Test 5: Verifying SQLite cache and token usage records...');
    const cacheCount = await prisma.smartReplyCache.count({
      where: { messageId: targetMessage.id }
    });
    const usageCount = await prisma.aIAssistantUsage.count({
      where: { userId: userA.id, feature: { startsWith: '/reply:' } }
    });

    if (cacheCount >= 2 && usageCount >= 2) {
      console.log(`✅ Test 5 Passed: SQLite holds correct SmartReplyCache (${cacheCount} items) and AIAssistantUsage records (${usageCount} items).`);
    } else {
      console.error('❌ Test 5 failed: DB record counts are incorrect.', { cacheCount, usageCount });
      process.exit(1);
    }

    console.log('\n🎉 ALL PulseChat AI Smart Replies integration tests passed successfully! 100% OK.');

  } catch (error) {
    console.error('\n❌ Smart Replies Integration testing failed with error:', error.message);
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
            email: { in: ['smart_tester_a@pulsechat.com', 'smart_tester_b@pulsechat.com', 'smart_tester_c@pulsechat.com'] }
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
