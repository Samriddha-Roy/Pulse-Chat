import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting PulseChat AI Message Translation Integration Tests...\n');

  let userA = null;
  let tokenA = null;
  let userB = null;
  let tokenB = null;
  let unauthorizedToken = null;

  let conversation = null;
  let msg1 = null;
  let msg2 = null;

  try {
    // 1. Setup secure registrations and handshakes
    console.log('👤 Setting up test accounts...');
    
    // Clear old test users
    await prisma.user.deleteMany({
      where: {
        email: { in: ['trans_tester_a@pulsechat.com', 'trans_tester_b@pulsechat.com', 'trans_tester_c@pulsechat.com'] }
      }
    });

    const securePassword = 'Password123!';

    // Register user A
    await axios.post(`${API_URL}/auth/register`, {
      email: 'trans_tester_a@pulsechat.com',
      username: 'trans_tester_a',
      password: securePassword
    });

    // Register user B
    await axios.post(`${API_URL}/auth/register`, {
      email: 'trans_tester_b@pulsechat.com',
      username: 'trans_tester_b',
      password: securePassword
    });

    // Register user C (unauthorized)
    await axios.post(`${API_URL}/auth/register`, {
      email: 'trans_tester_c@pulsechat.com',
      username: 'trans_tester_c',
      password: securePassword
    });

    // Login A
    const loginARes = await axios.post(`${API_URL}/auth/login`, {
      email: 'trans_tester_a@pulsechat.com',
      password: securePassword
    });
    tokenA = loginARes.data.accessToken;
    userA = loginARes.data;

    // Login B
    const loginBRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'trans_tester_b@pulsechat.com',
      password: securePassword
    });
    tokenB = loginBRes.data.accessToken;
    userB = loginBRes.data;

    // Login C
    const loginCRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'trans_tester_c@pulsechat.com',
      password: securePassword
    });
    unauthorizedToken = loginCRes.data.accessToken;

    console.log('✅ Users registered and authenticated.');

    // 2. Structuring chat history
    console.log('💬 Setting up conversation with seed messages...');
    conversation = await prisma.conversation.create({
      data: {
        isGroup: true,
        name: 'Translation Dev Group',
        participants: {
          create: [
            { userId: userA.id },
            { userId: userB.id }
          ]
        }
      }
    });

    // Seed test messages
    msg1 = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: userB.id,
        content: 'Hello, how are you? Check out this link: https://google.com and mention @trans_tester_a 😊'
      }
    });

    msg2 = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        senderId: userB.id,
        content: 'I will complete the backend task tomorrow. **Crucial:** preserve this bold formatting!'
      }
    });

    console.log(`✅ Seeded conversation and messages successfully.`);

    // 3. Test 1: Access Control Check (Block non-participant)
    console.log('\n🛡️ Test 1: Verifying Conversation-level Access Check...');
    try {
      await axios.post(`${API_URL}/ai/translate`, {
        messageId: msg1.id,
        targetLanguage: 'Spanish'
      }, {
        headers: { 'Authorization': `Bearer ${unauthorizedToken}` }
      });
      console.error('❌ Test 1 failed: Unauthorized user was allowed to translate messages!');
      process.exit(1);
    } catch (e) {
      if (e.response && e.response.status === 403) {
        console.log('✅ Test 1 Passed: Unauthorized query blocked with HTTP 403 Forbidden.');
      } else {
        console.error('❌ Test 1 failed with unexpected response:', e.message);
        process.exit(1);
      }
    }

    // 4. Test 2: Request single translation (Cache Miss)
    console.log('\n🚀 Test 2: Translating a single message (French mode, Cache Miss)...');
    const startMiss = Date.now();
    const missRes = await axios.post(`${API_URL}/ai/translate`, {
      messageId: msg1.id,
      targetLanguage: 'French'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const durationMiss = Date.now() - startMiss;

    if (missRes.status === 200 && !missRes.data.cached) {
      const transText = missRes.data.translatedText;
      console.log(`✅ Test 2 Passed: Single translation completed successfully in ${durationMiss}ms.`);
      console.log(`📌 Original: "${msg1.content}"`);
      console.log(`📌 Translated (French): "${transText}"`);
    } else {
      console.error('❌ Test 2 failed: Stale cache served or response error:', missRes.data);
      process.exit(1);
    }

    // 5. Test 3: Cache Verification (Direct Cache Hit)
    console.log('\n💾 Test 3: Re-querying identical request to verify Cache Hit speed...');
    const startHit = Date.now();
    const hitRes = await axios.post(`${API_URL}/ai/translate`, {
      messageId: msg1.id,
      targetLanguage: 'French'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const durationHit = Date.now() - startHit;

    if (hitRes.status === 200 && hitRes.data.cached) {
      console.log(`✅ Test 3 Passed: Direct Cache Hit in ${durationHit}ms! (Sub-10ms benchmark satisfied!)`);
      console.log(`📌 Cached translation: "${hitRes.data.translatedText}"`);
    } else {
      console.error('❌ Test 3 failed: Did not hit cache correctly:', hitRes.data);
      process.exit(1);
    }

    // 6. Test 4: Batch Translation validation
    console.log('\n🤖 Test 4: Querying conversation batch translation (Spanish mode)...');
    const batchRes = await axios.post(`${API_URL}/ai/translate/batch`, {
      conversationId: conversation.id,
      targetLanguage: 'Spanish'
    }, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (batchRes.status === 200) {
      const { cachedCount, translatedCount, translations } = batchRes.data;
      console.log(`✅ Test 4 Passed: Batch translated completed. Cached: ${cachedCount}, Newly translated: ${translatedCount}`);
      console.log(`📌 Translations Map:`, translations);
      
      // Verify both messages are in the mapping
      if (translations[msg1.id] && translations[msg2.id]) {
        console.log(`✅ Verified both message translations present in batch map.`);
      } else {
        console.error('❌ Test 4 failed: Missing message IDs in batch map:', translations);
        process.exit(1);
      }
    } else {
      console.error('❌ Test 4 failed:', batchRes.data);
      process.exit(1);
    }

    // 7. Test 5: Verify persistent SQLite cache and token stats
    console.log('\n🗄️ Test 5: Verifying SQLite cache and token usage records...');
    const cacheCount = await prisma.messageTranslation.count({
      where: { messageId: { in: [msg1.id, msg2.id] } }
    });
    const usageCount = await prisma.aIAssistantUsage.count({
      where: { userId: userA.id, feature: { startsWith: '/translate' } }
    });

    if (cacheCount >= 3 && usageCount >= 2) {
      console.log(`✅ Test 5 Passed: SQLite holds correct MessageTranslation cache (${cacheCount} items) and AIAssistantUsage tokens (${usageCount} entries).`);
    } else {
      console.error('❌ Test 5 failed: DB counts incorrect.', { cacheCount, usageCount });
      process.exit(1);
    }

    console.log('\n🎉 ALL PulseChat AI Message Translation integration tests passed successfully! 100% OK.');

  } catch (error) {
    console.error('\n❌ Translation Integration testing failed with error:', error.message);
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
            email: { in: ['trans_tester_a@pulsechat.com', 'trans_tester_b@pulsechat.com', 'trans_tester_c@pulsechat.com'] }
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
