/**
 * PermissionEngine.js
 * Động cơ Kiểm soát Phân quyền Doanh nghiệp (Enterprise Least-Privilege Engine)
 * Đảm bảo bảo mật đa tầng: User Role -> Agent Access -> Tool Authorization -> Resource Ownership.
 * Tuyệt đối không dựa vào System Prompt làm cơ chế an ninh duy nhất.
 */

const crypto = require('crypto');

const ROLE_HIERARCHY = {
  GUEST: 0,
  CUSTOMER: 1,
  STAFF: 2,
  ADMIN: 3,
};

class PermissionEngine {
  constructor(options = {}) {
    this.jwtSecret = options.jwtSecret || process.env.JWT_SECRET || 'routine-super-secret-key-2026';
    this.sessionHmacKey = crypto.createHash('sha256').update(this.jwtSecret).digest();
  }

  /**
   * Chuẩn hóa vai trò người dùng
   */
  resolveUserRole(user) {
    if (!user) return 'GUEST';
    const role = String(user.role || 'CUSTOMER').toUpperCase();
    return ROLE_HIERARCHY[role] !== undefined ? role : 'CUSTOMER';
  }

  /**
   * 1. Xác thực quyền gọi Agent của người dùng
   */
  verifyAgentAccess(user, agentConfig) {
    const userRole = this.resolveUserRole(user);
    const allowedRoles = agentConfig.allowedRoles || ['ADMIN'];

    if (!allowedRoles.includes(userRole)) {
      return {
        allowed: false,
        code: 'AGENT_ACCESS_DENIED',
        reason: `Người dùng có vai trò '${userRole}' không được phép kích hoạt Agent '${agentConfig.name || agentConfig.id}'. Yêu cầu quyền: [${allowedRoles.join(', ')}]`,
      };
    }

    return { allowed: true };
  }

  /**
   * 2. Xác thực quyền gọi Tool của Agent và User
   */
  verifyToolExecution({ user, agentConfig, toolConfig, toolName, args }) {
    const userRole = this.resolveUserRole(user);

    // Kiểm tra Agent có được phép dùng Tool này không (Least Privilege)
    if (!agentConfig.allowedTools || !agentConfig.allowedTools.includes(toolName)) {
      return {
        allowed: false,
        code: 'TOOL_NOT_PERMITTED_FOR_AGENT',
        reason: `Agent '${agentConfig.id}' không có quyền truy cập công cụ '${toolName}'.`,
      };
    }

    // Kiểm tra User Role có đủ quyền với Tool này không
    if (toolConfig && Array.isArray(toolConfig.requiredRoles)) {
      if (!toolConfig.requiredRoles.includes(userRole)) {
        return {
          allowed: false,
          code: 'INSUFFICIENT_ROLE_FOR_TOOL',
          reason: `Thao tác '${toolName}' yêu cầu quyền [${toolConfig.requiredRoles.join(', ')}], nhưng tài khoản hiện tại là '${userRole}'.`,
        };
      }
    }

    return { allowed: true };
  }

  /**
   * 3. Xác thực quyền sở hữu tài nguyên (Resource Ownership)
   */
  verifyResourceOwnership({ user, resourceType, resource, sessionContext = {} }) {
    if (!resource) return { allowed: false, reason: 'Tài nguyên không tồn tại' };

    const userRole = this.resolveUserRole(user);
    if (userRole === 'ADMIN') return { allowed: true }; // Admin có quyền xem quản trị

    if (resourceType === 'ORDER') {
      const currentUserId = user?.id;
      const orderUserId = resource.userId;
      const orderGuestId = resource.guestSessionId;
      const currentSessionId = sessionContext.sessionId;

      const isUserOwner = currentUserId && orderUserId && String(currentUserId) === String(orderUserId);
      const isGuestOwner = currentSessionId && orderGuestId && String(currentSessionId) === String(orderGuestId);

      if (!isUserOwner && !isGuestOwner) {
        return {
          allowed: false,
          code: 'RESOURCE_ACCESS_DENIED',
          reason: 'Bạn không có quyền truy cập vào thông tin đơn hàng này.',
        };
      }
    }

    return { allowed: true };
  }

  /**
   * 4. Ký số HMAC cho phiên khách vãng lai chống giả mạo session
   */
  signGuestSession(rawSessionId) {
    if (!rawSessionId) return null;
    const cleanId = String(rawSessionId).trim();
    const hmac = crypto.createHmac('sha256', this.sessionHmacKey).update(cleanId).digest('hex').slice(0, 16);
    return `${cleanId}.${hmac}`;
  }

  /**
   * 5. Xác thực tính hợp lệ của token phiên khách
   */
  verifyGuestSession(signedSession) {
    if (!signedSession || typeof signedSession !== 'string') return null;
    const parts = signedSession.split('.');
    if (parts.length !== 2) {
      // Hỗ trợ phiên chưa ký cũ trong giai đoạn chuyển đổi nhưng đánh dấu không tin cậy
      return { sessionId: parts[0], trusted: false };
    }
    const [cleanId, providedHmac] = parts;
    const expectedHmac = crypto.createHmac('sha256', this.sessionHmacKey).update(cleanId).digest('hex').slice(0, 16);
    const valid = crypto.timingSafeEqual(Buffer.from(providedHmac), Buffer.from(expectedHmac));
    return valid ? { sessionId: cleanId, trusted: true } : null;
  }
}

module.exports = new PermissionEngine();
