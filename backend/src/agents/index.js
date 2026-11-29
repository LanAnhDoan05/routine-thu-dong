/**
 * index.js
 * Điểm khởi tạo & Xuất khẩu Kiến trúc Multi-Agent Enterprise
 * Tự động đăng ký toàn bộ công cụ và các agent vào hệ sinh thái.
 */

const permissionEngine = require('./core/PermissionEngine');
const toolRegistry = require('./core/ToolRegistry');
const contextManager = require('./core/ContextManager');
const agentRegistry = require('./core/AgentRegistry');
const agentRouter = require('./core/AgentRouter');

const { registerFashionTools } = require('./tools/fashionTools');
const { registerBiTools } = require('./tools/biTools');

const fashionAgent = require('./fashion/FashionAgent');
const businessIntelligenceAgent = require('./bi/BusinessIntelligenceAgent');

let isInitialized = false;

function initializeAgents() {
  if (isInitialized) return;

  // 1. Đăng ký toàn bộ công cụ vào Tool Registry
  registerFashionTools();
  registerBiTools();

  // 2. Đăng ký các Agent vào Agent Registry
  agentRegistry.register(fashionAgent);
  agentRegistry.register(businessIntelligenceAgent);

  isInitialized = true;
  console.info('[AgentSystem] Multi-Agent Architecture successfully initialized.');
}

// Tự động khởi tạo ngay khi nạp module
initializeAgents();

module.exports = {
  initializeAgents,
  permissionEngine,
  toolRegistry,
  contextManager,
  agentRegistry,
  agentRouter,
  fashionAgent,
  businessIntelligenceAgent,
};
