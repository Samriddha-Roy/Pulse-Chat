import prisma from '../config/db.js';
import { getIO } from '../config/socket.js';
import aiService from './aiService.js';

class SummaryQueueService {
  constructor() {
    this.isProcessing = false;
  }

  /**
   * Enqueue a new summary job and kick off background worker
   */
  async enqueue(conversationId, userId, range) {
    const job = await prisma.summaryJob.create({
      data: {
        conversationId,
        userId,
        range,
        status: 'PENDING'
      }
    });

    // Start background processing loop asynchronously
    this.processNextJob();

    return job;
  }

  /**
   * Worker queue loop runner
   */
  async processNextJob() {
    if (this.isProcessing) return;
    this.isProcessing = true;

    try {
      // 1. Fetch next PENDING job in chronological order
      const job = await prisma.summaryJob.findFirst({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' }
      });

      if (!job) {
        this.isProcessing = false;
        return;
      }

      // 2. Lock job into PROCESSING state
      await prisma.summaryJob.update({
        where: { id: job.id },
        data: { status: 'PROCESSING', updatedAt: new Date() }
      });

      const io = getIO();
      if (io) {
        io.to(`user_${job.userId}`).emit('summary_job_status', {
          jobId: job.id,
          status: 'PROCESSING'
        });
      }

      console.log(`🤖 Summary Worker: Processing job ${job.id} (Range: ${job.range}) for user ${job.userId}`);

      try {
        // 3. Gather messages based on requested range
        let take = 50;
        let whereClause = { conversationId: job.conversationId };

        if (job.range === 'LAST_50') {
          take = 50;
        } else if (job.range === 'LAST_500') {
          take = 500;
        } else if (job.range === 'ALL') {
          take = 999999;
        } else if (job.range === 'DAILY_DIGEST') {
          take = 999999;
          whereClause.createdAt = {
            gte: new Date(Date.now() - 24 * 60 * 60 * 1000)
          };
        } else if (job.range === 'WEEKLY_DIGEST') {
          take = 999999;
          whereClause.createdAt = {
            gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)
          };
        }

        const messages = await prisma.message.findMany({
          where: whereClause,
          include: {
            sender: {
              select: { username: true }
            }
          },
          orderBy: { createdAt: 'desc' },
          take
        });

        // Chronological order for prompts
        messages.reverse();

        // 4. Request Structured Summary from AI Service
        const summaryTextPayload = await aiService.generateConversationSummaryText(job.range, messages);

        // 5. Parse markdown blocks into discrete columns
        const parsed = this.parseStructuredSummary(summaryTextPayload);

        // 6. Save cached ConversationSummary
        const summary = await prisma.conversationSummary.create({
          data: {
            conversationId: job.conversationId,
            range: job.range,
            summaryText: parsed.summaryText,
            keyTopics: parsed.keyTopics,
            decisions: parsed.decisions,
            actionItems: parsed.actionItems,
            openQuestions: parsed.openQuestions
          }
        });

        // 7. Complete job
        await prisma.summaryJob.update({
          where: { id: job.id },
          data: {
            status: 'COMPLETED',
            resultId: summary.id,
            updatedAt: new Date()
          }
        });

        if (io) {
          io.to(`user_${job.userId}`).emit('summary_completed', {
            jobId: job.id,
            summaryId: summary.id,
            conversationId: job.conversationId,
            range: job.range
          });
        }

        console.log(`✅ Summary Worker: Completed job ${job.id}. Saved summary ${summary.id}.`);

      } catch (execErr) {
        console.error(`❌ Summary Worker: Job execution error on ${job.id}:`, execErr.message);

        await prisma.summaryJob.update({
          where: { id: job.id },
          data: {
            status: 'FAILED',
            error: execErr.message || 'AI generation failed',
            updatedAt: new Date()
          }
        });

        // Detect rate-limit errors and surface a user-friendly message
        const isRateLimit = execErr.status === 429 || execErr.message?.includes('rate limit');
        const userFacingError = isRateLimit
          ? 'The AI service is temporarily rate limited. Please wait 30–60 seconds and try again.'
          : execErr.message || 'Summary generation processing failed.';

        if (io) {
          io.to(`user_${job.userId}`).emit('summary_failed', {
            jobId: job.id,
            error: userFacingError
          });
        }
      }

    } catch (err) {
      console.error('❌ Summary Worker: Queue loop failure:', err.message);
    } finally {
      this.isProcessing = false;
      // Recursively fetch next job asynchronously
      setTimeout(() => this.processNextJob(), 100);
    }
  }

  /**
   * Helper parser to split AI output markdown into separate categories
   */
  parseStructuredSummary(rawText) {
    const defaultVal = {
      summaryText: '',
      keyTopics: 'No topics identified.',
      decisions: 'No decisions identified.',
      actionItems: 'No action items identified.',
      openQuestions: 'No unresolved questions identified.'
    };

    if (!rawText) return defaultVal;

    // Helper regex parser to extract text between headings
    // e.g. # Summary or ### Summary
    const extractSection = (headingRegex, nextHeadingRegex) => {
      const match = rawText.match(headingRegex);
      if (!match) return '';

      const startIndex = match.index + match[0].length;
      let endIndex = rawText.length;

      const nextMatch = rawText.substring(startIndex).match(nextHeadingRegex);
      if (nextMatch) {
        endIndex = startIndex + nextMatch.index;
      }

      return rawText.substring(startIndex, endIndex).trim();
    };

    // Standard heading match patterns (flexible for #, ##, or ###)
    const summaryText = extractSection(/#+\s+Summary/i, /#+\s+(Key Topics|Decisions Made|Action Items|Open Questions)/i);
    const keyTopics = extractSection(/#+\s+Key Topics/i, /#+\s+(Summary|Decisions Made|Action Items|Open Questions)/i);
    const decisions = extractSection(/#+\s+Decisions Made/i, /#+\s+(Summary|Key Topics|Action Items|Open Questions)/i);
    const actionItems = extractSection(/#+\s+Action Items/i, /#+\s+(Summary|Key Topics|Decisions Made|Open Questions)/i);
    const openQuestions = extractSection(/#+\s+Open Questions/i, /#+\s+(Summary|Key Topics|Decisions Made|Action Items)/i);

    return {
      summaryText: summaryText || rawText, // If parsing fails to find sections, save rawText as summaryText fallback
      keyTopics: keyTopics || defaultVal.keyTopics,
      decisions: decisions || defaultVal.decisions,
      actionItems: actionItems || defaultVal.actionItems,
      openQuestions: openQuestions || defaultVal.openQuestions
    };
  }
}

export default new SummaryQueueService();
