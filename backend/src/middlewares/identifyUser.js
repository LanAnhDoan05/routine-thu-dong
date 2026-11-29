const jwt = require('jsonwebtoken');
const permissionEngine = require('../agents/core/PermissionEngine');

/**
 * Middleware định danh người dùng (User hoặc Guest)
 * Giúp các module Cart và Wishlist phục vụ được cả khách vãng lai và thành viên đã đăng nhập
 */
function identifyUser(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    const secret = process.env.JWT_SECRET;

    // 1. Kiểm tra JWT Token
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.split(' ')[1];
      try {
        const decoded = jwt.verify(token, secret);
        const targetUserId = decoded.userId || decoded.id;
        req.user = decoded;
        req.userId = targetUserId;
        req.isAuth = true;
        req.identityId = targetUserId;
        return next();
      } catch (err) {
        // Token không hợp lệ hoặc hết hạn: bỏ qua để chuyển sang định danh khách
      }
    }

    // 2. Kiểm tra Guest Session
    const sessionId =
      req.headers['x-session-id'] ||
      req.headers['x-guest-session-id'] ||
      req.headers['x-guest-id'] ||
      req.query?.sessionId ||
      req.cookies?.routine_session_id;

    if (sessionId) {
      const cleanSessionId = String(sessionId).trim().replace(/^(guest_)+/, '');
      const verified = permissionEngine.verifyGuestSession(cleanSessionId);
      const effectiveId = verified ? verified.sessionId : cleanSessionId;
      req.identityId = `guest_${effectiveId}`;
      req.sessionId = effectiveId;
      req.isSessionTrusted = verified ? verified.trusted : false;
      req.isAuth = false;
      return next();
    }

    // 3. Tự động sinh session id duy nhất có chữ ký số HMAC cho khách vãng lai
    const crypto = require('crypto');
    const rawId = 'g_' + (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).substring(2, 12) + Date.now().toString(36));
    const signedGuestId = permissionEngine.signGuestSession(rawId);
    req.identityId = `guest_${rawId}`;
    req.sessionId = rawId;
    req.isSessionTrusted = true;
    req.isAuth = false;

    // Gắn session id đã ký vào header để client lưu trữ lại
    res.setHeader('x-session-id', signedGuestId);
    if (res.cookie) {
      res.cookie('routine_session_id', signedGuestId, { maxAge: 30 * 24 * 3600 * 1000, httpOnly: false });
    }
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = identifyUser;
