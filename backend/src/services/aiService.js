import { axiosWithRetry } from '../utils/httpClient.js';
import prisma from '../config/db.js';

class AIService {
  constructor() {
    this.provider = process.env.AI_PROVIDER || 'openrouter';
    this.apiKey = process.env.AI_API_KEY;
    this.baseUrl = process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1';
    this.model = process.env.AI_MODEL || 'gpt-4o-mini';
    this.dailyTokenLimit = parseInt(process.env.AI_DAILY_TOKEN_LIMIT) || 50000;
  }

  /**
   * Generate contextual prompts for each of the six command palette actions
   */
  buildPrompt(command, messages = [], options = {}) {
    const chatHistoryText = messages
      .map(m => `${m.sender.username}: ${m.content || '[Attachment]'}`)
      .join('\n');

    switch (command) {
      case '/summarize':
        return [
          {
            role: 'system',
            content: 'You are the PulseChat AI assistant. Succinctly summarize the recent chat conversation history. Focus on the core topics discussed, decisions made, and the general mood. Keep it under 150 words. Format with clean markdown.'
          },
          {
            role: 'user',
            content: `Here is the recent chat log:\n\n${chatHistoryText || 'No previous messages.'}`
          }
        ];

      case '/reply':
        return [
          {
            role: 'system',
            content: 'You are the PulseChat AI assistant. Analyze the recent conversation history and suggest exactly 3 short, helpful, context-aware reply options that the user could choose to send next. Respond ONLY with a valid JSON array of strings containing the 3 options, e.g. ["Option 1", "Option 2", "Option 3"]. Do not write any other text or markdown wrappers.'
          },
          {
            role: 'user',
            content: `Here is the recent chat log:\n\n${chatHistoryText || 'No previous messages.'}`
          }
        ];

      case '/translate':
        const targetLang = options.targetLanguage || 'English';
        const lastMsgText = options.customPrompt || (messages.length > 0 ? messages[messages.length - 1].content : '');
        return [
          {
            role: 'system',
            content: `You are the PulseChat Translation engine. Translate the provided user text strictly into ${targetLang}. Return ONLY the direct translation. Do not include quotes, explanations, intro words, or markdown.`
          },
          {
            role: 'user',
            content: lastMsgText || 'Hello!'
          }
        ];

      case '/notes':
        return [
          {
            role: 'system',
            content: 'You are the PulseChat AI scribe. Create comprehensive, beautifully structured discussion and meeting notes from the provided chat history. Include section headers for: 📌 Key Topics, 💡 Decisions Made, ⚡ Brainstormed Ideas, and 📅 Next Milestones. Format in gorgeous markdown.'
          },
          {
            role: 'user',
            content: `Here is the chat history:\n\n${chatHistoryText || 'No previous messages.'}`
          }
        ];

      case '/actionitems':
        return [
          {
            role: 'system',
            content: 'You are the PulseChat Action-Items extractor. Analyze the chat history and list all explicit and implicit action items, tasks, and follow-ups. Format them using active markdown checkboxes: "- [ ] Task description (@username or assignee)". If no owner is clear, label it as "(Unassigned)". Respond with "No action items identified." if no actionable items are found.'
          },
          {
            role: 'user',
            content: `Here is the chat history:\n\n${chatHistoryText || 'No messages found.'}`
          }
        ];

      case '/rewrite':
        const draftText = options.customPrompt || '';
        const tone = options.tone || 'professional';
        return [
          {
            role: 'system',
            content: `You are the PulseChat AI copywriter. Polish and rewrite the user's message draft to be more ${tone}, engaging, grammatically correct, and clear, while preserving its exact core meaning. Return ONLY the rewritten message draft without introductory text or explanations.`
          },
          {
            role: 'user',
            content: draftText || 'Hey'
          }
        ];

      default:
        throw new Error(`Unsupported AI command: ${command}`);
    }
  }

  /**
   * Estimates token usage using character metrics (standard 4 char = 1 token approximation)
   */
  estimateTokens(text) {
    if (!text) return 0;
    return Math.ceil(text.length / 4);
  }

  /**
   * Tracks user daily token quota and throws if exceeded
   */
  async checkDailyQuota(userId) {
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

    const tokensUsed = totalUsedToday._sum.tokensUsed || 0;
    if (tokensUsed >= this.dailyTokenLimit) {
      throw new Error(`Daily AI token usage quota exceeded. You have used ${tokensUsed}/${this.dailyTokenLimit} tokens today. Quota resets at midnight.`);
    }

    return {
      used: tokensUsed,
      limit: this.dailyTokenLimit,
      remaining: Math.max(0, this.dailyTokenLimit - tokensUsed)
    };
  }

  /**
   * Record usage to the database
   */
  async logUsage(userId, feature, tokensUsed) {
    return await prisma.aIAssistantUsage.create({
      data: {
        userId,
        feature,
        tokensUsed: parseInt(tokensUsed) || 0
      }
    });
  }

  /**
   * Cache conversation context window summaries
   */
  async updateConversationContext(conversationId, newSummary) {
    return await prisma.aIConversationContext.upsert({
      where: { conversationId },
      update: {
        contextWindow: newSummary,
        updatedAt: new Date()
      },
      create: {
        conversationId,
        contextWindow: newSummary
      }
    });
  }

  /**
   * Calls the AI-compatible HTTP client and streams response chunks
   */
  async callAIStream(promptPayload, onChunk, onEnd, onError) {
    try {
      const response = await axiosWithRetry({
        method: 'POST',
        url: `${this.baseUrl}/chat/completions`,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        data: {
          model: this.model,
          messages: promptPayload,
          stream: true,
          temperature: 0.2
        },
        responseType: 'stream'
      });

      let fullText = '';

      response.data.on('data', (buffer) => {
        const payloadString = buffer.toString('utf8');
        const lines = payloadString.split('\n');

        for (const line of lines) {
          const cleanedLine = line.trim();
          if (!cleanedLine) continue;
          if (cleanedLine === 'data: [DONE]') continue;

          if (cleanedLine.startsWith('data: ')) {
            try {
              const jsonData = JSON.parse(cleanedLine.substring(6));
              const contentChunk = jsonData.choices?.[0]?.delta?.content;
              if (contentChunk) {
                fullText += contentChunk;
                onChunk(contentChunk);
              }
            } catch (err) {
              // Parse warnings or incomplete JSON chunks
            }
          }
        }
      });

      response.data.on('end', () => {
        onEnd(fullText);
      });

      response.data.on('error', (err) => {
        onError(err);
      });

    } catch (error) {
      console.error('AI completions stream API call failed:', error.message);
      onError(error);
    }
  }

  /**
   * Generates a fully structured Markdown summary and analysis from chat history
   */
  async generateConversationSummaryText(range, messages) {
    const chatHistoryText = messages
      .map(m => `${m.sender.username}: ${m.content || '[Attachment]'}`)
      .join('\n');

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat AI Conversation Analyst. Analyze the conversation history provided and compile a structured summary report.
You must detect:
1. General summary highlights.
2. Important decisions made.
3. Action items / assigned tasks (specify assignees and deadlines if mentioned).
4. Deadlines and milestones.
5. Open/unresolved questions.

Your output MUST strictly follow this exact markdown format, using exactly these section headers:

# Summary
[Insert a concise, engaging paragraph of the main discussion highlights and general mood here]

# Key Topics
* [Topic 1]
* [Topic 2]

# Decisions Made
* [Decision 1]
* [Decision 2]

# Action Items
- [ ] [Task description] (@assignee) (by [deadline] if mentioned)

# Open Questions
* [Unresolved question 1]
* [Unresolved question 2]

If a section has no details, explicitly write "None identified." under it.`
      },
      {
        role: 'user',
        content: `Here is the conversation history (${range}):\n\n${chatHistoryText || 'No messages in this range.'}`
      }
    ];

    // Real AI Completions pipeline
    try {
      const response = await axiosWithRetry({
        method: 'POST',
        url: `${this.baseUrl}/chat/completions`,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000,
        data: {
          model: this.model,
          messages: promptPayload,
          temperature: 0.3
        }
      });

      return response.data.choices?.[0]?.message?.content || '';
    } catch (err) {
      console.error('Completions call failed:', err.message);
      throw new Error(`AI API Completions request failed: ${err.message}`);
    }
  }

  /**
   * Generates 3 smart replies based on selected message, recent context, and user style.
   */
  async generateSmartReplies(messageText, recentContext = [], userStyleContext = [], mode = 'casual') {
    const contextText = recentContext
      .map(m => `${m.sender?.username || 'Member'}: ${m.content || '[Attachment]'}`)
      .join('\n');

    const styleText = userStyleContext
      .map(m => m.content)
      .filter(Boolean)
      .join('\n');

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat Smart Reply AI assistant.
Analyze the target message and the surrounding chat conversation context to suggest exactly 3 short, helpful, context-aware reply suggestions that the user could send.

Take into account:
1. Target Mode/Tone: The user wants replies in a "${mode}" tone.
2. User writing style: If available, match the user's typical writing style (capitalization, sentence structure, length, punctuation) based on their previous messages.

Previous messages sent by the user for writing style reference:
${styleText || 'None available.'}

You MUST return strictly a valid JSON array of 3 string suggestions, e.g., ["Sounds good.", "I'll check on that.", "Let me get back to you."].
Do not write any introductory text, warnings, or markdown code block markers. Return ONLY the raw JSON string array.`
      },
      {
        role: 'user',
        content: `Conversation Context:\n${contextText || 'No preceding messages.'}\n\nSelected message to reply to:\n"${messageText}"`
      }
    ];
    try {
      const response = await axiosWithRetry({
        method: 'POST',
        url: `${this.baseUrl}/chat/completions`,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000,
        data: {
          model: this.model,
          messages: promptPayload,
          temperature: 0.5
        }
      });

      return response.data.choices?.[0]?.message?.content?.trim() || '[]';
    } catch (err) {
      console.error('Smart replies completions call failed:', err.message);
      throw new Error(`AI API Completions request failed for smart replies: ${err.message}`);
    }
  }

  /**
   * Generates formatted Markdown meeting notes from captured transcripts
   */
  async generateMeetingNotesText(transcripts = []) {
    const transcriptText = transcripts
      .map(t => `${t.speakerName || 'Speaker'}: ${t.text}`)
      .join('\n');

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat AI Meeting Scribe. Analyze the meeting transcript provided below and compile structured, professional meeting notes.
You must detect:
1. Executive Summary (a concise summary paragraph of the meeting).
2. Key Discussion Points (bullet points of what was discussed).
3. Decisions (a bullet list of decisions made).
4. Action Items (a list of checkbox items).
5. Assigned Tasks (a bullet list of tasks with assignees).
6. Deadlines (a list of deadlines and dates).

Your output MUST strictly follow this exact markdown format, using exactly these section headers:

# Executive Summary
[Insert summary here]

# Key Discussion Points
* [Point 1]
* [Point 2]

# Decisions
* [Decision 1]
* [Decision 2]

# Action Items
- [ ] [Task description]

# Assigned Tasks
* [Task description] - Assigned to: @[Username]

# Deadlines
* [Milestone/Task] - Deadline: [Date/Time]

If a section has no details, explicitly write "None identified." under it.`
      },
      {
        role: 'user',
        content: `Here is the meeting transcript:\n\n${transcriptText || 'No speech captured yet.'}`
      }
    ];

    try {
      const response = await axiosWithRetry({
        method: 'POST',
        url: `${this.baseUrl}/chat/completions`,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000,
        data: {
          model: this.model,
          messages: promptPayload,
          temperature: 0.2
        }
      });

      return response.data.choices?.[0]?.message?.content || 'Failed to generate notes';
    } catch (error) {
      console.error('AI Meeting Notes generation failed:', error.message);
      throw error;
    }
  }

  /**
   * Generates catch-up group summaries and JSON structures from unread messages
   */
  async generateGroupDigestText(targetUsername, unreadMessages = []) {
    const unreadLogText = unreadMessages
      .map(m => `${m.sender?.username || 'Member'}: ${m.content || '[Attachment]'}`)
      .join('\n');

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat AI Group Scribe. You help users catch up on missed group chat messages.
Analyze the unread messages and extract the following:
1. A concise, highly engaging "30-second summary" paragraph catching the user up.
2. An array of "important messages" previews (e.g. key announcements or structural updates).
3. An array of "action items" (tasks or checkboxes).
4. An array of "mentions requiring response" (questions or remarks explicitly directed to the target user: "${targetUsername}" or general queries they should resolve).
5. An array of "upcoming events" (meetings, dates, or milestones mentioned).

Your output MUST be strictly a valid JSON object matching this exact structure:
{
  "summaryText": "concise catch-up paragraph...",
  "importantMessages": ["@alex announced the new repository...", "@bob noted that migration completed"],
  "actionItems": ["Verify database schema", "Review API endpoints"],
  "mentions": ["@sarah asked: can you check the socket quality?", "@mike: need your approval on the PR"],
  "upcomingEvents": ["Project demo on Friday at 3 PM", "Roadmap sync on Monday"]
}

Do not include any introductory remarks, warnings, explanations, or markdown code block wrappers. Return ONLY the raw JSON string.`
      },
      {
        role: 'user',
        content: `Target User: ${targetUsername}
Missed Messages Log:\n${unreadLogText || 'No unread messages.'}`
      }
    ];

    try {
      const response = await axiosWithRetry({
        method: 'POST',
        url: `${this.baseUrl}/chat/completions`,
        headers: {
          'Authorization': `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json'
        },
        timeout: 30000,
        data: {
          model: this.model,
          messages: promptPayload,
          temperature: 0.2
        }
      });

      return response.data.choices?.[0]?.message?.content?.trim() || '{}';
    } catch (error) {
      console.error('AI Group Digest compilation failed:', error.message);
      throw error;
    }
  }
}

export default new AIService();
