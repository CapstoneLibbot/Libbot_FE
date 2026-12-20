import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import {
  ArrowRight,
  Bot,
  Eye,
  EyeOff,
  LockKeyhole,
  Route,
  ScanSearch,
  Sparkles,
  UserRound,
} from 'lucide-react'

import { httpClient } from '@/services/http/client'
import {
  storeAuthenticatedUsername,
  storeTokenPair,
} from '@/services/http/authTokens'
import './login.css'

interface LoginResponse {
  accessToken?: string
  refreshToken?: string
}

function Login() {
  const navigate = useNavigate()
  const [username, setUsername] = useState(
    () => localStorage.getItem('libbot_username') ?? '',
  )
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberUsername, setRememberUsername] = useState(
    () => localStorage.getItem('libbot_username') !== null,
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')
    setIsSubmitting(true)

    try {
      const response = await httpClient.post<LoginResponse>('/auth/login', {
        emailOrUsername: username.trim(),
        password,
      })

      if (!response.accessToken || !response.refreshToken) {
        throw new Error('Phản hồi đăng nhập không có access token.')
      }

      storeTokenPair({ accessToken: response.accessToken, refreshToken: response.refreshToken })
      storeAuthenticatedUsername(username.trim())
      if (rememberUsername) {
        localStorage.setItem('libbot_username', username.trim())
      } else {
        localStorage.removeItem('libbot_username')
      }
      navigate('/operations', { replace: true })
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Không thể đăng nhập. Vui lòng thử lại.',
      )
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="login-page">
      <section className="login-shell" aria-label="Đăng nhập LibBot">
        <aside className="login-intro">
          <div className="login-brand">
            <img
              src="/libbot-logo.png"
              alt="LibBot - Smart Library Management System"
            />
          </div>

          <div className="login-intro-copy">
            <span className="login-eyebrow">
              <Sparkles size={14} />
              ROBOT PHỤC VỤ THƯ VIỆN
            </span>
            <h1>
              Robot hỗ trợ thủ thư
              <br />
              <span>kiểm kê và tuần tra.</span>
            </h1>
            <p>
              LibBot hỗ trợ tuần tra và kiểm kê sách, để thủ thư có thêm thời
              gian tập trung phục vụ bạn đọc.
            </p>
          </div>

          <div className="login-highlights">
            <div className="login-highlight">
              <div className="login-highlight-icon">
                <Bot size={18} />
              </div>
              <div>
                <strong>Quản lý robot thư viện</strong>
                <span>Theo dõi trạng thái và hoạt động của LibBot</span>
              </div>
            </div>
            <div className="login-highlight">
              <div className="login-highlight-icon">
                <Route size={18} />
              </div>
              <div>
                <strong>Robot tuần tra thư viện</strong>
                <span>Hỗ trợ kiểm tra các khu vực và kệ sách</span>
              </div>
            </div>
            <div className="login-highlight">
              <div className="login-highlight-icon">
                <ScanSearch size={18} />
              </div>
              <div>
                <strong>Hỗ trợ kiểm kê sách</strong>
                <span>Hỗ trợ kiểm kê các sách trên kệ</span>
              </div>
            </div>
          </div>

          <div className="login-orbit login-orbit-one" />
          <div className="login-orbit login-orbit-two" />
          <div className="login-glow" />
        </aside>

        <div className="login-form-panel">
          <div className="login-form-content">
            <div className="login-mobile-brand">
              <img src="/libbot-logo.png" alt="LibBot" />
            </div>

            <div className="login-heading">
              <span className="login-heading-kicker">CỔNG THỦ THƯ</span>
              <h2>Chào mừng trở lại</h2>
              <p>Đăng nhập để tiếp tục công việc của bạn.</p>
            </div>

            <form className="login-form" onSubmit={handleSubmit}>
              <label className="login-field">
                <span>Tên đăng nhập hoặc email</span>
                <span className="login-input-wrap">
                  <UserRound size={18} aria-hidden="true" />
                  <input
                    autoComplete="username"
                    name="username"
                    placeholder="Nhập tên đăng nhập hoặc email"
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                  />
                </span>
              </label>

              <label className="login-field">
                <span>Mật khẩu</span>
                <span className="login-input-wrap">
                  <LockKeyhole size={18} aria-hidden="true" />
                  <input
                    autoComplete="current-password"
                    name="password"
                    placeholder="Nhập mật khẩu"
                    required
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <button
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    className="login-password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    type="button"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </span>
              </label>

              <div className="login-options">
                <label className="login-remember">
                  <input
                    checked={rememberUsername}
                    onChange={(event) => setRememberUsername(event.target.checked)}
                    type="checkbox"
                  />
                  <span>Ghi nhớ tên đăng nhập</span>
                </label>
                <span className="login-secure-note">
                  <LockKeyhole size={13} />
                  Bảo mật
                </span>
              </div>

              {errorMessage && (
                <p className="login-error" role="alert">
                  {errorMessage}
                </p>
              )}

              <button
                className="login-submit"
                disabled={isSubmitting}
                type="submit"
              >
                <span>{isSubmitting ? 'Đang đăng nhập...' : 'Đăng nhập'}</span>
                {!isSubmitting && <ArrowRight size={18} />}
              </button>
            </form>

            <p className="login-help">
              Cần hỗ trợ?{' '}
              <a href="mailto:support@libbot.vn">Liên hệ quản trị viên</a>
            </p>
          </div>

          <footer className="login-footer">
            <span>© 2026 LibBot</span>
            <span>Smart Library Management System</span>
          </footer>
        </div>
      </section>
    </main>
  )
}

export default Login
