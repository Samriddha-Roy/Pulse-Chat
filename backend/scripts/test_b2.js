import { S3Client, PutObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import dotenv from 'dotenv';

dotenv.config();

console.log('========================================================');
console.log(`🔍 Starting Backblaze B2 Connection Diagnostics`);
console.log('========================================================');

const {
  S3_ENDPOINT,
  S3_ACCESS_KEY_ID,
  S3_SECRET_ACCESS_KEY,
  S3_BUCKET_NAME,
  S3_REGION,
  S3_PUBLIC_URL
} = process.env;

// Validate environment setup
if (!S3_ENDPOINT || !S3_ACCESS_KEY_ID || !S3_SECRET_ACCESS_KEY || !S3_BUCKET_NAME) {
  console.error('❌ Error: S3 variables are not fully configured in your backend/.env file!');
  console.log('Please ensure the following variables are defined:');
  console.log(` - S3_ENDPOINT: ${S3_ENDPOINT ? '✅' : '❌'}`);
  console.log(` - S3_ACCESS_KEY_ID: ${S3_ACCESS_KEY_ID ? '✅' : '❌'}`);
  console.log(` - S3_SECRET_ACCESS_KEY: ${S3_SECRET_ACCESS_KEY ? '✅' : '❌'}`);
  console.log(` - S3_BUCKET_NAME: ${S3_BUCKET_NAME ? '✅' : '❌'}`);
  process.exit(1);
}

console.log(`📝 Target Bucket: ${S3_BUCKET_NAME}`);
console.log(`🌐 S3 Endpoint:  ${S3_ENDPOINT}`);
console.log(`📍 Region:       ${S3_REGION || 'auto'}`);
console.log(`🔗 Public Prefix: ${S3_PUBLIC_URL || '(Default S3 path-style URL)'}`);
console.log('--------------------------------------------------------');

// Initialize client
const s3Client = new S3Client({
  region: S3_REGION || 'auto',
  endpoint: S3_ENDPOINT,
  credentials: {
    accessKeyId: S3_ACCESS_KEY_ID,
    secretAccessKey: S3_SECRET_ACCESS_KEY,
  },
});

const testFileKey = `test_diagnostics_${Date.now()}.txt`;
const testContent = `Hello! This is a secure verification file uploaded by the chat application diagnostic script at ${new Date().toISOString()}.`;

const runDiagnostics = async () => {
  try {
    console.log('⏳ 1/3: Attempting to upload mock text file to bucket...');
    
    const putCommand = new PutObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: testFileKey,
      Body: testContent,
      ContentType: 'text/plain',
    });

    await s3Client.send(putCommand);
    console.log('✅ 1/3: Mock file uploaded successfully!');

    console.log('--------------------------------------------------------');
    
    // Resolve public URL
    let publicUrl = '';
    if (S3_PUBLIC_URL) {
      const publicBaseUrl = S3_PUBLIC_URL.replace(/\/$/, '');
      publicUrl = `${publicBaseUrl}/${testFileKey}`;
    } else {
      const cleanEndpoint = S3_ENDPOINT.replace(/^https?:\/\//, '');
      publicUrl = `https://${S3_BUCKET_NAME}.${cleanEndpoint}/${testFileKey}`;
    }

    console.log(`⏳ 2/3: Generating public access path:`);
    console.log(`👉 File URL: ${publicUrl}`);
    console.log('✅ 2/3: Public URL resolved.');

    console.log('--------------------------------------------------------');

    console.log('⏳ 3/3: Cleaning up: deleting test file from B2...');
    const deleteCommand = new DeleteObjectCommand({
      Bucket: S3_BUCKET_NAME,
      Key: testFileKey,
    });

    await s3Client.send(deleteCommand);
    console.log('✅ 3/3: Test file deleted successfully from Backblaze B2!');

    console.log('\n========================================================');
    console.log('🎉 CONNECTION TEST PASSED! Backblaze B2 is working perfectly! 🎉');
    console.log('Your backend storage credentials are fully validated and active.');
    console.log('========================================================\n');
    process.exit(0);

  } catch (error) {
    console.error('\n❌ DIAGNOSTICS FAILURE: Could not connect to Backblaze B2!');
    console.error('Error Details:', error.message);
    console.log('\n🔍 Troubleshooting Tips:');
    console.log(' 1. Check if S3_ENDPOINT is prepended with "https://".');
    console.log(' 2. Verify that the bucket name ("' + S3_BUCKET_NAME + '") exists and has Public read access.');
    console.log(' 3. Ensure your App KeyID and ApplicationKey are perfectly correct.');
    console.log(' 4. Make sure your B2 bucket is set to standard S3 compatible mode.');
    console.log('========================================================\n');
    process.exit(1);
  }
};

runDiagnostics();
