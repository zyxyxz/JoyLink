import { Link } from 'react-router-dom'
import './styles/theme.css'
import './App.css'

function AppLanding() {
  return (
    <div className="landing-root">
      <div className="landing-hero">
        <span className="landing-badge">JoyLink 婚礼现场互动</span>
        <h1>
          抽奖 · 游戏 · 大屏互动
          <br />让喜宴氛围燃起来
        </h1>
        <p>
          JoyLink 将管理后台、大屏舞台、宾客手机 3 端串联，实时互动，
          打造沉浸式婚礼幸运时刻。
        </p>
        <div className="landing-actions">
          <Link className="landing-btn primary" to="/admin">
            进入管理后台
          </Link>
          <Link className="landing-btn ghost" to="/demo">
            查看体验说明
          </Link>
        </div>
      </div>
      <div className="landing-showcase">
        <div className="showcase-card">
          <h3>扫码参与 · 灯牌抽奖</h3>
          <p>宾客自定义祝福语与灯牌颜色，主持人一键开启抽奖。</p>
        </div>
        <div className="showcase-card">
          <h3>摇一摇赛跑</h3>
          <p>手机摇动化身小人赛跑，大屏实时显示进度，欢乐不断。</p>
        </div>
        <div className="showcase-card">
          <h3>九宫格选礼</h3>
          <p>中奖宾客从 9 宫格挑选一格，婚礼小礼物惊喜揭晓。</p>
        </div>
      </div>
    </div>
  )
}

export default AppLanding
