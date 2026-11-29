/**
 * fashionTools.js
 * Đăng ký và Đóng gói toàn bộ Công cụ của Fashion Stylist Agent
 */

const toolRegistry = require('../core/ToolRegistry');
const productService = require('../../services/productService');
const aiService = require('../../services/aiService');
const shippingService = require('../../services/shippingService');
const orderService = require('../../services/orderService');
const permissionEngine = require('../core/PermissionEngine');
const { normalizeFashionQuery } = require('../../utils/fashionThesaurus');

let catalogCache = { items: null, expiresAt: 0 };
async function getCachedCatalog() {
  if (catalogCache.items && Date.now() < catalogCache.expiresAt) {
    return catalogCache.items;
  }
  const { items } = await productService.getProducts({ page: 1, limit: 1000 });
  catalogCache = { items, expiresAt: Date.now() + 60000 };
  return items;
}

function registerFashionTools() {
  // 1. Tool: search_products
  toolRegistry.register({
    name: 'search_products',
    description: 'Tìm kiếm sản phẩm thực tế đang mở bán trong catalog Routine theo từ khóa, danh mục, màu sắc, phom dáng, giới tính và khoảng giá.',
    requiredRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        keyword: { type: 'string', description: 'Từ khóa tên hoặc chất liệu sản phẩm' },
        category: { type: 'string', description: 'Loại sản phẩm (áo sơ mi, quần jeans, áo khoác, chân váy...)' },
        color: { type: 'string', description: 'Màu sắc yêu cầu' },
        fit: { type: 'string', description: 'Kiểu dáng (regular, oversize, slim-fit)' },
        priceMin: { type: 'integer', description: 'Giá thấp nhất (VND)' },
        priceMax: { type: 'integer', description: 'Giá cao nhất (VND)' },
        gender: { type: 'string', enum: ['men', 'women', 'unisex'] },
        page: { type: 'integer', description: 'Trang kết quả (mặc định 1)' },
        limit: { type: 'integer', description: 'Số lượng sản phẩm mỗi trang (tối đa 20)' },
      },
    },
    handler: async (args, context) => {
      const page = Math.max(1, Number(args.page) || 1);
      const limit = Math.min(20, Math.max(1, Number(args.limit) || 8));
      const gender = ['men', 'women', 'unisex'].includes(args.gender) ? args.gender : undefined;
      const minPrice = Number(args.priceMin) || 0;
      const maxPrice = Number(args.priceMax) || Infinity;

      const allItems = await getCachedCatalog();
      const items = allItems.filter((p) => {
        if (gender && p.gender && p.gender !== gender && p.gender !== 'unisex') return false;
        const price = Number(p.price) || 0;
        if (price < minPrice || price > maxPrice) return false;
        return true;
      });

      const keyword = String(args.keyword || '').trim().toLowerCase();
      const category = String(args.category || '').trim().toLowerCase();
      const color = String(args.color || '').trim().toLowerCase();

      const filtered = items.filter((p) => {
        if (p.status !== 'ACTIVE' || Number(p.availableStock ?? p.stockQuantity) <= 0) return false;
        if (keyword && !p.name.toLowerCase().includes(keyword) && !p.slug.toLowerCase().includes(keyword)) return false;
        if (category) {
          const catStr = String(p.categorySlug || p.categoryId || '').toLowerCase();
          const nameStr = String(p.name || '').toLowerCase();
          const matchCat = catStr.includes(category) || 
                           nameStr.includes(category) ||
                           (category.includes('sơ mi') && (catStr.includes('shirt') || nameStr.includes('sơ mi') || catStr.includes('ao'))) ||
                           (category.includes('áo') && (catStr.includes('ao') || catStr.includes('tops') || catStr.includes('shirt') || catStr.includes('jacket') || catStr.includes('polo'))) ||
                           (category.includes('quần') && (catStr.includes('quan') || catStr.includes('bottoms') || catStr.includes('jeans') || catStr.includes('trousers') || catStr.includes('shorts')));
          if (!matchCat) return false;
        }
        if (color) {
          const colorsStr = JSON.stringify(p.colors || []).toLowerCase();
          if (!colorsStr.includes(color)) return false;
        }
        return true;
      });

      const totalCount = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalCount / limit));
      const startIndex = (page - 1) * limit;
      const results = filtered.slice(startIndex, startIndex + limit);

      return {
        totalCount,
        count: results.length,
        page,
        totalPages,
        hasMore: startIndex + results.length < totalCount,
        products: results.map((p) => ({
          id: p.id,
          name: p.name,
          price: p.price,
          category: p.categorySlug || p.categoryId,
          colors: p.colors,
          sizes: p.sizes,
          availableStock: p.availableStock ?? p.stockQuantity,
          image: Array.isArray(p.images) ? p.images[0] : (typeof p.images === 'string' ? JSON.parse(p.images || '[]')[0] : null),
        })),
      };
    },
    compactOutput: (res) => ({
      totalCount: res.totalCount,
      count: res.count,
      page: res.page,
      hasMore: res.hasMore,
      products: res.products?.map((p) => ({
        id: p.id,
        name: p.name,
        price: p.price,
        category: p.category,
        colors: p.colors,
        sizes: p.sizes,
        availableStock: p.availableStock,
      })),
    }),
  });

  // 2. Tool: get_product_details
  toolRegistry.register({
    name: 'get_product_details',
    description: 'Lấy thông tin chi tiết thực tế của một mã sản phẩm trong kho catalog Routine.',
    requiredRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Mã định danh sản phẩm' },
      },
      required: ['productId'],
    },
    handler: async (args) => {
      const product = await productService.getProductById(args.productId);
      if (!product) return { found: false, product: null };

      return {
        found: true,
        product: {
          id: product.id,
          name: product.name,
          price: product.price,
          status: product.status,
          category: product.categorySlug || product.categoryId,
          colors: product.colors,
          sizes: product.sizes,
          availableStock: product.availableStock ?? product.stockQuantity,
          materials: product.materials,
          care: product.care,
          description: product.shortDescription || product.description,
        },
      };
    },
    compactOutput: (res) => res,
  });

  // 3. Tool: recommend_outfit
  toolRegistry.register({
    name: 'recommend_outfit',
    description: 'Tạo set phối đồ thông minh hoàn chỉnh (Áo + Quần/Váy + Phụ kiện/Áo khoác) theo phong cách, dịp mặc, ngân sách và giới tính.',
    requiredRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        style: { type: 'string', description: 'Phong cách (minimal, smart-casual, streetstyle...)' },
        occasion: { type: 'string', enum: ['office', 'weekend', 'date', 'party', 'travel', 'everyday'], description: 'Dịp mặc' },
        budget: { type: 'integer', description: 'Ngân sách tối đa theo VND' },
        gender: { type: 'string', enum: ['men', 'women', 'unisex'] },
        category: { type: 'string', description: 'Loại sản phẩm chính muốn phối' },
      },
    },
    handler: async (args, context) => {
      const intent = {
        isAskingForOutfit: true,
        requestType: 'new_outfit',
        style: args.style || 'minimal',
        occasion: args.occasion || 'weekend',
        budget: args.budget ? Number(args.budget) : null,
        gender: args.gender || context.userPreferences?.gender || context.user?.gender || 'unisex',
        category: args.category || null,
      };

      const outfit = await aiService.assembleDynamicOutfit(intent, null, context.message || '');
      return outfit
        ? { found: true, outfit }
        : { found: false, reason: 'Không tìm thấy đủ sản phẩm còn hàng phù hợp tiêu chí.' };
    },
    compactOutput: (res) => {
      if (!res.found || !res.outfit) return res;
      return {
        found: true,
        outfit: {
          id: res.outfit.id,
          title: res.outfit.title,
          total: res.outfit.total,
          products: res.outfit.products?.map((p) => ({
            id: p.id,
            name: p.name,
            price: p.price,
            category: p.categorySlug || p.category,
          })),
        },
      };
    },
  });

  // 4. Tool: replace_outfit_item
  toolRegistry.register({
    name: 'replace_outfit_item',
    description: 'Thay thế đúng một món trong set đồ đang gợi ý bằng món khác (đổi áo, đổi quần, đổi phụ kiện) nhưng giữ nguyên các món còn lại.',
    requiredRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        replaceType: { type: 'string', enum: ['top', 'bottom', 'outerwear', 'accessory'], description: 'Loại món cần thay thế' },
        category: { type: 'string', description: 'Danh mục món mới muốn đổi sang (ví dụ: quần tây, áo sơ mi...)' },
        color: { type: 'string', description: 'Màu sắc món mới' },
        budget: { type: 'integer', description: 'Ngân sách trần cho cả set (VND)' },
      },
      required: ['replaceType'],
    },
    handler: async (args, context) => {
      // Gọi qua implementation đã tối ưu của fashionAgentTools
      const { createFashionToolHandlers } = require('../../services/fashionAgentTools');
      const handlers = createFashionToolHandlers({
        productService,
        formatProduct: aiService.formatProductForStylist,
        productColorMatches: aiService.productColorMatches,
        assembleDynamicOutfit: aiService.assembleDynamicOutfit,
        message: context.message || '',
        history: context.history || [],
        userPreferences: context.userPreferences || null,
        currentUser: context.user || null,
        userId: context.user?.id || null,
        sessionId: context.sessionId || null,
      });

      return handlers('replace_outfit_item', args);
    },
    compactOutput: (res) => res,
  });

  // 5. Tool: get_available_sizes
  toolRegistry.register({
    name: 'get_available_sizes',
    description: 'Tra cứu kích cỡ (S, M, L, XL), màu sắc và số lượng tồn kho khả dụng của một sản phẩm.',
    requiredRoles: ['GUEST', 'CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        productId: { type: 'string', description: 'Mã sản phẩm' },
      },
      required: ['productId'],
    },
    handler: async (args) => {
      const product = await productService.getProductById(args.productId);
      if (!product) return { found: false, availableSizes: [] };

      const variants = Array.isArray(product.variants) ? product.variants : [];
      if (variants.length > 0) {
        const available = variants
          .filter((v) => v.status !== 'INACTIVE' && Number(v.stockQuantity) > 0)
          .map((v) => ({
            size: v.sizeName || v.sizeId || v.size,
            color: v.colorName || v.colorId || v.color,
            stockQuantity: Number(v.stockQuantity),
          }));

        return {
          found: true,
          productId: product.id,
          productName: product.name,
          inventoryByVariant: true,
          availableSizes: available,
        };
      }

      return {
        found: true,
        productId: product.id,
        productName: product.name,
        inventoryByVariant: false,
        availableSizes: product.sizes || [],
        totalStock: product.availableStock ?? product.stockQuantity,
      };
    },
    compactOutput: (res) => res,
  });

  // 6. Tool: lookup_customer_order (với Permission & Ownership Verification)
  toolRegistry.register({
    name: 'lookup_customer_order',
    description: 'Tra cứu tiến độ và thông tin đơn hàng của chính tài khoản đang đăng nhập.',
    requiredRoles: ['CUSTOMER', 'STAFF', 'ADMIN'],
    parametersJsonSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Mã đơn hàng cần tra cứu (ví dụ: ORD-xxx hoặc UUID)' },
        phoneLast4: { type: 'string', description: '4 số cuối số điện thoại đặt hàng để xác thực an toàn' },
      },
      required: ['orderId'],
    },
    handler: async (args, context) => {
      const order = await orderService.getOrderById(args.orderId);
      if (!order) {
        return { found: false, error: 'Không tìm thấy đơn hàng với mã này trong hệ thống.' };
      }

      // Xác thực quyền sở hữu tài nguyên qua PermissionEngine
      const ownershipCheck = permissionEngine.verifyResourceOwnership({
        user: context.user,
        resourceType: 'ORDER',
        resource: order,
        sessionContext: { sessionId: context.sessionId },
      });

      if (!ownershipCheck.allowed) {
        return {
          found: false,
          error: ownershipCheck.reason,
          code: ownershipCheck.code,
        };
      }

      // Đối soát 4 số cuối điện thoại nếu là khách vãng lai
      if (!context.user?.id && args.phoneLast4) {
        const orderPhone = String(order.phone || order.phoneNumber || '').trim();
        if (!orderPhone.endsWith(args.phoneLast4)) {
          return {
            found: false,
            error: 'Xác thực 4 số cuối điện thoại không khớp. Vui lòng kiểm tra lại.',
          };
        }
      }

      return {
        found: true,
        orderId: order.id,
        status: order.orderStatus || order.status,
        paymentStatus: order.paymentStatus,
        paymentMethod: order.paymentMethod,
        totalAmount: order.total,
        receiverName: order.receiverName,
        createdAt: order.createdAt,
        items: (order.items || []).map((i) => ({
          name: i.name,
          quantity: i.quantity,
          price: i.price,
          size: i.size,
          color: i.color,
        })),
      };
    },
    compactOutput: (res) => res,
  });
}

module.exports = { registerFashionTools };
