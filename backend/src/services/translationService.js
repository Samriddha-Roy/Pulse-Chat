import { axiosWithRetry } from '../utils/httpClient.js';

class TranslationService {
  constructor() {
    this.apiKey = process.env.AI_API_KEY;
    this.baseUrl = process.env.AI_BASE_URL || 'https://openrouter.ai/api/v1';
    this.model = process.env.AI_MODEL || 'gpt-4o-mini';
  }

  /**
   * Translates a single text block while preserving formatting, emojis, and links
   */
  async translateText(text, targetLanguage = 'English') {
    if (!text || !text.trim()) return '';

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat AI Translation engine.
Translate the user's message text strictly into "${targetLanguage}".

Follow these absolute rules:
1. Detect the source language automatically.
2. Preserve all emojis (e.g. 😊, 🎉) in their exact relative positions.
3. Preserve all user mentions (e.g. @username or @john_doe).
4. Preserve all links and URLs (e.g. https://google.com).
5. Preserve all markdown formatting elements (e.g. *italic*, **bold**, \`code\`, checkboxes).
6. Return ONLY the direct translation string. Do not wrap it in quotes, explanations, intro words, or markdown code blocks.`
      },
      {
        role: 'user',
        content: text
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

      return response.data.choices?.[0]?.message?.content?.trim() || '';
    } catch (err) {
      console.error('Translation service error:', err.message);
      throw new Error(`AI Translation call failed: ${err.message}`);
    }
  }

  /**
   * Translates a batch of messages in a single API round-trip
   */
  async translateBatch(messages = [], targetLanguage = 'English') {
    if (messages.length === 0) return [];

    const formattedInput = JSON.stringify(messages.map(m => ({ id: m.id, content: m.content || '' })));

    const promptPayload = [
      {
        role: 'system',
        content: `You are the PulseChat AI Batch Translation engine.
Translate the provided JSON array of message contents strictly into the target language: "${targetLanguage}".

Follow these absolute rules:
1. Detect the source language of each message content automatically.
2. Preserve all emojis, mentions (e.g. @username), links, and markdown syntax exactly as provided.
3. Return STRICTLY a valid JSON array of objects matching the input structure, e.g., [{"id": "msg-1", "content": "translated content 1"}, ...].
4. Return ONLY the raw JSON string array. Do not write any other explanation, warnings, or markdown code blocks.`
      },
      {
        role: 'user',
        content: formattedInput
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

      const rawContent = response.data.choices?.[0]?.message?.content?.trim() || '[]';
      // Strip potential markdown wrappers from JSON output if the AI ignored system guidelines
      const jsonString = rawContent.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
      const parsedArray = JSON.parse(jsonString);

      if (!Array.isArray(parsedArray)) {
        throw new Error('Batch output must be an array');
      }

      return parsedArray;
    } catch (err) {
      console.error('Batch translation service error:', err.message);
      throw new Error(`Batch translation failed: ${err.message}`);
    }
  }
}

export default new TranslationService();
