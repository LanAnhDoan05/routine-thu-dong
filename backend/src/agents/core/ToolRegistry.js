/**
 * ToolRegistry.js
 * Quản lý & Thực thi Công cụ Tập trung (Enterprise Tool Registry)
 * Đóng gói schemas, xác thực tham số đầu vào, kiểm tra quyền và nén kết quả trả về LLM.
 */

const permissionEngine = require('./PermissionEngine');

class ToolRegistry {
  constructor() {
    this.tools = new Map();
  }

  /**
   * Đăng ký một công cụ vào hệ thống
   */
  register({
    name,
    description,
    parametersJsonSchema,
    requiredRoles = ['GUEST', 'CUSTOMER', 'ADMIN'],
    handler,
    compactOutput = null,
  }) {
    if (!name || typeof name !== 'string') {
      throw new Error('Tool registration requires a valid name');
    }
    if (typeof handler !== 'function') {
      throw new Error(`Tool '${name}' must have an execution handler function`);
    }

    this.tools.set(name, {
      name,
      description,
      parametersJsonSchema: parametersJsonSchema || { type: 'object', properties: {} },
      requiredRoles,
      handler,
      compactOutput: compactOutput || ((res) => res),
    });
  }

  /**
   * Lấy thông tin công cụ theo tên
   */
  get(name) {
    return this.tools.get(name) || null;
  }

  /**
   * Xuất khai báo công cụ theo định dạng Gemini Function Calling
   */
  getFunctionDeclarations(toolNames = []) {
    const list = toolNames.length > 0
      ? toolNames.map((name) => this.get(name)).filter(Boolean)
      : Array.from(this.tools.values());

    return [
      {
        functionDeclarations: list.map((tool) => ({
          name: tool.name,
          description: tool.description,
          parametersJsonSchema: tool.parametersJsonSchema,
        })),
      },
    ];
  }

  /**
   * Xác thực cấu trúc tham số cơ bản theo schema
   */
  validateArgs(schema, args) {
    if (!schema || !schema.properties) return true;
    if (Array.isArray(schema.required)) {
      for (const requiredField of schema.required) {
        if (args[requiredField] === undefined || args[requiredField] === null || args[requiredField] === '') {
          throw new Error(`Tham số '${requiredField}' là bắt buộc cho công cụ này.`);
        }
      }
    }
    return true;
  }

  /**
   * Thực thi công cụ với kiểm soát phân quyền an toàn
   */
  async execute(toolName, args = {}, context = {}) {
    const tool = this.get(toolName);
    if (!tool) {
      return {
        ok: false,
        error: `Không tìm thấy công cụ '${toolName}' trong Tool Registry.`,
      };
    }

    // 1. Kiểm tra quyền qua PermissionEngine
    if (context.agentConfig) {
      const authCheck = permissionEngine.verifyToolExecution({
        user: context.user,
        agentConfig: context.agentConfig,
        toolConfig: tool,
        toolName,
        args,
      });

      if (!authCheck.allowed) {
        console.warn(`[ToolRegistry] BLOCKED tool call '${toolName}': ${authCheck.reason}`);
        return {
          ok: false,
          error: authCheck.reason,
          code: authCheck.code,
        };
      }
    }

    // 2. Xác thực tham số
    try {
      this.validateArgs(tool.parametersJsonSchema, args);
    } catch (valErr) {
      return {
        ok: false,
        error: `Lỗi tham số: ${valErr.message}`,
      };
    }

    // 3. Thực thi Handler thực tế
    try {
      const rawResult = await tool.handler(args, context);
      const compacted = tool.compactOutput(rawResult);
      return {
        ok: true,
        data: compacted,
        raw: rawResult,
      };
    } catch (execErr) {
      console.error(`[ToolRegistry] Lỗi khi thực thi công cụ '${toolName}':`, execErr);
      return {
        ok: false,
        error: `Lỗi xử lý công cụ ${toolName}: ${execErr.message}`,
      };
    }
  }
}

module.exports = new ToolRegistry();
