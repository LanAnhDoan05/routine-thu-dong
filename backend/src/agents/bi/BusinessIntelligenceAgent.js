/**
 * BusinessIntelligenceAgent.js
 * Trợ lý AI Phân Tích Điều Hành Kinh Doanh (BI Executive Agent Module)
 * Phục vụ Ban Lãnh đạo & Quản trị viên, kiểm soát phân quyền nghiêm ngặt chỉ dành cho ADMIN.
 */

const BaseAgent = require('../core/BaseAgent');
const { buildBiSystemInstruction } = require('../prompts/biPrompts');

class BusinessIntelligenceAgent extends BaseAgent {
  constructor() {
    super({
      id: 'bi_agent',
      name: 'Routine BI Executive Agent',
      description: 'Chuyên gia AI phân tích doanh thu, tồn kho, khách hàng RFM và hỗ trợ ra quyết định kinh doanh.',
      allowedRoles: ['ADMIN'], // Chỉ ADMIN được phép gọi
      allowedTools: [
        'get_revenue_report',
        'get_product_performance',
        'get_inventory_report',
        'get_customer_analytics',
        'generate_business_insights',
      ],
      systemInstruction: (context) => buildBiSystemInstruction(context),
      modelConfig: {
        primaryModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        temperature: 0.2,
        maxOutputTokens: 1200,
        maxToolRounds: 3,
        maxToolCalls: 4,
      },
    });
  }

  /**
   * Tùy biến kết quả thực thi cho giao diện Admin BI
   */
  async execute(input, context = {}) {
    const rawResult = await super.execute(input, context);

    return {
      success: true,
      agentId: this.id,
      answer: rawResult.text,
      toolsUsed: rawResult.toolsUsed,
      timestamp: new Date().toISOString(),
      rawExecution: rawResult,
    };
  }
}

module.exports = new BusinessIntelligenceAgent();
