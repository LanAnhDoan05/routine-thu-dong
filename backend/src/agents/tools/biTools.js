/**
 * biTools.js
 * Đăng ký và Đóng gói toàn bộ Công cụ của Business Intelligence Agent
 * Toàn bộ công cụ BI yêu cầu quyền Quản trị viên (ADMIN) theo nguyên tắc Least Privilege.
 */

const toolRegistry = require('../core/ToolRegistry');
const biService = require('../../services/businessIntelligenceService');

function registerBiTools() {
  // 1. Tool: get_revenue_report
  toolRegistry.register({
    name: 'get_revenue_report',
    description: 'Báo cáo tổng quan doanh thu thực tế, số lượng đơn hàng, AOV và phân bổ theo kênh tiếp thị (TikTok, Facebook, Instagram) từ Database MySQL.',
    requiredRoles: ['ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        range: { type: 'string', enum: ['7d', '30d', '60d', 'all'], description: 'Khoảng thời gian báo cáo' },
      },
    },
    handler: async (args) => {
      const overview = await biService.getOverviewKpis();
      const revenue = await biService.getRevenueAnalytics({ range: args.range || '30d' });

      return {
        validRevenue: overview.validRevenue,
        validOrdersCount: overview.validOrdersCount,
        aov: overview.aov,
        paidRevenue: overview.paidRevenue,
        orderStatusMap: overview.orderStatusMap,
        periodSummary: revenue.summary,
        topSellingSummary: (revenue.topSelling || []).slice(0, 5).map((p) => ({
          name: p.name,
          soldCount: p.soldCount,
          revenue: p.revenue,
        })),
      };
    },
    compactOutput: (res) => res,
  });

  // 2. Tool: get_product_performance
  toolRegistry.register({
    name: 'get_product_performance',
    description: 'Phân tích hiệu suất sản phẩm: top bán chạy, sản phẩm bán chậm, doanh thu theo danh mục sản phẩm Routine.',
    requiredRoles: ['ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', description: 'Số lượng sản phẩm cần xem (mặc định 5)' },
      },
    },
    handler: async (args) => {
      const limit = Math.min(20, Number(args.limit) || 5);
      const revenue = await biService.getRevenueAnalytics();

      return {
        topSelling: (revenue.topSelling || []).slice(0, limit),
        slowMoving: (revenue.slowMoving || []).slice(0, limit),
        categoryRevenue: revenue.categoryBreakdown || [],
      };
    },
    compactOutput: (res) => res,
  });

  // 3. Tool: get_inventory_report
  toolRegistry.register({
    name: 'get_inventory_report',
    description: 'Báo cáo tồn kho toàn hệ thống: các mã có nguy cơ hết hàng khẩn cấp (<=15 chiếc), hàng cạn kho và số lượng đề xuất nhập bổ sung.',
    requiredRoles: ['ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        priorityFilter: { type: 'string', enum: ['CRITICAL', 'WARNING', 'HEALTHY', 'ALL'], description: 'Bộ lọc mức độ nguy cấp' },
      },
    },
    handler: async (args) => {
      const forecast = await biService.getInventoryRestockForecast();
      const filter = args.priorityFilter || 'ALL';

      const items = filter === 'ALL'
        ? forecast.forecastItems
        : forecast.forecastItems.filter((i) => i.priority === filter);

      return {
        summary: forecast.summary,
        totalItemsAlert: items.length,
        criticalList: items.slice(0, 10).map((i) => ({
          name: i.name,
          currentStock: i.currentStock,
          burnRatePerDay: i.burnRatePerDay,
          daysUntilStockout: i.daysUntilStockout,
          suggestedRestock: i.suggestedRestock,
          priority: i.priority,
        })),
      };
    },
    compactOutput: (res) => res,
  });

  // 4. Tool: get_customer_analytics
  toolRegistry.register({
    name: 'get_customer_analytics',
    description: 'Phân tích phân khúc khách hàng theo mô hình RFM (Champions, Loyal, At Risk), tỷ lệ mua hàng lặp lại (repeat rate) và Customer 360 (đã bảo vệ PII).',
    requiredRoles: ['ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {},
    },
    handler: async () => {
      const crm = await biService.getCustomerCrmAnalytics();

      return {
        totalCustomers: crm.summary.totalCustomers,
        repeatPurchaseRate: crm.summary.repeatPurchaseRate,
        segmentCounts: crm.summary.segmentCounts,
        championsCount: crm.summary.segmentCounts.CHAMPIONS,
        atRiskCount: crm.summary.segmentCounts.AT_RISK,
        insights: crm.insights,
      };
    },
    compactOutput: (res) => res,
  });

  // 5. Tool: generate_business_insights
  toolRegistry.register({
    name: 'generate_business_insights',
    description: 'Tổng hợp dữ liệu đa chiều (Doanh thu + Tồn kho + CRM) để sinh bản tóm tắt điều hành và các khuyến nghị chiến lược tối ưu lợi nhuận.',
    requiredRoles: ['ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        domain: { type: 'string', enum: ['REVENUE', 'INVENTORY', 'CRM', 'MARKETING', 'GENERAL'], description: 'Lĩnh vực trọng tâm cần đánh giá' },
      },
    },
    handler: async (args) => {
      const result = await biService.generateStrategicAiInsight({
        domain: args.domain || 'GENERAL',
      });

      return {
        domain: args.domain || 'GENERAL',
        insight: result.insight || result.summary,
        recommendations: result.recommendations || [],
        timestamp: new Date().toISOString(),
      };
    },
    compactOutput: (res) => res,
  });
}

module.exports = { registerBiTools };
