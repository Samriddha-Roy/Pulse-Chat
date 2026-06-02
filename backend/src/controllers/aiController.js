import aiService from '../services/aiService.js';
import prisma from '../config/db.js';
import summaryQueueService from '../services/summaryQueueService.js';
import translationService from '../services/translationService.js';

/**
 * Controller to handle SSE AI streaming commands
 */
export const processAICommand = async (req, res) => {
  const { command, conversationId, targetLanguage, customPrompt, tone } = req.body;
  const userId = req.user.id;

  // Validate request parameters
  if (!command) {
    return res.status(400).json({ message: 'AI command is required' });
  }

  // Conversation-level access checks for contextual commands
  const contextCommands = ['/summarize', '/reply', '/notes', '/actionitems', '/translate'];
  let conversationMessages = [];

  if (contextCommands.includes(command) || conversationId) {
    if (!conversationId) {
      return res.status(400).json({ message: 'Conversation ID is required for context commands' });
    }

    // Verify conversation membership
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to access this conversation context' });
    }

    // Retrieve recent message history (strict isolation)
    conversationMessages = await prisma.message.findMany({
      where: { conversationId },
      include: {
        sender: {
          select: {
            username: true
          }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 30 // Get recent 30 messages for sufficient context
    });

    // reverse to chronological order
    conversationMessages.reverse();
  }

  // Initialize response headers for SSE
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });

  // Flush headers
  res.write('\n');

  let sseEnded = false;

  // Cleanup handler on client disconnect
  req.on('close', () => {
    sseEnded = true;
  });

  try {
    // 1. Quota & rate limiting check
    const quota = await aiService.checkDailyQuota(userId);

    // 2. Generate prompt
    const promptPayload = aiService.buildPrompt(command, conversationMessages, {
      targetLanguage,
      customPrompt,
      tone
    });

    const promptText = JSON.stringify(promptPayload);
    const inputTokens = aiService.estimateTokens(promptText);

    // 3. Real API Streaming pipeline
    await aiService.callAIStream(
      promptPayload,
      (chunk) => {
        if (!sseEnded) {
          res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        }
      },
      async (finalText) => {
        if (!sseEnded) {
          const outputTokens = aiService.estimateTokens(finalText);
          const totalTokens = inputTokens + outputTokens;

          // Log usage inside SQLite DB
          await aiService.logUsage(userId, command, totalTokens);

          // Cache conversation summary
          if (command === '/summarize') {
            await aiService.updateConversationContext(conversationId, finalText);
          }

          res.write(`data: ${JSON.stringify({ done: true, tokensUsed: totalTokens })}\n\n`);
          res.end();
        }
      },
      (error) => {
        console.error('SSE AI connection failure:', error);
        if (!sseEnded) {
          res.write(`data: ${JSON.stringify({ error: error.message || 'Stream processing failure' })}\n\n`);
          res.end();
        }
      }
    );
  } catch (error) {
    console.error('Error starting AI stream pipeline:', error.message);
    if (!sseEnded) {
      res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
      res.end();
    }
  }
};

/**
 * Controller to fetch daily AI usage progress bar metrics
 */
export const getAIUsageStats = async (req, res) => {
  const userId = req.user.id;
  try {
    const quota = await aiService.checkDailyQuota(userId);
    res.json(quota);
  } catch (error) {
    // If quota check fails by throwing quota exceeded, it's fine, return stats with 0 remaining
    if (error.message.includes('quota exceeded')) {
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      const totalUsedToday = await prisma.aIAssistantUsage.aggregate({
        where: {
          userId,
          createdAt: { gte: todayStart }
        },
        _sum: {
          tokensUsed: true
        }
      });

      const used = totalUsedToday._sum.tokensUsed || 0;
      return res.json({
        used,
        limit: aiService.dailyTokenLimit,
        remaining: 0,
        message: error.message
      });
    }
    
    console.error('Error fetching usage stats:', error.message);
    res.status(500).json({ message: 'Server error retrieving usage statistics' });
  }
};

/**
 * Controller to request AI summaries via background job workers or fetch cached versions
 */
export const requestSummary = async (req, res) => {
  const { conversationId, range } = req.body;
  const userId = req.user.id;

  if (!conversationId || !range) {
    return res.status(400).json({ message: 'Conversation ID and summary scope range are required' });
  }

  const validRanges = ['LAST_50', 'LAST_500', 'ALL', 'DAILY_DIGEST', 'WEEKLY_DIGEST'];
  if (!validRanges.includes(range)) {
    return res.status(400).json({ message: `Invalid scope range. Must be one of: ${validRanges.join(', ')}` });
  }

  try {
    // 1. Conversation-level Access Check
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to query summaries for this chat room' });
    }

    // 2. Concurrency check: is there an active job already in progress?
    const activeJob = await prisma.summaryJob.findFirst({
      where: {
        conversationId,
        range,
        status: { in: ['PENDING', 'PROCESSING'] }
      }
    });

    if (activeJob) {
      return res.status(202).json({ cached: false, inProgress: true, job: activeJob });
    }

    // 3. Cache Check: is there a cached summary already?
    const cachedSummary = await prisma.conversationSummary.findFirst({
      where: {
        conversationId,
        range
      },
      orderBy: { createdAt: 'desc' }
    });

    if (cachedSummary) {
      // Check if new messages have been sent since summary's creation
      const latestMessage = await prisma.message.findFirst({
        where: { conversationId },
        orderBy: { createdAt: 'desc' }
      });

      if (!latestMessage || latestMessage.createdAt < cachedSummary.createdAt) {
        // Cache is valid! Return instantly
        return res.status(200).json({ cached: true, inProgress: false, summary: cachedSummary });
      }
    }

    // 4. Cache is stale or missing: Enqueue background worker task
    const job = await summaryQueueService.enqueue(conversationId, userId, range);
    res.status(202).json({ cached: false, inProgress: true, job });

  } catch (error) {
    console.error('Request summary error:', error.message);
    res.status(500).json({ message: 'Server error spawning summary background task' });
  }
};

/**
 * Controller to fetch specific background job details
 */
export const getJobStatus = async (req, res) => {
  const { jobId } = req.params;
  const userId = req.user.id;

  try {
    const job = await prisma.summaryJob.findUnique({
      where: { id: jobId }
    });

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    // Verify requesting user is the owner
    if (job.userId !== userId) {
      return res.status(403).json({ message: 'Not authorized to query this job status' });
    }

    if (job.status === 'COMPLETED' && job.resultId) {
      const summary = await prisma.conversationSummary.findUnique({
        where: { id: job.resultId }
      });
      return res.json({ ...job, result: summary });
    }

    res.json(job);

  } catch (error) {
    console.error('Fetch job status error:', error.message);
    res.status(500).json({ message: 'Server error retrieving background job details' });
  }
};

/**
 * Controller to retrieve all cached summary history for the visual Sidebar tab
 */
export const getLatestSummaries = async (req, res) => {
  const { conversationId } = req.params;
  const userId = req.user.id;

  try {
    // Access validation
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to access summaries for this chat room' });
    }

    const summaries = await prisma.conversationSummary.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' }
    });

    res.json(summaries);

  } catch (error) {
    console.error('Fetch latest summaries error:', error.message);
    res.status(500).json({ message: 'Server error retrieving cached summaries list' });
  }
};

/**
 * Controller to fetch smart replies for a selected message
 */
export const getSmartReplies = async (req, res) => {
  const { messageId, conversationId, mode = 'casual' } = req.body;
  const userId = req.user.id;

  if (!messageId || !conversationId) {
    return res.status(400).json({ message: 'Message ID and Conversation ID are required' });
  }

  const validModes = ['professional', 'friendly', 'formal', 'casual', 'technical'];
  const targetMode = mode.toLowerCase();
  if (!validModes.includes(targetMode)) {
    return res.status(400).json({ message: `Invalid reply mode. Must be one of: ${validModes.join(', ')}` });
  }

  try {
    // 1. Conversation Access Check
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to query smart replies for this conversation' });
    }

    // 2. Validate Message belongs to the Conversation
    const message = await prisma.message.findUnique({
      where: { id: messageId }
    });

    if (!message || message.conversationId !== conversationId) {
      return res.status(404).json({ message: 'Message not found in this conversation context' });
    }

    // 3. Cache Check: Direct Cache Hit
    const cachedReply = await prisma.smartReplyCache.findUnique({
      where: {
        messageId_userId_mode: {
          messageId,
          userId,
          mode: targetMode
        }
      }
    });

    if (cachedReply) {
      try {
        const suggestions = JSON.parse(cachedReply.suggestions);
        return res.status(200).json({ cached: true, suggestions });
      } catch (e) {
        // Fallback to cache-miss if parsing corrupted cache data
      }
    }

    // 4. Cache Miss: Retrieve context and style metrics
    // Preceding 10 messages for conversation context
    const recentMessages = await prisma.message.findMany({
      where: {
        conversationId,
        createdAt: { lt: message.createdAt }
      },
      include: {
        sender: {
          select: { username: true }
        }
      },
      orderBy: { createdAt: 'desc' },
      take: 10
    });
    recentMessages.reverse(); // Chronological context

    // Preceding 5 messages sent by current user to match writing style
    const userStyleMessages = await prisma.message.findMany({
      where: {
        conversationId,
        senderId: userId,
        createdAt: { lt: message.createdAt }
      },
      orderBy: { createdAt: 'desc' },
      take: 5
    });

    // 5. Daily AI Quota Check
    const quota = await aiService.checkDailyQuota(userId);

    // 6. Invoke AI prompt generator
    const rawSuggestions = await aiService.generateSmartReplies(
      message.content || '[Media Attachment]',
      recentMessages,
      userStyleMessages,
      targetMode
    );

    let parsedSuggestions = [];
    try {
      parsedSuggestions = JSON.parse(rawSuggestions);
      if (!Array.isArray(parsedSuggestions)) {
        throw new Error('Suggestions output must be an array');
      }
    } catch (parseErr) {
      // Recovery fallback in case of structural JSON generation anomalies
      parsedSuggestions = [
        "Sounds good.",
        "I'll take care of it.",
        "Let's discuss tomorrow."
      ];
    }

    // Ensure array contains exactly 3 suggestions (slice or fill)
    while (parsedSuggestions.length < 3) {
      parsedSuggestions.push("Understood.");
    }
    parsedSuggestions = parsedSuggestions.slice(0, 3);

    // 7. Persist generated array to Database Cache
    await prisma.smartReplyCache.create({
      data: {
        messageId,
        userId,
        mode: targetMode,
        suggestions: JSON.stringify(parsedSuggestions)
      }
    });

    // 8. Log usage tokens
    const totalPromptChars = (message.content || '').length + JSON.stringify(parsedSuggestions).length;
    const estimatedTokens = Math.max(10, aiService.estimateTokens(totalPromptChars));
    await aiService.logUsage(userId, `/reply:${targetMode}`, estimatedTokens);

    res.status(200).json({ cached: false, suggestions: parsedSuggestions });

  } catch (error) {
    console.error('Fetch smart replies error:', error.message);
    
    // Return standard error response
    if (error.message.includes('quota exceeded')) {
      return res.status(429).json({ message: error.message });
    }
    res.status(500).json({ message: 'Server error generating quick reply suggestions' });
  }
};

/**
 * Controller to translate a single message with SQLite caching
 */
export const translateMessage = async (req, res) => {
  const { messageId, targetLanguage = 'English' } = req.body;
  const userId = req.user.id;

  if (!messageId) {
    return res.status(400).json({ message: 'Message ID is required' });
  }

  const langCode = targetLanguage.toLowerCase().trim();

  try {
    // 1. Fetch message details
    const message = await prisma.message.findUnique({
      where: { id: messageId }
    });

    if (!message) {
      return res.status(404).json({ message: 'Message not found' });
    }

    // 2. Access control check: user must be conversation participant
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId: message.conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to translate messages in this chat' });
    }

    if (!message.content || !message.content.trim()) {
      return res.status(400).json({ message: 'Target message has no text content to translate' });
    }

    // 3. Cache Check: Direct Cache Hit
    const cachedTranslation = await prisma.messageTranslation.findUnique({
      where: {
        messageId_languageCode: {
          messageId,
          languageCode: langCode
        }
      }
    });

    if (cachedTranslation) {
      return res.status(200).json({ cached: true, translatedText: cachedTranslation.translatedText });
    }

    // 4. Quota check
    const quota = await aiService.checkDailyQuota(userId);

    // 5. Invoke translation service
    const translatedText = await translationService.translateText(message.content, targetLanguage);

    if (!translatedText) {
      throw new Error('AI Translation returned empty string');
    }

    // 6. Persist to cache
    await prisma.messageTranslation.create({
      data: {
        messageId,
        languageCode: langCode,
        translatedText
      }
    });

    // 7. Log token usage
    const estimatedTokens = Math.max(10, aiService.estimateTokens(message.content + translatedText));
    await aiService.logUsage(userId, `/translate:${langCode}`, estimatedTokens);

    res.status(200).json({ cached: false, translatedText });

  } catch (error) {
    console.error('Single message translation error:', error.message);
    if (error.message.includes('quota exceeded')) {
      return res.status(429).json({ message: error.message });
    }
    res.status(500).json({ message: 'Server error translating message text' });
  }
};

/**
 * Controller to translate an entire conversation in optimized batch queries
 */
export const translateConversationBatch = async (req, res) => {
  const { conversationId, targetLanguage = 'English' } = req.body;
  const userId = req.user.id;

  if (!conversationId) {
    return res.status(400).json({ message: 'Conversation ID is required' });
  }

  const langCode = targetLanguage.toLowerCase().trim();

  try {
    // 1. Access Control Check
    const participant = await prisma.participant.findFirst({
      where: {
        userId,
        conversationId
      }
    });

    if (!participant) {
      return res.status(403).json({ message: 'Not authorized to access translations for this chat' });
    }

    // 2. Fetch recent 30 messages containing text content
    const messages = await prisma.message.findMany({
      where: {
        conversationId,
        content: { not: null, notIn: [''] }
      },
      orderBy: { createdAt: 'desc' },
      take: 30
    });

    if (messages.length === 0) {
      return res.status(200).json({ cachedCount: 0, translatedCount: 0, translations: {} });
    }

    const messageIds = messages.map(m => m.id);

    // 3. Query already cached translations for these messages
    const cachedTranslations = await prisma.messageTranslation.findMany({
      where: {
        messageId: { in: messageIds },
        languageCode: langCode
      }
    });

    const translationsMap = {};
    cachedTranslations.forEach(t => {
      translationsMap[t.messageId] = t.translatedText;
    });

    // 4. Identify uncached messages
    const uncachedMessages = messages.filter(m => !translationsMap[m.id]);

    let newTranslatedCount = 0;

    if (uncachedMessages.length > 0) {
      // Quota check
      await aiService.checkDailyQuota(userId);

      // Invoke optimized batch translation service
      const translatedItems = await translationService.translateBatch(
        uncachedMessages.map(m => ({ id: m.id, content: m.content })),
        targetLanguage
      );

      // Filter translations to match the uncached IDs cleanly and ignore anomalies
      const translationsToSave = [];
      let totalTokens = 0;

      translatedItems.forEach(item => {
        const originalMessage = uncachedMessages.find(m => m.id === item.id);
        if (originalMessage && item.content) {
          translationsMap[item.id] = item.content;
          translationsToSave.push({
            messageId: item.id,
            languageCode: langCode,
            translatedText: item.content
          });
          totalTokens += aiService.estimateTokens((originalMessage.content || '') + item.content);
        }
      });

      // 5. Persist all batch translations safely on SQLite using upsert
      if (translationsToSave.length > 0) {
        await Promise.all(
          translationsToSave.map(item =>
            prisma.messageTranslation.upsert({
              where: {
                messageId_languageCode: {
                  messageId: item.messageId,
                  languageCode: item.languageCode
                }
              },
              update: {
                translatedText: item.translatedText
              },
              create: {
                messageId: item.messageId,
                languageCode: item.languageCode,
                translatedText: item.translatedText
              }
            })
          )
        );
        newTranslatedCount = translationsToSave.length;

        // Log batch usage stats
        await aiService.logUsage(userId, `/translate-batch:${langCode}`, Math.max(20, totalTokens));
      }
    }

    res.status(200).json({
      cachedCount: cachedTranslations.length,
      translatedCount: newTranslatedCount,
      translations: translationsMap
    });

  } catch (error) {
    console.error('Batch conversation translation error:', error.message);
    if (error.message.includes('quota exceeded')) {
      return res.status(429).json({ message: error.message });
    }
    res.status(500).json({ message: 'Server error batch-translating conversation history' });
  }
};



