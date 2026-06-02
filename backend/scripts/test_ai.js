import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting PulseChat AI Assistant Integration Tests...\n');

  let testUser = null;
  let testUserToken = null;
  let unauthorizedUserToken = null;
  let conversation = null;

  try {
    // 1. Setup/Retrieve Test Users by cleaning up database first
    console.log('👤 Cleaning up and setting up test accounts...');
    
    await prisma.user.deleteMany({
      where: {
        email: { in: ['ai_tester_a@pulsechat.com', 'ai_tester_b@pulsechat.com'] }
      }
    });

    // 2. Generate simulated login tokens using standard API registration
    console.log('🔑 Simulating registrations and handshakes...');
    
    const securePassword = 'Password123!';

    await axios.post(`${API_URL}/auth/register`, {
      email: 'ai_tester_a@pulsechat.com',
      username: 'ai_tester_a',
      password: securePassword
    });

    await axios.post(`${API_URL}/auth/register`, {
      email: 'ai_tester_b@pulsechat.com',
      username: 'ai_tester_b',
      password: securePassword
    });

    // Login user A
    const loginARes = await axios.post(`${API_URL}/auth/login`, {
      email: 'ai_tester_a@pulsechat.com',
      password: securePassword
    });
    testUserToken = loginARes.data.accessToken;
    testUser = loginARes.data;

    // Login user B
    const loginBRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'ai_tester_b@pulsechat.com',
      password: securePassword
    });
    unauthorizedUserToken = loginBRes.data.accessToken;

    console.log('✅ Tokens successfully obtained.');

    // 3. Create active Conversation for user A
    console.log('💬 Structuring context-isolated conversation...');
    conversation = await prisma.conversation.create({
      data: {
        isGroup: false,
        name: 'AI Test Room',
        participants: {
          create: [
            { userId: testUser.id }
          ]
        }
      }
    });

    // Feed seed messages in the chat
    await prisma.message.createMany({
      data: [
        { conversationId: conversation.id, senderId: testUser.id, content: 'Hey, did we finalize the AI spec?' },
        { conversationId: conversation.id, senderId: testUser.id, content: 'Yes, it uses SSE for real-time streaming!' },
        { conversationId: conversation.id, senderId: testUser.id, content: 'Awesome! Make sure we add token limits too.' }
      ]
    });

    console.log(`✅ Chat room created with ID: ${conversation.id}. Seeded 3 messages.`);

    // 4. Test unauthorized request check (Conversation-level Access Check)
    console.log('\n🛡️ Test 1: Verifying Conversation-level Access Check...');
    try {
      await axios.post(`${API_URL}/ai/command`, {
        command: '/summarize',
        conversationId: conversation.id
      }, {
        headers: { 'Authorization': `Bearer ${unauthorizedUserToken}` }
      });
      console.error('❌ Test 1 failed: Unauthorized user was allowed to query AI conversation context!');
      process.exit(1);
    } catch (error) {
      if (error.response && error.response.status === 403) {
        console.log('✅ Test 1 Passed: Unauthorized access blocked with HTTP 403 Forbidden.');
      } else {
        console.error('❌ Test 1 failed with unexpected response:', error.message);
        process.exit(1);
      }
    }

    // 5. Test valid command stream (SSE chunks accumulation)
    console.log('\n🚀 Test 2: Testing active /summarize SSE stream query...');
    const streamResponse = await axios({
      method: 'POST',
      url: `${API_URL}/ai/command`,
      data: {
        command: '/summarize',
        conversationId: conversation.id
      },
      headers: { 'Authorization': `Bearer ${testUserToken}` },
      responseType: 'stream'
    });

    let collectedText = '';
    let isDone = false;
    let tokensLogged = 0;

    await new Promise((resolve, reject) => {
      streamResponse.data.on('data', (buffer) => {
        const lines = buffer.toString('utf8').split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (trimmed.startsWith('data: ')) {
            try {
              const payload = JSON.parse(trimmed.substring(6));
              if (payload.chunk) {
                collectedText += payload.chunk;
                process.stdout.write(payload.chunk + ' ');
              }
              if (payload.done) {
                isDone = true;
                tokensLogged = payload.tokensUsed;
              }
            } catch (e) {
              // chunk parse warning
            }
          }
        }
      });

      streamResponse.data.on('end', () => {
        console.log('\n');
        resolve();
      });

      streamResponse.data.on('error', (err) => {
        reject(err);
      });
    });

    if (collectedText && isDone) {
      console.log(`✅ Test 2 Passed: Stream collected. Estimated tokens consumed: ${tokensLogged}.`);
      console.log(`📜 Summary Response text: "${collectedText.trim()}"`);
    } else {
      console.error('❌ Test 2 failed: Stream ended prematurely or failed to mark Done flag.');
      process.exit(1);
    }

    // 6. Verify db logs (Usage Logging & Context Summary Caching)
    console.log('\n💾 Test 3: Verifying Database Usage Tracking & Cached context summaries...');
    const usageLogs = await prisma.aIAssistantUsage.findMany({
      where: { userId: testUser.id }
    });

    const cachedContext = await prisma.aIConversationContext.findUnique({
      where: { conversationId: conversation.id }
    });

    if (usageLogs.length > 0) {
      console.log(`✅ DB Usage Verification: Logged successfully. Total token counts: ${usageLogs[0].tokensUsed} tokens.`);
    } else {
      console.error('❌ DB Verification failed: No logs written to AIAssistantUsage.');
      process.exit(1);
    }

    if (cachedContext && cachedContext.contextWindow.length > 0) {
      console.log(`✅ DB Context Verification: Summary successfully cached. Text length: ${cachedContext.contextWindow.length} chars.`);
    } else {
      console.error('❌ DB Verification failed: ConversationContext summary not written or empty.');
      process.exit(1);
    }

    // 7. Verify Usage Stats Query endpoint
    console.log('\n📊 Test 4: Testing GET /api/ai/usage stats query...');
    const statsRes = await axios.get(`${API_URL}/ai/usage`, {
      headers: { 'Authorization': `Bearer ${testUserToken}` }
    });

    if (statsRes.data && statsRes.data.limit > 0) {
      console.log(`✅ Test 4 Passed: Usage returned: ${statsRes.data.used} tokens used out of ${statsRes.data.limit} daily quota limit.`);
    } else {
      console.error('❌ Test 4 failed: Usage stats returned incomplete data:', statsRes.data);
      process.exit(1);
    }

    console.log('\n🎉 ALL PulseChat AI Assistant integration tests passed successfully! 100% OK.');

  } catch (error) {
    console.error('\n❌ Integration testing failed with error:', error.message);
    if (error.response) {
      console.error('API response error detail:', error.response.data);
    }
    process.exit(1);
  } finally {
    // Cleanup Test conversation to avoid clogging databases
    if (conversation) {
      try {
        console.log('\n🧹 Cleaning up test database records...');
        await prisma.conversation.delete({
          where: { id: conversation.id }
        });
        console.log('✅ Cleanup complete.');
      } catch (e) {
        console.error('Cleanup warning:', e.message);
      }
    }
    await prisma.$disconnect();
  }
}

runTests();
