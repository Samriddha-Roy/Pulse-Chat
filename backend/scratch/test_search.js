import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function testSearch() {
  const query = 'UID-222222';
  console.log(`🔍 Testing search with query: "${query}"`);
  
  try {
    const users = await prisma.user.findMany({
      where: {
        OR: [
          { username: { contains: query } },
          { email: { contains: query } },
          { customId: { contains: query } },
        ],
      },
    });
    
    console.log(`✅ Search query succeeded! Found ${users.length} user(s).`);
    users.forEach(u => console.log(`- ${u.username} (customId: ${u.customId})`));
  } catch (err) {
    console.error('❌ Search query failed with error:', err.message);
  }
}

testSearch()
  .finally(() => prisma.$disconnect());
