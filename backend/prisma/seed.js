import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Starting database seeding...');

  // 1. Clean up existing records (avoids duplicate constraints on seed reruns)
  await prisma.message.deleteMany();
  await prisma.participant.deleteMany();
  await prisma.conversation.deleteMany();
  await prisma.user.deleteMany();
  console.log('🗑️ Cleaned up old database entries.');

  // 2. Hash default mock password
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash('password123', salt);

  // 3. Create mock users
  const alex = await prisma.user.create({
    data: {
      username: 'alex',
      email: 'alex@example.com',
      password: hashedPassword,
      avatarUrl: 'https://api.dicebear.com/7.x/bottts/svg?seed=alex',
      statusMessage: 'Hey! Chatting on PulseChat.',
      customId: 'UID-111111',
    },
  });

  const sarah = await prisma.user.create({
    data: {
      username: 'sarah',
      email: 'sarah@example.com',
      password: hashedPassword,
      avatarUrl: 'https://api.dicebear.com/7.x/bottts/svg?seed=sarah',
      statusMessage: 'Coding is life. 💻',
      customId: 'UID-222222',
    },
  });

  const jake = await prisma.user.create({
    data: {
      username: 'jake',
      email: 'jake@example.com',
      password: hashedPassword,
      avatarUrl: 'https://api.dicebear.com/7.x/bottts/svg?seed=jake',
      statusMessage: 'Busy or sleeping. 😴',
      customId: 'UID-333333',
    },
  });

  console.log('👤 Created seed users: alex, sarah, jake (Password: password123)');

  // 4. Create an initial 1-to-1 conversation between alex and sarah
  const directChat = await prisma.conversation.create({
    data: {
      isGroup: false,
      participants: {
        create: [
          { userId: alex.id },
          { userId: sarah.id },
        ],
      },
    },
  });

  // Add initial messages
  await prisma.message.create({
    data: {
      conversationId: directChat.id,
      senderId: sarah.id,
      content: 'Hey Alex! Did you manage to set up the Socket.IO cluster backend?',
    },
  });

  await prisma.message.create({
    data: {
      conversationId: directChat.id,
      senderId: alex.id,
      content: 'Yes! It handles 3000 concurrent user sessions easily using the custom diagnostic simulator.',
    },
  });

  // 5. Create a group conversation including all three users
  const groupChat = await prisma.conversation.create({
    data: {
      name: 'Engineering Team',
      isGroup: true,
      avatarUrl: 'https://api.dicebear.com/7.x/identicon/svg?seed=EngineeringTeam',
      participants: {
        create: [
          { userId: alex.id },
          { userId: sarah.id },
          { userId: jake.id },
        ],
      },
    },
  });

  // Add a group starter message
  await prisma.message.create({
    data: {
      conversationId: groupChat.id,
      senderId: jake.id,
      content: 'Welcome everyone to the PulseChat workspace! 🚀',
    },
  });

  console.log('💬 Initialized direct and group conversation entries.');
  console.log('✅ Seeding completed successfully!');
}

main()
  .catch((e) => {
    console.error('❌ Seeding failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
