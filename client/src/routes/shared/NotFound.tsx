import { Link } from 'react-router-dom'
import '../../styles/theme.css'
import './not-found.css'

export default function NotFound() {
  return (
    <div className="notfound-root">
      <div className="notfound-card">
        <h1>迷路啦</h1>
        <p>页面不存在，返回首页或前往管理后台继续幸福之旅。</p>
        <div className="notfound-actions">
          <Link to="/" className="notfound-btn">
            返回首页
          </Link>
          <Link to="/admin" className="notfound-btn ghost">
            管理后台
          </Link>
        </div>
      </div>
    </div>
  )
}
