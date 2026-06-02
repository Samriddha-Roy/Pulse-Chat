import express from 'express';
import { protect } from '../middlewares/authMiddleware.js';
import { 
  getPresignedUploadUrl, 
  localUploader, 
  cloudMemoryUploader,
  uploadFileBuffer,
  validateFileMetadata, 
  isS3Configured,
  getFileStream
} from '../services/uploadService.js';

const router = express.Router();

/**
 * @route   POST /api/upload/presign
 * @desc    Get secure presigned S3 upload URL or fallback instructions
 * @access  Private
 */
router.post('/presign', protect, async (req, res) => {
  const { fileName, fileType, fileSize } = req.body;

  if (!fileName || !fileType) {
    return res.status(400).json({ message: 'File name and type are required' });
  }

  try {
    // Validate file size and MIME type compatibility
    validateFileMetadata(fileName, fileType, fileSize);

    // If S3 is fully configured, return a secure direct presigned URL
    if (isS3Configured()) {
      const host = req.get('host');
      const protocol = req.protocol;
      const baseUrl = `${protocol}://${host}`;

      const data = await getPresignedUploadUrl(fileName, fileType, baseUrl);
      return res.status(200).json({
        uploadMethod: 's3',
        uploadUrl: data.uploadUrl,
        fileUrl: data.fileUrl,
        fileKey: data.fileKey,
      });
    }

    // Otherwise, return local fallback instructions
    return res.status(200).json({
      uploadMethod: 'local',
      uploadUrl: '/api/upload/local',
    });
  } catch (err) {
    console.error('Presign endpoint failure:', err.message);
    return res.status(400).json({ message: err.message || 'Server error during presign URL generation' });
  }
});

/**
 * @route   POST /api/upload/local
 * @desc    Upload file to local server storage as a fallback when R2 is not active
 * @access  Private
 */
router.post('/local', protect, (req, res) => {
  localUploader.single('file')(req, res, (err) => {
    if (err) {
      console.error('Local file upload failed:', err.message);
      return res.status(400).json({ message: err.message || 'Local multipart upload failed' });
    }

    if (!req.file) {
      return res.status(400).json({ message: 'No file was provided' });
    }

    // Resolve static public serving URL based on current server host
    const host = req.get('host');
    const protocol = req.protocol;
    const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

    return res.status(200).json({
      uploadMethod: 'local',
      fileUrl,
      fileKey: req.file.filename,
    });
  });
});

/**
 * @route   GET /api/upload/file/:fileKey
 * @desc    Securely serve files from private S3 bucket by proxying requests
 * @access  Public (Secured by unguessable cryptographically secure UUID key)
 */
router.get('/file/:fileKey', async (req, res) => {
  const { fileKey } = req.params;

  try {
    const s3Response = await getFileStream(fileKey);

    // Set headers
    res.setHeader('Content-Type', s3Response.ContentType || 'application/octet-stream');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'); // Cache for 1 year

    // Stream S3 response body directly to the HTTP response
    s3Response.Body.pipe(res);
  } catch (err) {
    console.error(`Failed to proxy file ${fileKey}:`, err.message);
    if (err.name === 'NoSuchKey' || err.$metadata?.httpStatusCode === 404) {
      return res.status(404).json({ message: 'File not found' });
    }
    return res.status(500).json({ message: 'Server error retrieving file' });
  }
});

/**
 * @route   POST /api/upload
 * @desc    Unified upload endpoint (Uploads to Cloud S3 if active, falls back to local storage if not)
 * @access  Private
 */
router.post('/', protect, (req, res) => {
  if (isS3Configured()) {
    cloudMemoryUploader.single('file')(req, res, async (err) => {
      if (err) {
        console.error('Cloud memory upload failed:', err.message);
        return res.status(400).json({ message: err.message || 'Cloud upload failed' });
      }

      if (!req.file) {
        return res.status(400).json({ message: 'No file was provided' });
      }

      try {
        const result = await uploadFileBuffer(req.file.buffer, req.file.originalname, req.file.mimetype);
        
        // Return secure proxy URL
        const host = req.get('host');
        const protocol = req.protocol;
        const fileUrl = `${protocol}://${host}/api/upload/file/${result.fileKey}`;

        return res.status(200).json({
          uploadMethod: 's3',
          fileUrl,
          fileKey: result.fileKey,
        });
      } catch (uploadErr) {
        console.error('Server-side B2 upload failed:', uploadErr.message);
        return res.status(500).json({ message: uploadErr.message || 'Server cloud upload failure' });
      }
    });
  } else {
    localUploader.single('file')(req, res, (err) => {
      if (err) {
        console.error('Local file upload failed:', err.message);
        return res.status(400).json({ message: err.message || 'Local upload failed' });
      }

      if (!req.file) {
        return res.status(400).json({ message: 'No file was provided' });
      }

      const host = req.get('host');
      const protocol = req.protocol;
      const fileUrl = `${protocol}://${host}/uploads/${req.file.filename}`;

      return res.status(200).json({
        uploadMethod: 'local',
        fileUrl,
        fileKey: req.file.filename,
      });
    });
  }
});

export default router;
