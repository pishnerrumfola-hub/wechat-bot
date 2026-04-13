# 企业微信 AI 自动回复机器人 - 部署指南

## 📋 整体流程

```
1. 阿里云服务器配置（域名解析 + 安全组）
2. 服务器环境准备（Node.js）
3. 上传代码到服务器
4. 运行机器人
5. 企业微信后台配置回调
6. 测试验证
```

---

## 第一步：配置阿里云域名解析

### 1.1 登录阿里云域名控制台
访问：https://dc.console.aliyun.com/domain

### 1.2 添加 DNS 解析记录
| 记录类型 | 主机记录 | 记录值 | TTL |
|----------|----------|--------|-----|
| A | qwzs | 120.26.231.240 | 10分钟 |

### 1.3 等待生效
域名解析通常需要 **2-30 分钟** 生效，可通过以下命令验证：
```bash
ping qwzs.xmyxwl.top
```

---

## 第二步：配置阿里云安全组

### 2.1 登录阿里云 ECS 控制台
访问：https://ecs.console.aliyun.com

### 2.2 进入实例管理
找到你的 ECS 实例，点击 **"管理"**

### 2.3 配置安全组规则
点击 **"安全组"** → **"配置规则"**

**添加以下入方向规则：**

| 协议 | 端口 | 来源 |
|------|------|------|
| HTTP | 80 | 0.0.0.0/0 |
| HTTPS | 443 | 0.0.0.0/0 |

---

## 第三步：登录服务器并安装环境

### 3.1 使用 SSH 连接服务器
```bash
ssh root@120.26.231.240
```

### 3.2 安装 Node.js 18.x
```bash
# CentOS/RHEL 系统
curl -fsSL https://rpm.nodesource.com/setup_18.x | sudo bash -
sudo yum install -y nodejs

# 验证安装
node --version  # 应显示 v18.x.x
npm --version   # 应显示 9.x.x
```

### 3.3 安装 PM2（进程管理器）
```bash
sudo npm install -g pm2
```

---

## 第四步：上传代码到服务器

### 方法一：使用 scp（推荐）
在本机 PowerShell 执行：
```powershell
# 打包项目
cd C:\Users\Administrator\.qclaw\workspace\wechat-bot
# 先把代码传到本机某个位置

# 上传到服务器
scp -r .\wechat-bot\* root@120.26.231.240:/opt/wechat-bot/
```

### 方法二：使用 Git（如果服务器有 Git）
```bash
# 在服务器上
cd /opt
git clone [你的代码仓库地址]
```

### 方法三：手动复制粘贴
如果无法上传，可以：
1. 在本地创建文件内容
2. 在服务器上用 `vim` 或 `nano` 创建相同文件

---

## 第五步：安装依赖并启动

```bash
# 进入目录
cd /opt/wechat-bot

# 安装依赖
npm install

# 启动服务
pm2 start server.js --name wechat-bot

# 设置开机自启
pm2 startup
pm2 save
```

---

## 第六步：企业微信后台配置

### 6.1 登录企业微信管理后台
https://work.weixin.qq.com/

### 6.2 进入应用管理
**应用管理** → 找到你的应用（AgentId: 1000018）

### 6.3 配置企业可信IP
在应用设置中找到 **"企业可信IP"**，添加：
```
120.26.231.240
```

### 6.4 配置消息回调
在应用设置中找到 **"API 接收消息"**，配置：

| 配置项 | 值 |
|--------|-----|
| 接收消息服务器地址 | https://qwzs.xmyxwl.top/wechat/callback |
| URL | https://qwzs.xmyxwl.top/wechat/callback |
| Token | （留空，或自行填写并更新代码） |
| EncodingAESKey | （留空，或自行填写并更新代码） |

**⚠️ 注意**：首次配置需要验证回调 URL 是否可达。

### 6.5 开启应用
确保应用状态为 **"已启用"**

---

## 第七步：测试验证

### 7.1 检查服务状态
```bash
# 在服务器上检查
pm2 status
pm2 logs wechat-bot
```

### 7.2 测试健康检查
在浏览器访问：
```
https://qwzs.xmyxwl.top/
```

应显示：`企业微信 AI 机器人运行中 🤖`

### 7.3 在企业微信群测试
1. 进入配置了机器人的群聊
2. 向机器人发送消息
3. 检查是否收到 AI 自动回复

---

## 故障排查

### 问题1：域名无法访问
```bash
# 在服务器上测试
curl -v http://localhost:3000/
```

### 问题2：端口被占用
```bash
# 查看端口占用
lsof -i :3000
# 如果有进程占用，杀掉后重启
pm2 restart wechat-bot
```

### 问题3：企业微信回调失败
1. 检查防火墙是否开放 80/443 端口
2. 检查域名解析是否生效
3. 检查安全组是否允许 HTTP/HTTPS 入站

### 问题4：DeepSeek API 调用失败
```bash
# 在服务器上测试 API
curl -X POST https://api.deepseek.com/v1/chat/completions \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer sk-90142abf93454240b092d5ca024a2ff3" \
  -d '{"model":"deepseek-chat","messages":[{"role":"user","content":"你好"}]}'
```

---

## 常用命令

```bash
# 查看日志
pm2 logs wechat-bot

# 重启服务
pm2 restart wechat-bot

# 停止服务
pm2 stop wechat-bot

# 查看实时日志
pm2 logs wechat-bot --f

# 查看所有进程
pm2 list
```

---

## 文件说明

| 文件 | 说明 |
|------|------|
| server.js | 主程序 |
| package.json | 依赖配置 |
| deploy.sh | 一键部署脚本 |
| README.md | 本文档 |

---

## 常见问题

### Q: 如何修改 AI 的回复风格？
A: 编辑 server.js 中的 system prompt（第 95-102 行）

### Q: 如何禁用自动回复？
A: 停止服务：`pm2 stop wechat-bot`

### Q: 如何查看调用日志？
A: `pm2 logs wechat-bot` 或查看 `wechat_bot.log` 文件
