import axios from 'axios';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const API_URL = 'http://localhost:5000/api';

async function runTests() {
  console.log('🧪 Starting PulseChat AI Meeting Notes Generator Integration Tests...\n');

  let userA = null;
  let tokenA = null;
  let userB = null;
  let tokenB = null;
  let unauthorizedToken = null;

  let conversation = null;
  let call = null;
  let meeting = null;

  try {
    // 1. Setup secure registrations and handshakes
    console.log('👤 Setting up test accounts...');
    
    // Clear old test users
    await prisma.user.deleteMany({
      where: {
        email: { in: ['notes_tester_a@pulsechat.com', 'notes_tester_b@pulsechat.com', 'notes_tester_c@pulsechat.com'] }
      }
    });

    const securePassword = 'Password123!';

    // Register user A
    await axios.post(`${API_URL}/auth/register`, {
      email: 'notes_tester_a@pulsechat.com',
      username: 'notes_tester_a',
      password: securePassword
    });

    // Register user B
    await axios.post(`${API_URL}/auth/register`, {
      email: 'notes_tester_b@pulsechat.com',
      username: 'notes_tester_b',
      password: securePassword
    });

    // Register user C (unauthorized)
    await axios.post(`${API_URL}/auth/register`, {
      email: 'notes_tester_c@pulsechat.com',
      username: 'notes_tester_c',
      password: securePassword
    });

    // Login A
    const loginARes = await axios.post(`${API_URL}/auth/login`, {
      email: 'notes_tester_a@pulsechat.com',
      password: securePassword
    });
    tokenA = loginARes.data.accessToken;
    userA = loginARes.data;

    // Login B
    const loginBRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'notes_tester_b@pulsechat.com',
      password: securePassword
    });
    tokenB = loginBRes.data.accessToken;
    userB = loginBRes.data;

    // Login C
    const loginCRes = await axios.post(`${API_URL}/auth/login`, {
      email: 'notes_tester_c@pulsechat.com',
      password: securePassword
    });
    unauthorizedToken = loginCRes.data.accessToken;

    console.log('✅ Users registered and authenticated.');

    // 2. Structuring call room environment
    console.log('💬 Setting up conversation room and call session...');
    conversation = await prisma.conversation.create({
      data: {
        isGroup: false,
        participants: {
          create: [
            { userId: userA.id },
            { userId: userB.id }
          ]
        }
      }
    });

    // Seed active Call record
    call = await prisma.call.create({
      data: {
        callerId: userA.id,
        receiverId: userB.id,
        type: 'VIDEO',
        status: 'CONNECTED',
        startTime: new Date(),
        participants: {
          create: [
            { userId: userA.id, role: 'CALLER' },
            { userId: userB.id, role: 'RECEIVER' }
          ]
        }
      }
    });

    console.log(`✅ Seeded Call Session: ${call.id} inside Room: ${conversation.id}`);

    // 3. Test 1: Fetch/Create Active Meeting
    console.log('\n🚀 Test 1: Initializing Active Meeting Session...');
    const activeRes = await axios.get(`${API_URL}/meetings/active/${call.id}`, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (activeRes.status === 200 && activeRes.data.roomId === call.id) {
      meeting = activeRes.data;
      console.log(`✅ Test 1 Passed: Meeting successfully initialized! ID: ${meeting.id}`);
      console.log(`📌 Title: "${meeting.title}"`);
    } else {
      console.error('❌ Test 1 failed:', activeRes.data);
      process.exit(1);
    }

    // 4. Test 2: Access Control Check (Block non-participant C)
    console.log('\n🛡️ Test 2: Verifying Call-level Access Checks...');
    try {
      await axios.get(`${API_URL}/meetings/active/${call.id}`, {
        headers: { 'Authorization': `Bearer ${unauthorizedToken}` }
      });
      console.error('❌ Test 2 failed: Unauthorized user allowed to access meeting!');
      process.exit(1);
    } catch (e) {
      if (e.response && e.response.status === 403) {
        console.log('✅ Test 2 Passed: Unauthorized query blocked with HTTP 403 Forbidden.');
      } else {
        console.error('❌ Test 2 failed with unexpected response:', e.message);
        process.exit(1);
      }
    }

    // 5. Test 3: Insert speech transcripts directly
    console.log('\n🎙️ Test 3: Simulating speech transcription logs capture...');
    // We simulate 3 speech segments in the database directly
    const speechChunks = [
      { speakerName: 'PM Sarah', text: "Let's build the AI Meeting Notes generator by Wednesday." },
      { speakerName: 'Dev Mike', text: "I already pushed the database models and socket controllers." },
      { speakerName: 'DB Bob', text: "Excellent, and the SQLite cache queries run under 10 milliseconds." }
    ];

    for (const chunk of speechChunks) {
      await prisma.meetingTranscript.create({
        data: {
          meetingId: meeting.id,
          speakerName: chunk.speakerName,
          text: chunk.text
        }
      });
    }

    const transcriptCount = await prisma.meetingTranscript.count({
      where: { meetingId: meeting.id }
    });

    if (transcriptCount === 3) {
      console.log(`✅ Test 3 Passed: 3 transcripts successfully logged inside SQLite.`);
    } else {
      console.error('❌ Test 3 failed: Count was:', transcriptCount);
      process.exit(1);
    }

    // 6. Test 4: AI Notes compile & markdown checklist parsing
    console.log('\n🤖 Test 4: Compiling structured meeting notes via AI Assistant scribe...');
    const compileRes = await axios.post(`${API_URL}/meetings/${meeting.id}/notes/generate`, {}, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (compileRes.status === 200 && compileRes.data.content) {
      const notes = compileRes.data;
      console.log('✅ Test 4 Passed: AI meeting notes successfully generated!');
      console.log('📌 Notes Output Preview:\n');
      console.log(notes.content.substring(0, 300) + '...\n');
      
      // Check if action checkboxes were extracted as structured checklist
      const actions = JSON.parse(notes.actionItems);
      console.log('📌 Extracted Action Checklist Items:', actions);
      if (actions.length > 0) {
        console.log('✅ Checklist successfully parsed into sqlite JSON arrays.');
      } else {
        console.warn('⚠️ Checklist was empty in mock mode.');
      }
    } else {
      console.error('❌ Test 4 failed:', compileRes.data);
      process.exit(1);
    }

    // 7. Test 5: Verify PDF & Markdown stream download exports
    console.log('\n📂 Test 5: Verifying HTML-PDF and Markdown stream download files...');
    const mdRes = await axios.get(`${API_URL}/meetings/${meeting.id}/export/markdown`, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });
    const pdfRes = await axios.get(`${API_URL}/meetings/${meeting.id}/export/pdf`, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (mdRes.status === 200 && mdRes.headers['content-type'].includes('text/markdown') &&
        pdfRes.status === 200 && pdfRes.headers['content-type'].includes('text/html')) {
      console.log('✅ Test 5 Passed: Download headers aligned! Markdown (text/markdown) and PDF Exporter (text/html) verified.');
    } else {
      console.error('❌ Test 5 failed:', { 
        mdHeaders: mdRes.headers['content-type'], 
        pdfHeaders: pdfRes.headers['content-type'] 
      });
      process.exit(1);
    }

    // 8. Test 6: Share Notes Summary Card to Chat feed
    console.log('\n💬 Test 6: Sharing Notes Summary Card into conversation chat feed...');
    const shareRes = await axios.post(`${API_URL}/meetings/${meeting.id}/share`, {}, {
      headers: { 'Authorization': `Bearer ${tokenA}` }
    });

    if (shareRes.status === 200 && shareRes.data.success) {
      console.log('✅ Test 6 Passed: Summary card shared to chat feed successfully.');
      console.log('📌 Posted Message content preview:', shareRes.data.message.content.substring(0, 200) + '...');
    } else {
      console.error('❌ Test 6 failed:', shareRes.data);
      process.exit(1);
    }

    console.log('\n🎉 ALL PulseChat AI Meeting Notes Generator integration tests passed successfully! 100% OK.');

  } catch (error) {
    console.error('\n❌ Notes Integration testing failed with error:', error.message);
    if (error.response) {
      console.error('API response error detail:', error.response.data);
    }
    process.exit(1);
  } finally {
    if (conversation) {
      try {
        console.log('\n🧹 Cleaning up test database records...');
        // Cascade delete on conversation deletes associated call, meetings, transcripts, notes, and participants
        await prisma.conversation.delete({
          where: { id: conversation.id }
        });
        await prisma.user.deleteMany({
          where: {
            email: { in: ['notes_tester_a@pulsechat.com', 'notes_tester_b@pulsechat.com', 'notes_tester_c@pulsechat.com'] }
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
