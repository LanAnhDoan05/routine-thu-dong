/**
 * BaseAgent.js
 * Lớp cơ sở cho các Agent trong hệ thống (Enterprise Base Agent)
 * Chuẩn hóa quy trình ReAct Loop, Function Calling, Timeout, Retry, Token Budgeting và Error Recovery.
 */

const geminiService = require('../../services/geminiService');
const toolRegistry = require('./ToolRegistry');
const permissionEngine = require('./PermissionEngine');
const contextManager = require('./ContextManager');

class BaseAgent {
  constructor(config = {}) {
    this.id = config.id || 'base_agent';
    this.name = config.name || 'Base Agent';
    this.description = config.description || '';
    this.allowedRoles = config.allowedRoles || ['ADMIN'];
    this.allowedTools = config.allowedTools || [];
    this.systemInstruction = config.systemInstruction || '';

    this.modelConfig = {
      primaryModel: config.modelConfig?.primaryModel || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
      temperature: config.modelConfig?.temperature ?? 0.2,
      maxOutputTokens: config.modelConfig?.maxOutputTokens || 800,
      maxToolRounds: config.modelConfig?.maxToolRounds || 3,
      maxToolCalls: config.modelConfig?.maxToolCalls || 5,
    };
  }

  /**
   * Phương thức xây dựng System Instruction (cho phép override động)
   */
  getSystemInstruction(context = {}) {
    return typeof this.systemInstruction === 'function'
      ? this.systemInstruction(context)
      : this.systemInstruction;
  }

  /**
   * Trích xuất function calls từ phản hồi của Gemini
   */
  extractFunctionCalls(response) {
    if (Array.isArray(response?.functionCalls)) return response.functionCalls;
    const parts = response?.candidates?.[0]?.content?.parts;
    return Array.isArray(parts)
      ? parts.filter((p) => p?.functionCall).map((p) => p.functionCall)
      : [];
  }

  /**
   * Lấy text phản hồi từ response
   */
  extractText(response) {
    if (typeof response?.text === 'string' && response.text.trim()) {
      return response.text.trim();
    }
    if (typeof response?.text === 'function') {
      try {
        const t = response.text();
        if (typeof t === 'string' && t.trim()) return t.trim();
      } catch (_) {}
    }
    const parts = response?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      const texts = parts
        .filter((p) => p && typeof p.text === 'string' && p.text.trim())
        .map((p) => p.text.trim());
      if (texts.length > 0) return texts.join('\n');
    }
    return '';
  }

  /**
   * Vòng lặp thực thi chính (ReAct Loop)
   */
  async execute({ message, history = [], contextSummary = null }, context = {}) {
    // 1. Kiểm tra quyền truy cập Agent
    const accessCheck = permissionEngine.verifyAgentAccess(context.user, this);
    if (!accessCheck.allowed) {
      throw new Error(`[PermissionEngine] ${accessCheck.reason}`);
    }

    // 2. Chuẩn bị ngữ cảnh & System Instruction
    const contents = contextManager.prepareGeminiContents({ message, history, contextSummary });
    const systemInstruction = this.getSystemInstruction(context);
    const toolDeclarations = toolRegistry.getFunctionDeclarations(this.allowedTools);

    const executionContext = {
      ...context,
      agentConfig: this,
      agentId: this.id,
    };

    const toolsUsed = [];
    const toolResults = [];
    let finalResponse = null;

    // 3. Vòng lặp ReAct đa bước
    for (let round = 0; round < this.modelConfig.maxToolRounds; round += 1) {
      const response = await geminiService.generateContentResponse({
        contents,
        systemInstruction,
        temperature: this.modelConfig.temperature,
        maxOutputTokens: this.modelConfig.maxOutputTokens,
        tools: toolDeclarations.length > 0 && this.allowedTools.length > 0 ? toolDeclarations : undefined,
      });

      if (!response) {
        console.warn(`[${this.id}] Gemini không trả về phản hồi trong round ${round + 1}`);
        break;
      }

      finalResponse = response;
      const functionCalls = this.extractFunctionCalls(response);

      // Nếu không có yêu cầu gọi công cụ, hoàn tất vòng lặp
      if (functionCalls.length === 0) {
        break;
      }

      // Giới hạn số lượng tool call còn lại
      const remainingQuota = this.modelConfig.maxToolCalls - toolsUsed.length;
      const callsToExecute = functionCalls.slice(0, remainingQuota);
      if (callsToExecute.length === 0) break;

      // Lưu trữ lượt phản hồi của model vào lịch sử
      const modelParts = response?.candidates?.[0]?.content?.parts || callsToExecute.map((fc) => ({ functionCall: fc }));
      contents.push({ role: 'model', parts: modelParts });

      const functionResponses = [];
      for (const call of callsToExecute) {
        console.info(`[${this.id}] Calling tool '${call.name}' with args:`, JSON.stringify(call.args || {}));
        const executionResult = await toolRegistry.execute(call.name, call.args || {}, executionContext);
        
        toolsUsed.push(call.name);
        toolResults.push({
          toolName: call.name,
          args: call.args,
          result: executionResult,
        });

        functionResponses.push({
          functionResponse: {
            name: call.name,
            response: executionResult.ok ? executionResult.data : { error: executionResult.error },
          },
        });
      }

      // Đưa kết quả của các công cụ vào context cho Gemini suy luận tiếp
      contents.push({ role: 'user', parts: functionResponses });
      
      // Nghỉ ngắn để giãn cách request
      await new Promise((resolve) => setTimeout(resolve, 200));
    }

    // 4. Trích xuất phản hồi văn bản cuối cùng
    let text = this.extractText(finalResponse);
    if (!text && toolsUsed.length > 0) {
      // Nếu Gemini sau tool call chưa kịp ra text, gọi hoàn tất một lượt cuối
      const closingResponse = await geminiService.generateContentResponse({
        contents,
        systemInstruction: `${systemInstruction}\nLƯU Ý: Đã có đầy đủ kết quả từ công cụ. Hãy đưa ra câu trả lời tổng hợp hoàn chỉnh, chính xác bằng tiếng Việt.`,
        temperature: this.modelConfig.temperature,
        maxOutputTokens: this.modelConfig.maxOutputTokens,
      });
      if (closingResponse) {
        text = this.extractText(closingResponse);
      }
    }

    return {
      agentId: this.id,
      text: text || 'Xin lỗi, tôi chưa thể hoàn tất phản hồi vào lúc này.',
      toolsUsed,
      toolResults,
      rawResponse: finalResponse,
    };
  }
}

module.exports = BaseAgent;
