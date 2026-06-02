import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import multer from 'multer';

// 1. Check if S3 is configured in environment variables
const isS3Configured = () => {
  return !!(
    process.env.S3_ENDPOINT &&
    process.env.S3_ACCESS_KEY_ID &&
    process.env.S3_SECRET_ACCESS_KEY &&
    process.env.S3_BUCKET_NAME
  );
};

// 2. Initialize S3 Client (if configured)
let s3Client = null;
if (isS3Configured()) {
  s3Client = new S3Client({
    region: process.env.S3_REGION || 'auto',
    endpoint: process.env.S3_ENDPOINT,
    credentials: {
      accessKeyId: process.env.S3_ACCESS_KEY_ID,
      secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    },
  });
  console.log('📦 S3-Compatible Upload Service: Initialized');
} else {
  console.warn('⚠️  S3 cloud storage is not configured. Falling back to local static disk uploads.');
}

// 3. Local Upload Fallback Storage Configuration
const localUploadsDir = path.join(process.cwd(), 'public/uploads');

// Ensure directory exists
if (!fs.existsSync(localUploadsDir)) {
  fs.mkdirSync(localUploadsDir, { recursive: true });
}

const localStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, localUploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = crypto.randomUUID();
    const extension = path.extname(file.originalname);
    cb(null, `${uniqueSuffix}${extension}`);
  },
});

// Safe MIME type to file extension mapping to prevent spoofing
const MIME_EXTENSION_MAP = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'image/svg+xml': ['.svg'],
  'video/mp4': ['.mp4'],
  'video/webm': ['.webm'],
  'video/ogg': ['.ogg'],
  'video/quicktime': ['.mov', '.qt'],
  'audio/mpeg': ['.mp3', '.mpeg'],
  'audio/wav': ['.wav'],
  'audio/ogg': ['.ogg', '.oga'],
  'audio/aac': ['.aac'],
  'application/pdf': ['.pdf'],
  'application/zip': ['.zip'],
  'application/x-zip-compressed': ['.zip'],
  'application/msword': ['.doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
  'application/vnd.ms-excel': ['.xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
  'text/plain': ['.txt'],
  'application/rtf': ['.rtf'],
};

/**
 * Asserts that a file name and type are secure, clean, and match each other.
 */
export const verifyFileIntegrity = (fileName, fileMimeType) => {
  if (!fileName || !fileMimeType) {
    throw new Error('File name and type are required for validation.');
  }

  const cleanName = fileName.toLowerCase();
  const ext = path.extname(cleanName);

  // 1. Block dangerous/multiple extension masquerading (e.g. payload.png.exe)
  const dotCount = (cleanName.match(/\./g) || []).length;
  const dangerousExts = ['exe', 'js', 'vbs', 'bat', 'cmd', 'sh', 'html', 'htm', 'php', 'pl', 'py', 'jar', 'msi', 'scr'];
  
  if (dotCount > 1) {
    const parts = cleanName.split('.');
    const containsDangerous = parts.slice(1).some(part => dangerousExts.includes(part));
    if (containsDangerous) {
      throw new Error('Security Alert: Double extension or masquerading file block triggered.');
    }
  }

  // Also block direct upload of dangerous extension even if single
  const directExt = ext.replace('.', '');
  if (dangerousExts.includes(directExt)) {
    throw new Error('Security Alert: Dangerous file extension type blocked.');
  }

  // 2. Validate MIME type
  const allowedExtensions = MIME_EXTENSION_MAP[fileMimeType];
  if (!allowedExtensions) {
    throw new Error(`File MIME type ${fileMimeType} is not supported.`);
  }

  // 3. Confirm extension matches MIME type strictly
  if (!allowedExtensions.includes(ext)) {
    throw new Error(`MIME type spoofing detected: ${fileMimeType} does not match extension ${ext}.`);
  }
};

// File validation rules for Multer
const fileFilter = (req, file, cb) => {
  try {
    verifyFileIntegrity(file.originalname, file.mimetype);
    cb(null, true);
  } catch (err) {
    cb(err, false);
  }
};

export const localUploader = multer({
  storage: localStorage,
  fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
});

// Helper to validate files before presigning
export const validateFileMetadata = (fileName, fileType, fileSize) => {
  const maxLimit = 50 * 1024 * 1024; // 50MB
  if (fileSize > maxLimit) {
    throw new Error('File exceeds maximum size limit of 50MB.');
  }

  verifyFileIntegrity(fileName, fileType);
};

/**
 * Generate a Presigned PUT URL for direct uploading to S3
 * @param {string} fileName - Original name of the file
 * @param {string} fileType - MIME type of the file
 * @param {string} baseUrl - Root hostname of the backend server to build the proxy URL
 * @returns {Promise<object>} The presigned upload URL and the public file URL
 */
export const getPresignedUploadUrl = async (fileName, fileType, baseUrl = '') => {
  if (!isS3Configured()) {
    throw new Error('S3 cloud storage is not configured on the server.');
  }

  const bucketName = process.env.S3_BUCKET_NAME;
  const fileKey = `${crypto.randomUUID()}${path.extname(fileName)}`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    ContentType: fileType,
  });

  // URL valid for 15 minutes (900 seconds)
  const presignedUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });

  // Since the bucket is private, point users to our local secure file proxy route
  const fileUrl = `${baseUrl.replace(/\/$/, '')}/api/upload/file/${fileKey}`;

  return {
    uploadUrl: presignedUrl,
    fileUrl,
    fileKey,
  };
};

/**
 * Fetch a secure file stream from Backblaze B2/S3
 * @param {string} fileKey - Key of the file in the bucket
 * @returns {Promise<object>} S3 object containing Body stream and metadata
 */
export const getFileStream = async (fileKey) => {
  if (!isS3Configured()) {
    throw new Error('S3 cloud storage is not configured on the server.');
  }

  const command = new GetObjectCommand({
    Bucket: process.env.S3_BUCKET_NAME,
    Key: fileKey,
  });

  return await s3Client.send(command);
};

// Cloud Storage Memory Engine Configuration
const memoryStorage = multer.memoryStorage();

export const cloudMemoryUploader = multer({
  storage: memoryStorage,
  fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024, // 50MB
  },
});

/**
 * Upload a raw file buffer directly to Backblaze B2 from the server
 * @param {Buffer} buffer - File data buffer
 * @param {string} fileName - Original file name
 * @param {string} mimeType - File MIME type
 * @returns {Promise<object>} The uploaded file key
 */
export const uploadFileBuffer = async (buffer, fileName, mimeType) => {
  if (!isS3Configured()) {
    throw new Error('S3 cloud storage is not configured on the server.');
  }

  const bucketName = process.env.S3_BUCKET_NAME;
  const fileKey = `${crypto.randomUUID()}${path.extname(fileName)}`;

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: fileKey,
    Body: buffer,
    ContentType: mimeType,
  });

  await s3Client.send(command);

  return {
    fileKey,
  };
};

export { isS3Configured };
