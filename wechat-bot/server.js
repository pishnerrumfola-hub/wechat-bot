/**
 * 企业微信 AI 自动回复机器人
 * 接收群消息 → 调用 DeepSeek API → 自动回复
 */

const express = require('express');
const crypto = require('crypto');
const axios = require('axios');
const fs = require('fs');
require('dotenv').config();

const app = express();

// ============ 配置区域 ============
const CONFIG = {
  // 企业微信配置
  CORP_ID: process.env.CORP_ID || 'ww6c29faa61d70a9bd',
  AGENT_ID: process.env.AGENT_ID || '1000018',
  SECRET: process.env.SECRET || 'Mhr82J1FumYcU7lTRgzCULXZaPvDLbxfelG6FoNadgE',
  
  // DeepSeek 配置
  DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY || 'sk-90142abf93454240b092d5ca024a2ff3',
  DEEPSEEK_API_URL: 'https://api.deepseek.com/v1/chat/completions',
  
  // Token 和 EncodingToken（从企业微信后台获取）
  TOKEN: process.env.WECHAT_TOKEN || '',
  ENCODING_AES_KEY: process.env.ENCODING_AES_KEY || '',
  
  // 日志文件
  LOG_FILE: './wechat_bot.log'
};

// 缓存 Access Token
let accessTokenCache = {
  token: null,
  expiresAt: 0
};

// ============ 日志函数 ============
function log(level, message, data = null) {
  const timestamp = new Date().toISOString();
  const logEntry = {
    timestamp,
    level,
    message,
    ...(data && { data })
  };
  const logText = JSON.stringify(logEntry) + '\n';
  fs.appendFileSync(CONFIG.LOG_FILE, logText, 'utf8');
  console.log(`[${level}] ${message}`, data || '');
}

// ============ 企业微信 API 函数 ============

/**
 * 获取 Access Token
 */
async function getAccessToken() {
  // 检查缓存
  if (accessTokenCache.token && Date.now() < accessTokenCache.expiresAt) {
    return accessTokenCache.token;
  }
  
  const url = `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${CONFIG.CORP_ID}&corpsecret=${CONFIG.SECRET}`;
  
  try {
    const response = await axios.get(url);
    if (response.data.errcode === 0) {
      accessTokenCache.token = response.data.access_token;
      accessTokenCache.expiresAt = Date.now() + (response.data.expires_in - 200) * 1000;
      log('INFO', '获取 Access Token 成功', { expiresIn: response.data.expires_in });
      return accessTokenCache.token;
    } else {
      throw new Error(`获取 Token 失败: ${response.data.errmsg}`);
    }
  } catch (error) {
    log('ERROR', '获取 Access Token 失败', { error: error.message });
    throw error;
  }
}

/**
 * 发送消息到群/用户
 */
async function sendMessage(toUser, content, msgType = 'text') {
  const accessToken = await getAccessToken();
  const url = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`;
  
  const data = {
    touser: toUser,
    msgtype: msgType,
    agentid: CONFIG.AGENT_ID,
    text: {
      content: content
    }
  };
  
  try {
    const response = await axios.post(url, data);
    if (response.data.errcode === 0) {
      log('INFO', '消息发送成功', { toUser });
      return true;
    } else {
      log('ERROR', '消息发送失败', { errmsg: response.data.errmsg });
      return false;
    }
  } catch (error) {
    log('ERROR', '消息发送异常', { error: error.message });
    return false;
  }
}

/**
 * 发送消息到群聊
 */
async function sendGroupMessage(groupId, content) {
  const accessToken = await getAccessToken();
  const url = `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`;
  
  const data = {
    chatid: groupId,
    msgtype: 'text',
    agentid: CONFIG.AGENT_ID,
    text: {
      content: content
    }
  };
  
  try {
    const response = await axios.post(url, data);
    if (response.data.errcode === 0) {
      log('INFO', '群消息发送成功', { groupId });
      return true;
    } else {
      log('ERROR', '群消息发送失败', { errmsg: response.data.errmsg });
      return false;
    }
  } catch (error) {
    log('ERROR', '群消息发送异常', { error: error.message });
    return false;
  }
}

// ============ DeepSeek API 函数 ============

/**
 * 调用 DeepSeek API 获取回复
 */
async function getAIResponse(userMessage, chatHistory = []) {
  const messages = [
    {
      role: 'system',
      content: `你是社群运营助手，专门帮助管理 AI 社群。你的职责是：
1. 回答关于 AI 相关的问题
2. 友善地与群成员互动
3. 如果遇到不懂的问题，坦诚说不知道
4. 回复简洁有力，不要太啰嗦
5. 遇到违规内容或广告，友善提醒`
    },
    ...chatHistory,
    {
      role: 'user',
      content: userMessage
    }
  ];
  
  try {
    const response = await axios.post(
      CONFIG.DEEPSEEK_API_URL,
      {
        model: 'deepseek-chat',
        messages: messages,
        temperature: 0.7,
        max_tokens: 500
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${CONFIG.DEEPSEEK_API_KEY}`
        },
        timeout: 30000
      }
    );
    
    const aiReply = response.data.choices[0].message.content;
    log('INFO', 'AI 回复生成成功', { replyLength: aiReply.length });
    return aiReply;
  } catch (error) {
    log('ERROR', 'DeepSeek API 调用失败', { 
      error: error.message,
      status: error.response?.status 
    });
    return '抱歉，AI 服务暂时不可用，请稍后再试 🙏';
  }
}

// ============ 消息处理 ============

// 消息历史记录（用于上下文理解，实际生产环境应该用数据库）
const messageHistory = new Map();

/**
 * 处理接收到的消息
 */
async function handleMessage(message) {
  log('INFO', '收到消息', message);
  
  const { MsgType, Content, FromUserName, MsgId, AgentID } = message;
  
  // 只处理应用收到的消息
  if (AgentID !== parseInt(CONFIG.AGENT_ID)) {
    return { success: true };
  }
  
  // 只处理文本消息
  if (MsgType !== 'text') {
    return { success: true };
  }
  
  // 获取历史消息（最近10条）
  const history = messageHistory.get(FromUserName) || [];
  
  // 添加用户消息到历史
  history.push({ role: 'user', content: Content });
  if (history.length > 10) history.shift();
  
  // 调用 AI 获取回复
  const aiReply = await getAIResponse(Content, history);
  
  // 添加 AI 回复到历史
  history.push({ role: 'assistant', content: aiReply });
  messageHistory.set(FromUserName, history);
  
  // 发送回复
  await sendMessage(FromUserName, aiReply);
  
  return { success: true };
}

// ============ 企业微信回调验证 ============

/**
 * 验证签名
 */
function verifySignature(token, signature, timestamp, nonce) {
  const arr = [token, timestamp, nonce].sort();
  const str = arr.join('');
  const sha1 = crypto.createHash('sha1').update(str).digest('hex');
  return sha1 === signature;
}

// ============ Express 路由 ============

// 健康检查
app.get('/', (req, res) => {
  res.send('企业微信 AI 机器人运行中 🤖');
});

// 企业微信回调接口
app.post('/wechat/callback', express.raw({ type: 'text/xml' }), async (req, res) => {
  try {
    const { signature, timestamp, nonce, echostr } = req.query;
    
    // 验证签名
    if (CONFIG.TOKEN && !verifySignature(CONFIG.TOKEN, signature, timestamp, nonce)) {
      log('WARN', '签名验证失败');
      return res.status(403).send('签名验证失败');
    }
    
    // 如果是首次验证（GET 请求），返回 echostr
    if (echostr) {
      // 解密 echostr（如果启用加密）
      if (CONFIG.ENCODING_AES_KEY) {
        const decrypted = decryptEchostr(echostr);
        log('INFO', '回调验证成功');
        return res.send(decrypted);
      }
      log('INFO', '回调验证成功');
      return res.send(echostr);
    }
    
    // 处理消息（这里简化处理，实际需要解析 XML）
    const postData = req.body.toString();
    log('INFO', '收到回调数据', { length: postData.length });
    
    // 简单解析（实际生产环境建议用 xml2js 库）
    const message = parseXmlMessage(postData);
    
    if (message) {
      await handleMessage(message);
    }
    
    res.send('success');
  } catch (error) {
    log('ERROR', '处理回调失败', { error: error.message });
    res.send('error');
  }
});

// 企业微信回调验证（GET 请求）
app.get('/wechat/callback', (req, res) => {
  const { signature, timestamp, nonce, echostr } = req.query;
  
  if (CONFIG.TOKEN && !verifySignature(CONFIG.TOKEN, signature, timestamp, nonce)) {
    log('WARN', 'GET 签名验证失败');
    return res.status(403).send('签名验证失败');
  }
  
  if (echostr) {
    log('INFO', 'GET 回调验证成功');
    return res.send(echostr);
  }
  
  res.send('企业微信回调验证端点');
});

// ============ 工具函数 ============

/**
 * 简单 XML 解析（适用于企业微信消息格式）
 */
function parseXmlMessage(xml) {
  const result = {};
  const pattern = /<(\w+)><!\[CDATA\[(.*?)\]\]><\/\1>|<(\w+)>(.*?)<\/\3>/g;
  let match;
  
  while ((match = pattern.exec(xml)) !== null) {
    if (match[1]) {
      result[match[1]] = match[2];
    } else if (match[3]) {
      result[match[3]] = match[4];
    }
  }
  
  return result;
}

// ============ 启动服务器 ============

const PORT = process.env.PORT || 3000;

app.listen(PORT, '0.0.0.0', () => {
  log('INFO', `企业微信 AI 机器人启动成功`, { port: PORT });
  console.log(`
╔══════════════════════════════════════════════════════╗
║         企业微信 AI 自动回复机器人                  ║
╠══════════════════════════════════════════════════════╣
║  状态: 运行中                                       ║
║  端口: ${PORT}                                          ║
║  回调地址: https://qwzs.xmyxwl.top/wechat/callback   ║
╚══════════════════════════════════════════════════════╝
  `);
});

module.exports = app;
