/**
 * AgentRouter.js
 * Bộ định tuyến Agent Doanh nghiệp (Enterprise Agent Router)
 * Xác định Agent đích dựa trên context hoặc router request, thực thi permission check và điều phối.
 */

const agentRegistry = require('./AgentRegistry');
const permissionEngine = require('./PermissionEngine');

class AgentRouter {
  /**
   * Tự động phát hiện intent nếu client không chỉ định Agent cụ thể
   */
  detectTargetAgent(message = '', context = {}) {
    // Nếu request đến từ trang Admin BI hoặc có cờ adminBi
    if (context.isAdminRoute || context.domain === 'BI') {
      return 'bi_agent';
    }

    const lower = String(message || '').toLowerCase();

    // Dấu hiệu câu hỏi phân tích kinh doanh nội bộ
    const biKeywords = [
      'doanh thu', 'lợi nhuận', 'tồn kho', 'bán chạy', 'đơn hủy',
      'aov', 'rfm', 'báo cáo', 'kpi', 'nhập hàng', 'hiệu suất kênh',
    ];

    if (biKeywords.some((kw) => lower.includes(kw)) && context.user?.role === 'ADMIN') {
      return 'bi_agent';
    }

    // Mặc định là Fashion Agent phục vụ tư vấn mua sắm
    return 'fashion_agent';
  }

  /**
   * Định tuyến và thực thi Agent
   */
  async routeAndExecute({ agentId, message, history, contextSummary }, context = {}) {
    const targetAgentId = agentId || this.detectTargetAgent(message, context);
    const agent = agentRegistry.get(targetAgentId);

    if (!agent) {
      throw new Error(`Không tìm thấy Agent '${targetAgentId}' trong hệ thống.`);
    }

    // Kiểm tra quyền hạn của User với Agent
    const authCheck = permissionEngine.verifyAgentAccess(context.user, agent);
    if (!authCheck.allowed) {
      const error = new Error(authCheck.reason);
      error.statusCode = 403;
      error.code = authCheck.code;
      throw error;
    }

    // Thực thi Agent
    return agent.execute({ message, history, contextSummary }, context);
  }
}

module.exports = new AgentRouter();
