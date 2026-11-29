/**
 * FashionAgent.js
 * Trợ lý Thời trang AI Stylist (Fashion Stylist Agent Module)
 * Module độc lập kế thừa BaseAgent, quản lý tư vấn, phối đồ và tìm kiếm sản phẩm.
 */

const BaseAgent = require('../core/BaseAgent');
const { buildFashionSystemInstruction } = require('../prompts/fashionPrompts');
const { normalizeFashionQuery } = require('../../utils/fashionThesaurus');

class FashionAgent extends BaseAgent {
  constructor() {
    super({
      id: 'fashion_agent',
      name: 'Routine Fashion Stylist Agent',
      description: 'Chuyên gia tư vấn thời trang thông minh, phân tích nhu cầu, tìm kiếm và phối đồ Routine Thu Đông.',
      allowedRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
      allowedTools: [
        'search_products',
        'get_product_details',
        'recommend_outfit',
        'replace_outfit_item',
        'get_available_sizes',
        'lookup_customer_order',
      ],
      systemInstruction: (context) => buildFashionSystemInstruction(context),
      modelConfig: {
        primaryModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        temperature: 0.2,
        maxOutputTokens: 700,
        maxToolRounds: 3,
        maxToolCalls: 4,
      },
    });
  }

  /**
   * Tùy biến kết quả thực thi để tương thích hoàn hảo với Contract Frontend
   */
  async execute(input, context = {}) {
    const rawResult = await super.execute(input, context);

    // Thu thập danh sách sản phẩm và outfit từ kết quả các tool
    const productsMap = new Map();
    let outfit = null;

    for (const item of rawResult.toolResults || []) {
      if (!item.result?.ok) continue;
      const data = item.result.data || {};

      if (Array.isArray(data.products)) {
        for (const p of data.products) {
          if (p?.id) productsMap.set(p.id, p);
        }
      }
      if (data.product?.id) {
        productsMap.set(data.product.id, data.product);
      }
      if (data.outfit) {
        outfit = data.outfit;
        if (Array.isArray(data.outfit.products)) {
          for (const p of data.outfit.products) {
            if (p?.id) productsMap.set(p.id, p);
          }
        }
      }
    }

    const collectedProducts = Array.from(productsMap.values());

    // Nếu có sản phẩm nhưng chưa đóng gói thành outfit, tự động chuẩn hóa
    if (!outfit && collectedProducts.length > 0) {
      outfit = {
        id: `dyn-outfit-${Date.now().toString(36)}`,
        title: collectedProducts.length > 1
          ? `Gợi ý phối đồ Routine Thu Đông (${collectedProducts.length} món)`
          : collectedProducts[0].name,
        name: collectedProducts.length > 1
          ? `Gợi ý phối đồ Routine Thu Đông (${collectedProducts.length} món)`
          : collectedProducts[0].name,
        description: 'Set trang phục đồng điệu phong cách Routine Thu Đông dành cho bạn',
        products: collectedProducts,
        items: collectedProducts,
        total: collectedProducts.reduce((sum, p) => sum + (Number(p.price) || 0), 0),
        image: collectedProducts[0].image || '/images/hero/auth-hero.jpg',
      };
    } else if (outfit && !outfit.items) {
      outfit.items = outfit.products || [];
    }

    const intent = normalizeFashionQuery(input.message || '');

    return {
      success: true,
      agentId: this.id,
      message: rawResult.text,
      products: collectedProducts,
      outfit,
      intent,
      toolCalls: rawResult.toolsUsed,
      rawExecution: rawResult,
    };
  }
}

module.exports = new FashionAgent();
