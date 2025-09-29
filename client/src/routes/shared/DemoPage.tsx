import { Link } from 'react-router-dom'
import '../../styles/theme.css'
import './demo.css'

export default function DemoPage() {
  return (
    <div className="demo-root">
      <section className="demo-card">
        <h1>JoyLink 功能一览</h1>
        <p>
          体验婚礼现场互动流程：
          <br />1. 管理端创建活动并投放二维码
          <br />2. 宾客扫码加入灯牌，主持人按环节推进
          <br />3. 摇一摇赛跑、九宫格选礼等玩法串联，让祝福声此起彼伏
        </p>
        <Link to="/admin" className="demo-btn">
          立即创建我的活动
        </Link>
      </section>
    </div>
  )
}
