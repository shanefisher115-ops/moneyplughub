require('dotenv').config();
const axios = require('axios');

class AutoPostPipeline {
  constructor(config = {}) {
    this.webhookUrl = config.webhookUrl || process.env.MAKE_WEBHOOK_URL;
    this.platforms = config.platforms || ['twitter', 'instagram', 'linkedin'];
  }

  async dispatch(contentPayload) {
    try {
      const payload = {
        timestamp: new Date().toISOString(),
        origin: 'PrimordiaOS',
        platforms: this.platforms,
        data: contentPayload
      };

      if (!this.webhookUrl) {
        throw new Error('MAKE_WEBHOOK_URL is not configured in environment variables.');
      }

      const response = await axios.post(this.webhookUrl, payload, {
        headers: { 'Content-Type': 'application/json' }
      });

      return {
        success: true,
        status: response.status,
        dispatchedAt: payload.timestamp
      };
    } catch (error) {
      console.error('[PrimordiaOS] Auto-posting dispatch failed:', error.message);
      return {
        success: false,
        error: error.message
      };
    }
  }
}

module.exports = AutoPostPipeline;
