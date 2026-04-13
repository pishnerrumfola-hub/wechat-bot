#!/bin/bash
# 企业微信 AI 机器人 - 一键部署脚本

set -e

echo "=========================================="
echo "  企业微信 AI 自动回复机器人 - 部署脚本"
echo "=========================================="

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "❌ Node.js 未安装，正在安装..."
    curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
    sudo yum install -y nodejs
fi

echo "✅ Node.js 版本: $(node --version)"
echo "✅ npm 版本: $(npm --version)"

# 创建应用目录
APP_DIR="/opt/wechat-bot"
echo "📁 创建应用目录: $APP_DIR"
sudo mkdir -p $APP_DIR
sudo chown $(whoami):$(whoami) $APP_DIR

# 复制文件
echo "📦 复制应用文件..."
cp -r ./* $APP_DIR/

cd $APP_DIR

# 安装依赖
echo "📥 安装依赖..."
npm install --production

# 创建 systemd 服务
echo "⚙️  配置系统服务..."
sudo tee /etc/systemd/system/wechat-bot.service > /dev/null <<EOF
[Unit]
Description=企业微信 AI 自动回复机器人
After=network.target

[Service]
Type=simple
User=$(whoami)
WorkingDirectory=$APP_DIR
ExecStart=$(which node) $APP_DIR/server.js
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

# 启动服务
echo "🚀 启动服务..."
sudo systemctl daemon-reload
sudo systemctl enable wechat-bot
sudo systemctl start wechat-bot

# 检查状态
sleep 2
if sudo systemctl is-active --quiet wechat-bot; then
    echo ""
    echo "=========================================="
    echo "  ✅ 部署成功！服务已启动"
    echo "=========================================="
    echo "  状态查看: sudo systemctl status wechat-bot"
    echo "  日志查看: sudo journalctl -u wechat-bot -f"
    echo "  重启服务: sudo systemctl restart wechat-bot"
    echo "  停止服务: sudo systemctl stop wechat-bot"
    echo "=========================================="
else
    echo "❌ 服务启动失败，请检查日志"
    sudo journalctl -u wechat-bot --no-pager -n 20
fi
