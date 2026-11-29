/**
 * ContextManager.js
 * Quản lý Ngữ cảnh Đàm thoại & Ngân sách Token (Enterprise Context Manager)
 * Cắt tỉa ngữ cảnh, bảo toàn thông tin sở thích, nén lịch sử và định dạng chuẩn cho Gemini API.
 */

class ContextManager {
  constructor(options = {}) {
    this.maxHistoryItems = options.maxHistoryItems || 8;
    this.maxMessageChars = options.maxMessageChars || 2000;
  }

  /**
   * Chuẩn hóa và cắt tỉa lịch sử hội thoại đưa vào Prompt
   */
  prepareGeminiContents({ message, history = [], contextSummary = null }) {
    const contents = [];

    // 1. Thêm bản tóm tắt sở thích từ các lượt trước nếu có (Context Rolling Summary)
    if (contextSummary && typeof contextSummary === 'object' && !Array.isArray(contextSummary)) {
      const summaryItems = Object.entries(contextSummary)
        .filter(([, v]) => v !== null && v !== undefined && v !== '')
        .map(([k, v]) => `${k}: ${String(v)}`);

      if (summaryItems.length > 0) {
        contents.push({
          role: 'model',
          parts: [{ text: `[Ghi nhớ thông tin khách hàng từ lượt trước: ${summaryItems.join('; ')}]` }],
        });
      }
    }

    // 2. Lấy các tin nhắn gần nhất trong ngưỡng cho phép
    const recentHistory = Array.isArray(history)
      ? history
          .filter((entry) => entry && ['user', 'model'].includes(entry.role) && typeof entry.text === 'string')
          .slice(-this.maxHistoryItems)
      : [];

    for (const entry of recentHistory) {
      contents.push({
        role: entry.role,
        parts: [{ text: entry.text.slice(0, this.maxMessageChars) }],
      });
    }

    // 3. Tin nhắn hiện tại của người dùng
    if (message && String(message).trim()) {
      contents.push({
        role: 'user',
        parts: [{ text: String(message).trim().slice(0, this.maxMessageChars) }],
      });
    }

    return contents;
  }

  /**
   * Cập nhật bản tóm tắt sở thích khách hàng sau mỗi lượt
   */
  updateContextSummary(previousSummary = {}, newSignals = {}) {
    const allowedKeys = ['gender', 'style', 'budget', 'color', 'fit', 'category', 'occasion', 'size'];
    const updated = { ...(previousSummary || {}) };

    for (const key of allowedKeys) {
      if (newSignals[key] !== undefined && newSignals[key] !== null && newSignals[key] !== '') {
        updated[key] = key === 'budget' && Number.isSafeInteger(Number(newSignals[key]))
          ? Number(newSignals[key])
          : String(newSignals[key]).slice(0, 100);
      }
    }

    return updated;
  }
}

module.exports = new ContextManager();
