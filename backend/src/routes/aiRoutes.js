const express = require('express');
const router = express.Router();

const aiController = require('../controllers/aiController');
const conversationController = require('../controllers/conversationController');
const identifyUser = require('../middlewares/identifyUser');
const { authenticate, authorizeAdmin } = require('../middlewares/auth');

// POST /api/v1/ai/chat (Trò chuyện đa lượt với AI Stylist, tự động chuẩn hóa từ ngữ tiếng Việt & ghép đồ)
router.post('/chat', identifyUser, aiController.chat);

// POST /api/v1/ai/stylist (Tư vấn phối đồ thông minh, hỗ trợ cả khách vãng lai và thành viên)
router.post('/stylist', identifyUser, aiController.getOutfitRecommendation);

// POST /api/v1/ai/suggest (Yêu cầu đăng nhập, tương thích ngược với API cũ)
router.post('/suggest', authenticate, aiController.getRoutineSuggestions);

// Enterprise Multi-Agent Router Endpoints
// POST /api/v1/ai/agent/dispatch (Định tuyến yêu cầu qua Enterprise Agent Router)
router.post('/agent/dispatch', identifyUser, aiController.dispatchAgent);

// GET /api/v1/ai/agents (Liệt kê các Agent và công cụ có quyền truy cập)
router.get('/agents', identifyUser, aiController.listAgents);

// POST /api/v1/ai/n8n-tunnel (Tự động đồng bộ Cloudflare Tunnel URL từ máy local)
router.post('/n8n-tunnel', identifyUser, aiController.registerN8nTunnel);

router.get('/conversations/:id', identifyUser, conversationController.getCustomerMessages);
router.get('/conversations/:id/messages', identifyUser, conversationController.getCustomerMessages);
router.post('/conversations/:id/handoff', identifyUser, conversationController.decideHandoff);

router.get('/admin/leads', authenticate, authorizeAdmin, conversationController.listLeads);
router.get('/admin/leads/:id/messages', authenticate, authorizeAdmin, conversationController.getLeadMessages);
router.post('/admin/leads/:id/messages', authenticate, authorizeAdmin, conversationController.sendStaffMessage);
router.patch('/admin/leads/:id/status', authenticate, authorizeAdmin, conversationController.updateLeadStatus);

module.exports = router;
