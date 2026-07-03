#!/bin/bash

# Session 系统测试脚本
# 这个脚本演示如何使用新的 Session API

API_BASE="http://localhost:4000/api"
EVENT_ID="$1"

if [ -z "$EVENT_ID" ]; then
  echo "使用方法: ./test-session.sh <EVENT_ID>"
  echo ""
  echo "示例:"
  echo "  ./test-session.sh abc123xyz"
  exit 1
fi

echo "========================================="
echo "Session 系统测试"
echo "事件 ID: $EVENT_ID"
echo "========================================="
echo ""

# 1. 创建环节
echo "1. 创建环节..."
SESSION_RESPONSE=$(curl -s -X POST "$API_BASE/events/$EVENT_ID/sessions" \
  -H "Content-Type: application/json" \
  -d '{"name": "第一轮抽奖"}')

SESSION_ID=$(echo "$SESSION_RESPONSE" | grep -o '"id":"[^"]*"' | cut -d'"' -f4)

if [ -z "$SESSION_ID" ]; then
  echo "❌ 创建环节失败"
  echo "$SESSION_RESPONSE"
  exit 1
fi

echo "✅ 环节创建成功: $SESSION_ID"
echo ""

# 2. 添加灯牌抽奖模块
echo "2. 添加灯牌抽奖模块..."
LIGHTBOARD_RESPONSE=$(curl -s -X POST "$API_BASE/events/$EVENT_ID/sessions/$SESSION_ID/modules" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "lightboard",
    "name": "灯牌抽奖",
    "config": {
      "shimmerDurationMs": 3200,
      "shimmerPalette": ["#FDE68A", "#FEE2E2"],
      "blessingTemplate": "恭喜恭喜",
      "countdownSeconds": 5
    }
  }')

LIGHTBOARD_ID=$(echo "$LIGHTBOARD_RESPONSE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)

if [ -z "$LIGHTBOARD_ID" ]; then
  echo "❌ 添加灯牌模块失败"
  echo "$LIGHTBOARD_RESPONSE"
  exit 1
fi

echo "✅ 灯牌抽奖模块添加成功: $LIGHTBOARD_ID"
echo ""

# 3. 添加九宫格模块
echo "3. 添加九宫格选礼模块..."
PRIZE_RESPONSE=$(curl -s -X POST "$API_BASE/events/$EVENT_ID/sessions/$SESSION_ID/modules" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "prize-grid",
    "name": "九宫格选礼",
    "config": {
      "gridSlots": [
        {"id": "1", "title": "一等奖", "subtitle": "iPhone 15 Pro", "weight": 1},
        {"id": "2", "title": "二等奖", "subtitle": "iPad Air", "weight": 2},
        {"id": "3", "title": "三等奖", "subtitle": "AirPods Pro", "weight": 3},
        {"id": "4", "title": "四等奖", "subtitle": "小米手环", "weight": 5},
        {"id": "5", "title": "五等奖", "subtitle": "保温杯", "weight": 10},
        {"id": "6", "title": "六等奖", "subtitle": "红包 50元", "weight": 15},
        {"id": "7", "title": "七等奖", "subtitle": "红包 20元", "weight": 20},
        {"id": "8", "title": "八等奖", "subtitle": "红包 10元", "weight": 30},
        {"id": "9", "title": "九等奖", "subtitle": "谢谢参与", "weight": 50}
      ]
    }
  }')

PRIZE_ID=$(echo "$PRIZE_RESPONSE" | grep -o '"id":"[^"]*"' | head -1 | cut -d'"' -f4)

if [ -z "$PRIZE_ID" ]; then
  echo "❌ 添加九宫格模块失败"
  echo "$PRIZE_RESPONSE"
  exit 1
fi

echo "✅ 九宫格选礼模块添加成功: $PRIZE_ID"
echo ""

# 4. 获取事件配置
echo "4. 获取事件配置..."
EVENT_RESPONSE=$(curl -s "$API_BASE/events/$EVENT_ID")
echo "$EVENT_RESPONSE" | grep -q "\"sessions\"" && echo "✅ Sessions 配置已保存" || echo "❌ Sessions 配置未找到"
echo ""

echo "========================================="
echo "测试完成！"
echo "========================================="
echo ""
echo "环节 ID: $SESSION_ID"
echo "灯牌抽奖模块 ID: $LIGHTBOARD_ID"
echo "九宫格选礼模块 ID: $PRIZE_ID"
echo ""
echo "现在可以："
echo "1. 访问 http://localhost:4000/admin/event/$EVENT_ID/sessions"
echo "2. 点击 '开始环节' 按钮启动环节"
echo "3. 启动灯牌抽奖模块"
echo "4. 抽奖结束后，启动九宫格选礼模块"
echo ""