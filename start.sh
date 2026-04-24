#!/bin/bash

# 项目管理助手 - Linux/Mac 启动脚本

echo ""
echo "  ========================================"
echo "    项目管理助手 - 启动中..."
echo "  ========================================"
echo ""

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "[错误] 未检测到 Node.js，请先安装 Node.js (https://nodejs.org)"
    echo ""
    echo "Ubuntu/Debian 安装方式:"
    echo "  curl -fsSL https://deb.nodesource.com/setup_18.x | sudo -E bash -"
    echo "  sudo apt-get install -y nodejs"
    echo ""
    exit 1
fi

# 显示 Node.js 版本
NODE_VER=$(node -v)
echo "[信息] Node.js 版本: $NODE_VER"

# 获取脚本所在目录
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cd "$SCRIPT_DIR"

# 检查是否首次运行（无 node_modules）
if [ ! -d "node_modules" ]; then
    echo "[信息] 首次运行，正在安装依赖..."
    npm install
    if [ $? -ne 0 ]; then
        echo "[错误] 依赖安装失败"
        exit 1
    fi
fi

# 检查是否需要构建前端
if [ ! -f "dist/index.html" ]; then
    echo "[信息] 正在构建前端..."
    npm run build
    if [ $? -ne 0 ]; then
        echo "[错误] 前端构建失败"
        exit 1
    fi
fi

# 启动服务器
echo "[信息] 正在启动服务器..."
echo ""
node server.mjs
