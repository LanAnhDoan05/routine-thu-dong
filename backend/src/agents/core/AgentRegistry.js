/**
 * AgentRegistry.js
 * Quản trị & Điều phối Danh mục Agent (Enterprise Agent Registry)
 */

class AgentRegistry {
  constructor() {
    this.agents = new Map();
  }

  /**
   * Đăng ký một Agent vào hệ thống
   */
  register(agentInstance) {
    if (!agentInstance || !agentInstance.id) {
      throw new Error('Agent must have an id');
    }
    this.agents.set(agentInstance.id, agentInstance);
    console.info(`[AgentRegistry] Registered agent: ${agentInstance.id} (${agentInstance.name})`);
  }

  /**
   * Lấy Agent theo ID
   */
  get(id) {
    return this.agents.get(id) || null;
  }

  /**
   * Kiểm tra tồn tại
   */
  has(id) {
    return this.agents.has(id);
  }

  /**
   * Liệt kê tất cả Agent đã đăng ký
   */
  list() {
    return Array.from(this.agents.values()).map((agent) => ({
      id: agent.id,
      name: agent.name,
      description: agent.description,
      allowedRoles: agent.allowedRoles,
      allowedTools: agent.allowedTools,
    }));
  }
}

module.exports = new AgentRegistry();
