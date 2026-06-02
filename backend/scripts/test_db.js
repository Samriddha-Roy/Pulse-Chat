import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

// Load environment variables
dotenv.config();

const prisma = new PrismaClient();

async function testDatabaseConnection() {
  console.log('================================================');
  console.log('🔌 DATABASE CONNECTION TEST');
  console.log('================================================');
  
  const dbUrl = process.env.DATABASE_URL;
  console.log(`🔗 Target URL: ${dbUrl ? dbUrl : '❌ DATABASE_URL is not set in environment!'}`);
  
  if (!dbUrl) {
    console.error('❌ Error: Set the DATABASE_URL in your .env file.');
    process.exit(1);
  }

  try {
    console.log('⏳ Connecting to the database and executing test query...');
    
    // We try to count the users in the database.
    // This validates that both the connection works and the tables/schema exist.
    const userCount = await prisma.user.count();
    
    console.log('\n✅ CONNECTION SUCCESSFUL!');
    console.log(`📊 User count in database: ${userCount}`);
    console.log('================================================');
  } catch (error) {
    console.log('\n❌ CONNECTION FAILED!');
    console.error('------------------------------------------------');
    console.error(error.message || error);
    console.error('------------------------------------------------');
    console.log('💡 Troubleshoot Tips:');
    if (dbUrl.startsWith('file:')) {
      console.log('   - Verify that the local SQLite database file path is correct.');
      console.log('   - Check if you have run "npx prisma db push" or migrations.');
    } else {
      console.log('   - Verify that your database server is running.');
      console.log('   - Check your network connectivity and firewall rules.');
      console.log('   - Ensure your username, password, and database name are correct.');
    }
    console.log('================================================');
    process.exit(1);
  } finally {
    await prisma.$disconnect();
    console.log('🔌 Prisma client disconnected.');
  }
}

testDatabaseConnection();
