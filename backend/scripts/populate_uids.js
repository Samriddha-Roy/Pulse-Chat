import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function populateUIDs() {
  console.log('🤖 Starting UID population script...');
  
  // 1. Fetch all users
  const users = await prisma.user.findMany();
  console.log(`👤 Found ${users.length} user records in total.`);

  let updatedCount = 0;

  for (const user of users) {
    if (!user.customId) {
      let isUnique = false;
      let generatedId = '';
      
      while (!isUnique) {
        const randomNum = Math.floor(100000 + Math.random() * 900000);
        generatedId = `UID-${randomNum}`;

        // Check if collision exists in database
        const duplicate = await prisma.user.findUnique({
          where: { customId: generatedId }
        });

        if (!duplicate) {
          isUnique = true;
        }
      }

      // Update user record
      await prisma.user.update({
        where: { id: user.id },
        data: { customId: generatedId }
      });

      console.log(`✅ Assigned ${generatedId} to user: ${user.username}`);
      updatedCount++;
    } else {
      console.log(`ℹ️ User ${user.username} already has custom ID: ${user.customId}`);
    }
  }

  console.log(`🎉 Done! Assigned UIDs to ${updatedCount} users.`);
}

populateUIDs()
  .catch((e) => {
    console.error('❌ Populate script failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
